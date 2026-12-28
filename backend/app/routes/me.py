import logging
from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from app.db.models import (
    AdvisorChat,
    AdvisorUsage,
    Alert,
    AuditLog,
    FarmerReport,
    PushSubscription,
    RiskOutlook,
    RuleReview,
    TrapCount,
    User,
)
from app.db.models import Field as FieldRow
from app.db.session import Db
from app.dependencies import Auth, CurrentUser, RecentIdentity, load_user
from app.errors import ApiError
from app.routes.alerts import alert_json
from app.routes.pest import report_json
from app.services.admin import refuse_losing_last_admin
from app.services.advisor_store import user_key
from app.services.audit import record
from app.services.checks import exported_checks
from app.services.cotton import count_json
from app.services.field_health import exported_observations
from app.services.fields import field_json, own_fields
from app.services.files import delete_field_files, delete_photos
from app.services.legacy_firestore import delete_legacy_chats
from app.services.radar import exported_radar
from app.services.surveys import exported_surveys

logger = logging.getLogger("app.account")
router = APIRouter(prefix="/api/v1/me", tags=["account"])


def _text(limit: int):
    return Annotated[str, StringConstraints(strip_whitespace=True, max_length=limit)] | None


class AccountUpdate(BaseModel):
    """Only fields present in the request change; null or blank clears a field."""

    model_config = ConfigDict(extra="forbid")

    language: Literal["en", "ur"] | None = None
    phone: Annotated[str, StringConstraints(pattern=r"^(\+?[0-9 -]{7,30})?$")] | None = None
    fullName: _text(100) = None  # type: ignore[valid-type]
    district: _text(80) = None  # type: ignore[valid-type]
    village: _text(100) = None  # type: ignore[valid-type]
    primaryCrop: _text(80) = None  # type: ignore[valid-type]
    landAcres: Decimal | None = Field(default=None, ge=0, le=100_000, decimal_places=2)


_PROFILE_COLUMNS = {
    "fullName": "full_name",
    "district": "district",
    "village": "village",
    "primaryCrop": "primary_crop",
    "landAcres": "land_acres",
}


def account_json(user: User) -> dict:
    profile = user.profile
    return {
        "id": str(user.id),
        "email": user.email,
        "phone": user.phone,
        "language": user.language,
        "role": user.role,
        "createdAt": user.created_at.isoformat(),
        "profile": {
            "fullName": profile.full_name,
            "district": profile.district,
            "village": profile.village,
            "primaryCrop": profile.primary_crop,
            "landAcres": float(profile.land_acres) if profile.land_acres is not None else None,
        },
    }


def _outlooks_json(db: Db, user: User) -> list[dict]:
    rows = db.scalars(
        select(RiskOutlook)
        .join(FieldRow)
        .where(FieldRow.user_id == user.id)
        .order_by(RiskOutlook.made_on, RiskOutlook.valid_on, RiskOutlook.id)
    )
    return [
        {
            "fieldId": str(row.field_id),
            "pest": row.pest,
            "madeOn": row.made_on.isoformat(),
            "date": row.valid_on.isoformat(),
            "score": row.score,
            "level": row.level,
        }
        for row in rows
    ]


def _chats_json(db: Db, user: User) -> list[dict]:
    chats = db.scalars(
        select(AdvisorChat)
        .where(AdvisorChat.user_id == user.id)
        .options(selectinload(AdvisorChat.messages))
        .order_by(AdvisorChat.updated_at.desc())
    )
    return [
        {
            "sessionId": str(chat.session_id),
            "updatedAt": chat.updated_at.isoformat(),
            "messages": [
                {"role": m.role, "content": m.content, "at": m.created_at.isoformat()}
                for m in chat.messages
            ],
        }
        for chat in chats
    ]


@router.get("")
def read_account(user: CurrentUser):
    return account_json(user)


@router.patch("")
def update_account(changes: AccountUpdate, user: CurrentUser, db: Db):
    values = changes.model_dump(exclude_unset=True)
    if "language" in values:
        if values["language"] is None:
            raise ApiError(422, "invalid_request", "Choose English or Urdu.")
        user.language = values["language"]
    if "phone" in values:
        user.phone = values["phone"] or None
    for name, column in _PROFILE_COLUMNS.items():
        if name in values:
            value = values[name]
            setattr(user.profile, column, None if value == "" else value)
    db.commit()
    return account_json(user)


@router.post("/export")
def export_account(identity: RecentIdentity, db: Db):
    """Everything stored about this person, as JSON. A paused account may do this too."""
    user = load_user(db, identity, allow_paused=True)
    data = {
        "exportedAt": datetime.now(UTC).isoformat(),
        "account": {
            **account_json(user),
            "pausedAt": user.paused_at.isoformat() if user.paused_at else None,
        },
        "fields": [
            {
                **field_json(field),
                "satellite": exported_observations(db, field),
                "radar": exported_radar(db, field),
            }
            for field in own_fields(db, user)
        ],
        "alerts": [
            alert_json(alert, user.language)
            for alert in db.scalars(select(Alert).where(Alert.user_id == user.id))
        ],
        "pestReports": [
            report_json(report)
            for report in db.scalars(select(FarmerReport).where(FarmerReport.user_id == user.id))
        ],
        "trapCounts": [
            {"fieldId": str(count.field_id), "seasonId": count.season_id, **count_json(count)}
            for count in db.scalars(
                select(TrapCount)
                .join(FieldRow)
                .where(FieldRow.user_id == user.id)
                .order_by(TrapCount.counted_on, TrapCount.id)
            )
        ],
        "fieldChecks": exported_checks(db, user),
        "surveys": exported_surveys(db, user),
        "riskOutlooks": _outlooks_json(db, user),
        "notificationDevices": [
            {"language": device.language, "since": device.created_at.isoformat()}
            for device in db.scalars(select(PushSubscription).filter_by(user_id=user.id))
        ],
        "advisorChats": _chats_json(db, user),
        "ruleReviews": [
            {
                "rule": review.rule_id,
                "version": review.rule_version,
                "decision": review.decision,
                "comment": review.comment,
                "at": review.reviewed_at.isoformat(),
            }
            for review in db.scalars(select(RuleReview).where(RuleReview.reviewed_by == user.id))
        ],
        "activity": [
            {"at": entry.at.isoformat(), "action": entry.action}
            for entry in db.scalars(
                select(AuditLog).where(AuditLog.actor_id == user.id).order_by(AuditLog.id)
            )
        ],
    }
    record(db, user, "account.export")
    db.commit()
    return data


@router.delete("", status_code=204)
def delete_account(identity: RecentIdentity, provider: Auth, db: Db):
    """Delete stored data first and the sign-in last, so a failure can simply be retried.

    A paused account may do this too. The last administrator must choose another one first.
    """
    user = load_user(db, identity, allow_paused=True)
    if user.role == "admin":
        refuse_losing_last_admin(db, user.id)
    photos = db.scalars(select(FarmerReport.id).where(FarmerReport.user_id == user.id)).all()
    field_ids = db.scalars(select(FieldRow.id).where(FieldRow.user_id == user.id)).all()
    try:
        delete_legacy_chats(identity.uid)
        db.execute(delete(AdvisorUsage).where(AdvisorUsage.client == user_key(user.id)))
        record(db, user, "account.delete")
        db.delete(user)
        db.flush()
        provider.delete_user(identity.uid)
    except Exception as exc:
        logger.exception("account deletion failed")
        raise ApiError(
            503, "deletion_incomplete", "Your account could not be fully deleted. Please try again."
        ) from exc
    db.commit()
    for field_id in field_ids:
        delete_field_files(field_id)
    delete_photos(photos)
