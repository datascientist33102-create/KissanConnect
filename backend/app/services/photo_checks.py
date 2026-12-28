"""Photos that a farmer let the AI look at: one at a time, a few per day, kept until deleted.

A row without a result is a check that is still running. The day's count grows only together
with a delivered answer, and it stays when the farmer deletes a check.
"""

from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.ai.photo_check import ATTEMPT_SECONDS, ATTEMPTS, PROMPT_VERSION, PhotoAnswer
from app.db.models import AdvisorUsage, PhotoCheck, User
from app.errors import ApiError
from app.pest.rules import load_rules, pest_json
from app.services.fields import lock_account
from app.services.files import save_check_photo
from app.settings import settings

# A check that runs longer was cut off, for example by a restart of the server.
LONGEST_CHECK = timedelta(seconds=2 * ATTEMPTS * ATTEMPT_SECONDS)


def photo_key(user_id: UUID) -> str:
    """The name of the farmer's counter, beside the one for questions."""
    return f"p:{user_id}"


def _today() -> date:
    return datetime.now(UTC).date()


def used_today(db: Session, user: User) -> int:
    counter = select(AdvisorUsage.count).filter_by(day=_today(), client=photo_key(user.id))
    return db.scalar(counter) or 0


def begin(
    db: Session, user: User, crop: str, field_id: UUID | None, words: str | None, language: str
) -> UUID:
    lock_account(db, user)
    too_old = datetime.now(UTC) - LONGEST_CHECK
    running = PhotoCheck.user_id == user.id, PhotoCheck.result.is_(None)
    db.execute(delete(PhotoCheck).where(*running, PhotoCheck.created_at < too_old))
    if db.scalar(select(PhotoCheck.id).where(*running)):
        raise ApiError(409, "photo_check_busy", "Your last photo is still being checked.")
    if used_today(db, user) >= settings.photo_daily_limit:
        raise ApiError(
            429, "photo_limit_reached", "You have checked today's number of photos. Try tomorrow."
        )
    check = PhotoCheck(
        user_id=user.id,
        field_id=field_id,
        crop=crop,
        words=words,
        language=language,
        model=settings.photo_model,
        prompt_version=PROMPT_VERSION,
    )
    db.add(check)
    db.commit()
    return check.id


def give_up(db: Session, check_id: UUID) -> None:
    db.rollback()
    db.execute(delete(PhotoCheck).where(PhotoCheck.id == check_id, PhotoCheck.result.is_(None)))
    db.commit()


def finish(db: Session, check_id: UUID, answer: PhotoAnswer, photo: bytes) -> PhotoCheck:
    check = db.scalar(select(PhotoCheck).where(PhotoCheck.id == check_id).with_for_update())
    if check is None:  # the farmer deleted the field or the account meanwhile
        raise ApiError(404, "not_found", "This photo check was removed.")
    check.result = answer.model_dump()
    db.execute(
        insert(AdvisorUsage)
        .values(day=_today(), client=photo_key(check.user_id), count=1)
        .on_conflict_do_update(
            index_elements=["day", "client"], set_={"count": AdvisorUsage.count + 1}
        )
    )
    db.flush()
    save_check_photo(check.id, photo)
    db.commit()
    return check


def own_checks(db: Session, user: User, limit: int | None = None) -> list[PhotoCheck]:
    query = select(PhotoCheck).where(PhotoCheck.user_id == user.id, PhotoCheck.result.is_not(None))
    return list(db.scalars(query.order_by(PhotoCheck.created_at.desc()).limit(limit)))


def get_own_check(db: Session, user: User, check_id: UUID) -> PhotoCheck:
    """Somebody else's check looks like a missing one."""
    check = db.scalar(select(PhotoCheck).filter_by(id=check_id, user_id=user.id))
    if check is None or check.result is None:
        raise ApiError(404, "not_found", "This photo check was not found.")
    return check


def _cause_json(cause: dict[str, Any]) -> dict[str, Any]:
    pest = load_rules().pest(cause["id"])
    return {**cause, "name": pest_json(pest)["name"] if pest else None}


def check_json(check: PhotoCheck) -> dict[str, Any]:
    result = check.result or {}
    return {
        "id": str(check.id),
        "fieldId": str(check.field_id) if check.field_id else None,
        "crop": check.crop,
        "words": check.words,
        "language": check.language,
        "createdAt": check.created_at.isoformat(),
        "usable": result["usable"],
        "visible": result["visible"],
        "causes": [_cause_json(cause) for cause in result["causes"]],
        "nextChecks": result["next_checks"],
        "betterPhoto": result["better_photo"],
    }


def exported_photo_checks(db: Session, user: User) -> list[dict[str, Any]]:
    """Every check, with the address where its owner can load the photo."""
    return [
        {
            **check_json(check),
            "model": check.model,
            "photo": f"/api/v1/photo-checks/{check.id}/photo",
        }
        for check in own_checks(db, user)
    ]
