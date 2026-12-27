from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from app.db.models import SurveyRequest
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.services import surveys
from app.services.fields import get_own_field, lock_account
from app.services.rate_limit import SlidingWindowRateLimiter

router = APIRouter(prefix="/api/v1", tags=["surveys"])
SHOWN = 100
# Kept in memory, because a cancelled request leaves no row to count.
daily_limit = SlidingWindowRateLimiter(limit=10, window_ms=24 * 60 * 60 * 1000)


class SurveyInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["space", "visit"]
    worry: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""
    # The surveyor may see the place and the phone number until the visit is done.
    contactConsent: bool = False


@router.post("/fields/{field_id}/surveys", status_code=201)
def ask_for_survey(field_id: UUID, payload: SurveyInput, user: CurrentUser, db: Db):
    field = get_own_field(db, user, field_id)
    if payload.kind == "visit":
        surveys.refuse_visit_without_partner(field)
        if not payload.contactConsent:
            raise ApiError(
                422, "consent_required", "Please allow the surveyor to see the place first."
            )
    lock_account(db, user)
    waiting = db.scalar(
        select(SurveyRequest.id).where(
            SurveyRequest.field_id == field_id,
            SurveyRequest.kind == payload.kind,
            SurveyRequest.status.in_(surveys.OPEN),
        )
    )
    if waiting:
        raise ApiError(409, "survey_open", "A survey of this field is already on its way.")
    wait = daily_limit.consume(str(user.id))
    if wait is not None:
        raise ApiError(
            429,
            "rate_limited",
            "You have asked for many surveys today. Try tomorrow.",
            headers={"Retry-After": str(wait)},
        )
    survey = SurveyRequest(
        user_id=user.id,
        field_id=field.id,
        kind=payload.kind,
        worry=payload.worry or None,
        contact_allowed=payload.kind == "visit" and payload.contactConsent,
    )
    db.add(survey)
    db.commit()
    db.refresh(survey)
    return surveys.survey_json(survey)


@router.get("/surveys")
def list_surveys(user: CurrentUser, db: Db):
    rows = db.scalars(
        select(SurveyRequest)
        .where(SurveyRequest.user_id == user.id)
        .options(joinedload(SurveyRequest.field))
        .order_by(SurveyRequest.created_at.desc())
        .limit(SHOWN)
    )
    return {"surveys": [surveys.survey_json(row) for row in rows]}


@router.get("/surveys/{survey_id}")
def read_survey(survey_id: UUID, user: CurrentUser, db: Db):
    return surveys.report_json(surveys.get_own_survey(db, user, survey_id))


@router.get("/surveys/{survey_id}/pictures/{kind}", response_class=Response)
def read_picture(survey_id: UUID, kind: Literal["rgb", "ndvi"], user: CurrentUser, db: Db):
    survey = surveys.get_own_survey(db, user, survey_id)
    return Response(
        surveys.read_picture(db, survey, kind),
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=86400"},
    )


@router.delete("/surveys/{survey_id}", status_code=204)
def cancel_survey(survey_id: UUID, user: CurrentUser, db: Db):
    """Cancelling removes the request and the farmer's words."""
    survey = surveys.get_own_survey(db, user, survey_id, lock=True)
    if survey.status not in surveys.OPEN:
        raise ApiError(409, "survey_finished", "This survey is finished and cannot be cancelled.")
    db.delete(survey)
    db.commit()
