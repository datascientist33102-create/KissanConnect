import httpx

from app.settings import settings

OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"


class AdvisorProviderError(Exception):
    pass


def chat_payload(system: str, messages: list[dict]) -> dict:
    return {
        "models": list(settings.openrouter_models),
        "messages": [{"role": "system", "content": system}, *messages],
        "max_tokens": 700,
        "provider": {"allow_fallbacks": True},
    }


def _answer_from_openrouter(body: dict) -> str:
    try:
        content = body["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise AdvisorProviderError("OpenRouter returned an invalid completion.") from exc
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
        raise AdvisorProviderError("OpenRouter returned an empty completion.")
    return answer


def _answer_from_anthropic(body: dict) -> str:
    answer = "\n".join(
        block.get("text", "")
        for block in body.get("content", [])
        if isinstance(block, dict) and block.get("type") == "text"
    ).strip()
    if not answer:
        raise AdvisorProviderError("Anthropic returned an empty completion.")
    return answer


async def _complete_openrouter(system: str, messages: list[dict]) -> str:
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            response = await client.post(
                OPENROUTER_CHAT_URL,
                headers={
                    "Authorization": f"Bearer {settings.openrouter_api_key}",
                    "Content-Type": "application/json",
                    "HTTP-Referer": "http://localhost:5173",
                    "X-Title": "KissanConnect",
                },
                json=chat_payload(system, messages),
            )
            response.raise_for_status()
            body = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise AdvisorProviderError("OpenRouter request failed.") from exc
    return _answer_from_openrouter(body)


async def _complete_anthropic(system: str, messages: list[dict]) -> str:
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            response = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.anthropic_api_key,
                    "anthropic-version": "2023-06-01",
                },
                json={
                    "model": settings.anthropic_model,
                    "max_tokens": 700,
                    "system": system,
                    "messages": messages,
                },
            )
            response.raise_for_status()
            body = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise AdvisorProviderError("Anthropic request failed.") from exc
    return _answer_from_anthropic(body)


async def complete_chat(system: str, messages: list[dict]) -> str:
    failures = []
    if settings.openrouter_api_key:
        try:
            return await _complete_openrouter(system, messages)
        except AdvisorProviderError as exc:
            failures.append(exc)
    if settings.anthropic_api_key:
        try:
            return await _complete_anthropic(system, messages)
        except AdvisorProviderError as exc:
            failures.append(exc)
    if failures:
        raise AdvisorProviderError("All configured advisor providers failed.") from failures[-1]
    raise AdvisorProviderError("No advisor provider API key is configured.")
