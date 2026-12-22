import httpx

from app.settings import settings

OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"


class OpenRouterError(Exception):
    pass


def chat_payload(system: str, messages: list[dict]) -> dict:
    return {
        "models": list(settings.openrouter_models),
        "messages": [{"role": "system", "content": system}, *messages],
        "max_tokens": 700,
        "provider": {"allow_fallbacks": True},
    }


def _answer_from_response(body: dict) -> str:
    try:
        content = body["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise OpenRouterError("OpenRouter returned an invalid completion.") from exc
    if isinstance(content, str):
        answer = content.strip()
    elif isinstance(content, list):
        answer = "\n".join(
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        ).strip()
    else:
        answer = ""
    if not answer:
        raise OpenRouterError("OpenRouter returned an empty completion.")
    return answer


async def complete_chat(system: str, messages: list[dict]) -> str:
    if settings.openrouter_api_key is None:
        raise OpenRouterError("OpenRouter API key is not configured.")
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            response = await client.post(
                OPENROUTER_CHAT_URL,
                headers={
                    "Authorization": f"Bearer {settings.openrouter_api_key}",
                    "Content-Type": "application/json",
                    "HTTP-Referer": "http://localhost:5173",
                    "X-Title": "KisanConnect",
                },
                json=chat_payload(system, messages),
            )
            response.raise_for_status()
            body = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise OpenRouterError("OpenRouter request failed.") from exc
    return _answer_from_response(body)
