from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import func, select, update

from app.db.models import WeatherCell, WeatherHourly
from app.jobs.maintenance import refresh_weather
from app.services import weather
from app.services.weather import (
    BATCH,
    DailyWeather,
    HourlyWeather,
    OpenMeteo,
    WeatherUnavailable,
)

PATH = "/api/v1/weather"


class FakeProvider:
    name = "fake"
    attribution = "Fake"
    url = "https://example.com"

    def __init__(self):
        self.calls = []
        self.batches = []
        self.down = False
        self.broken_batch = None
        self.rate_limited = 0  # raise WeatherRateLimited this many calls, then answer
        self.retry_after = None  # seconds the provider asks us to wait, or None

    def _maybe_rate_limit(self):
        if self.rate_limited > 0:
            self.rate_limited -= 1
            raise weather.WeatherRateLimited(self.retry_after)

    def fetch(self, latitude, longitude):
        self.calls.append((latitude, longitude))
        self._maybe_rate_limit()
        if self.down:
            raise WeatherUnavailable("secret provider detail")
        now = datetime.now(weather.PAKISTAN).replace(minute=0, second=0, microsecond=0)
        days = [
            DailyWeather(now.date() + timedelta(days=n), 8.0, 21.0, 0.0, 10, 9.0, 2.1, 1)
            for n in range(-7, 7)
        ]
        return days, [HourlyWeather(now + timedelta(hours=n), 12.0, 80.0, 0.0) for n in range(24)]

    def fetch_many(self, places):
        self.batches.append(len(places))
        self._maybe_rate_limit()
        if len(self.batches) == self.broken_batch:
            raise WeatherUnavailable("one bad answer")
        return [self.fetch(*place) for place in places]


@pytest.fixture
def provider(monkeypatch):
    fake = FakeProvider()
    monkeypatch.setattr(weather, "provider", fake)
    monkeypatch.setattr(weather, "_sleep", lambda seconds: None)  # no real waiting in tests
    return fake


def test_all_districts_have_both_names(db, call):
    districts = call("GET", f"{PATH}/districts").json()["districts"]
    assert len(districts) == 163
    assert set(districts[0]) == {"id", "en", "ur", "lat", "lon"}
    assert all(item["en"] and item["ur"] for item in districts)


def test_forecast_covers_seven_days_from_today(db, call, provider):
    body = call("GET", PATH, params={"district": "lahore"}).json()
    assert len(body["days"]) == 7
    assert body["days"][0]["date"] == datetime.now(weather.PAKISTAN).date().isoformat()
    assert body["stale"] is False
    assert body["source"]["name"] == "Fake"


def test_nearby_places_share_one_provider_call(db, call, provider):
    for lat, lon in ((31.52, 74.36), (31.54, 74.44)):
        assert call("GET", PATH, params={"lat": lat, "lon": lon}).status_code == 200
    assert provider.calls == [(31.5, 74.4)]


def test_old_forecast_is_labelled_stale_when_the_provider_is_down(db, call, provider):
    call("GET", PATH, params={"district": "lahore"})
    db.execute(update(WeatherCell).values(fetched_at=datetime.now(UTC) - timedelta(hours=5)))
    db.commit()
    provider.down = True
    assert call("GET", PATH, params={"district": "lahore"}).json()["stale"] is True


def test_no_data_at_all_is_an_honest_error(db, call, provider):
    provider.down = True
    response = call("GET", PATH, params={"district": "lahore"})
    assert (response.status_code, response.json()["code"]) == (502, "weather_unavailable")
    assert "secret" not in response.text


@pytest.mark.parametrize(
    ("params", "status"),
    [
        ({"district": "constructor"}, 404),
        ({}, 422),
        ({"lat": 31.5}, 422),
        ({"lat": 51.5, "lon": 0.1}, 422),
        ({"lat": "nan", "lon": 74}, 422),
    ],
)
def test_bad_locations_never_reach_the_provider(db, call, provider, params, status):
    assert call("GET", PATH, params=params).status_code == status
    assert provider.calls == []


def test_job_refreshes_districts_and_is_repeatable(db, provider):
    first = refresh_weather(db)
    hours = db.scalar(select(func.count()).select_from(WeatherHourly))
    cells = db.scalar(select(func.count()).select_from(WeatherCell))
    assert refresh_weather(db) == first == {"refreshed": cells, "failed": 0}
    assert db.scalar(select(func.count()).select_from(WeatherHourly)) == hours
    assert max(provider.batches) == BATCH and len(provider.batches) == 2 * -(-cells // BATCH)


def test_all_districts_stay_far_below_the_free_daily_limit(db, provider):
    """The provider allows 10,000 calls a day and counts every place in a request."""
    refresh_weather(db)
    assert 8 * len(provider.calls) < 1500


def test_job_stops_early_when_the_provider_is_down(db, provider):
    provider.down = True
    with pytest.raises(WeatherUnavailable):
        refresh_weather(db)
    assert len(provider.batches) == 2


def test_one_failed_batch_does_not_stop_the_others(db, provider):
    provider.broken_batch = 1
    counts = refresh_weather(db)
    assert counts["failed"] == BATCH and counts["refreshed"] > BATCH
    stored = select(func.count()).where(WeatherCell.fetched_at.is_not(None))
    assert db.scalar(stored) == counts["refreshed"]


def answer(day):
    daily = {name: [1] for name in OpenMeteo._daily.values()}
    hourly = {name: [1] for name in OpenMeteo._hourly.values()}
    return {"daily": {**daily, "time": [day]}, "hourly": {**hourly, "time": [f"{day}T00:00"]}}


def test_open_meteo_reads_one_place_and_several(monkeypatch):
    asked = []

    def get(url, params, timeout):
        asked.append((params["latitude"], params["longitude"]))
        days = [answer(f"2026-12-0{n + 1}") for n in range(params["latitude"].count(",") + 1)]
        body = days if len(days) > 1 else days[0]
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))

    monkeypatch.setattr(weather.httpx, "get", get)
    days, _ = OpenMeteo().fetch(31.5, 74.4)
    assert days[0].day.day == 1
    several = OpenMeteo().fetch_many([(31.5, 74.4), (24.9, 67.0)])
    assert [days[0].day.day for days, _ in several] == [1, 2]
    assert asked == [("31.5", "74.4"), ("31.5,24.9", "74.4,67.0")]


def test_open_meteo_reports_a_rate_limit_without_waiting(monkeypatch):
    """The HTTP layer never sleeps: it tells the caller the provider said to slow down."""
    slept = []
    monkeypatch.setattr(weather, "_sleep", slept.append)

    def get(url, params, timeout):
        return httpx.Response(429, headers={"Retry-After": "7"}, request=httpx.Request("GET", url))

    monkeypatch.setattr(weather.httpx, "get", get)
    with pytest.raises(weather.WeatherRateLimited) as caught:
        OpenMeteo().fetch_many([(31.5, 74.4)])
    assert caught.value.retry_after == 7.0  # it carries the provider's own ask
    assert slept == []


def test_the_job_waits_and_tries_again_after_a_rate_limit(db, provider, monkeypatch):
    waits = []
    monkeypatch.setattr(weather, "_sleep", waits.append)
    provider.rate_limited = 1  # the first call is refused, the retry succeeds
    provider.retry_after = 7
    counts = refresh_weather(db)
    assert counts["failed"] == 0  # every cell was refreshed in the end
    assert 7.0 in waits  # it waited exactly as the provider asked


def test_the_job_gives_up_after_too_many_rate_limits(db, provider, monkeypatch):
    monkeypatch.setattr(weather, "_sleep", lambda seconds: None)
    provider.rate_limited = 10_000  # the provider never lets us through
    with pytest.raises(WeatherUnavailable):
        refresh_weather(db)


def test_the_job_backs_off_further_each_time_without_a_retry_after(db, provider, monkeypatch):
    waits = []
    monkeypatch.setattr(weather, "_sleep", waits.append)
    provider.rate_limited = weather.RETRIES  # refused until the last try, no Retry-After given
    refresh_weather(db)
    backoff = [weather.RETRY_WAIT * (n + 1) for n in range(weather.RETRIES)]
    assert waits[: weather.RETRIES] == backoff  # a longer wait each time
    assert all(wait <= weather.MAX_RETRY_WAIT for wait in waits)


def test_a_reader_is_not_made_to_wait_when_the_provider_is_rate_limited(db, provider, monkeypatch):
    """The regression: a stale cell is served from storage at once, never after a wait."""
    refresh_weather(db)  # fill the cells
    cell = db.scalars(select(WeatherCell)).first()
    db.execute(
        update(WeatherCell)
        .where(WeatherCell.id == cell.id)
        .values(fetched_at=datetime.now(UTC) - timedelta(hours=5))  # now stale
    )
    db.commit()
    waits = []
    monkeypatch.setattr(weather, "_sleep", waits.append)
    provider.rate_limited = 10_000
    result = weather.forecast(db, cell.lat10 / 10, cell.lon10 / 10)
    assert result["stale"] is True  # the stored forecast was served
    assert waits == []  # the reader waited for nothing


def test_refresh_pauses_between_batches(db, provider, monkeypatch):
    waits = []
    monkeypatch.setattr(weather, "_sleep", waits.append)
    refresh_weather(db)
    batches = -(-db.scalar(select(func.count()).select_from(WeatherCell)) // BATCH)
    assert len(waits) == batches - 1  # a pause before every batch but the first
    assert all(wait == weather.BATCH_PAUSE for wait in waits)


def test_open_meteo_refuses_an_incomplete_answer(monkeypatch):
    def get(url, params, timeout):
        body = [answer("2026-12-01")]
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))

    monkeypatch.setattr(weather.httpx, "get", get)
    with pytest.raises(WeatherUnavailable):
        OpenMeteo().fetch_many([(31.5, 74.4), (24.9, 67.0)])


def test_open_meteo_rejects_an_empty_forecast():
    empty = {"daily": {"time": []}, "hourly": {"time": []}}
    with pytest.raises(ValueError, match="empty"):
        OpenMeteo().parse(empty)
