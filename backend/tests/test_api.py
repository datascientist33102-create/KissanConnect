import asyncio
from dataclasses import replace
from pathlib import Path

import httpx

from app.main import app
from app.routes.advisor import current_user
from app.settings import settings


async def request(method: str, path: str, **kwargs):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.request(method, path, **kwargs)


def test_health_is_available():
    response = asyncio.run(request("GET", "/api/health"))
    assert response.status_code == 200
    assert response.json()["ok"] is True


def test_weather_rejects_unknown_city():
    response = asyncio.run(request("GET", "/api/weather", params={"district": "Unknown"}))
    assert response.status_code == 400


def test_advisor_allows_guest_requests_without_authentication():
    assert current_user(None) is None


def test_guest_can_use_advisor_without_authentication(monkeypatch):
    async def fake_complete_chat(system, messages):
        assert messages == [{"role": "user", "content": "How do I care for wheat?"}]
        return "Keep the soil evenly moist."

    monkeypatch.setattr(
        "app.routes.advisor.settings",
        replace(settings, openrouter_api_key="test-key"),
    )
    monkeypatch.setattr("app.routes.advisor.complete_chat", fake_complete_chat)
    response = asyncio.run(
        request(
            "POST",
            "/api/advisor",
            json={
                "question": "How do I care for wheat?",
                "sessionId": "7f8c9a85-8ebf-4de0-b185-6746c2d12852",
            },
        )
    )

    assert response.status_code == 200
    assert response.json()["answer"] == "Keep the soil evenly moist."


def test_page_routes_are_separate_in_react_source():
    source = Path(__file__).resolve().parents[2] / "frontend" / "src" / "main.jsx"
    text = source.read_text(encoding="utf-8")
    for route in ("mandi", "weather", "calculator", "advisor", "account", "contact"):
        assert f'path="{route}"' in text
