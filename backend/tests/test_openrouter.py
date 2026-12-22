from app.services.openrouter import _answer_from_response, chat_payload
from app.settings import settings


def test_openrouter_request_uses_ordered_model_fallbacks():
    payload = chat_payload("system rules", [{"role": "user", "content": "Hello"}])

    assert payload["models"] == list(settings.openrouter_models)
    assert len(payload["models"]) > 1
    assert payload["provider"] == {"allow_fallbacks": True}
    assert payload["messages"][0] == {"role": "system", "content": "system rules"}


def test_openrouter_completion_extracts_answer():
    body = {"choices": [{"message": {"content": "  A careful answer.  "}}]}

    assert _answer_from_response(body) == "A careful answer."
