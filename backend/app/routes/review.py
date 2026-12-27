"""People check official and farmer reports here before the risk engine may use them."""

from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.db.models import (
    Alert,
    AlertFeedback,
    AuditLog,
    District,
    FarmerReport,
    OfficialReport,
    User,
)
from app.db.models import Field as FieldRow
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.pest.rules import load_rules
from app.routes.pest import pest_json


def reviewer(user: CurrentUser) -> User:
    if user.role not in ("reviewer", "admin"):
        # The same answer as for a page that does not exist.
        raise ApiError(404, "not_found", "Not found.")
    return user


Reviewer = Annotated[User, Depends(reviewer)]
router = APIRouter(prefix="/api/v1/admin", tags=["review"])


def _official_json(report: OfficialReport) -> dict:
    return {
        "id": report.id,
        "sourceUrl": report.source_url,
        "crop": report.crop,
        "weekStart": report.week_start.isoformat(),
        "weekEnd": report.week_end.isoformat(),
        "problems": report.problems,
        "rows": [
            {
                "id": row.id,
                "districtName": row.district_name,
                "districtId": row.district_id,
                "values": row.values,
            }
            for row in report.rows
        ],
    }


def _farmer_json(report: FarmerReport, district: str) -> dict:
    """A reviewer needs the district, not the person or the exact place."""
    return {
        "id": str(report.id),
        "crop": report.crop,
        "symptoms": report.symptoms,
        "hasPhoto": report.has_photo,
        "createdAt": report.created_at.isoformat(),
        "districtId": district,
    }


@router.get("/review")
def read_queue(_: Reviewer, db: Db):
    official = db.scalars(
        select(OfficialReport)
        .where(OfficialReport.status == "pending")
        .options(selectinload(OfficialReport.rows))
        .order_by(OfficialReport.week_end)
        .limit(20)
    )

    farmers = db.execute(
        select(FarmerReport, FieldRow.district_id)
        .join(FieldRow, FieldRow.id == FarmerReport.field_id)
        .where(FarmerReport.status == "pending")
        .order_by(FarmerReport.created_at)
        .limit(50)
    )
    answers = db.execute(
        select(
            Alert.category, Alert.subject, Alert.rule_version, AlertFeedback.answer, func.count()
        )
        .join(AlertFeedback)
        .group_by(Alert.category, Alert.subject, Alert.rule_version, AlertFeedback.answer)
        .order_by(Alert.category, Alert.subject, Alert.rule_version, AlertFeedback.answer)
    )
    return {
        "feedback": [
            {"category": c, "subject": s, "ruleVersion": v, "answer": a, "count": n}
            for c, s, v, a, n in answers
        ],
        "official": [_official_json(report) for report in official],
        "farmers": [_farmer_json(report, district) for report, district in farmers],
        "pests": [pest_json(pest) for pest in load_rules().pests],
    }


class OfficialDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approved", "rejected"]
    # Row number to district, for names that the parser did not recognise.
    districts: Annotated[dict[int, str], Field(max_length=60)] = {}


@router.post("/official-reports/{report_id}/review", status_code=204)
def review_official(report_id: int, choice: OfficialDecision, user: Reviewer, db: Db):
    report = db.scalar(
        select(OfficialReport)
        .where(OfficialReport.id == report_id, OfficialReport.status == "pending")
        .options(selectinload(OfficialReport.rows))
        .with_for_update()
    )
    if report is None:
        raise ApiError(404, "not_found", "This report is not waiting for review.")
    known = set(db.scalars(select(District.id)))
    rows = {row.id: row for row in report.rows}
    for row_id, district in choice.districts.items():
        if row_id not in rows or district not in known:
            raise ApiError(422, "invalid_request", "Choose a district from the list.")
        rows[row_id].district_id = district
    _decide(db, user, report, choice.decision)


class FarmerDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approved", "rejected"]
    pest: str | None = None


@router.post("/farmer-reports/{report_id}/review", status_code=204)
def review_farmer(report_id: UUID, choice: FarmerDecision, user: Reviewer, db: Db):
    report = db.scalar(
        select(FarmerReport)
        .where(FarmerReport.id == report_id, FarmerReport.status == "pending")
        .with_for_update()
    )
    if report is None:
        raise ApiError(404, "not_found", "This report is not waiting for review.")
    pest = load_rules().pest(choice.pest) if choice.pest else None
    if choice.decision == "approved":
        if pest is None or pest.crop != report.crop:
            raise ApiError(422, "invalid_request", "Choose the pest that the photo shows.")
        report.confirmed_pest = pest.id
    _decide(db, user, report, choice.decision)


def _decide(db: Db, user: User, report: OfficialReport | FarmerReport, decision: str) -> None:
    report.status = decision
    report.reviewed_by = user.id
    report.reviewed_at = datetime.now(UTC)
    kind = "official" if isinstance(report, OfficialReport) else "farmer"
    detail = {"kind": kind, "report": str(report.id)}
    db.add(AuditLog(actor_id=user.id, action=f"report.{decision}", detail=detail))
    db.commit()
