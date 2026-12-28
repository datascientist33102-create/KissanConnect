"""The live district watch: what the newest satellite images show, for everybody."""

from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Response
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session, defer

from app.db.models import AreaObservation, District, JobRun, WatchArea
from app.db.session import Db
from app.errors import ApiError
from app.routes.outlook import find_district, place_json
from app.satellite import CREDIT
from app.satellite.watch import PAST_YEARS, Condition, Pass, condition
from app.services.files import area_picture_path, stored

router = APIRouter(prefix="/api/v1/satellite", tags=["satellite"])
CACHE = {"Cache-Control": "public, max-age=600"}
PASSES_SHOWN_DAYS = 30
SOURCES = {
    "credit": CREDIT,
    "landSource": {"name": "ESA WorldCover 2021", "url": "https://esa-worldcover.org/en"},
}
# Every pass that `condition` can use: the newest days and the same weeks of earlier years.
KEPT_DAYS = 366 * PAST_YEARS + 60


def _passes(db: Session, today: date, district_id: str | None = None) -> dict[str, dict]:
    """The passes over each square, by district."""
    query = (
        select(
            WatchArea.district_id,
            WatchArea.id,
            AreaObservation.day,
            AreaObservation.ndvi,
            AreaObservation.ndmi,
        )
        .join(AreaObservation, AreaObservation.area_id == WatchArea.id)
        .where(AreaObservation.day >= today - timedelta(days=KEPT_DAYS))
        .order_by(AreaObservation.day)
    )
    if district_id:
        query = query.where(WatchArea.district_id == district_id)
    found: dict[str, dict[int, list[Pass]]] = defaultdict(lambda: defaultdict(list))
    for district, area, day, ndvi, ndmi in db.execute(query):
        found[district][area].append(Pass(day, ndvi, ndmi))
    return found


def _condition_json(now: Condition | None) -> dict[str, Any] | None:
    if now is None:
        return None
    usual = None
    if now.compared:
        usual = {"low": now.usual_low, "high": now.usual_high, "years": now.years}
    return {
        "day": now.day.isoformat(),
        "squares": now.squares,
        "greenness": now.greenness,
        "water": now.water,
        "usual": usual,
        "compared": now.compared,
    }


def _checked_at(db: Session) -> str | None:
    last = db.scalar(
        select(func.max(JobRun.finished_at)).where(
            JobRun.job == "watch_districts", JobRun.status == "succeeded"
        )
    )
    return last.isoformat() if last else None


@router.get("/districts")
def read_all(db: Db, response: Response):
    """The newest clear look at each district."""
    today = datetime.now(UTC).date()
    passes = _passes(db, today)
    watched = set(db.scalars(select(WatchArea.district_id).distinct()))
    rows = db.scalars(select(District).options(defer(District.boundary)).order_by(District.name_en))
    places = []
    for row in rows:
        now = condition(passes.get(row.id, {}), today)
        places.append(
            {
                **place_json(row),
                "watched": row.id in watched,
                "now": _condition_json(now),
            }
        )
    response.headers.update(CACHE)
    days = [place["now"]["day"] for place in places if place["now"]]
    return {
        **SOURCES,
        "checkedAt": _checked_at(db),
        "newestDay": max(days, default=None),
        "seen": len(days),
        "watched": len(watched),
        "places": places,
    }


@router.get("/districts/{district_id}")
def read_one(district_id: str, db: Db, response: Response):
    place = find_district(db, district_id)
    today = datetime.now(UTC).date()
    areas = db.scalars(
        select(WatchArea)
        .options(defer(WatchArea.boundary))
        .filter_by(district_id=place.id)
        .order_by(WatchArea.part)
    ).all()
    passes = _passes(db, today, place.id).get(place.id, {})
    now = condition(passes, today)
    by_day: dict[date, list[Pass]] = defaultdict(list)
    for square in passes.values():
        for item in square:
            if (today - item.day).days <= PASSES_SHOWN_DAYS:
                by_day[item.day].append(item)
    if not areas:
        state = "no_farmland"
    elif not by_day:
        state = "waiting"
    else:
        state = "seen" if now else "cloudy"
    shown = next((area for area in areas if area.picture_day), None)
    response.headers.update(CACHE)
    return {
        "district": place_json(place),
        **SOURCES,
        "checkedAt": _checked_at(db),
        "state": state,
        "squares": len(areas),
        "now": _condition_json(now),
        "passes": [
            {
                "day": day.isoformat(),
                "clear": sum(item.greenness is not None for item in items),
                "squares": len(items),
            }
            for day, items in sorted(by_day.items(), reverse=True)
        ],
        "picture": {
            "url": f"/api/v1/satellite/districts/{place.id}/picture?day={shown.picture_day}",
            "day": shown.picture_day.isoformat(),
        }
        if shown and shown.picture_day
        else None,
    }


@router.get("/districts/{district_id}/picture", response_class=FileResponse)
def read_picture(district_id: str, db: Db):
    area = db.scalar(
        select(WatchArea)
        .options(defer(WatchArea.boundary))
        .where(WatchArea.district_id == district_id, WatchArea.picture_day.is_not(None))
        .order_by(WatchArea.part)
    )
    path = stored(area_picture_path(area.id)) if area else None
    if path is None or not path.is_file():
        raise ApiError(404, "not_found", "There is no picture of this district yet.")
    return FileResponse(path, media_type="image/png", headers=CACHE)
