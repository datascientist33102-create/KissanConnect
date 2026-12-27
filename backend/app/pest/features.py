"""Turn stored weather and reports into the inputs of the risk engine."""

import math
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from geoalchemy2 import Geography
from sqlalchemy import cast, func, select
from sqlalchemy.orm import Session

from app.db.models import (
    District,
    FarmerReport,
    OfficialReport,
    OfficialReportRow,
    WeatherDaily,
    WeatherHourly,
)
from app.pest.engine import DayWeather
from app.pest.rules import Pest
from app.services.weather import PAKISTAN

DAYS_BACK = 7
DAYS_AHEAD = 7
REACH_M = 25_000
REPORT_DAYS = 14
OUTBREAK_M = 10_000
OUTBREAK_DAYS = 7
NIGHT_STARTS, NIGHT_ENDS = 20, 8  # Pakistan time


@dataclass(frozen=True)
class Hour:
    at: datetime
    humidity_pct: float | None


def _mean(values: Iterable[float | None]) -> float | None:
    known = [value for value in values if value is not None]
    return sum(known) / len(known) if len(known) >= 6 else None


def combine_weather(days: Iterable[WeatherDaily], hours: Iterable[Hour]) -> list[DayWeather]:
    daytime: dict[date, list[float | None]] = {}
    night: dict[date, list[float | None]] = {}
    for hour in hours:
        local = hour.at.astimezone(PAKISTAN)
        daytime.setdefault(local.date(), []).append(hour.humidity_pct)
        if local.hour >= NIGHT_STARTS:
            night.setdefault(local.date() + timedelta(days=1), []).append(hour.humidity_pct)
        elif local.hour < NIGHT_ENDS:
            night.setdefault(local.date(), []).append(hour.humidity_pct)
    return [
        DayWeather(
            day=item.day,
            min_c=item.temp_min_c,
            max_c=item.temp_max_c,
            humidity_pct=_mean(daytime.get(item.day, [])),
            night_humidity_pct=_mean(night.get(item.day, [])),
            rain_mm=item.rain_mm,
        )
        for item in days
    ]


def cell_weather(db: Session, cell_id: int, today: date) -> list[DayWeather]:
    first, last = today - timedelta(days=DAYS_BACK), today + timedelta(days=DAYS_AHEAD - 1)
    days = db.scalars(
        select(WeatherDaily)
        .where(WeatherDaily.cell_id == cell_id, WeatherDaily.day.between(first, last))
        .order_by(WeatherDaily.day)
    )
    hours = db.scalars(select(WeatherHourly).where(WeatherHourly.cell_id == cell_id))
    return combine_weather(days, [Hour(hour.at, hour.humidity_pct) for hour in hours])


@dataclass(frozen=True)
class Pressure:
    value: float
    reports: int
    districts: list[dict]


def regional_pressure(db: Session, pest: Pest, place, today: date) -> Pressure:
    """Official figures and verified farmer reports nearby; closer and newer count more.

    `place` is a geometry column expression, so that the database measures the distances.
    """
    outline = func.coalesce(
        District.boundary,
        func.ST_SetSRID(func.ST_Point(District.longitude, District.latitude), 4326),
    )
    distance = func.ST_Distance(cast(outline, Geography), cast(place, Geography))
    since = today - timedelta(days=REPORT_DAYS)
    rows = db.execute(
        select(District.id, OfficialReport.week_end, OfficialReportRow.values, distance)
        .select_from(OfficialReportRow)
        .join(OfficialReport)
        .join(District, District.id == OfficialReportRow.district_id)
        .where(
            OfficialReportRow.status == "approved",
            OfficialReport.crop == pest.crop,
            OfficialReport.week_end.between(since, today),
            distance <= REACH_M,
        )
        .order_by(OfficialReport.week_end.desc())
    ).all()
    value = 0.0
    districts: dict[str, dict] = {}
    for district, week_end, values, metres in rows:
        measure = values.get(pest.report_measure)
        if measure is None or district in districts:  # keep each district's newest report
            continue
        weight = _weight(metres, (today - week_end).days)
        value = max(value, weight * min(1.0, measure / pest.report_scale))
        districts[district] = {
            "district": district,
            "percent": measure,
            "weekEnd": week_end.isoformat(),
        }
    seen = db.execute(
        select(
            FarmerReport.created_at,
            func.ST_Distance(cast(FarmerReport.place, Geography), cast(place, Geography)),
        ).where(
            FarmerReport.status == "approved",
            FarmerReport.confirmed_pest == pest.id,
            func.date(FarmerReport.created_at).between(since, today),
            func.ST_DWithin(cast(FarmerReport.place, Geography), cast(place, Geography), REACH_M),
        )
    ).all()
    for created, metres in seen:
        value += 0.5 * _weight(metres, max(0, (today - created.date()).days))
    return Pressure(min(1.0, value), len(districts) + len(seen), list(districts.values()))


def _weight(metres: float, age_days: int) -> float:
    return math.exp(-metres / REACH_M) * (1 - age_days / (2 * REPORT_DAYS))


def verified_nearby(db: Session, crop: str, place, today: date) -> dict[str, int]:
    """Verified farmer reports within ten kilometres this week, counted per pest."""
    rows = db.execute(
        select(FarmerReport.confirmed_pest, func.count())
        .where(
            FarmerReport.status == "approved",
            FarmerReport.crop == crop,
            FarmerReport.confirmed_pest.is_not(None),
            func.date(FarmerReport.created_at) >= today - timedelta(days=OUTBREAK_DAYS),
            func.ST_DWithin(
                cast(FarmerReport.place, Geography), cast(place, Geography), OUTBREAK_M
            ),
        )
        .group_by(FarmerReport.confirmed_pest)
    )
    return {pest: count for pest, count in rows if pest}
