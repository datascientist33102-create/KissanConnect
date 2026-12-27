"""Server-owned advisor history and daily quotas.

Guests use a small SQLite file, so caps survive a restart and hold across processes.
Signed-in users keep the existing Firestore collections. Both move to PostgreSQL in M5.
All methods block: call them through `run_in_threadpool` from async code.
"""

import hashlib
import ipaddress
import json
import secrets
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any, Protocol

from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.settings import settings

HISTORY_LIMIT = 8
GUEST_RETENTION = timedelta(hours=24)


def _today() -> str:
    return datetime.now(UTC).date().isoformat()


def clean_messages(raw: Any) -> list[dict]:
    if not isinstance(raw, list):
        return []
    safe = [
        {"role": item["role"], "content": item["content"]}
        for item in raw
        if isinstance(item, dict)
        and item.get("role") in ("user", "assistant")
        and isinstance(item.get("content"), str)
    ][-HISTORY_LIMIT:]
    # Providers expect the first turn to come from the user.
    while safe and safe[0]["role"] != "user":
        safe.pop(0)
    return safe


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


class AdvisorStore(Protocol):
    """Quota is reserved before the model call and released if no answer is delivered.

    Counting only afterwards would let parallel requests run past the cap.
    """

    def messages(self, session_id: str) -> list[dict]: ...
    def save(self, session_id: str, messages: list[dict]) -> None: ...
    def reserve(self) -> str | None: ...
    def release(self, day: str) -> None: ...


class GuestDatabase:
    def __init__(self, path: Path):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)")
            db.execute(
                "CREATE TABLE IF NOT EXISTS usage "
                "(day TEXT, client TEXT, count INTEGER NOT NULL, PRIMARY KEY (day, client))"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS sessions "
                "(id TEXT PRIMARY KEY, messages TEXT NOT NULL, updated_at TEXT NOT NULL)"
            )
            db.execute("INSERT OR IGNORE INTO meta VALUES ('salt', ?)", (secrets.token_hex(32),))
            self._salt: str = db.execute("SELECT value FROM meta WHERE key='salt'").fetchone()[0]

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        try:
            db.execute("BEGIN IMMEDIATE")
            yield db
            db.execute("COMMIT")
        finally:
            db.close()  # an uncommitted transaction rolls back here

    def client_key(self, host: str) -> str:
        """Store a salted hash, not the address itself."""
        return hashlib.sha256(f"{self._salt}|{client_network(host)}".encode()).hexdigest()

    def purge_sessions(self) -> int:
        cutoff = (datetime.now(UTC) - GUEST_RETENTION).isoformat()
        with self.connect() as db:
            return db.execute("DELETE FROM sessions WHERE updated_at<=?", (cutoff,)).rowcount

    def ping(self) -> bool:
        with self.connect() as db:
            return bool(db.execute("SELECT 1").fetchone())


@lru_cache(maxsize=1)
def guest_database() -> GuestDatabase:
    return GuestDatabase(settings.advisor_store_path)


class GuestAdvisorStore:
    TOTAL = "*"

    def __init__(self, database: GuestDatabase, host: str, daily_limit: int, total_limit: int):
        self._db = database
        self._client = database.client_key(host)
        self._limits = {self._client: daily_limit, self.TOTAL: total_limit}

    def messages(self, session_id: str) -> list[dict]:
        cutoff = (datetime.now(UTC) - GUEST_RETENTION).isoformat()
        with self._db.connect() as db:
            row = db.execute(
                "SELECT messages FROM sessions WHERE id=? AND updated_at>?", (session_id, cutoff)
            ).fetchone()
        return clean_messages(json.loads(row[0])) if row else []

    def save(self, session_id: str, messages: list[dict]) -> None:
        now = datetime.now(UTC)
        with self._db.connect() as db:
            db.execute(
                "INSERT INTO sessions VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET "
                "messages=excluded.messages, updated_at=excluded.updated_at",
                (
                    session_id,
                    json.dumps(messages[-HISTORY_LIMIT:], ensure_ascii=False),
                    now.isoformat(),
                ),
            )
            db.execute(
                "DELETE FROM sessions WHERE updated_at<=?", ((now - GUEST_RETENTION).isoformat(),)
            )

    def reserve(self) -> str | None:
        day = _today()
        with self._db.connect() as db:
            db.execute("DELETE FROM usage WHERE day<?", (day,))
            for client, limit in self._limits.items():
                row = db.execute(
                    "SELECT count FROM usage WHERE day=? AND client=?", (day, client)
                ).fetchone()
                if row and row[0] >= limit:
                    return None
            for client in self._limits:
                db.execute(
                    "INSERT INTO usage VALUES (?,?,1) "
                    "ON CONFLICT(day, client) DO UPDATE SET count=count+1",
                    (day, client),
                )
        return day

    def release(self, day: str) -> None:
        with self._db.connect() as db:
            for client in self._limits:
                db.execute(
                    "UPDATE usage SET count=max(count-1,0) WHERE day=? AND client=?", (day, client)
                )


class FirestoreAdvisorStore:
    def __init__(self, db: Any, uid: str, daily_limit: int):
        self._db = db
        self._uid = uid
        self._limit = daily_limit

    def _sessions(self) -> Any:
        return self._db.collection("advisorChats").document(self._uid).collection("sessions")

    def _usage(self, day: str) -> Any:
        return self._db.collection("advisorUsage").document(f"{self._uid}_{day}")

    def messages(self, session_id: str) -> list[dict]:
        snapshot = self._sessions().document(session_id).get()
        return clean_messages(snapshot.to_dict().get("messages")) if snapshot.exists else []

    def list_sessions(self, limit: int = 50) -> list[dict]:
        query = self._sessions().order_by("updatedAt", direction=firestore.Query.DESCENDING)
        return [
            {"sessionId": item.id, "messages": clean_messages(item.to_dict().get("messages"))}
            for item in query.limit(limit).stream()
        ]

    def save(self, session_id: str, messages: list[dict]) -> None:
        self._sessions().document(session_id).set(
            {
                "uid": self._uid,
                "messages": messages[-HISTORY_LIMIT:],
                "updatedAt": datetime.now(UTC),
            },
            merge=True,
        )

    def delete_all(self) -> None:
        for item in self._sessions().list_documents():
            item.delete()
        self._db.collection("advisorChats").document(self._uid).delete()
        usage = self._db.collection("advisorUsage")
        for item in usage.where(filter=FieldFilter("uid", "==", self._uid)).stream():
            item.reference.delete()

    def _add(self, day: str, amount: int) -> bool:
        reference = self._usage(day)

        @firestore.transactional
        def update(transaction: Any) -> bool:
            snapshot = reference.get(transaction=transaction)
            used = int(snapshot.to_dict().get("count", 0)) if snapshot.exists else 0
            if amount > 0 and used >= self._limit:
                return False
            transaction.set(
                reference,
                {
                    "uid": self._uid,
                    "date": day,
                    "count": max(0, used + amount),
                    "updatedAt": datetime.now(UTC),
                },
                merge=True,
            )
            return True

        return bool(update(self._db.transaction()))

    def reserve(self) -> str | None:
        day = _today()
        return day if self._add(day, 1) else None

    def release(self, day: str) -> None:
        self._add(day, -1)
