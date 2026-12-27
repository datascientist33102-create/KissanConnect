from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest

from app.jobs.runner import run_job
from app.services import market
from app.services.market import parse_amis_tables


def test_market_parser_keeps_numeric_prices_and_source_metadata():
    fixture = Path(__file__).resolve().parent / "fixtures" / "amis-table.html"
    rates = parse_amis_tables(fixture.read_text(encoding="utf-8"))
    assert len(rates) == 2
    assert rates[0]["priceNumeric"] == 1234
    assert rates[0]["unit"] == "Rs / maund"
    assert rates[0]["reportedDate"] == "2026-12-20"


NOW = datetime.now(UTC)


def rate(price=3900, days_ago=0, **changes):
    reported = (NOW - timedelta(days=days_ago)).date().isoformat()
    row = {"market": "Okara", "crop": "Wheat", "unit": "Rs / 40 kg", "priceNumeric": price}
    return {**row, "reportedDate": reported, **changes}


def test_history_grows_and_the_newest_price_is_shown(db, call):
    market.store_rates(db, [rate(3800, days_ago=1)], NOW - timedelta(days=1))
    market.store_rates(db, [rate(3900)], NOW)
    market.store_rates(db, [rate(3950)], NOW)  # corrected later the same day
    db.commit()
    body = call("GET", "/api/v1/mandi").json()
    assert body["status"] == "available"
    assert [row["price"] for row in body["rates"]] == [3950]
    query = {"market": "Okara", "crop": "Wheat", "unit": "Rs / 40 kg"}
    points = call("GET", "/api/v1/mandi/history", params=query).json()["points"]
    assert [point["price"] for point in points] == [3800, 3950]


def test_incomplete_or_future_rows_are_not_stored(db):
    bad = [
        rate(unit=""),
        rate(reportedDate=""),
        rate(reportedDate="soon"),
        rate(days_ago=-3),
        rate(price=0),
    ]
    assert market.store_rates(db, bad, NOW) == {"stored": 0, "skipped": 5}


def test_status_is_honest_when_empty_or_old(db, call):
    assert call("GET", "/api/v1/mandi").json()["status"] == "unavailable"
    market.store_rates(db, [rate(days_ago=3)], NOW - timedelta(hours=49))
    db.commit()
    assert call("GET", "/api/v1/mandi").json()["status"] == "stale"


@pytest.mark.parametrize("text", ["27-12-2026", "27/12/2026", "2026-12-27", "27 Dec 2026"])
def test_common_date_formats(text):
    assert market.parse_report_date(text).isoformat() == "2026-12-27"


def test_failed_download_keeps_old_prices_and_hides_details(db, call, monkeypatch):
    market.store_rates(db, [rate()], NOW)
    db.commit()

    def fail(*_args, **_kwargs):
        raise httpx.ConnectError("[Errno -2] Name or service not known")

    monkeypatch.setattr(market.httpx, "get", fail)
    assert run_job("ingest_mandi", market.ingest_mandi) is False
    response = call("GET", "/api/v1/mandi")
    assert len(response.json()["rates"]) == 1
    assert "Errno" not in response.text


def test_changed_page_layout_fails_the_job(db, monkeypatch):
    monkeypatch.setattr(market, "fetch_page", lambda: "<p>Maintenance</p>")
    assert run_job("ingest_mandi", market.ingest_mandi) is False
