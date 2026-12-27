from typing import Any

from sqlalchemy.orm import Session

from app.services.advisor_store import guest_database


def purge_guest_chats(_session: Session) -> dict[str, Any]:
    return {"deleted": guest_database().purge_sessions()}
