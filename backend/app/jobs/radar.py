"""Fetch new radar scenes for every registered field."""

import logging
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from geoalchemy2.shape import to_shape
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, joinedload

from app.db.models import FieldSeason, RadarObservation
from app.jobs.satellite import Target, nearby, run_alone, search_area, unchanged
from app.satellite import radar_reader
from app.satellite.radar import too_small
from app.satellite.radar_reader import Echo, RadarScene, SceneUnreadable, best_per_pass
from app.services.radar import radar_start
from app.settings import settings

logger = logging.getLogger("app.satellite")
RECHECK_DAYS = 10  # some scenes are published late
MAX_WINDOW_DAYS = 180
LOCK = 748_202


def ingest_radar(session: Session) -> dict[str, Any]:
    """The daily run over every field."""
    return run_alone(session, LOCK, lambda: _run(session, only_new=False))


def ingest_new_radar(session: Session) -> dict[str, Any]:
    """Runs often, for fields that were just added. Apart from the job for ordinary images, so
    that a fault of one source does not stop the other."""
    return run_alone(session, LOCK, lambda: _run(session, only_new=True))


def _run(session: Session, only_new: bool) -> dict[str, Any]:
    counts = {"seasons": 0, "scenes": 0, "stored": 0, "too_few_dots": 0}
    counts |= {"outdated": 0, "failed_scenes": 0}
    targets = _targets(session, only_new, datetime.now(UTC).date())
    counts["seasons"] = len(targets)
    known = _known_passes(session, {target.field_id for target in targets})
    session.commit()
    if targets:
        radar_reader.token.get()  # without a token no scene can be read: stop here, once
    wanted: dict[str, tuple[RadarScene, dict[UUID, Target]]] = {}
    for group in nearby(targets):
        scenes = radar_reader.find_radar_scenes(search_area(group), group[0].start, group[0].end)
        for target in group:
            for scene in best_per_pass(scenes, target.shape):
                if (scene.day, scene.relative_orbit) not in known[target.field_id]:
                    wanted.setdefault(scene.id, (scene, {}))[1][target.field_id] = target

    failed: dict[UUID, list[date]] = defaultdict(list)
    work = [(scene, list(fields.values())) for scene, fields in wanted.values()]
    work.sort(key=lambda item: item[0].acquired_at, reverse=True)
    with ThreadPoolExecutor(settings.image_readers) as pool:
        for (scene, fields), echoes in zip(work, pool.map(_read, work), strict=True):
            if echoes is None:
                counts["failed_scenes"] += 1
                for target in fields:
                    failed[target.field_id].append(scene.day)
                continue
            counts["scenes"] += 1
            for target, echo in zip(fields, echoes, strict=True):
                counts[_store(session, scene, target, echo)] += 1
            session.commit()  # keep finished scenes if a later one fails

    for target in targets:
        season = session.get(FieldSeason, target.season_id)
        if season is not None and unchanged(session, target):
            missed = failed[target.field_id]
            # Stop just before a scene that could not be read, so the next run tries it again.
            season.radar_checked_until = min(missed) - timedelta(days=1) if missed else target.end
        session.commit()
    if counts["failed_scenes"] and not counts["scenes"]:
        raise RuntimeError(f"No radar scene could be read ({counts['failed_scenes']} tried)")
    return counts


def _targets(session: Session, only_new: bool, today: date) -> list[Target]:
    """The current season of every field that is big enough. Past seasons are not needed: radar
    is only compared with the weeks before."""
    query = (
        select(FieldSeason)
        .options(joinedload(FieldSeason.field))
        .where(FieldSeason.ended_on.is_(None))
        .order_by(FieldSeason.id)
    )
    if only_new:
        query = query.where(FieldSeason.radar_checked_until.is_(None))
    targets = []
    for season in session.scalars(query):
        if too_small(season.field.area_ha):
            continue
        start = max(radar_start(season, today), today - timedelta(days=MAX_WINDOW_DAYS))
        if season.radar_checked_until:
            start = max(start, season.radar_checked_until - timedelta(days=RECHECK_DAYS))
        if start > today:  # sown much later
            continue
        targets.append(
            Target(season.id, season.field_id, to_shape(season.field.boundary), start, today)
        )
    return targets


def _known_passes(session: Session, field_ids: set[UUID]) -> dict[UUID, set[tuple[date, int]]]:
    known: dict[UUID, set[tuple[date, int]]] = {field_id: set() for field_id in field_ids}
    query = select(
        RadarObservation.field_id, RadarObservation.day, RadarObservation.relative_orbit
    ).where(RadarObservation.field_id.in_(field_ids))
    for field_id, day, orbit in session.execute(query):
        known[field_id].add((day, orbit))
    return known


def _read(work: tuple[RadarScene, list[Target]]) -> list[Echo | None] | None:
    scene, targets = work
    try:
        return radar_reader.read_echoes(scene, [target.shape for target in targets])
    except SceneUnreadable as exc:
        logger.warning("scene not read", extra={"scene": scene.id, "reason": str(exc)})
        return None


def _store(session: Session, scene: RadarScene, target: Target, echo: Echo | None) -> str:
    """Returns "stored", "too_few_dots", or "outdated" when the field is no longer the same."""
    if echo is None:
        return "too_few_dots"
    if not unchanged(session, target):
        return "outdated"
    session.execute(
        insert(RadarObservation)
        .values(
            field_id=target.field_id,
            scene_id=scene.id,
            day=scene.day,
            orbit=scene.orbit,
            relative_orbit=scene.relative_orbit,
            vv_db=echo.vv,
            vh_db=echo.vh,
            dots=echo.dots,
        )
        .on_conflict_do_nothing()
    )
    return "stored"
