import asyncio
from pathlib import Path

import httpx

from app.main import app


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


def test_advisor_requires_sign_in():
    response = asyncio.run(
        request("POST", "/api/advisor", json={"question": "Hello", "sessionId": "invalid"})
    )
    assert response.status_code == 401


def test_page_routes_are_separate_in_react_source():
    source = Path(__file__).resolve().parents[2] / "frontend" / "src" / "main.jsx"
    text = source.read_text(encoding="utf-8")
    for route in ("mandi", "weather", "calculator", "advisor", "account", "contact"):
        assert f'path="{route}"' in text
