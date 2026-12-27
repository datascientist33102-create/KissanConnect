"""R-10: one safe error shape, hidden docs in production, and a real readiness check."""

import asyncio
from dataclasses import replace

import httpx

from app.main import app, create_app
from app.settings import settings


def get(target, path, **kwargs):
    async def send():
        transport = httpx.ASGITransport(app=target)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.get(path, **kwargs)

    return asyncio.run(send())


def assert_error(response, status, code):
    assert response.status_code == status
    body = response.json()
    assert set(body) == {"error", "code", "requestId"}
    assert body["code"] == code
    assert body["requestId"] == response.headers["X-Request-ID"]


def test_errors_share_one_shape():
    assert_error(get(app, "/api/nope"), 404, "not_found")
    assert_error(get(app, "/api/weather", params={"district": "Unknown"}), 400, "unknown_location")
    assert_error(get(app, "/api/advisor/history"), 401, "unauthenticated")


def test_validation_errors_do_not_echo_input():
    response = get(app, "/api/weather", params={"district": "<script>" * 20})
    assert_error(response, 422, "invalid_request")
    assert "script" not in response.text


def test_crash_is_reported_without_internals_and_keeps_cors():
    crashing = create_app(settings)

    @crashing.get("/api/crash")
    def crash():
        raise RuntimeError("database password is hunter2")

    origin = settings.allowed_origins[0]
    response = get(crashing, "/api/crash", headers={"Origin": origin})
    assert_error(response, 500, "internal_error")
    assert "hunter2" not in response.text
    assert response.headers["Access-Control-Allow-Origin"] == origin


def test_client_cannot_choose_the_request_id():
    response = get(app, "/api/health", headers={"X-Request-ID": "forged"})
    assert response.headers["X-Request-ID"] != "forged"


def test_docs_are_hidden_in_production():
    production = create_app(replace(settings, environment="production"))
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert get(app, path).status_code == 200
        assert get(production, path).status_code == 404


def test_ready_reports_checks_and_fails_when_storage_is_down(monkeypatch):
    monkeypatch.setattr("app.main.database_ok", lambda: True)
    body = get(app, "/api/ready").json()
    assert body["ok"] is True
    assert body["checks"] == {
        "database": True,
        "guestStorage": True,
        "advisorProvider": False,
        "firebase": False,
    }

    def broken():
        raise OSError("C:/secret/path")

    monkeypatch.setattr("app.main.guest_database", broken)
    response = get(app, "/api/ready")
    assert response.status_code == 503
    assert "secret" not in response.text
