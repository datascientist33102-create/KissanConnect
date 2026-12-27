"""Decide which alerts a field deserves today, and which of them are worth sending."""

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

from app.pest.engine import DayWeather, Risk
from app.pest.rules import Rules
from app.satellite.health import FULL_COVER_DAY, MAX_AGE_DAYS, RIPENING_DAY, Health

ORDER = ("info", "watch", "warning", "alert")
REPEAT_AFTER = timedelta(days=5)
COOLDOWN = timedelta(hours=48)
NOTICE_REPEAT_AFTER = timedelta(days=14)
RISE_FOR_ALERT = 15
OUTBREAK_REPORTS = 3
DRYING = -0.06  # change of leaf water (NDMI) in ten days
DRY_DAYS = 6
DRY_RAIN_MM = 2
STAGE_NOTICE_DAYS = 4
HAIL_CODES = (96, 99)


@dataclass(frozen=True)
class Candidate:
    category: str
    subject: str
    level: str
    evidence: dict[str, Any] = field(default_factory=dict)
    score: int | None = None
    confidence: float | None = None


@dataclass(frozen=True)
class Forecast:
    """What the hazard checks need of one coming day."""

    day: date
    min_c: float | None
    max_c: float | None
    rain_mm: float | None
    wind_kmh: float | None
    code: int | None


@dataclass(frozen=True)
class Previous:
    level: str
    score: int | None
    created_at: datetime


def risk_alerts(rules: Rules, risks: Sequence[Risk], weather: Sequence[DayWeather]) -> list:
    found = []
    for risk in risks:
        pest = rules.pest(risk.pest_id)
        if pest is None or risk.level == "low":
            continue
        found.append(
            Candidate(
                category=f"{pest.kind}_forecast",
                subject=pest.id,
                level=risk.level,
                score=risk.score,
                confidence=risk.confidence,
                evidence={
                    **risk.components,
                    "minC": [item.min_c for item in weather],
                    "nightHumidity": [
                        None if item.night_humidity_pct is None else round(item.night_humidity_pct)
                        for item in weather
                    ],
                    "days": [item.day.isoformat() for item in weather],
                },
            )
        )
    return found


def health_alerts(
    health: Health,
    rain_ahead: float | None,
    crop: str,
    age: int | None,
    images_checked: bool,
) -> list[Candidate]:
    found = []
    last = health.last_clear.isoformat() if health.last_clear else None
    if health.badge in ("watch", "stress"):
        found.append(
            Candidate(
                "crop_health",
                "greenness",
                "watch" if health.badge == "watch" else "warning",
                {
                    "lastClearDate": last,
                    "reasons": health.reasons,
                    "percentVsNormal": health.percent_vs_normal,
                    "change10d": health.change_10d,
                },
            )
        )
    growing = age is None or FULL_COVER_DAY <= age < RIPENING_DAY.get(crop, 10_000)
    current = health.reasons != ["no_recent_image"]
    drying = health.moisture_change_10d is not None and health.moisture_change_10d <= DRYING
    if growing and current and drying and rain_ahead is not None and rain_ahead < DRY_RAIN_MM:
        evidence = {
            "lastClearDate": last,
            "moistureChange10d": health.moisture_change_10d,
            "rainMm": round(rain_ahead, 1),
            "rainDays": DRY_DAYS,
        }
        found.append(Candidate("water_stress", "moisture", "watch", evidence))
    # A field that has just been sown has nothing to see yet.
    old_enough = age is not None and age > MAX_AGE_DAYS
    if images_checked and old_enough and health.reasons == ["no_recent_image"]:
        found.append(Candidate("data_quality", "no_clear_image", "info", {"lastClearDate": last}))
    return found


def hazard_alerts(
    rules: Rules, coming: Sequence[Forecast], crop: str, age: int | None
) -> list[Candidate]:
    limits = rules.hazards
    first, last = limits.wheat_grain_days
    filling = crop == "wheat" and age is not None and first <= age <= last
    heat = limits.wheat_grain_heat_c if filling else limits.heat_c
    checks = {
        "frost": lambda d: d.min_c if d.min_c is not None and d.min_c <= limits.frost_c else None,
        "heat": lambda d: d.max_c if d.max_c is not None and d.max_c >= heat else None,
        "heavy_rain": lambda d: (
            d.rain_mm if d.rain_mm is not None and d.rain_mm >= limits.heavy_rain_mm else None
        ),
        "wind": lambda d: (
            d.wind_kmh if d.wind_kmh is not None and d.wind_kmh >= limits.wind_kmh else None
        ),
        "hail": lambda d: d.code if d.code in HAIL_CODES else None,
    }
    found = []
    for name, check in checks.items():
        hits = [
            (item.day, value)
            for item in coming[: limits.days_ahead]
            if (value := check(item)) is not None
        ]
        if hits:
            day, value = hits[0]
            evidence = {"date": day.isoformat(), "value": round(value)}
            found.append(Candidate("weather_hazard", name, "warning", evidence))
    return found


def stage_alerts(rules: Rules, crop: str, age: int | None) -> list[Candidate]:
    stage = rules.stage(crop, age)
    if stage is None or age is None or age - stage.from_day >= STAGE_NOTICE_DAYS:
        return []
    if stage.from_day == 0:  # the farmer knows that they have just sown
        return []
    return [Candidate("growth_stage", stage.id, "info", {"day": age})]


def outbreak_alerts(nearby: dict[str, int]) -> list[Candidate]:
    return [
        Candidate("nearby_outbreak", pest, "warning", {"reports": count, "km": 10})
        for pest, count in nearby.items()
        if count >= OUTBREAK_REPORTS
    ]


def settle(
    candidate: Candidate, previous: Previous | None, now: datetime, outbreak: bool = False
) -> Candidate | None:
    """Apply repeat, cooldown and escalation rules. None means: do not send this one."""
    if previous is None:
        return candidate
    if candidate.category == "growth_stage":
        return None  # once per season
    level = candidate.level
    if previous.level == "warning" and level == "alert" and not outbreak:
        rise = (candidate.score or 0) - (previous.score or 0)
        if rise < RISE_FOR_ALERT:
            level = "warning"
    age = now - previous.created_at
    if ORDER.index(level) > ORDER.index(previous.level):
        pass
    elif age < COOLDOWN:
        return None
    elif candidate.category == "data_quality" and age < NOTICE_REPEAT_AFTER:
        return None
    elif level == previous.level and age < REPEAT_AFTER:
        return None
    return Candidate(
        candidate.category,
        candidate.subject,
        level,
        candidate.evidence,
        candidate.score,
        candidate.confidence,
    )
