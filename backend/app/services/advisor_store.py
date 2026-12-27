"""Server-owned advisor history and daily quotas, in PostgreSQL.

All methods block and open their own short transaction, so no database connection is held
while a model writes its answer. Call them through `run_in_threadpool` from async code.
"""

import hashlib
import ipaddress
import secrets
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import session as database
from app.db.models import AdvisorChat, AdvisorMessage, AdvisorUsage, AppSecret

HISTORY_LIMIT = 8
GUEST_RETENTION = timedelta(hours=24)
EVERY_GUEST = "guests"


def client_network(host: str) -> str:
    """One IPv6 customer normally owns a whole /64, so count that as one client."""
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return host
    if isinstance(address, ipaddress.IPv6Address):
        if address.ipv4_mapped:
            return str(address.ipv4_mapped)
        return str(ipaddress.ip_network((address, 64), strict=False))
    return str(address)


def guest_key(db: Session, host: str) -> str:
    """Store a salted hash, not the address itself. The salt is created on first use."""
    db.execute(
        insert(AppSecret)
        .values(name="guest_salt", value=secrets.token_hex(32))
        .on_conflict_do_nothing()
    )
    salt = db.scalars(select(AppSecret.value).where(AppSecret.name == "guest_salt")).one()
    return "g:" + hashlib.sha256(f"{salt}|{client_network(host)}".encode()).hexdigest()


def user_key(user_id: UUID) -> str:
    return f"u:{user_id}"


def _alive():
    """Guest chats expire; saved chats of signed-in farmers do not."""
    return or_(
        AdvisorChat.user_id.is_not(None),
        AdvisorChat.updated_at > datetime.now(UTC) - GUEST_RETENTION,
    )


@dataclass(frozen=True)
class AdvisorStore:
    """Quota is reserved before the model call and released if no answer is delivered.

    Counting only afterwards would let parallel requests run past the cap.
    """

    user_id: UUID | None
    limits: tuple[tuple[str, int], ...]  # (counter name, daily limit)

    @classmethod
    def for_user(cls, user_id: UUID, daily_limit: int) -> "AdvisorStore":
        return cls(user_id, ((user_key(user_id), daily_limit),))

    @classmethod
    def for_guest(cls, host: str, daily_limit: int, total_limit: int) -> "AdvisorStore":
        with database.new_session() as db:
            key = guest_key(db, host)
            db.commit()
        return cls(None, ((key, daily_limit), (EVERY_GUEST, total_limit)))

    def _chat(self, session_id: UUID):
        return select(AdvisorChat).where(
            AdvisorChat.user_id.is_not_distinct_from(self.user_id),
            AdvisorChat.session_id == session_id,
            _alive(),
        )

    def messages(self, session_id: UUID) -> list[dict]:
        """The latest turns for the model. Providers expect the first to be the user's."""
        with database.new_session() as db:
            chat = db.scalar(self._chat(session_id))
            if chat is None:
                return []
            rows = db.scalars(
                select(AdvisorMessage)
                .where(AdvisorMessage.chat_id == chat.id)
                .order_by(AdvisorMessage.id.desc())
                .limit(HISTORY_LIMIT)
            ).all()
        turns = [{"role": row.role, "content": row.content} for row in reversed(rows)]
        while turns and turns[0]["role"] != "user":
            turns.pop(0)
        return turns

    def save(self, session_id: UUID, question: str, answer: str) -> None:
        now = datetime.now(UTC)
        with database.new_session() as db:
            if self.user_id is None:
                # An expired guest chat must not come back to life with its old turns.
                db.execute(
                    delete(AdvisorChat).where(
                        AdvisorChat.user_id.is_(None),
                        AdvisorChat.session_id == session_id,
                        AdvisorChat.updated_at <= now - GUEST_RETENTION,
                    )
                )
            chat_id = db.scalars(
                insert(AdvisorChat)
                .values(user_id=self.user_id, session_id=session_id, updated_at=now)
                .on_conflict_do_update(
                    index_elements=["user_id", "session_id"], set_={"updated_at": now}
                )
                .returning(AdvisorChat.id)
            ).one()
            db.add(AdvisorMessage(chat_id=chat_id, role="user", content=question))
            db.flush()
            db.add(AdvisorMessage(chat_id=chat_id, role="assistant", content=answer))
            db.commit()

    def reserve(self) -> date | None:
        day = datetime.now(UTC).date()
        with database.new_session() as db:
            for client, limit in self.limits:
                # One statement checks and counts, so parallel requests cannot both pass.
                counted = db.scalar(
                    insert(AdvisorUsage)
                    .values(day=day, client=client, count=1)
                    .on_conflict_do_update(
                        index_elements=["day", "client"],
                        set_={"count": AdvisorUsage.count + 1},
                        where=AdvisorUsage.count < limit,
                    )
                    .returning(AdvisorUsage.count)
                )
                if counted is None:
                    return None  # leaving the block rolls back any earlier counter
            db.commit()
        return day

    def release(self, day: date) -> None:
        with database.new_session() as db:
            for client, _limit in self.limits:
                db.execute(
                    update(AdvisorUsage)
                    .where(AdvisorUsage.day == day, AdvisorUsage.client == client)
                    .values(count=func.greatest(AdvisorUsage.count - 1, 0))
                )
            db.commit()


def purge(db: Session) -> int:
    """Remove expired guest chats and old counters."""
    now = datetime.now(UTC)
    db.execute(delete(AdvisorUsage).where(AdvisorUsage.day < now.date() - timedelta(days=1)))
    result = db.execute(
        delete(AdvisorChat).where(
            AdvisorChat.user_id.is_(None), AdvisorChat.updated_at <= now - GUEST_RETENTION
        )
    )
    return result.rowcount  # type: ignore[attr-defined]
