from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.db.models import District, WeatherCell, WeatherHourly
from app.jobs.maintenance import refresh_weather
from app.services import weather
from app.services.weather import DailyWeather, HourlyWeather, OpenMeteo, WeatherUnavailable

PATH = "/api/v1/weather"


class FakeProvider:
    name = "fake"
    attribution = "Fake"
    url = "https://example.com"

    def __init__(self):
        self.calls = []
        self.down = False

    def fetch(self, latitude, longitude):
        self.calls.append((latitude, longitude))
        if self.down:
            raise WeatherUnavailable("secret provider detail")
        now = datetime.now(weather.PAKISTAN).replace(minute=0, second=0, microsecond=0)
        days = [
            DailyWeather(now.date() + timedelta(days=n), 8.0, 21.0, 0.0, 10, 9.0, 2.1, 1)
            for n in range(-7, 7)
        ]
        return days, [HourlyWeather(now + timedelta(hours=n), 12.0, 80.0, 0.0) for n in range(24)]


@pytest.fixture
def provider(monkeypatch):
    fake = FakeProvider()
    monkeypatch.setattr(weather, "provider", fake)
    return fake


def test_all_36_districts_have_both_names(db, call):
    districts = call("GET", f"{PATH}/districts").json()["districts"]
    assert len(districts) == 36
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
    assert refresh_weather(db) == first == {"refreshed": 36, "failed": 0}
    assert db.scalar(select(func.count()).select_from(WeatherHourly)) == hours


def test_job_stops_early_when_the_provider_is_down(db, provider):
    provider.down = True
    with pytest.raises(WeatherUnavailable):
        refresh_weather(db)
    assert len(provider.calls) == 3


def test_district_points_are_in_pakistan(db):
    for district in db.scalars(select(District)):
        assert 27.7 < district.latitude < 34.1 and 69.3 < district.longitude < 75.4


def test_open_meteo_rejects_an_empty_forecast():
    empty = {"daily": {"time": []}, "hourly": {"time": []}}
    with pytest.raises(ValueError, match="empty"):
        OpenMeteo().parse(empty)
