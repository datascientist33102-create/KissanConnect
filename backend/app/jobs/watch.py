"""Read every new satellite image of the farmland squares in all districts, for everybody.

`watch_districts` reads the newest images. `load_past_years` reads a few clear images of the same
weeks in earlier years, a small part at each run. Both stop after a while and go on next time, so
that alerts never wait for them.
"""

import time
from collections import defaultdict
from collections.abc import Iterable, Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from itertools import batched
from typing import Any

from geoalchemy2.shape import to_shape
from rasterio.errors import RasterioError
from shapely.geometry.base import BaseGeometry
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.models import AreaObservation, SatelliteScene, WatchArea
from app.jobs.satellite import LOCK, logger, run_alone
from app.satellite.catalog import Scene, best_per_day, find_scenes
from app.satellite.chips import draw_chip
from app.satellite.reader import FieldPixels, read_fields
from app.satellite.watch import PAST_WINDOW_DAYS, PAST_YEARS, same_day
from app.services.files import save_area_picture
from app.settings import settings

FIRST_DAYS = 30
PERIOD_DAYS = 5
RECHECK_DAYS = 5  # some images are published late
# On a small host all jobs take turns, and alerts must not wait long.
MAX_SECONDS = 5 * 60 if settings.small_host else 15 * 60
PAST_STEP_DAYS = 10  # how far ahead the earlier years are read
PAST_IMAGES = 2  # clear ones for each year
INDICES = ("ndvi", "ndmi")
COARSE = 8  # 80 m pixels, about 150 in each square
WATCH_LOCK, PAST_LOCK = LOCK + 10, LOCK + 11


@dataclass(frozen=True)
class Square:
    id: int
    shape: BaseGeometry
    start: date
    picture: bool


def watch_districts(session: Session) -> dict[str, Any]:
    return run_alone(session, WATCH_LOCK, lambda: _newest(session))


def load_past_years(session: Session) -> dict[str, Any]:
    return run_alone(session, PAST_LOCK, lambda: _past(session))


def _newest(session: Session) -> dict[str, Any]:
    today = datetime.now(UTC).date()
    areas = session.scalars(select(WatchArea).order_by(WatchArea.id)).all()
    pictures = {area.id: area.picture_day for area in areas}
    squares = []
    for area in areas:
        start = today - timedelta(days=FIRST_DAYS)
        if area.checked_until:
            start = max(start, area.checked_until - timedelta(days=RECHECK_DAYS))
        squares.append(Square(area.id, to_shape(area.boundary), start, area.part == 1))
    known = _known_days(session, today - timedelta(days=FIRST_DAYS))
    session.commit()

    deadline = time.monotonic() + MAX_SECONDS
    counts = {"squares": len(squares), "images": 0, "clear": 0, "cloudy": 0, "left": 0}
    unread: dict[int, date] = {}  # the first day that the next run has to look at again
    # The newest days first, for the whole country: people want to know about today.
    for start, end in _periods(min((square.start for square in squares), default=today), today):
        if time.monotonic() >= deadline:
            unread |= {square.id: max(square.start, start) for square in squares}
            continue
        work: dict[str, tuple[Scene, list[Square]]] = {}
        scenes = find_scenes(_bounds(squares), start, end)
        for square in squares:
            near = [scene for scene in scenes if scene.footprint.intersects(square.shape)]
            for scene in best_per_day(near, square.shape):
                if scene.day >= square.start and scene.day not in known[square.id]:
                    work.setdefault(scene.id, (scene, []))[1].append(square)
        newest_first = sorted(work.values(), key=lambda item: item[0].acquired_at, reverse=True)
        for scene, wanted, pixels in _read_all(newest_first, deadline, pictures):
            if pixels is None:
                counts["left"] += 1
                unread |= {
                    square.id: min(scene.day, unread.get(square.id, today)) for square in wanted
                }
                continue
            counts["images"] += 1
            for square, item in zip(wanted, pixels, strict=True):
                clear = _store(session, scene, square.id, item)
                counts["clear" if clear else "cloudy"] += 1
                shown = pictures[square.id]
                if (
                    clear
                    and square.picture
                    and item.visual is not None
                    and (shown is None or scene.day > shown)
                ):
                    picture = draw_chip(item, "rgb", scene.day, scene.cloud_pct)
                    save_area_picture(square.id, picture)
                    pictures[square.id] = scene.day
                    session.get_one(WatchArea, square.id).picture_day = scene.day
            session.commit()  # keep finished images if a later one fails
    for square in squares:
        # The next run starts RECHECK_DAYS before this day.
        first = unread.get(square.id)
        until = first + timedelta(days=RECHECK_DAYS) if first else today
        session.get_one(WatchArea, square.id).checked_until = min(until, today)
    session.commit()
    if counts["left"] and not counts["images"]:
        raise RuntimeError(f"No image could be read ({counts['left']} tried)")
    return counts


def _past(session: Session) -> dict[str, Any]:
    """The clearest images of the same weeks in earlier years."""
    deadline = time.monotonic() + MAX_SECONDS
    today = datetime.now(UTC).date()
    until = today + timedelta(days=PAST_STEP_DAYS)
    waiting = [
        Square(area.id, to_shape(area.boundary), area.past_until or today, False)
        for area in session.scalars(select(WatchArea).order_by(WatchArea.id))
        if area.past_until is None or area.past_until < today
    ]
    known = _known_days(session, same_day(today, PAST_YEARS) - timedelta(days=60))
    session.commit()
    counts = {"waiting": len(waiting), "done": 0, "images": 0, "clear": 0}
    for group in _nearby(waiting):
        if time.monotonic() >= deadline:
            break
        complete = True
        for back in range(1, PAST_YEARS + 1):
            middle = same_day(today + timedelta(days=PAST_STEP_DAYS // 2), back)
            window = timedelta(days=PAST_WINDOW_DAYS)
            scenes = find_scenes(_bounds(group), middle - window, middle + window)
            work: dict[str, tuple[Scene, list[Square]]] = {}
            for square in group:
                days = best_per_day(scenes, square.shape)
                for scene in sorted(days, key=lambda scene: scene.cloud_pct)[:PAST_IMAGES]:
                    if scene.day not in known[square.id]:
                        work.setdefault(scene.id, (scene, []))[1].append(square)
            for scene, wanted, pixels in _read_all(list(work.values()), deadline):
                if pixels is None:
                    complete = False
                    continue
                counts["images"] += 1
                for square, item in zip(wanted, pixels, strict=True):
                    counts["clear"] += _store(session, scene, square.id, item)
                session.commit()
        if complete:
            for square in group:
                session.get_one(WatchArea, square.id).past_until = until
            counts["done"] += len(group)
            session.commit()
    return counts


def _periods(first: date, last: date) -> Iterator[tuple[date, date]]:
    """Five days at a time, newest first. One search of the country then stays small."""
    while last >= first:
        start = max(first, last - timedelta(days=PERIOD_DAYS - 1))
        yield start, last
        last = start - timedelta(days=1)


def _nearby(squares: Iterable[Square]) -> list[list[Square]]:
    """One search of the catalogue serves all squares of about one image."""
    groups: dict[tuple[int, int], list[Square]] = defaultdict(list)
    for square in squares:
        groups[(int(square.shape.centroid.x), int(square.shape.centroid.y))].append(square)
    return list(groups.values())


def _bounds(group: list[Square]) -> tuple[float, float, float, float]:
    west, south, east, north = zip(*(square.shape.bounds for square in group), strict=True)
    return min(west), min(south), max(east), max(north)


def _known_days(session: Session, since: date) -> dict[int, set[date]]:
    known: dict[int, set[date]] = defaultdict(set)
    query = select(AreaObservation.area_id, AreaObservation.day)
    for area_id, day in session.execute(query.where(AreaObservation.day >= since)):
        known[area_id].add(day)
    return known


Work = tuple[Scene, list[Square]]


def _read_all(
    work: list[Work], deadline: float, pictures: dict[int, date | None] | None = None
) -> Iterator[tuple[Scene, list[Square], list[FieldPixels] | None]]:
    """Each image with its pixels, or with None if it failed or the time was over.

    `pictures` has the day of the present picture of each square. The colour layer is the
    largest, so it is read only for a newer picture.
    """
    shown = pictures or {}

    def read(item: Work) -> list[FieldPixels] | None:
        scene, squares = item
        if time.monotonic() >= deadline:
            return None
        try:
            return read_fields(
                scene,
                [square.shape for square in squares],
                pictures=[
                    square.picture and (shown.get(square.id) or date.min) < scene.day
                    for square in squares
                ],
                coarse=COARSE,
                indices=INDICES,
            )
        except (RasterioError, OSError, ValueError) as exc:
            reason = type(exc).__name__
            logger.warning("scene not read", extra={"scene": scene.id, "reason": reason})
            return None

    with ThreadPoolExecutor(settings.image_readers) as pool:
        # A few at a time: finished pixels must not pile up in memory.
        for part in batched(work, settings.image_readers, strict=False):
            for (scene, squares), pixels in zip(part, pool.map(read, part), strict=True):
                yield scene, squares, pixels


def _store(session: Session, scene: Scene, area_id: int, pixels: FieldPixels) -> bool:
    """True if the square was in clear view."""
    stats = pixels.statistics() or {}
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
    session.execute(
        insert(AreaObservation)
        .values(
            area_id=area_id,
            scene_id=scene.id,
            day=scene.day,
            valid_fraction=round(pixels.valid_fraction, 3),
            **{name: stats[name]["mean"] if stats else None for name in INDICES},
        )
        .on_conflict_do_nothing()
    )
    return bool(stats)
