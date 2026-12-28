"""What a hostile or broken client can try against every route."""

import asyncio
import dataclasses
from uuid import uuid4

import httpx
import pytest
from fastapi.routing import APIRoute
from test_pest import add_field

from app.main import app, create_app
from app.settings import settings

# Everything else must refuse a visitor who is not signed in.
PUBLIC = {
    "GET /api/health",
    "GET /api/v1/accuracy",
    "GET /api/v1/cotton/heat",
    "GET /api/v1/districts",
    "GET /api/v1/districts/outlines",
    "GET /api/ready",
    "GET /api/v1/growth",
    "GET /api/v1/mandi",
    "GET /api/v1/mandi/history",
    "GET /api/v1/official-alerts",
    "GET /api/v1/outlook",
    "GET /api/v1/outlook/map",
    "GET /api/v1/outlook/nights",
    "GET /api/v1/outlook/weather",
    "GET /api/v1/pest/catalog",
    "GET /api/v1/pest/risk-map",
    "GET /api/v1/push/key",
    "GET /api/v1/satellite/districts",
    "GET /api/v1/satellite/districts/{district_id}",
    "GET /api/v1/satellite/districts/{district_id}/picture",
    "GET /api/v1/schemes",
    "GET /api/v1/weather",
    "GET /api/v1/weather/districts",
    "POST /api/v1/contact",
}
# Open to guests, behind a CAPTCHA and a daily limit of their own.
GUEST = "/api/advisor"


def all_routes(routes=None):
    for route in app.routes if routes is None else routes:
        if isinstance(route, APIRoute):
            yield from ((method, route.path) for method in route.methods)
        elif hasattr(route, "original_router"):
            yield from all_routes(route.original_router.routes)


def test_every_route_is_public_on_purpose_or_needs_a_sign_in(db, call):
    seen = set()
    for method, path in all_routes():
        name = f"{method} {path}"
        seen.add(name)
        if name in PUBLIC or path.startswith(GUEST):
            continue
        for part in path.split("/"):
            if part.startswith("{"):
                path = path.replace(part, str(uuid4()))
        status = call(method, path, json={}).status_code
        assert status == 401, f"{name} answered {status} to a stranger"
    assert PUBLIC <= seen, "the list above names a route that does not exist"
    assert len(seen) > 35


BAD_TEXTS = [
    "zero\x00byte",
    "half \ud83d character",
    "'; DROP TABLE users; --",
    "%s%n{0}",
    "💧" * 40,
]


@pytest.mark.parametrize("text", BAD_TEXTS)
def test_strange_text_is_stored_as_it_is_or_refused(db, call, text):
    import json

    field = add_field(call)
    path = f"/api/v1/fields/{field['id']}"
    body = json.dumps({"name": text})
    answer = call("PATCH", path, user="alice", content=body)
    if answer.status_code == 200:
        assert answer.json()["name"] == text
    else:
        assert answer.status_code == 422 and answer.json()["code"] == "invalid_request"
    assert call("GET", "/api/v1/fields", user="alice").status_code == 200
    contact = {"name": text, "email": "a@example.com", "message": text * 3}
    assert call("POST", "/api/v1/contact", content=json.dumps(contact)).status_code in (202, 422)


def test_strange_addresses_are_not_server_errors(db, call):
    for path in (
        "/api/v1/pest/risk-map?pest=%00",
        "/api/v1/pest/risk-map?pest=wheat_aphid&day=9999-99-99",
        "/api/v1/outlook?district=%00",
        "/api/v1/outlook/map?pest=wheat_aphid&day=9999-99-99",
        "/api/v1/outlook/weather?district=%00",
        "/api/v1/satellite/districts/%00",
        "/api/v1/satellite/districts/%00/picture",
        "/api/v1/official-alerts?province=%00",
        "/api/v1/mandi/history?commodity=%00&market=%00&unit=x",
        "/api/v1/weather?district=%00",
        "/api/v1/weather?latitude=nan&longitude=inf",
        "/api/v1/fields/..%2f..%2fetc/evidence/passwd",
        "/api/v1/alerts?language=../../x",
    ):
        assert call("GET", path, user="alice").status_code < 500, path


def test_one_network_cannot_flood_the_api():
    small = create_app(dataclasses.replace(settings, api_rate_limit=3))

    async def ask(times, path):
        transport = httpx.ASGITransport(app=small)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return [await client.get(path) for _ in range(times)]

    answers = asyncio.run(ask(5, "/api/v1/push/key"))
    assert [answer.status_code for answer in answers] == [200, 200, 200, 429, 429]
    assert answers[-1].json()["code"] == "rate_limited" and int(answers[-1].headers["retry-after"])
    assert "x-request-id" in answers[-1].headers
    monitoring = asyncio.run(ask(5, "/api/health"))
    assert {answer.status_code for answer in monitoring} == {200}


def test_answers_cannot_run_in_a_browser(call):
    headers = call("GET", "/api/health").headers
    assert headers["content-security-policy"].startswith("default-src 'none'")
    assert headers["x-content-type-options"] == "nosniff"
    assert headers["cache-control"] == "no-store"
