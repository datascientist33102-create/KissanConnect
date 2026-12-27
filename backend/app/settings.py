import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")


def configured_value(name: str) -> str | None:
    value = os.getenv(name)
    if not value or value.lower().startswith(("your_", "replace_with_")):
        return None
    return value


@dataclass(frozen=True)
class Settings:
    app_name: str = os.getenv("APP_NAME", "KissanConnect API")
    environment: str = os.getenv("APP_ENV", "development")
    allowed_origins: tuple[str, ...] = tuple(
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173"
        ).split(",")
        if origin.strip()
    )
    openrouter_api_key: str | None = configured_value("OPENROUTER_API_KEY")
    openrouter_models: tuple[str, ...] = tuple(
        model.strip()
        for model in os.getenv(
            "OPENROUTER_MODELS",
            "openrouter/free,google/gemini-3.8-flash,deepseek/deepseek-v4-flash",
        ).split(",")
        if model.strip()
    )
    anthropic_api_key: str | None = configured_value("ANTHROPIC_API_KEY")
    anthropic_model: str = os.getenv("ANTHROPIC_MODEL", "claude-haiku-5-5")
    firebase_project_id: str | None = configured_value("FIREBASE_PROJECT_ID")
    firebase_client_email: str | None = configured_value("FIREBASE_CLIENT_EMAIL")
    firebase_private_key: str | None = configured_value("FIREBASE_PRIVATE_KEY")
    amis_url: str = os.getenv("AMIS_URL", "https://amis.pk/")
    advisor_daily_limit: int = int(os.getenv("ADVISOR_DAILY_LIMIT", "30"))
    rate_limit_max: int = int(os.getenv("RATE_LIMIT_MAX", "20"))
    rate_limit_window_ms: int = int(os.getenv("RATE_LIMIT_WINDOW_MS", "900000"))


settings = Settings()

if not 1 <= settings.advisor_daily_limit <= 500:
    raise ValueError("ADVISOR_DAILY_LIMIT must be between 1 and 500")
if not settings.openrouter_models:
    raise ValueError("OPENROUTER_MODELS must contain at least one model ID.")
if len(settings.openrouter_models) > 3:
    raise ValueError("OPENROUTER_MODELS supports at most three model IDs.")
if settings.rate_limit_max < 1 or settings.rate_limit_window_ms < 1:
    raise ValueError("RATE_LIMIT_MAX and RATE_LIMIT_WINDOW_MS must be positive integers.")
if settings.firebase_private_key and not all(
    (settings.firebase_project_id, settings.firebase_client_email, settings.firebase_private_key)
):
    raise ValueError("Set all three Firebase service-account values together, or use ADC.")
