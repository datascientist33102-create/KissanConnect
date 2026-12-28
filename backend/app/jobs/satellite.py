"""Fetch new satellite scenes for every registered field."""

import logging
import math
from collections import defaultdict
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from geoalchemy2.shape import to_shape
from rasterio.errors import RasterioError
from shapely.geometry import MultiPolygon
from shapely.geometry.base import BaseGeometry
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session, joinedload

from app.db.models import EvidenceAsset, Field, FieldObservation, FieldSeason, SatelliteScene
from app.satellite.catalog import Scene, best_per_day, find_scenes
from app.satellite.chips import KINDS, draw_chip
from app.satellite.reader import FieldPixels, read_fields
from app.services.field_health import season_start
from app.services.files import save_chip
from app.settings import settings

logger = logging.getLogger("app.satellite")
RECHECK_DAYS = 10  # some scenes are published late
MAX_WINDOW_DAYS = 550
PICTURE_DAYS = 120
LOCK = 748_201


@dataclass(frozen=True)
class Target:
    """One season of one field that needs images from `start` to `end`."""

    season_id: int
    field_id: UUID
    shape: BaseGeometry
    start: date
    end: date


def ingest_satellite(session: Session) -> dict[str, Any]:
    """The daily run over every field."""
    return run_alone(session, LOCK, lambda: _run(session, only_new=False))


def ingest_new_fields(session: Session) -> dict[str, Any]:
    """Runs often, so a farmer who adds a field does not wait until tomorrow."""
    return run_alone(session, LOCK, lambda: _run(session, only_new=True))


def run_alone(session: Session, lock: int, work: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    """The daily run and the quick one must not do the same work at the same time."""
    # The lock has its own connection because it has to outlive this session's commits.
    with closing(session.get_bind().connect()) as guard:  # type: ignore[union-attr]
        guard = guard.execution_options(isolation_level="AUTOCOMMIT")
        if not guard.scalar(text("SELECT pg_try_advisory_lock(:key)"), {"key": lock}):
            return {"skipped": "another run is active"}
        try:
            return work()
        finally:
            try:
                guard.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": lock})
            except DBAPIError:
                # The database frees the lock of a lost connection itself. The finished work counts.
                logger.warning("lock connection was lost")


def _run(session: Session, only_new: bool) -> dict[str, Any]:
    today = datetime.now(UTC).date()
    targets = _targets(session, only_new, today)
    known = _known_days(session, {target.field_id for target in targets})
    session.commit()
    wanted: dict[str, tuple[Scene, dict[UUID, Target]]] = {}
    for group in nearby(targets):
        scenes = find_scenes(search_area(group), group[0].start, group[0].end)
        for target in group:
            for scene in best_per_day(scenes, target.shape):
                if scene.day not in known[target.field_id]:
                    wanted.setdefault(scene.id, (scene, {}))[1][target.field_id] = target

    counts = {"seasons": len(targets), "scenes": 0, "clear": 0, "cloudy": 0}
    counts |= {"outdated": 0, "failed_scenes": 0}
    failed: dict[UUID, list[date]] = defaultdict(list)
    work = [(scene, list(fields.values())) for scene, fields in wanted.values()]
    # Newest first: a farmer wants to know about today before last year.
    work.sort(key=lambda item: item[0].acquired_at, reverse=True)
    with ThreadPoolExecutor(settings.image_readers) as pool:
        for (scene, fields), pixels in zip(work, pool.map(_read, work), strict=True):
            if pixels is None:
                counts["failed_scenes"] += 1
                for target in fields:
                    failed[target.field_id].append(scene.day)
                continue
            counts["scenes"] += 1
            session.execute(
                insert(SatelliteScene)
                .values(
                    id=scene.id,
                    provider=scene.provider,
                    tile=scene.tile,
                    acquired_at=scene.acquired_at,
                    cloud_pct=scene.cloud_pct,
                )
                .on_conflict_do_nothing()
            )
            for target, field_pixels in zip(fields, pixels, strict=True):
                counts[_store(session, scene, target, field_pixels)] += 1
            session.commit()  # keep finished scenes if a later one fails

    for target in targets:
        missed = [day for day in failed[target.field_id] if target.start <= day <= target.end]
        season = session.get(FieldSeason, target.season_id)
        if season is not None and unchanged(session, target):
            # Stop just before a scene that could not be read, so the next run tries it again.
            season.images_checked_until = min(missed) - timedelta(days=1) if missed else target.end
        session.commit()
    if counts["failed_scenes"] and not counts["scenes"]:
        raise RuntimeError(f"No scene could be read ({counts['failed_scenes']} tried)")
    return counts


def _targets(session: Session, only_new: bool, today: date) -> list[Target]:
    query = select(FieldSeason).options(joinedload(FieldSeason.field)).order_by(FieldSeason.id)
    if only_new:
        query = query.where(FieldSeason.images_checked_until.is_(None))
    targets = []
    for season in session.scalars(query):
        end = min(season.ended_on or today, today)
        checked = season.images_checked_until
        if season.ended_on and checked and checked >= season.ended_on:
            continue
        start = max(season_start(season, today), end - timedelta(days=MAX_WINDOW_DAYS))
        if checked:
            start = max(start, checked - timedelta(days=RECHECK_DAYS))
        if start > end:  # not sown yet
            continue
        targets.append(
            Target(season.id, season.field_id, to_shape(season.field.boundary), start, end)
        )
    return targets


def search_area(group: Iterable[Target]) -> tuple[float, float, float, float]:
    """What the image catalogue is asked for, in steps of a tenth of a degree (about 10 km).
    The exact place of a field is personal data, and the search does not need it."""
    west, south, east, north = MultiPolygon([target.shape for target in group]).bounds
    return (
        math.floor(west * 10) / 10,
        math.floor(south * 10) / 10,
        math.ceil(east * 10) / 10,
        math.ceil(north * 10) / 10,
    )


def nearby(targets: Iterable[Target]) -> list[list[Target]]:
    """Group targets with the same dates by half-degree square, so one search serves many."""
    groups: dict[tuple, list[Target]] = defaultdict(list)
    for target in targets:
        centre = target.shape.centroid
        square = (round(centre.x * 2), round(centre.y * 2))
        groups[(square, target.start, target.end)].append(target)
    return list(groups.values())


def _known_days(session: Session, field_ids: set[UUID]) -> dict[UUID, set[date]]:
    known: dict[UUID, set[date]] = {field_id: set() for field_id in field_ids}
    query = select(FieldObservation.field_id, FieldObservation.day)
    for field_id, day in session.execute(query.where(FieldObservation.field_id.in_(field_ids))):
        known[field_id].add(day)
    return known


def _read(work: tuple[Scene, list[Target]]) -> list[FieldPixels] | None:
    scene, targets = work
    recent = (datetime.now(UTC).date() - scene.day).days <= PICTURE_DAYS
    try:
        return read_fields(scene, [target.shape for target in targets], pictures=recent)
    except (RasterioError, OSError, ValueError) as exc:
        logger.warning("scene not read", extra={"scene": scene.id, "reason": type(exc).__name__})
        return None


def unchanged(session: Session, target: Target) -> bool:
    """Hold the field still while writing. False if it was deleted or redrawn meanwhile."""
    boundary = session.scalar(
        select(Field.boundary).where(Field.id == target.field_id).with_for_update()
    )
    return boundary is not None and to_shape(boundary) == target.shape


def _store(session: Session, scene: Scene, target: Target, pixels: FieldPixels) -> str:
    """Returns "clear", "cloudy", or "outdated" when the field is no longer the same."""
    stats = pixels.statistics()
    if not unchanged(session, target):
        return "outdated"
    means = {name: stats[name]["mean"] for name in stats} if stats else {}
    session.execute(
        insert(FieldObservation)
        .values(
            field_id=target.field_id,
            scene_id=scene.id,
            day=scene.day,
            valid_fraction=round(pixels.valid_fraction, 3),
            stats=stats,
            grid=pixels.grid() if stats else None,
            **means,
        )
        .on_conflict_do_nothing()
    )
    if stats and pixels.visual is not None:
        for kind in KINDS:
            asset = EvidenceAsset(
                field_id=target.field_id, scene_id=scene.id, day=scene.day, kind=kind
            )
            save_chip(
                target.field_id,
                asset.filename,
                draw_chip(pixels, kind, scene.day, scene.cloud_pct),
            )
            session.add(asset)
    return "clear" if stats else "cloudy"
