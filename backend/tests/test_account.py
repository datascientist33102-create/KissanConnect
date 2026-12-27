from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.db.models import (
    AdvisorChat,
    AdvisorMessage,
    AdvisorUsage,
    AuditLog,
    FarmerProfile,
    User,
)
from app.dependencies import load_user
from app.routes import me
from app.services.advisor_store import AdvisorStore
from app.services.auth_provider import Identity

ME = "/api/v1/me"


@pytest.fixture
def chats(monkeypatch):
    """Records which Firebase accounts had their pre-M5 Firestore chats erased."""
    erased = []
    monkeypatch.setattr(me, "delete_legacy_chats", erased.append)
    return erased


def save_chat(db):
    user = db.scalars(select(User)).one()
    AdvisorStore.for_user(user.id, 5).reserve()
    AdvisorStore.for_user(user.id, 5).save(uuid4(), "My question", "An answer")


def test_account_needs_sign_in(call):
    assert call("GET", ME).json()["code"] == "unauthenticated"
    assert call("GET", ME, user="bad").status_code == 401


def test_first_visit_creates_the_account(db, call):
    body = call("GET", ME, user="alice").json()
    assert (body["email"], body["language"], body["role"]) == ("alice@example.com", "en", "farmer")
    assert call("GET", ME, user="alice").json()["id"] == body["id"]


def test_parallel_first_visits_create_one_account(db, test_engine):
    from sqlalchemy.orm import Session

    def visit(_):
        with Session(test_engine) as session:
            return load_user(session, Identity("alice", None, 0)).id

    with ThreadPoolExecutor(8) as pool:
        assert len(set(pool.map(visit, range(16)))) == 1


def test_update_changes_only_what_was_sent(db, call):
    first = {"language": "ur", "fullName": " علی ", "landAcres": 12.5, "district": "Multan"}
    assert call("PATCH", ME, user="alice", json=first).status_code == 200
    body = call("PATCH", ME, user="alice", json={"district": ""}).json()
    assert body["language"] == "ur"
    assert body["profile"]["fullName"] == "علی"
    assert body["profile"]["landAcres"] == 12.5
    assert body["profile"]["district"] is None


@pytest.mark.parametrize(
    "bad",
    [
        {"language": "fr"},
        {"language": None},
        {"role": "admin"},
        {"fullName": "x" * 101},
        {"landAcres": -1},
        {"landAcres": 100_001},
        {"phone": "<script>"},
    ],
)
def test_invalid_updates_are_rejected(db, call, bad):
    assert call("PATCH", ME, user="alice", json=bad).status_code == 422
    assert call("GET", ME, user="alice").json()["role"] == "farmer"


def test_accounts_are_separate(db, call):
    call("PATCH", ME, user="alice", json={"fullName": "Alice"})
    assert call("GET", ME, user="bob").json()["profile"]["fullName"] is None


@pytest.mark.parametrize(("method", "path"), [("POST", f"{ME}/export"), ("DELETE", ME)])
def test_sensitive_actions_need_a_recent_sign_in(db, call, auth, chats, method, path):
    assert call(method, path, user="alice:old").json()["code"] == "recent_sign_in_required"
    assert auth.revocation_checks == [True]
    assert auth.deleted == []


def test_export_contains_the_persons_data(db, call, chats):
    call("PATCH", ME, user="alice", json={"fullName": "Alice"})
    save_chat(db)
    data = call("POST", f"{ME}/export", user="alice").json()
    assert data["account"]["profile"]["fullName"] == "Alice"
    assert data["advisorChats"][0]["messages"][0]["content"] == "My question"


def test_delete_removes_everything_and_leaves_an_anonymous_audit_entry(db, call, auth, chats):
    call("GET", ME, user="alice")
    save_chat(db)
    assert call("DELETE", ME, user="alice").status_code == 204
    assert auth.deleted == ["alice"] and chats == ["alice"]
    for table in (User, FarmerProfile, AdvisorChat, AdvisorMessage, AdvisorUsage):
        assert db.scalar(select(func.count()).select_from(table)) == 0
    entry = db.scalars(select(AuditLog)).one()
    assert entry.action == "account.delete" and "alice" not in str(vars(entry))


def test_failed_identity_deletion_keeps_the_account_for_a_retry(db, call, auth, chats):
    call("GET", ME, user="alice")
    auth.fail_delete = True
    assert call("DELETE", ME, user="alice").json()["code"] == "deletion_incomplete"
    assert db.scalar(select(func.count()).select_from(User)) == 1
    auth.fail_delete = False
    assert call("DELETE", ME, user="alice").status_code == 204
