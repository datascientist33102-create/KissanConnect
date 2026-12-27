import pytest
from sqlalchemy import func, select

from app.db.models import ContactMessage
from app.routes import contact
from app.services.rate_limit import SlidingWindowRateLimiter

PATH = "/api/v1/contact"
GOOD = {"name": "Ali", "email": "ali@example.com", "message": "The weather page is useful."}


@pytest.fixture(autouse=True)
def limiter(monkeypatch):
    monkeypatch.setattr(contact, "contact_limiter", SlidingWindowRateLimiter(3, 60_000))


def count(db):
    return db.scalar(select(func.count()).select_from(ContactMessage))


def test_message_is_stored(db, call):
    assert call("POST", PATH, json=GOOD).status_code == 202
    assert db.scalars(select(ContactMessage)).one().message == GOOD["message"]


def test_honeypot_looks_successful_but_stores_nothing(db, call):
    assert call("POST", PATH, json={**GOOD, "website": "http://spam"}).status_code == 202
    assert count(db) == 0


@pytest.mark.parametrize("bad", [{"email": "no"}, {"message": "short"}, {"name": "  "}])
def test_invalid_messages_are_rejected(db, call, bad):
    assert call("POST", PATH, json={**GOOD, **bad}).status_code == 422


def test_messages_are_rate_limited(db, call):
    assert [call("POST", PATH, json=GOOD).status_code for _ in range(4)] == [202, 202, 202, 429]
    assert count(db) == 3
