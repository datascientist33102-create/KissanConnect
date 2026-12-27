from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import joinedload

from app.db.models import Alert, AlertFeedback, User
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.pest.texts import alert_text

router = APIRouter(prefix="/api/v1/alerts", tags=["alerts"])
SHOWN = 100


def alert_json(alert: Alert, language: str) -> dict:
    return {
        "id": str(alert.id),
        "field": {"id": str(alert.field_id), "name": alert.field.name},
        "category": alert.category,
        "subject": alert.subject,
        "level": alert.level,
        "score": alert.score,
        "confidence": alert.confidence,
        "createdAt": alert.created_at.isoformat(),
        "read": alert.read_at is not None,
        "text": alert_text(alert, language),
        "evidence": alert.evidence,
        "ruleVersion": alert.rule_version,
        "feedback": alert.feedback.answer if alert.feedback else None,
    }


@router.get("")
def list_alerts(user: CurrentUser, db: Db, language: Literal["en", "ur"] = "en"):
    alerts = db.scalars(
        select(Alert)
        .where(Alert.user_id == user.id)
        .options(joinedload(Alert.field), joinedload(Alert.feedback))
        .order_by(Alert.created_at.desc(), Alert.id)
        .limit(SHOWN)
    )
    return {"alerts": [alert_json(alert, language) for alert in alerts]}


@router.get("/unread")
def count_unread(user: CurrentUser, db: Db):
    query = select(func.count()).where(Alert.user_id == user.id, Alert.read_at.is_(None))
    return {"unread": db.scalar(query) or 0}


@router.post("/read", status_code=204)
def mark_read(user: CurrentUser, db: Db):
    """The farmer has opened the list."""
    db.execute(
        update(Alert)
        .where(Alert.user_id == user.id, Alert.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )
    db.commit()


class Feedback(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answer: Literal["helpful", "not_accurate", "found_pest"]


def _own_alert(db: Db, user: User, alert_id: UUID) -> Alert:
    alert = db.scalar(select(Alert).where(Alert.id == alert_id, Alert.user_id == user.id))
    if alert is None:
        raise ApiError(404, "not_found", "This alert was not found.")
    return alert


@router.post("/{alert_id}/feedback", status_code=204)
def give_feedback(alert_id: UUID, feedback: Feedback, user: CurrentUser, db: Db):
    alert = _own_alert(db, user, alert_id)
    db.execute(
        insert(AlertFeedback)
        .values(alert_id=alert.id, answer=feedback.answer)
        .on_conflict_do_update(
            index_elements=["alert_id"],
            set_={"answer": feedback.answer, "updated_at": datetime.now(UTC)},
        )
    )
    db.commit()
