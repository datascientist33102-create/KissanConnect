"""The activity log. Entries hold codes and internal IDs only: no names, emails, phones or words."""

from sqlalchemy.orm import Session

from app.db.models import AuditLog, User


def record(db: Session, actor: User | None, action: str, **detail: str | int | None) -> None:
    """Add an entry to the caller's transaction, so a change is never saved without its entry."""
    db.add(
        AuditLog(
            actor_id=actor.id if actor else None,
            actor_role=actor.role if actor else None,
            action=action,
            detail=detail,
        )
    )
