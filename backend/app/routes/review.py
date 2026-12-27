"""People check official and farmer reports here before the risk engine may use them.

An expert sees the words, photo, crop, crop age and district of a report. Never the name, phone,
account, field or exact place of the farmer.
"""

import re
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import Date, Integer, Select, case, cast, func, or_, select, type_coerce
from sqlalchemy.orm import selectinload

from app.ai.guardrails import find_violations
from app.db.models import (
    Alert,
    AlertFeedback,
    District,
    FarmerReport,
    FieldSeason,
    OfficialReport,
    OfficialReportRow,
    User,
)
from app.db.models import Field as FieldRow
from app.db.session import Db
from app.dependencies import Reviewer
from app.errors import ApiError
from app.pest.rules import load_rules
from app.routes.pest import pest_json
from app.services.admin import NO_OUTLINE, WEEK, names
from app.services.audit import record
from app.services.rules_review import state as rules_state

PAGE_SIZE = 25
WEEKLY_REPORTS = 20
STATUS = {
    "pending": "waiting",
    "approved": "confirmed",
    "rejected": "not_confirmed",
    "needs_photo": "photo_requested",
}
# Farmers sometimes write their number or address into the text.
CONTACT = re.compile(r"\+?\d(?:[\s().-]?\d){8,}|[^\s@]+@[^\s@]+\.[^\s@]+")

router = APIRouter(prefix="/api/v1", tags=["review"])
# The first review page uses these. Remove them together with that page.
old_router = APIRouter(prefix="/api/v1/admin", tags=["review"], deprecated=True)


# --- Overview --------------------------------------------------------------------------


@router.get("/review")
def read_overview(_: Reviewer, db: Db):
    amount = func.count().label("amount")
    districts = db.execute(
        select(District, amount)
        .join(FieldRow, FieldRow.district_id == District.id)
        .join(FarmerReport, FarmerReport.field_id == FieldRow.id)
        .where(FarmerReport.created_at > datetime.now(UTC) - WEEK)
        .group_by(District.id)
        .order_by(amount.desc(), District.name_en)
        .options(NO_OUTLINE)
    )

    def pending(model: type[FarmerReport] | type[OfficialReportRow]) -> int:
        return db.scalar(select(func.count()).where(model.status == "pending")) or 0

    return {
        "waiting": {
            "farmerReports": pending(FarmerReport),
            "weeklyRows": pending(OfficialReportRow),
            "ruleValues": rules_state(db)["waiting"],
        },
        "reportsByDistrict": [
            {"districtId": district.id, "name": names(district), "reports": count}
            for district, count in districts
        ],
    }


# --- Farmer reports --------------------------------------------------------------------


def _with_context() -> Select[tuple[FarmerReport, District, int]]:
    """Reports with their district and the crop's age that day, or None if it is not known."""
    day = cast(func.timezone("Asia/Karachi", FarmerReport.created_at), Date)
    sown = (
        select(func.max(FieldSeason.sowing_date))
        .where(
            FieldSeason.field_id == FarmerReport.field_id,
            FieldSeason.crop == FarmerReport.crop,
            FieldSeason.sowing_date <= day,
            or_(FieldSeason.ended_on.is_(None), FieldSeason.ended_on >= day),
        )
        .correlate(FarmerReport)
        .scalar_subquery()
    )
    return (
        select(FarmerReport, District, type_coerce(day - sown, Integer).label("crop_day"))
        .join(FieldRow, FieldRow.id == FarmerReport.field_id)
        .join(District, District.id == FieldRow.district_id)
        .options(NO_OUTLINE)
    )


def _farmer_json(report: FarmerReport, district: District, crop_day: int | None) -> dict[str, Any]:
    return {
        "id": str(report.id),
        "status": STATUS[report.status],
        "crop": report.crop,
        "cropDay": crop_day,
        "symptoms": CONTACT.sub("•••", report.symptoms),
        "hasPhoto": report.has_photo,
        "createdAt": report.created_at.isoformat(),
        "district": {"id": district.id, "name": names(district)},
        "confirmedPest": report.confirmed_pest,
        "note": report.review_note,
        "reviewedAt": report.reviewed_at.isoformat() if report.reviewed_at else None,
    }


@router.get("/farmer-reports")
def list_farmer_reports(
    _: Reviewer,
    db: Db,
    status: Literal["all", "waiting"] = "all",
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
):
    """Waiting reports first, the oldest on top; then decided ones, the newest on top."""
    waiting = FarmerReport.status == "pending"
    query = _with_context()
    count = select(func.count()).select_from(FarmerReport)
    if status == "waiting":
        query, count = query.where(waiting), count.where(waiting)
    rows = db.execute(
        query.order_by(
            waiting.desc(),
            case((waiting, FarmerReport.created_at)),
            FarmerReport.reviewed_at.desc(),
            FarmerReport.id,
        )
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE)
    )
    return {
        "reports": [_farmer_json(*row) for row in rows],
        "pests": [pest_json(pest) for pest in load_rules().pests],
        "page": page,
        "pageSize": PAGE_SIZE,
        "total": db.scalar(count) or 0,
    }


class FarmerDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["confirmed", "not_confirmed", "better_photo"]
    pest: str | None = Field(default=None, max_length=40)
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""


@router.post("/farmer-reports/{report_id}/review")
def review_farmer_report(report_id: UUID, choice: FarmerDecision, user: Reviewer, db: Db):
    status = {
        "confirmed": "approved",
        "not_confirmed": "rejected",
        "better_photo": "needs_photo",
    }[choice.decision]
    _decide_farmer(db, user, report_id, status, choice.pest, choice.note)
    row = db.execute(_with_context().where(FarmerReport.id == report_id)).one_or_none()
    if row is None:  # the farmer deleted it in this moment
        raise ApiError(404, "not_found", "This report was not found.")
    return _farmer_json(*row)


def _decide_farmer(
    db: Db, user: User, report_id: UUID, status: str, pest_id: str | None, note: str = ""
) -> None:
    report = db.scalar(
        select(FarmerReport)
        .where(FarmerReport.id == report_id, FarmerReport.status.in_(("pending", "needs_photo")))
        .with_for_update()
    )
    if report is None:
        raise ApiError(404, "not_found", "This report is not waiting for review.")
    if status == "approved":
        pest = load_rules().pest(pest_id) if pest_id else None
        if pest is None or pest.crop != report.crop:
            raise ApiError(422, "invalid_request", "Choose the pest that the photo shows.")
        report.confirmed_pest = pest.id
    if find_violations(note):
        raise ApiError(
            422, "unsafe_note", "The note must not name a pesticide or give an amount of one."
        )
    report.status = status
    report.review_note = note or None
    report.reviewed_by = user.id
    report.reviewed_at = datetime.now(UTC)
    record(
        db,
        user,
        "report.photo_requested" if status == "needs_photo" else f"report.{status}",
        kind="farmer",
        report=str(report.id),
        crop=report.crop,
        pest=report.confirmed_pest,
        district=db.scalar(select(FieldRow.district_id).where(FieldRow.id == report.field_id)),
    )
    db.commit()


# --- Weekly figures --------------------------------------------------------------------


def _row_json(row: OfficialReportRow) -> dict[str, Any]:
    return {
        "id": row.id,
        "districtName": row.district_name,
        "districtId": row.district_id,
        "values": row.values,
        "status": row.status,
    }


def _official_json(report: OfficialReport) -> dict[str, Any]:
    return {
        "id": report.id,
        "sourceUrl": report.source_url,
        "crop": report.crop,
        "weekStart": report.week_start.isoformat(),
        "weekEnd": report.week_end.isoformat(),
        "problems": report.problems,
        "rows": [_row_json(row) for row in report.rows],
    }


@router.get("/weekly-figures")
def list_weekly_figures(_: Reviewer, db: Db):
    """Reports with undecided rows first, then the newest."""
    reports = db.scalars(
        select(OfficialReport)
        .options(selectinload(OfficialReport.rows))
        .order_by((OfficialReport.status == "pending").desc(), OfficialReport.week_end.desc())
        .limit(WEEKLY_REPORTS)
    )
    return {"reports": [_official_json(report) for report in reports]}


class RowDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approved", "rejected"]
    # For a name that the reader did not recognise.
    districtId: str | None = Field(default=None, max_length=40)


@router.post("/weekly-figures/{row_id}/review")
def review_weekly_row(row_id: int, choice: RowDecision, user: Reviewer, db: Db):
    # The report is locked, so that two experts deciding its last rows also finish the report.
    report_id = db.scalar(select(OfficialReportRow.report_id).where(OfficialReportRow.id == row_id))
    report = _lock_report(db, report_id)
    row = next((row for row in report.rows if row.id == row_id and row.status == "pending"), None)
    if row is None:
        raise ApiError(404, "not_found", "This row is not waiting for review.")
    if choice.districtId is not None:
        _set_districts(db, {row: choice.districtId})
    if choice.decision == "approved" and row.district_id is None:
        raise ApiError(422, "district_needed", "Choose the district of this row first.")
    _decide_rows(user, report, [row], choice.decision)
    record(
        db,
        user,
        f"figures.{choice.decision}",
        row=row.id,
        crop=report.crop,
        district=row.district_id,
    )
    db.commit()
    return _row_json(row)


def _lock_report(db: Db, report_id: int | None) -> OfficialReport:
    report = db.scalar(
        select(OfficialReport)
        .where(OfficialReport.id == report_id, OfficialReport.status == "pending")
        .options(selectinload(OfficialReport.rows))
        .with_for_update()
    )
    if report is None:
        raise ApiError(404, "not_found", "This report is not waiting for review.")
    return report


def _set_districts(db: Db, choices: dict[OfficialReportRow, str]) -> None:
    known = set(db.scalars(select(District.id)))
    for row, district in choices.items():
        if district not in known:
            raise ApiError(422, "invalid_request", "Choose a district from the list.")
        row.district_id = district


def _decide_rows(
    user: User, report: OfficialReport, rows: Iterable[OfficialReportRow], decision: str
) -> None:
    now = datetime.now(UTC)
    for row in rows:
        row.status, row.reviewed_by, row.reviewed_at = decision, user.id, now
    states = {row.status for row in report.rows}
    if "pending" not in states:
        report.status = "approved" if "approved" in states else "rejected"
        report.reviewed_by, report.reviewed_at = user.id, now


# --- For the first review page ---------------------------------------------------------


@old_router.get("/review")
def read_queue(_: Reviewer, db: Db):
    official = db.scalars(
        select(OfficialReport)
        .where(OfficialReport.status == "pending")
        .options(selectinload(OfficialReport.rows))
        .order_by(OfficialReport.week_end)
        .limit(20)
    )
    farmers = db.execute(
        _with_context()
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
        "official": [
            {
                **_official_json(report),
                "rows": [_row_json(row) for row in report.rows if row.status == "pending"],
            }
            for report in official
        ],
        "farmers": [
            {
                "id": str(report.id),
                "crop": report.crop,
                "symptoms": CONTACT.sub("•••", report.symptoms),
                "hasPhoto": report.has_photo,
                "createdAt": report.created_at.isoformat(),
                "districtId": district.id,
            }
            for report, district, _ in farmers
        ],
        "pests": [pest_json(pest) for pest in load_rules().pests],
    }


class OldOfficialDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approved", "rejected"]
    # Row number to district, for names that the parser did not recognise.
    districts: Annotated[dict[int, str], Field(max_length=60)] = {}


@old_router.post("/official-reports/{report_id}/review", status_code=204)
def review_whole_report(report_id: int, choice: OldOfficialDecision, user: Reviewer, db: Db):
    """Decides every row that is still waiting."""
    report = _lock_report(db, report_id)
    waiting = {row.id: row for row in report.rows if row.status == "pending"}
    if not choice.districts.keys() <= waiting.keys():
        raise ApiError(422, "invalid_request", "Choose a district from the list.")
    _set_districts(db, {waiting[row_id]: name for row_id, name in choice.districts.items()})
    _decide_rows(user, report, waiting.values(), choice.decision)
    record(db, user, f"report.{choice.decision}", kind="official", report=str(report.id))
    db.commit()


class OldFarmerDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approved", "rejected"]
    pest: str | None = None


@old_router.post("/farmer-reports/{report_id}/review", status_code=204)
def review_farmer(report_id: UUID, choice: OldFarmerDecision, user: Reviewer, db: Db):
    _decide_farmer(db, user, report_id, choice.decision, choice.pest)
