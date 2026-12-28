"""Surveys of a field: who may ask, and the report made from stored satellite and risk data.

A report is codes and numbers. The website words them in the reader's language.
"""

from datetime import date, datetime, timedelta
from typing import Any, cast
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.db.models import (
    EvidenceAsset,
    Field,
    FieldObservation,
    SurveyRequest,
    SurveyResult,
    User,
)
from app.errors import ApiError
from app.pest.engine import LEVELS
from app.pest.outlook import field_outlook
from app.satellite import CREDIT
from app.satellite.health import MAX_AGE_DAYS, MIN_SPREAD, Health
from app.satellite.weak_areas import Grid, find_weak_areas
from app.services.field_health import field_health
from app.services.fields import ACRES_PER_HECTARE, days_since_sowing
from app.services.files import field_folder, stored

OPEN = ("received", "planned")
PICTURES = ("rgb", "ndvi")
# Winter fog can hide a field for weeks. After this long a new request is better than waiting.
WAIT_FOR_IMAGE = timedelta(days=30)
# District id to the partner whose people visit fields there. No partner has agreed yet.
VISIT_PARTNERS: dict[str, str] = {}


def refuse_visit_without_partner(field: Field) -> None:
    """The one place that decides where a person can visit."""
    if field.district_id not in VISIT_PARTNERS:
        raise ApiError(409, "no_visit_partner", "Nobody can visit fields in this district yet.")


def get_own_survey(db: Session, user: User, survey_id: UUID, lock: bool = False) -> SurveyRequest:
    """The only way routes load a survey. Somebody else's survey looks like a missing one."""
    query = select(SurveyRequest).where(
        SurveyRequest.id == survey_id, SurveyRequest.user_id == user.id
    )
    survey = db.scalar(query.with_for_update() if lock else query)
    if survey is None:
        raise ApiError(404, "not_found", "This survey was not found.")
    return survey


def survey_json(survey: SurveyRequest) -> dict[str, Any]:
    return {
        "id": str(survey.id),
        "fieldId": str(survey.field_id),
        "fieldName": survey.field.name,
        "kind": survey.kind,
        "status": survey.status,
        "reason": survey.reason,
        "worry": survey.worry,
        "contactConsent": survey.contact_allowed,
        "createdAt": survey.created_at.isoformat(),
        "updatedAt": survey.updated_at.isoformat(),
    }


def report_json(survey: SurveyRequest) -> dict[str, Any]:
    result = survey.result
    if result is None:
        return {**survey_json(survey), "report": None}
    return {**survey_json(survey), "report": {"madeAt": result.made_at.isoformat(), **result.facts}}


def exported_surveys(db: Session, user: User) -> list[dict[str, Any]]:
    surveys = db.scalars(
        select(SurveyRequest)
        .where(SurveyRequest.user_id == user.id)
        .options(joinedload(SurveyRequest.field), joinedload(SurveyRequest.result))
        .order_by(SurveyRequest.created_at)
    )
    return [report_json(survey) for survey in surveys]


def read_picture(db: Session, survey: SurveyRequest, kind: str) -> bytes:
    column = SurveyResult.picture_rgb if kind == "rgb" else SurveyResult.picture_ndvi
    picture = db.scalar(select(column).where(SurveyResult.request_id == survey.id))
    if picture is None:
        raise ApiError(404, "not_found", "This picture was not found.")
    return picture


def process(db: Session, survey: SurveyRequest, now: datetime, today: date) -> str:
    """Finish a survey from space, or note why it has to wait. Returns the new state."""
    field, season = survey.field, survey.field.season
    if season.sowing_date and season.sowing_date > today:
        return _set(survey, "not_possible", "not_sown")
    health, rows = field_health(db, field, today)
    clear = [row for row in rows if row.ndvi is not None]
    if not clear or (today - clear[-1].day).days > MAX_AGE_DAYS:
        if now - survey.created_at > WAIT_FOR_IMAGE:
            return _set(survey, "not_possible", "no_clear_image")
        loaded = season.images_checked_until is not None
        return _set(survey, "planned", "waiting_clear_image" if loaded else "images_not_loaded")
    pictures = _pictures(db, field, clear[-1])
    facts = _facts(db, field, health, clear, pictures, today)
    db.add(
        SurveyResult(
            request_id=survey.id,
            facts=facts,
            picture_rgb=pictures.get("rgb"),
            picture_ndvi=pictures.get("ndvi"),
        )
    )
    return _set(survey, "done", None)


def _set(survey: SurveyRequest, status: str, reason: str | None) -> str:
    if (survey.status, survey.reason) != (status, reason):
        survey.status, survey.reason = status, reason
    return status


def _pictures(db: Session, field: Field, row: FieldObservation) -> dict[str, bytes]:
    assets = db.scalars(
        select(EvidenceAsset).where(
            EvidenceAsset.field_id == field.id, EvidenceAsset.day == row.day
        )
    )
    paths = {asset.kind: stored(field_folder(field.id) / asset.filename) for asset in assets}
    return {kind: path.read_bytes() for kind, path in paths.items() if path.is_file()}


def _trend(change: float | None) -> str:
    """Smaller changes than MIN_SPREAD are ordinary measurement noise."""
    if change is None:
        return "unknown"
    if abs(change) < MIN_SPREAD:
        return "steady"
    return "rising" if change > 0 else "falling"


def _facts(
    db: Session,
    field: Field,
    health: Health,
    clear: list[FieldObservation],
    pictures: dict[str, bytes],
    today: date,
) -> dict[str, Any]:
    season, last = field.season, clear[-1]
    outlook = field_outlook(db, field, today)
    greenness = (last.stats or {}).get("ndvi", {})
    trend = _trend(health.change_10d)
    weak = find_weak_areas(cast(Grid | None, last.grid))
    return {
        "version": 1,
        "madeOn": today.isoformat(),
        "field": {
            "name": field.name,
            "acres": round(field.area_ha * ACRES_PER_HECTARE, 2),
            "districtId": field.district_id,
            "crop": season.crop,
            "sowingDate": season.sowing_date.isoformat() if season.sowing_date else None,
            "cropAge": days_since_sowing(season.sowing_date, today),
        },
        "image": {
            "date": last.day.isoformat(),
            "ageDays": (today - last.day).days,
            "sceneCloudPercent": round(last.scene.cloud_pct),
            "clearPercent": round(last.valid_fraction * 100),
            "pictures": [kind for kind in PICTURES if kind in pictures],
            "credit": CREDIT,
        },
        "growth": {
            "badge": health.badge,
            "reasons": health.reasons,
            "ndvi": last.ndvi,
            "change10d": health.change_10d,
            "trend": trend,
            "percentVsNormal": health.percent_vs_normal,
            "observations": [{"date": row.day.isoformat(), "ndvi": row.ndvi} for row in clear],
        },
        "weakAreas": {
            **weak,
            "spread": {"p10": greenness.get("p10"), "p90": greenness.get("p90")},
        },
        "pestRisk": {
            key: outlook[key]
            for key in ("reason", "preview", "source", "madeOn", "updatedAt", "old", "pests")
        },
        "nextSteps": next_steps(outlook, health.badge, trend, bool(weak.get("areas"))),
    }


def next_steps(
    outlook: dict[str, Any], badge: str, trend: str, weak_part: bool = False
) -> list[dict[str, Any]]:
    """Codes, the most urgent first. A step never names a treatment."""
    steps: list[dict[str, Any]] = []
    for item in outlook["pests"]:
        days = [day for day in item["days"] if day["level"]]
        if not days:
            continue
        worst = max(days, key=lambda day: day["score"])  # the first of equal days
        if worst["level"] == "low":
            continue
        serious = worst["level"] in ("warning", "alert")
        steps.append(
            {
                "code": "check_pest" if serious else "look_next_visit",
                "pest": item["pest"]["id"],
                "date": worst["date"],
                "level": worst["level"],
            }
        )
    steps.sort(key=lambda step: LEVELS.index(step["level"]), reverse=True)
    if any(step["level"] == "alert" for step in steps):
        steps.append({"code": "call_extension_officer"})
    if badge in ("watch", "stress") or trend == "falling" or weak_part:
        steps.append({"code": "walk_field"})
    if outlook["reason"] == "no_sowing_date":
        steps.append({"code": "add_sowing_date"})
    return steps or [{"code": "keep_watching"}]
