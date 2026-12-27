import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Tests must never see the developer's real credentials. `load_dotenv` does not replace
# variables that already exist, so blank values here win over the root .env file.
for name in (
    "OPENROUTER_API_KEY",
    "ANTHROPIC_API_KEY",
    "FIREBASE_PROJECT_ID",
    "FIREBASE_CLIENT_EMAIL",
    "FIREBASE_PRIVATE_KEY",
    "TURNSTILE_SECRET_KEY",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "GOOGLE_CLOUD_PROJECT",
):
    os.environ[name] = ""
os.environ["APP_ENV"] = "development"
os.environ["OPENROUTER_MODELS"] = "google/gemini-3.8-flash,deepseek/deepseek-v4-flash"


@pytest.fixture(autouse=True)
def isolated_advisor(tmp_path, monkeypatch):
    """Each test gets its own guest database and a fresh rate limiter."""
    from app.routes import advisor
    from app.services.advisor_store import GuestDatabase
    from app.services.rate_limit import SlidingWindowRateLimiter

    database = GuestDatabase(tmp_path / "guests.sqlite3")
    monkeypatch.setattr(advisor, "guest_database", lambda: database)
    monkeypatch.setattr("app.main.guest_database", lambda: database)
    monkeypatch.setattr(advisor, "rate_limiter", SlidingWindowRateLimiter(1000, 60_000))
    return database
