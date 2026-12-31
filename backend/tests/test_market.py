"""Mandi prices: one AMIS page per crop, and nothing shown that the source got wrong."""

from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import httpx
import pytest

from app.jobs.runner import run_job
from app.services import market
from app.services.market import MarketSourceError, parse_crop_page

# The real page of 31 December 2026, cut to 24 of its markets.
PAGE = (Path(__file__).parent / "fixtures" / "amis-wheat-2026-12-31.html").read_text("utf-8")
NOW = datetime.now(UTC)


def row(name, low, high, price):
    cells = "".join(f"<td>{value}</td>" for value in (name, "Graph", low, high, price, "-"))
    return f"<tr>{cells}</tr>"


def page(label, *rows, dated="31-12-2026", unit="Rs/100Kg"):
    return (
        f'<span id="ctl00_cphPage_lblMsg">{label}</span>'
        f'<span id="ctl00_cphPage_lblquintal">[ All Prices are in {unit} ]</span>'
        f"<table>{row(f'Dated:{dated}', 'Min', 'Max', 'FQP')}{''.join(rows)}</table>"
    )


def rate(price=3900, days_ago=0):
    today = NOW.astimezone(market.PAKISTAN).date()
    return {
        "market": "Okara",
        "crop": "Wheat",
        "unit": "100 kg",
        "price": price,
        "reported_on": today - timedelta(days=days_ago),
    }


def test_the_real_page_gives_the_fair_price_of_each_market_that_reported():
    rates, left_out = parse_crop_page(PAGE, "Wheat", "Wheat")
    prices = {r["market"]: r["price"] for r in rates}
    assert prices["Faisalabad"] == 14000
    assert prices["Rahim Yar Khan"] == 11250
    assert "Lahore" not in prices  # "-": it has not reported
    assert {(r["crop"], r["unit"], r["reported_on"]) for r in rates} == {
        ("Wheat", "100 kg", date(2026, 12, 31))
    }
    # Toba Tek Singh reported 850 to 9500: a typing error of the source.
    assert "Toba Tek Singh" not in prices and left_out == 1


def test_a_price_far_from_all_other_markets_is_left_out():
    usual = [row(f"{n} Town{n}", 3500, 3900, 3700) for n in range(1, 6)]
    odd = row("60 Hafizabad", 37000, 38000, 37500)
    rates, left_out = parse_crop_page(page("Cabbage", *usual, odd), "Cabbage", "Cabbage")
    assert len(rates) == 5 and left_out == 1


def test_bananas_are_priced_by_the_dozen_and_urdu_names_do_not_matter():
    fruit = page("Banana(DOZEN)", row("1 Lahore", 110, 130, 120))
    assert parse_crop_page(fruit, "Banana(DOZEN)", "Banana")[0][0]["unit"] == "dozen"
    grain = page("Barley(\u062c\u0648)", row("1 Lahore", "14,000", "14,500", "14,250"))
    assert parse_crop_page(grain, "Barley", "Barley")[0][0]["price"] == 14250


@pytest.mark.parametrize(
    "html",
    [
        page("Wheat Straw", row("1 Lahore", 1, 1, 1)),  # another crop under this number
        page("Wheat", row("1 Lahore", 1, 1, 1), unit="Rs/40Kg"),
        page("Wheat").replace("FQP", "Average"),
        "<p>Maintenance</p>",
    ],
)
def test_a_changed_page_is_refused(html):
    with pytest.raises(MarketSourceError):
        parse_crop_page(html, "Wheat", "Wheat")


def test_every_crop_has_its_own_name():
    names = [name for _label, name in market.CROPS.values()]
    assert len(names) == len(set(names))


@pytest.fixture
def amis(monkeypatch):
    """Pretend to be AMIS: an answer per crop number, or a fault. Counts the requests."""
    monkeypatch.setattr(market, "_sleep", lambda seconds: None)
    asked = []

    def use(answer):
        def fetch(_client, number):
            asked.append(number)
            result = answer(number)
            if isinstance(result, Exception):
                raise result
            return result

        monkeypatch.setattr(market, "fetch_page", fetch)
        return asked

    return use


def today_page(number):
    today = NOW.astimezone(market.PAKISTAN).strftime("%d-%m-%Y")
    return page(market.CROPS[number][0], row("4 Okara", 100, 120, 110), dated=today)


def test_the_job_stores_every_crop_and_survives_one_bad_page(db, call, amis):
    asked = amis(lambda n: MarketSourceError("HTTP 500") if n == 3 else today_page(n))
    assert run_job("ingest_mandi", market.ingest_mandi) is True
    assert asked == list(market.CROPS)
    body = call("GET", "/api/v1/mandi").json()
    assert body["status"] == "available"
    assert len(body["rates"]) == len(market.CROPS) - 1


def test_the_job_stops_early_when_the_site_is_down(db, amis):
    asked = amis(lambda n: MarketSourceError("timeout"))
    assert run_job("ingest_mandi", market.ingest_mandi) is False
    assert len(asked) == market.MAX_FAILED_PAGES


def test_the_request_goes_to_the_price_page_of_the_crop():
    sent = []

    def answer(request):
        sent.append(request)
        return httpx.Response(200, text="ok")

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        assert market.fetch_page(client, 17) == "ok"
    assert sent[0].url.scheme == "http"  # AMIS does not serve https
    assert sent[0].url.path == "/ViewPrices.aspx"
    assert sent[0].url.params["commodityId"] == "17"


def test_history_grows_and_the_newest_price_is_shown(db, call):
    market.store_rates(db, [rate(3800, days_ago=1)], NOW - timedelta(days=1))
    market.store_rates(db, [rate(3900)], NOW)
    market.store_rates(db, [rate(3950)], NOW)  # corrected later the same day
    db.commit()
    body = call("GET", "/api/v1/mandi").json()
    assert body["status"] == "available"
    assert [row["price"] for row in body["rates"]] == [3950]
    query = {"market": "Okara", "crop": "Wheat", "unit": "100 kg"}
    points = call("GET", "/api/v1/mandi/history", params=query).json()["points"]
    assert [point["price"] for point in points] == [3800, 3950]


def test_a_price_of_a_future_day_is_not_stored(db):
    assert market.store_rates(db, [rate(days_ago=-3)], NOW) == 0


def test_status_is_honest_when_empty_or_old(db, call):
    assert call("GET", "/api/v1/mandi").json()["status"] == "unavailable"
    market.store_rates(db, [rate(days_ago=3)], NOW - timedelta(hours=49))
    db.commit()
    assert call("GET", "/api/v1/mandi").json()["status"] == "stale"


def test_failed_download_keeps_old_prices_and_hides_details(db, call, monkeypatch):
    market.store_rates(db, [rate()], NOW)
    db.commit()

    def fail(*_args, **_kwargs):
        raise httpx.ConnectError("[Errno -2] Name or service not known")

    monkeypatch.setattr(market, "_sleep", lambda seconds: None)
    monkeypatch.setattr(market.httpx.Client, "get", fail)
    assert run_job("ingest_mandi", market.ingest_mandi) is False
    response = call("GET", "/api/v1/mandi")
    assert len(response.json()["rates"]) == 1
    assert "Errno" not in response.text
