import asyncio
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest

from app.services import market
from app.services.market import parse_amis_tables


def test_market_parser_keeps_numeric_prices_and_source_metadata():
    fixture = Path(__file__).resolve().parent / "fixtures" / "amis-table.html"
    rates = parse_amis_tables(fixture.read_text(encoding="utf-8"))
    assert len(rates) == 2
    assert rates[0]["priceNumeric"] == 1234
    assert rates[0]["unit"] == "Rs / maund"
    assert rates[0]["reportedDate"] == "2026-12-20"


@pytest.fixture
def amis(monkeypatch):
    """Replace the AMIS request; returns a function that sets the next outcome."""
    monkeypatch.setattr(market, "_snapshot", {"rates": [], "fetchedAt": None, "error": None})
    monkeypatch.setattr(market, "_cache_time", None)
    real_client = httpx.AsyncClient

    def respond(handler):
        monkeypatch.setattr(
            market.httpx,
            "AsyncClient",
            lambda **_: real_client(transport=httpx.MockTransport(handler)),
        )

    return respond


def test_source_failure_hides_exception_text_and_keeps_status_when_cached(amis):
    def fail(_request):
        raise httpx.ConnectError("[Errno -2] Name or service not known")

    amis(fail)
    first = asyncio.run(market.get_current_rates())
    cached = asyncio.run(market.get_current_rates())
    assert first["error"] == "source_unreachable"
    assert "Errno" not in str(first)
    # The cached path used to drop `status`, so the page showed nothing at all.
    assert first["status"] == cached["status"] == "unavailable"


def test_unrecognised_page_is_reported_as_a_format_change(amis):
    amis(lambda _request: httpx.Response(200, text="<p>Maintenance</p>"))
    assert asyncio.run(market.get_current_rates())["error"] == "source_format_changed"


def test_rates_become_stale_after_48_hours():
    now = datetime.now(UTC)
    snapshot = {"rates": [{"crop": "x"}], "error": None}
    fresh = {**snapshot, "fetchedAt": (now - timedelta(hours=47)).isoformat()}
    old = {**snapshot, "fetchedAt": (now - timedelta(hours=49)).isoformat()}
    assert market._with_status(fresh, now)["status"] == "available"
    assert market._with_status(old, now)["status"] == "stale"
