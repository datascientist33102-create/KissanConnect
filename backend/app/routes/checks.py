""" "Found" or "not found": what a farmer saw in the own field."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, StringConstraints
from pydantic import Field as Limits
from sqlalchemy import select

from app.db.models import Alert, FieldCheck
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.jobs.risk import today_in_pakistan
from app.services.checks import PEST_CATEGORIES, check_json, pests_of, remove_check, save_check
from app.services.fields import get_own_field, lock_account
from app.services.rate_limit import SlidingWindowRateLimiter

router = APIRouter(prefix="/api/v1/fields", tags=["checks"])
SHOWN = 400
daily_limit = SlidingWindowRateLimiter(limit=60, window_ms=24 * 60 * 60 * 1000)


class CheckInput(BaseModel):
    """The day is always today, so nobody has to remember and nothing lies in the future."""

    model_config = ConfigDict(extra="forbid")

    pest: Annotated[str, Limits(max_length=40)]
    found: Annotated[bool, Limits(strict=True)]
    alertId: UUID | None = None
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] | None = None


@router.get("/{field_id}/checks")
def list_checks(field_id: UUID, user: CurrentUser, db: Db):
    """The farmer's own answers for this field, newest first."""
    field = get_own_field(db, user, field_id)
    rows = db.scalars(
        select(FieldCheck)
        .where(FieldCheck.field_id == field.id)
        .order_by(FieldCheck.checked_on.desc(), FieldCheck.id.desc())
        .limit(SHOWN)
    )
    return {"checks": [check_json(row) for row in rows]}


@router.post("/{field_id}/checks", status_code=201)
def add_check(field_id: UUID, payload: CheckInput, user: CurrentUser, db: Db):
    field = get_own_field(db, user, field_id)
    if payload.pest not in pests_of(field.season.crop):
        raise ApiError(422, "invalid_request", "Choose a pest of the crop in this field.")
    alert = None
    if payload.alertId:
        alert = db.scalar(
            select(Alert).where(
                Alert.id == payload.alertId,
                Alert.user_id == user.id,
                Alert.field_id == field.id,
                Alert.subject == payload.pest,
                Alert.category.in_(PEST_CATEGORIES),
            )
        )
        if alert is None:
            raise ApiError(404, "not_found", "This alert was not found.")
    wait = daily_limit.consume(str(user.id))
    if wait is not None:
        raise ApiError(
            429,
            "rate_limited",
            "You have saved many answers today. Try tomorrow.",
            headers={"Retry-After": str(wait)},
        )
    lock_account(db, user)
    check = save_check(
        db, field, payload.pest, payload.found, payload.note or None, alert, today_in_pakistan()
    )
    db.commit()
    return check_json(check)


@router.delete("/{field_id}/checks/{check_id}", status_code=204)
def delete_check(field_id: UUID, check_id: int, user: CurrentUser, db: Db):
    get_own_field(db, user, field_id)
    check = db.scalar(
        select(FieldCheck).where(FieldCheck.id == check_id, FieldCheck.field_id == field_id)
    )
    if check is None:
        raise ApiError(404, "not_found", "This answer was not found.")
    remove_check(db, check)
    db.commit()
