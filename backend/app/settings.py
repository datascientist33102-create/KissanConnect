import os
import re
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


def database_address(value: str | None) -> str | None:
    """Accept an address as hosts show it, and name the driver this project uses. Neon also offers
    a shared connection ("-pooler"); it is not meant for the settings and locks used here."""
    if value is None:
        return None
    value = re.sub(r"^postgres(ql)?://", "postgresql+psycopg://", value.strip())
    return re.sub(r"-pooler(?=\.[\w.-]*neon\.tech)", "", value)


# Vetted advisor models. Adding one is a reviewed code change, not just an .env edit.
ALLOWED_OPENROUTER_MODELS = frozenset(
    {"google/gemini-3.8-flash", "openai/gpt-5.4-mini", "deepseek/deepseek-v4-flash"}
)
# Free models: no cost, but their hosts are often busy, may keep what is sent, and can withdraw a
# model at any time. FREE_ROUTER even picks a different model each time. Osama chose, knowing
# this, to allow them for the advisor and photo check in production too (DECISIONS.md, 90) --
# never for pest-alert wording, which goes out to many farmers unprompted (see
# _allowed_alert_models).
FREE_ROUTER = "openrouter/free"
FREE_OPENROUTER_MODELS = frozenset(
    {
        FREE_ROUTER,
        "z-ai/glm-5.3:free",
        "prime-intellect/intellect-4:free",
        "google/gemma-4-31b-it:free",
    }
)
# Who may look at a farmer's photo: the models above that accept pictures, plus free ones that
# do, since a free host is often busy or briefly down.
ALLOWED_PHOTO_MODELS = frozenset({"google/gemini-3.8-flash", "openai/gpt-5.4-mini"})
FREE_PHOTO_MODELS = frozenset(
    {
        "google/gemma-4-31b-it:free",
        "nvidia/nemotron-3.5-super-vl:free",
        "particle-ai/particle-1:free",
    }
)
ALERT_TEXT_PROVIDERS = ("anthropic", "openrouter")


def is_free_model(model: str) -> bool:
    """True for a free OpenRouter model: no cost, but a host may keep what is sent."""
    return model == FREE_ROUTER or model.endswith(":free")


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
    database_url: str | None = database_address(configured_value("DATABASE_URL"))
    openrouter_api_key: str | None = configured_value("OPENROUTER_API_KEY")
    openrouter_models: tuple[str, ...] = tuple(
        model.strip()
        for model in os.getenv(
            "OPENROUTER_MODELS",
            "google/gemini-3.8-flash,deepseek/deepseek-v4-flash",
        ).split(",")
        if model.strip()
    )
    anthropic_api_key: str | None = configured_value("ANTHROPIC_API_KEY")
    anthropic_model: str = os.getenv("ANTHROPIC_MODEL", "claude-haiku-5-5")
    # Who words the pest alerts: always one pinned model, never a chain.
    alert_text_provider: str = os.getenv("ALERT_TEXT_PROVIDER") or "anthropic"
    alert_text_openrouter_model: str = (
        os.getenv("ALERT_TEXT_OPENROUTER_MODEL") or "google/gemini-3.8-flash"
    )
    firebase_project_id: str | None = configured_value("FIREBASE_PROJECT_ID")
    firebase_client_email: str | None = configured_value("FIREBASE_CLIENT_EMAIL")
    firebase_private_key: str | None = configured_value("FIREBASE_PRIVATE_KEY")
    # Pictures of fields and other files the server makes. Never inside the git repository.
    data_dir: Path = Path(os.getenv("DATA_DIR") or PROJECT_ROOT / "data")
    # A free host has little memory and loses its files at every restart. Then pictures also go
    # into the database, and satellite images are read one by one. Render sets RENDER itself.
    small_host: bool = (os.getenv("SMALL_HOST") or os.getenv("RENDER")) == "true"
    # Optional free keys for the fallback satellite source (dataspace.copernicus.eu).
    cdse_s3_access_key: str | None = configured_value("CDSE_S3_ACCESS_KEY")
    cdse_s3_secret_key: str | None = configured_value("CDSE_S3_SECRET_KEY")
    # Official weekly pest reports to look at. Only agripunjab.punjab.gov.pk is accepted.
    pest_report_urls: tuple[str, ...] = tuple(
        url.strip() for url in os.getenv("PEST_REPORT_URLS", "").split(",") if url.strip()
    )
    # Web push. `python -m app.services.push setup mailto:...` writes both into .env.
    vapid_private_key: str | None = configured_value("VAPID_PRIVATE_KEY")
    vapid_subject: str | None = configured_value("VAPID_SUBJECT")
    amis_url: str = os.getenv("AMIS_URL", "https://amis.pk/")
    advisor_daily_limit: int = int(os.getenv("ADVISOR_DAILY_LIMIT", "30"))
    advisor_guest_daily_limit: int = int(os.getenv("ADVISOR_GUEST_DAILY_LIMIT", "10"))
    advisor_guest_total_daily_limit: int = int(os.getenv("ADVISOR_GUEST_TOTAL_DAILY_LIMIT", "300"))
    # Who looks at the photos of farmers: up to three, tried in order if one fails or is busy.
    # PHOTO_MODEL (singular) still works for one model, kept for old .env files.
    photo_models: tuple[str, ...] = tuple(
        model.strip()
        for model in os.getenv(
            "PHOTO_MODELS", os.getenv("PHOTO_MODEL") or "google/gemini-3.8-flash"
        ).split(",")
        if model.strip()
    )
    photo_daily_limit: int = int(os.getenv("PHOTO_DAILY_LIMIT", "5"))
    turnstile_secret_key: str | None = configured_value("TURNSTILE_SECRET_KEY")
    # All requests of one network in five minutes.
    api_rate_limit: int = int(os.getenv("API_RATE_LIMIT", "1200"))
    rate_limit_max: int = int(os.getenv("RATE_LIMIT_MAX", "20"))
    rate_limit_window_ms: int = int(os.getenv("RATE_LIMIT_WINDOW_MS", "900000"))

    @property
    def image_readers(self) -> int:
        """How many satellite scenes are read at the same time."""
        return 2 if self.small_host else 4

    @property
    def is_production(self) -> bool:
        return self.environment != "development"

    @property
    def guest_advisor_enabled(self) -> bool:
        """Guests cost money, so outside development they need a CAPTCHA."""
        return self.turnstile_secret_key is not None or not self.is_production

    @property
    def photo_model(self) -> str:
        """The first photo model: what is logged and stored on the check's own row."""
        return self.photo_models[0]


def _allowed_alert_models(config: Settings) -> frozenset[str]:
    """Pest-alert wording goes out to many farmers unprompted, so it stays off free models in
    production, unlike the advisor and photo check (DECISIONS.md, 90)."""
    if config.is_production:
        return ALLOWED_OPENROUTER_MODELS
    return ALLOWED_OPENROUTER_MODELS | FREE_OPENROUTER_MODELS


def _validate_alert_text(config: Settings) -> None:
    if config.alert_text_provider not in ALERT_TEXT_PROVIDERS:
        raise ValueError("ALERT_TEXT_PROVIDER must be 'anthropic' or 'openrouter'.")
    model = config.alert_text_openrouter_model
    if config.alert_text_provider == "openrouter" and (
        model == FREE_ROUTER or model not in _allowed_alert_models(config)
    ):
        raise ValueError(
            "ALERT_TEXT_OPENROUTER_MODEL must be one pinned model that is allowed when "
            f"APP_ENV={config.environment}, not {model}"
        )


def _validate_photo_check(config: Settings) -> None:
    allowed = ALLOWED_PHOTO_MODELS | FREE_PHOTO_MODELS
    if not config.photo_models:
        raise ValueError("PHOTO_MODELS must contain at least one model ID.")
    if len(config.photo_models) > 3:
        raise ValueError("PHOTO_MODELS supports at most three model IDs.")
    rejected = [model for model in config.photo_models if model not in allowed]
    if rejected:
        raise ValueError(
            "PHOTO_MODELS has a model that does not accept pictures, or is not allowed: "
            + ", ".join(rejected)
        )
    if not 1 <= config.photo_daily_limit <= 100:
        raise ValueError("PHOTO_DAILY_LIMIT must be between 1 and 100")


def validate_settings(config: Settings) -> None:
    """Stop at start-up with a clear message instead of failing on a farmer's request."""
    if config.environment not in ("development", "production"):
        raise ValueError("APP_ENV must be 'development' or 'production'.")
    if config.is_production and config.database_url is None:
        raise ValueError("DATABASE_URL is required in production.")
    if config.database_url and not config.database_url.startswith("postgresql+psycopg://"):
        raise ValueError("DATABASE_URL must start with postgresql+psycopg://")
    if not 1 <= config.advisor_daily_limit <= 500:
        raise ValueError("ADVISOR_DAILY_LIMIT must be between 1 and 500")
    if not 1 <= config.advisor_guest_daily_limit <= config.advisor_guest_total_daily_limit:
        raise ValueError(
            "ADVISOR_GUEST_DAILY_LIMIT must be at least 1 and no more than "
            "ADVISOR_GUEST_TOTAL_DAILY_LIMIT."
        )
    if not config.openrouter_models:
        raise ValueError("OPENROUTER_MODELS must contain at least one model ID.")
    if len(config.openrouter_models) > 3:
        raise ValueError("OPENROUTER_MODELS supports at most three model IDs.")
    # The advisor's own chain may use free models in production too (DECISIONS.md, 90).
    allowed = ALLOWED_OPENROUTER_MODELS | FREE_OPENROUTER_MODELS
    rejected = [model for model in config.openrouter_models if model not in allowed]
    if rejected:
        raise ValueError(
            "OPENROUTER_MODELS has models that are not allowed: " + ", ".join(rejected)
        )
    _validate_alert_text(config)
    _validate_photo_check(config)
    if config.rate_limit_max < 1 or config.rate_limit_window_ms < 1:
        raise ValueError("RATE_LIMIT_MAX and RATE_LIMIT_WINDOW_MS must be positive integers.")
    if config.firebase_private_key and not all(
        (config.firebase_project_id, config.firebase_client_email)
    ):
        raise ValueError("Set all three Firebase service-account values together, or use ADC.")


settings = Settings()
validate_settings(settings)
