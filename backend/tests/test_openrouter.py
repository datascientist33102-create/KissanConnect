import asyncio
from types import SimpleNamespace

from app.services import openrouter
from app.services.openrouter import AdvisorProviderError, _answer_from_openrouter, chat_payload


def test_openrouter_request_uses_ordered_model_fallbacks():
    payload = chat_payload("system rules", [{"role": "user", "content": "Hello"}])

    assert payload["models"]
    assert len(payload["models"]) > 1
    assert payload["provider"] == {"allow_fallbacks": True}
    assert payload["messages"][0] == {"role": "system", "content": "system rules"}


def test_openrouter_completion_extracts_answer():
    body = {"choices": [{"message": {"content": "  A careful answer.  "}}]}

    assert _answer_from_openrouter(body) == "A careful answer."


def test_anthropic_is_used_if_openrouter_chain_fails(monkeypatch):
    monkeypatch.setattr(
        openrouter,
        "settings",
        SimpleNamespace(
            openrouter_api_key="openrouter-test",
            openrouter_models=("model/one", "model/two"),
            anthropic_api_key="anthropic-test",
            anthropic_model="claude-haiku-test",
        ),
    )
    attempts = []

    async def fail_openrouter(_system, _messages):
        attempts.append("openrouter")
        raise AdvisorProviderError("test failure")

    async def answer_with_anthropic(_system, _messages):
        attempts.append("anthropic")
        return "Backup answer"

    monkeypatch.setattr(openrouter, "_complete_openrouter", fail_openrouter)
    monkeypatch.setattr(openrouter, "_complete_anthropic", answer_with_anthropic)

    answer = asyncio.run(openrouter.complete_chat("system", [{"role": "user", "content": "Hi"}]))

    assert answer == "Backup answer"
    assert attempts == ["openrouter", "anthropic"]
