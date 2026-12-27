"""Pink bollworm on cotton: the heat curve and what farmers count in their fields."""

import logging
from datetime import date, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, select

from app.db.models import TrapCount
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.jobs.risk import today_in_pakistan
from app.pest.cotton import Start
from app.routes.outlook import CACHE, WEATHER_OLD, DistrictId, find_district, place_json
from app.services import cotton
from app.services.fields import get_own_field, lock_account
from app.services.rate_limit import SlidingWindowRateLimiter

logger = logging.getLogger("app.cotton")
router = APIRouter(prefix="/api/v1", tags=["cotton"])
MAX_COUNTS = 400  # for one season of one field
OLDEST_COUNT = timedelta(days=365)
daily_limit = SlidingWindowRateLimiter(limit=40, window_ms=24 * 60 * 60 * 1000)


@router.get("/cotton/heat")
def read_district_heat(
    db: Db,
    response: Response,
    district: DistrictId,
    sowing: date | None = None,
    start: Start | None = None,
):
    """The heat curve of one district for a chosen sowing date."""
    today = today_in_pakistan()
    first, last = date(today.year - 1, 1, 1), today + timedelta(days=365)
    if sowing is not None and not first <= sowing <= last:
        raise ApiError(422, "invalid_request", "Choose a sowing date from last year to next year.")
    place = find_district(db, district)
    response.headers.update(CACHE)
    return {
        "district": place_json(place),
        "sowingBounds": {"from": first.isoformat(), "to": last.isoformat()},
        "limits": cotton.limits_json(db),
        **cotton.district_heat(db, place, sowing, start, today, WEATHER_OLD),
    }


@router.get("/fields/{field_id}/generations")
def read_generations(field_id: UUID, user: CurrentUser, db: Db, start: Start | None = None):
    return cotton.field_heat(db, get_own_field(db, user, field_id), start, today_in_pakistan())


class CountInput(BaseModel):
    """Moths in traps, damaged flowers or bolls, or both. Each part is complete or missing."""

    model_config = ConfigDict(extra="forbid")

    date: date
    traps: Annotated[int, Field(ge=1, le=100)] | None = None
    moths: Annotated[int, Field(ge=0, le=9999)] | None = None
    nights: Annotated[int, Field(ge=1, le=31)] | None = None
    part: Literal["flowers", "bolls"] | None = None
    checked: Annotated[int, Field(ge=1, le=9999)] | None = None
    damaged: Annotated[int, Field(ge=0, le=9999)] | None = None

    @model_validator(mode="after")
    def complete(self) -> "CountInput":
        missing = [
            [value is None for value in values]
            for values in (
                (self.traps, self.moths, self.nights),
                (self.part, self.checked, self.damaged),
            )
        ]
        if any(any(part) and not all(part) for part in missing) or all(map(all, missing)):
            raise ValueError("Fill in the whole trap count or the whole check of the plants.")
        if self.checked is not None and self.damaged is not None and self.damaged > self.checked:
            raise ValueError("There cannot be more damaged than checked.")
        return self


@router.get("/fields/{field_id}/trap-counts")
def list_counts(field_id: UUID, user: CurrentUser, db: Db):
    """The counts of the present season, newest first."""
    field = get_own_field(db, user, field_id)
    return {
        "reason": None if field.season.crop == "cotton" else "crop_not_covered",
        "limits": cotton.limits_json(db),
        "risk": cotton.risk_json(db, field, today_in_pakistan()),
        "counts": [cotton.count_json(count) for count in cotton.season_counts(db, field.season)],
    }


@router.post("/fields/{field_id}/trap-counts", status_code=201)
def add_count(field_id: UUID, payload: CountInput, user: CurrentUser, db: Db):
    field, today = get_own_field(db, user, field_id), today_in_pakistan()
    season = field.season
    if season.crop != "cotton":
        raise ApiError(409, "not_cotton", "Trap counts are for cotton fields only.")
    if not today - OLDEST_COUNT <= payload.date <= today or (
        season.sowing_date is not None and payload.date < season.sowing_date
    ):
        raise ApiError(
            422, "count_date", "Choose a day from the sowing date up to today, within a year."
        )
    lock_account(db, user)
    saved = db.scalar(select(func.count()).where(TrapCount.season_id == season.id)) or 0
    if saved >= MAX_COUNTS:
        raise ApiError(409, "too_many_counts", f"You can save up to {MAX_COUNTS} counts.")
    wait = daily_limit.consume(str(user.id))
    if wait is not None:
        raise ApiError(
            429,
            "rate_limited",
            "You have saved many counts today. Try tomorrow.",
            headers={"Retry-After": str(wait)},
        )
    count = TrapCount(
        field_id=field.id,
        season_id=season.id,
        counted_on=payload.date,
        **payload.model_dump(exclude={"date"}),
    )
    db.add(count)
    db.commit()
    db.refresh(count)
    try:
        cotton.send_alerts(db, field, today)
        db.commit()
    except Exception:  # the count is saved, and the morning run looks at it again
        db.rollback()
        logger.exception("cotton alert failed")
    return {
        "count": cotton.count_json(count),
        "limits": cotton.limits_json(db),
        "risk": cotton.risk_json(db, field, today),
    }


@router.delete("/fields/{field_id}/trap-counts/{count_id}", status_code=204)
def delete_count(field_id: UUID, count_id: int, user: CurrentUser, db: Db):
    """Also from an earlier season, and after the crop was corrected."""
    get_own_field(db, user, field_id)
    count = db.scalar(
        select(TrapCount).where(TrapCount.id == count_id, TrapCount.field_id == field_id)
    )
    if count is None:
        raise ApiError(404, "not_found", "This count was not found.")
    db.delete(count)
    db.commit()
