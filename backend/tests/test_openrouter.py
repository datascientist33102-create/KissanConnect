import asyncio
from types import SimpleNamespace

import httpx
import pytest

from app.services import openrouter
from app.services.openrouter import (
    AdvisorProviderError,
    EmptyCompletionError,
    _answer_from_openrouter,
    chat_payload,
)


def test_openrouter_request_uses_ordered_model_fallbacks():
    payload = chat_payload("system rules", [{"role": "user", "content": "Hello"}])

    assert payload["models"]
    assert len(payload["models"]) > 1
    assert payload["provider"] == {"allow_fallbacks": True}
    assert payload["messages"][0] == {"role": "system", "content": "system rules"}


def test_model_fallback_request_has_at_most_three_models():
    assert len(chat_payload("system", [])["models"]) <= 3


@pytest.fixture
def provider(monkeypatch):
    """Answers every request with one response and keeps the requests."""
    sent = []
    real_client = httpx.AsyncClient

    def use(response):
        def answer(request):
            sent.append(request)
            return response

        transport = httpx.MockTransport(answer)
        monkeypatch.setattr(
            openrouter.httpx, "AsyncClient", lambda **_: real_client(transport=transport)
        )
        return sent

    return use


@pytest.mark.parametrize(
    "complete", [openrouter._complete_openrouter, openrouter._complete_anthropic]
)
def test_error_text_of_a_provider_is_dropped(provider, complete):
    provider(httpx.Response(401, json={"error": {"message": "Key secret-value of account 7"}}))
    with pytest.raises(AdvisorProviderError, match=r"returned HTTP 401\.$"):
        asyncio.run(complete("system", []))


def test_the_request_does_not_name_this_project(provider):
    sent = provider(httpx.Response(200, json={"choices": [{"message": {"content": "Hi"}}]}))
    assert asyncio.run(openrouter._complete_openrouter("system", [])) == "Hi"
    assert "x-title" not in sent[0].headers and "http-referer" not in sent[0].headers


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


def test_provider_error_lists_failures_without_exposing_credentials(monkeypatch):
    monkeypatch.setattr(
        openrouter,
        "settings",
        SimpleNamespace(
            openrouter_api_key="secret-openrouter-test",
            openrouter_models=("model/one", "model/two"),
            anthropic_api_key="secret-anthropic-test",
            anthropic_model="claude-haiku-test",
        ),
    )

    async def fail_openrouter(_system, _messages):
        raise AdvisorProviderError("returned HTTP 402")

    async def fail_anthropic(_system, _messages):
        raise AdvisorProviderError("returned HTTP 401")

    monkeypatch.setattr(openrouter, "_complete_openrouter", fail_openrouter)
    monkeypatch.setattr(openrouter, "_complete_anthropic", fail_anthropic)

    try:
        asyncio.run(openrouter.complete_chat("system", [{"role": "user", "content": "Hi"}]))
    except AdvisorProviderError as exc:
        message = str(exc)
    else:
        raise AssertionError("Expected all configured providers to fail.")

    assert "OpenRouter: returned HTTP 402" in message
    assert "Anthropic: returned HTTP 401" in message
    assert "secret-openrouter-test" not in message
    assert "secret-anthropic-test" not in message


def test_empty_completion_is_retried_once(monkeypatch):
    # Reasoning models can spend the whole token cap before writing an answer.
    monkeypatch.setattr(
        openrouter,
        "settings",
        SimpleNamespace(openrouter_api_key="test", anthropic_api_key=None),
    )
    replies = [EmptyCompletionError("empty"), "Second try"]

    async def reply(_system, _messages):
        result = replies.pop(0)
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(openrouter, "_complete_openrouter", reply)
    assert asyncio.run(openrouter.complete_chat("system", [])) == "Second try"


def test_token_cap_leaves_room_for_hidden_reasoning():
    assert chat_payload("system", [])["max_tokens"] >= 2000
