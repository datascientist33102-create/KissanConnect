from dataclasses import replace
from pathlib import Path

import pytest
from dotenv import dotenv_values

from app.settings import (
    FREE_OPENROUTER_MODELS,
    FREE_ROUTER,
    configured_value,
    database_address,
    settings,
    validate_settings,
)

PRODUCTION = {"environment": "production", "database_url": "postgresql+psycopg://x"}


def test_example_placeholders_are_not_treated_as_credentials(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "replace_with_your_openrouter_api_key")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "your_firebase_project_id")
    assert configured_value("OPENROUTER_API_KEY") is None
    assert configured_value("FIREBASE_PROJECT_ID") is None


def test_real_configuration_values_are_preserved(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-example-test-value")
    assert configured_value("OPENROUTER_API_KEY") == "sk-or-example-test-value"


def test_only_vetted_models_are_accepted():
    with pytest.raises(ValueError, match="unknown/model"):
        validate_settings(replace(settings, openrouter_models=("unknown/model",)))


@pytest.mark.parametrize("model", sorted(FREE_OPENROUTER_MODELS))
def test_free_models_are_allowed_for_the_advisor_in_every_environment(model):
    # alert_text_provider is pinned to "anthropic" so a locally configured free alert model (an
    # unrelated, still-restricted setting) cannot make this test depend on the local .env.
    free = replace(settings, openrouter_models=(model,), alert_text_provider="anthropic")
    validate_settings(free)
    validate_settings(replace(free, **PRODUCTION))


def test_alert_words_come_from_one_pinned_model():
    def check(provider, model, **changes):
        validate_settings(
            replace(
                settings,
                alert_text_provider=provider,
                alert_text_openrouter_model=model,
                **changes,
            )
        )

    pinned = "z-ai/glm-5.3:free"
    check("openrouter", pinned)
    check("openrouter", "google/gemini-3.8-flash", **PRODUCTION)
    for model in (FREE_ROUTER, "unknown/model", "", f"{pinned},google/gemini-3.8-flash"):
        with pytest.raises(ValueError, match="ALERT_TEXT_OPENROUTER_MODEL"):
            check("openrouter", model)
    with pytest.raises(ValueError, match="ALERT_TEXT_OPENROUTER_MODEL"):
        check("openrouter", pinned, **PRODUCTION)
    with pytest.raises(ValueError, match="ALERT_TEXT_PROVIDER"):
        check("someone", pinned)


def test_unknown_environment_is_rejected():
    # A typo such as "prod" must not silently leave development behaviour on.
    with pytest.raises(ValueError, match="APP_ENV"):
        validate_settings(replace(settings, environment="prod"))


def test_example_file_is_valid_for_production():
    example = Path(__file__).resolve().parents[2] / ".env.example"
    values = dotenv_values(example)
    models = tuple(values["OPENROUTER_MODELS"].split(","))
    validate_settings(
        replace(
            settings,
            **PRODUCTION,
            openrouter_models=models,
            alert_text_provider=values["ALERT_TEXT_PROVIDER"],
            alert_text_openrouter_model=values["ALERT_TEXT_OPENROUTER_MODEL"],
        )
    )


def test_production_needs_a_database():
    with pytest.raises(ValueError, match="DATABASE_URL"):
        validate_settings(replace(settings, environment="production", database_url=None))


@pytest.mark.parametrize(
    "given",
    [
        "postgresql://u:p-pooler@ep-a-b-1-pooler.c-2.eu-central-1.aws.neon.tech/db?sslmode=require",
        " postgres://u:p-pooler@ep-a-b-1.c-2.eu-central-1.aws.neon.tech/db?sslmode=require\n",
    ],
)
def test_a_database_address_may_be_pasted_as_the_host_shows_it(given):
    assert database_address(given) == (
        "postgresql+psycopg://u:p-pooler@ep-a-b-1.c-2.eu-central-1.aws.neon.tech/db?sslmode=require"
    )


def test_a_local_database_address_stays_as_it_is():
    local = "postgresql+psycopg://me:secret@127.0.0.1:5432/kissanconnect"
    assert database_address(local) == local
    assert database_address(None) is None
