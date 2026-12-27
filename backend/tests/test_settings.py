from dataclasses import replace
from pathlib import Path

import pytest
from dotenv import dotenv_values

from app.settings import configured_value, settings, validate_settings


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


def test_free_router_is_development_only():
    free = replace(settings, openrouter_models=("openrouter/free",))
    validate_settings(replace(free, environment="development"))
    with pytest.raises(ValueError, match="openrouter/free"):
        validate_settings(
            replace(free, environment="production", database_url="postgresql+psycopg://x")
        )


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
            environment="production",
            openrouter_models=models,
            database_url="postgresql+psycopg://x",
        )
    )


def test_production_needs_a_database():
    with pytest.raises(ValueError, match="DATABASE_URL"):
        validate_settings(replace(settings, environment="production", database_url=None))
