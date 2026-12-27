"""Forecasts on a 0.1 degree grid, cached in PostgreSQL.

Nearby farms share a cell, so the provider is called once per cell and not per visitor.
"""

import logging
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any, Protocol
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.models import WeatherCell, WeatherDaily, WeatherHourly

logger = logging.getLogger("app.weather")
PAKISTAN = ZoneInfo("Asia/Karachi")
FRESH_FOR = timedelta(hours=3)
FORECAST_DAYS = 7
PAST_DAYS = 7


class WeatherUnavailable(Exception):
    pass


@dataclass(frozen=True)
class DailyWeather:
    day: date
    temp_min_c: float | None
    temp_max_c: float | None
    rain_mm: float | None
    rain_probability: int | None
    wind_max_kmh: float | None
    et0_mm: float | None
    weather_code: int | None


@dataclass(frozen=True)
class HourlyWeather:
    at: datetime
    temp_c: float | None
    humidity_pct: float | None
    rain_mm: float | None


class WeatherProvider(Protocol):
    name: str
    attribution: str
    url: str

    def fetch(
        self, latitude: float, longitude: float
    ) -> tuple[list[DailyWeather], list[HourlyWeather]]: ...


class OpenMeteo:
    """Free for non-commercial use with attribution (CC BY 4.0)."""

    name = "open-meteo"
    attribution = "Open-Meteo.com"
    url = "https://open-meteo.com/"
    _endpoint = "https://api.open-meteo.com/v1/forecast"
    _daily = {
        "temp_min_c": "temperature_2m_min",
        "temp_max_c": "temperature_2m_max",
        "rain_mm": "precipitation_sum",
        "rain_probability": "precipitation_probability_max",
        "wind_max_kmh": "wind_speed_10m_max",
        "et0_mm": "et0_fao_evapotranspiration",
        "weather_code": "weather_code",
    }
    _hourly = {
        "temp_c": "temperature_2m",
        "humidity_pct": "relative_humidity_2m",
        "rain_mm": "precipitation",
    }

    def fetch(
        self, latitude: float, longitude: float
    ) -> tuple[list[DailyWeather], list[HourlyWeather]]:
        params: dict[str, Any] = {
            "latitude": latitude,
            "longitude": longitude,
            "daily": ",".join(self._daily.values()),
            "hourly": ",".join(self._hourly.values()),
            "timezone": "Asia/Karachi",
            "forecast_days": FORECAST_DAYS,
            "past_days": PAST_DAYS,
        }
        try:
            response = httpx.get(self._endpoint, params=params, timeout=15)
            response.raise_for_status()
            return self.parse(response.json())
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            raise WeatherUnavailable(repr(exc)) from exc

    def parse(self, body: dict) -> tuple[list[DailyWeather], list[HourlyWeather]]:
        daily, hourly = body["daily"], body["hourly"]
        days = [
            DailyWeather(
                day=date.fromisoformat(day),
                **{field: daily[source][i] for field, source in self._daily.items()},
            )
            for i, day in enumerate(daily["time"])
        ]
        hours = [
            HourlyWeather(
                at=datetime.fromisoformat(at).replace(tzinfo=PAKISTAN),
                **{field: hourly[source][i] for field, source in self._hourly.items()},
            )
            for i, at in enumerate(hourly["time"])
        ]
        if not days:
            raise ValueError("empty forecast")
        return days, hours


provider: WeatherProvider = OpenMeteo()


def cell_for(db: Session, latitude: float, longitude: float) -> WeatherCell:
    position = {"lat10": round(latitude * 10), "lon10": round(longitude * 10)}
    db.execute(insert(WeatherCell).values(**position).on_conflict_do_nothing())
    return db.scalars(select(WeatherCell).filter_by(**position)).one()


def _upsert(db: Session, model: type, key: str, cell_id: int, rows: Sequence[Any]) -> None:
    if not rows:
        return
    statement = insert(model).values([{"cell_id": cell_id, **asdict(row)} for row in rows])
    changed = {name: statement.excluded[name] for name in asdict(rows[0]) if name != key}
    db.execute(statement.on_conflict_do_update(index_elements=["cell_id", key], set_=changed))


def refresh_cell(db: Session, cell: WeatherCell, source: WeatherProvider | None = None) -> None:
    """Fetch and store one cell. Raises WeatherUnavailable and changes nothing on failure."""
    source = source or provider
    days, hours = source.fetch(cell.lat10 / 10, cell.lon10 / 10)
    now = datetime.now(UTC)
    _upsert(db, WeatherDaily, "day", cell.id, days)
    _upsert(db, WeatherHourly, "at", cell.id, hours)
    # Hourly rows are only needed for recent-weather features; daily history is kept.
    db.execute(
        delete(WeatherHourly).where(
            WeatherHourly.cell_id == cell.id,
            WeatherHourly.at < now - timedelta(days=PAST_DAYS + 1),
        )
    )
    cell.provider = source.name
    cell.fetched_at = now


def forecast(db: Session, latitude: float, longitude: float) -> dict:
    cell = cell_for(db, latitude, longitude)
    fresh = cell.fetched_at and datetime.now(UTC) - cell.fetched_at < FRESH_FOR
    if not fresh:
        try:
            refresh_cell(db, cell)
        except WeatherUnavailable as exc:
            logger.warning("weather provider failed", extra={"reason": str(exc)})
            if cell.fetched_at is None:
                raise
    db.commit()
    assert cell.fetched_at is not None
    today = datetime.now(PAKISTAN).date()
    days = db.scalars(
        select(WeatherDaily)
        .where(WeatherDaily.cell_id == cell.id, WeatherDaily.day >= today)
        .order_by(WeatherDaily.day)
        .limit(FORECAST_DAYS)
    ).all()
    if not days:
        raise WeatherUnavailable("the stored forecast has expired")
    return {
        "days": [
            {
                "date": item.day.isoformat(),
                "minC": item.temp_min_c,
                "maxC": item.temp_max_c,
                "rainMm": item.rain_mm,
                "rainChance": item.rain_probability,
                "windKmh": item.wind_max_kmh,
                "code": item.weather_code,
            }
            for item in days
        ],
        "fetchedAt": cell.fetched_at.isoformat(),
        "stale": datetime.now(UTC) - cell.fetched_at >= FRESH_FOR,
        "source": {"name": provider.attribution, "url": provider.url},
    }
