import os
import sys
import tempfile
import time
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from dotenv import dotenv_values

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

# Only the server address is taken from here. Tests create and drop their own database.
DATABASE_SERVER = (
    os.environ.get("TEST_DATABASE_URL")
    or dotenv_values(BACKEND.parent / ".env").get("DATABASE_URL")
    or ""
)

# Tests must never see the developer's real credentials. `load_dotenv` does not replace
# variables that already exist, so blank values here win over the root .env file.
for name in (
    "DATABASE_URL",
    "OPENROUTER_API_KEY",
    "ANTHROPIC_API_KEY",
    "FIREBASE_PROJECT_ID",
    "FIREBASE_CLIENT_EMAIL",
    "FIREBASE_PRIVATE_KEY",
    "TURNSTILE_SECRET_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_SUBJECT",
    "CDSE_S3_ACCESS_KEY",
    "CDSE_S3_SECRET_KEY",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "GOOGLE_CLOUD_PROJECT",
):
    os.environ[name] = ""
os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="kissanconnect-test-")
os.environ["APP_ENV"] = "development"
os.environ["API_RATE_LIMIT"] = "1000000"
os.environ["PHOTO_MODEL"] = "google/gemini-3.8-flash"
os.environ["OPENROUTER_MODELS"] = "google/gemini-3.8-flash,deepseek/deepseek-v4-flash"


@pytest.fixture(autouse=True)
def generous_rate_limit(monkeypatch):
    from app.routes import advisor
    from app.services.rate_limit import SlidingWindowRateLimiter

    monkeypatch.setattr(advisor, "rate_limiter", SlidingWindowRateLimiter(1000, 60_000))


@pytest.fixture(scope="session")
def test_engine():
    """A migrated, throwaway database shared by the session."""
    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url
    from sqlalchemy.exc import OperationalError

    from app.db.bootstrap import create_database, migrate

    required = os.environ.get("REQUIRE_DATABASE") == "1"
    if not DATABASE_SERVER:
        if required:
            pytest.fail("REQUIRE_DATABASE=1 but no database server is configured")
        pytest.skip("no PostgreSQL configured")
    url = make_url(DATABASE_SERVER).set(database=f"kissanconnect_test_{uuid4().hex[:12]}")
    try:
        create_database(url)
    except OperationalError:
        if required:
            raise
        pytest.skip("PostgreSQL is not running (.\\scripts\\db.ps1 start)")
    engine = create_engine(url)
    try:
        migrate(url)
        with engine.begin() as connection:  # losing a test database in a crash is fine
            connection.execute(text(f"ALTER DATABASE {url.database} SET synchronous_commit = off"))
        engine.dispose()
        yield engine
    finally:
        engine.dispose()
        admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
        with admin.connect() as connection:
            connection.execute(text(f"DROP DATABASE IF EXISTS {url.database} WITH (FORCE)"))
        admin.dispose()


@pytest.fixture
def db(test_engine, monkeypatch):
    """A session on empty tables. Reference tables filled by migrations are kept."""
    from sqlalchemy import text
    from sqlalchemy.orm import Session

    from app.db import session as session_module
    from app.db.models import Base

    monkeypatch.setattr(session_module, "get_engine", lambda: test_engine)
    with test_engine.begin() as connection:
        # Much faster on Windows than TRUNCATE, which recreates every table's files.
        # The activity log refuses deletion, so its trigger rests while the tables are emptied.
        connection.execute(text("ALTER TABLE audit_log DISABLE TRIGGER USER"))
        for table in reversed(Base.metadata.sorted_tables):
            if not table.info.get("reference"):
                connection.execute(table.delete())
        connection.execute(text("ALTER TABLE audit_log ENABLE TRIGGER USER"))
    with Session(test_engine, expire_on_commit=False) as session:
        yield session


class FakeAuth:
    """Token "alice" signs in as uid "alice"; "alice:old" signed in an hour ago."""

    def __init__(self):
        self.deleted = []
        self.revocation_checks = []
        self.fail_delete = False

    def verify(self, token, *, check_revoked=False):
        from app.services.auth_provider import Identity, InvalidToken

        self.revocation_checks.append(check_revoked)
        uid, _, flag = token.partition(":")
        if uid == "bad":
            raise InvalidToken
        signed_in = int(time.time()) - (3600 if flag == "old" else 10)
        return Identity(uid, f"{uid}@example.com", signed_in)

    def delete_user(self, uid):
        if self.fail_delete:
            raise RuntimeError("identity service down")
        self.deleted.append(uid)


@pytest.fixture
def auth():
    from app.dependencies import auth_provider
    from app.main import app

    fake = FakeAuth()
    app.dependency_overrides[auth_provider] = lambda: fake
    yield fake
    app.dependency_overrides.clear()


@pytest.fixture
def call(auth):
    """call("GET", "/path", user="alice", json=...) against the real app."""
    import asyncio

    from app.main import app

    def send(method, path, user=None, **kwargs):
        headers = {"Authorization": f"Bearer {user}"} if user else {}

        async def run():
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                return await client.request(method, path, headers=headers, **kwargs)

        return asyncio.run(run())

    return send
