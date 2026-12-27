"""What farmers found, or did not find, when they looked at their own field."""

from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.models import Alert, AlertFeedback, Field, FieldCheck, User
from app.pest.cotton import PEST_ID
from app.pest.rules import load_rules

# Alerts about something that a farmer can find in the field.
PEST_CATEGORIES = ("pest_forecast", "disease_forecast", "nearby_outbreak")
# Whatever is found later says little about the alert.
ANSWER_DAYS = 14
ANSWERS = {"found_pest": True, "not_accurate": False}


def pests_of(crop: str) -> set[str]:
    return {pest.id for pest in load_rules().for_crop(crop)} | (
        {PEST_ID} if crop == "cotton" else set()
    )


def check_json(check: FieldCheck) -> dict[str, Any]:
    return {
        "id": check.id,
        "pest": check.pest,
        "date": check.checked_on.isoformat(),
        "found": check.found,
        "alertId": str(check.alert_id) if check.alert_id else None,
        "note": check.note,
        "answeredAt": check.answered_at.isoformat(),
    }


def save_check(
    db: Session,
    field: Field,
    pest: str,
    found: bool,
    note: str | None,
    alert: Alert | None,
    today: date,
) -> FieldCheck:
    """One answer per pest and day. The alert that it belongs to shows the same answer."""
    values: dict[str, Any] = {"found": found, "note": note, "answered_at": func.now()}
    if alert:
        values["alert_id"] = alert.id
    check = db.scalars(
        insert(FieldCheck)
        .values(field_id=field.id, pest=pest, checked_on=today, **values)
        .on_conflict_do_update(index_elements=["field_id", "pest", "checked_on"], set_=values)
        .returning(FieldCheck),
        execution_options={"populate_existing": True},
    ).one()
    if check.alert_id:
        save_feedback(db, check.alert_id, "found_pest" if found else "not_accurate")
    return check


def save_feedback(db: Session, alert_id: Any, answer: str) -> None:
    db.execute(
        insert(AlertFeedback)
        .values(alert_id=alert_id, answer=answer)
        .on_conflict_do_update(
            index_elements=["alert_id"], set_={"answer": answer, "updated_at": func.now()}
        )
    )


def answer_alert(db: Session, alert: Alert, answer: str, now: datetime, today: date) -> None:
    """Keep the answer. "I found it" and "Not accurate" also say what was seen in the field."""
    save_feedback(db, alert.id, answer)
    if alert.category not in PEST_CATEGORIES or now - alert.created_at > timedelta(ANSWER_DAYS):
        return
    if answer in ANSWERS:
        values = {"found": ANSWERS[answer], "alert_id": alert.id, "answered_at": func.now()}
        db.execute(
            insert(FieldCheck)
            .values(field_id=alert.field_id, pest=alert.subject, checked_on=today, **values)
            .on_conflict_do_update(index_elements=["field_id", "pest", "checked_on"], set_=values)
        )
    else:  # "helpful" takes back what was tapped before on the same day
        db.execute(
            delete(FieldCheck).where(
                FieldCheck.alert_id == alert.id,
                FieldCheck.checked_on == today,
                FieldCheck.note.is_(None),
            )
        )


def remove_check(db: Session, check: FieldCheck) -> None:
    if check.alert_id:
        db.execute(
            delete(AlertFeedback).where(
                AlertFeedback.alert_id == check.alert_id, AlertFeedback.answer.in_(ANSWERS)
            )
        )
    db.delete(check)


def exported_checks(db: Session, user: User) -> list[dict[str, Any]]:
    rows = db.scalars(
        select(FieldCheck)
        .join(Field)
        .where(Field.user_id == user.id)
        .order_by(FieldCheck.checked_on, FieldCheck.id)
    )
    return [{"fieldId": str(row.field_id), **check_json(row)} for row in rows]
