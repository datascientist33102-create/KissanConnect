"""Work out a risk score from weather, crop stage, nearby reports and satellite stress."""

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from typing import Any, Literal

import numpy as np

from app.pest.rules import CoolHumidNights, Four, Pest, Rules

Level = Literal["low", "watch", "warning", "alert"]
LEVELS: tuple[Level, ...] = ("low", "watch", "warning", "alert")
MIN_WEATHER_DAYS = 5
FAVOURABLE = 0.5


@dataclass(frozen=True)
class DayWeather:
    day: date
    min_c: float | None = None
    max_c: float | None = None
    humidity_pct: float | None = None
    night_humidity_pct: float | None = None  # the night that ends on this day
    rain_mm: float | None = None


@dataclass(frozen=True)
class Risk:
    pest_id: str
    score: int
    level: Level
    confidence: float
    components: dict[str, Any]


def plateau(value: float, points: Four) -> float:
    """0 outside the outer points, 1 between the inner ones, straight lines between."""
    return float(np.interp(value, points, (0, 1, 1, 0)))


def day_suitability(pest: Pest, item: DayWeather) -> float | None:
    """How well one day's weather suits the pest, from 0 to 1. None if data is missing."""
    rule = pest.weather
    if isinstance(rule, CoolHumidNights):
        if item.min_c is None or item.night_humidity_pct is None:
            return None
        humid = float(np.interp(item.night_humidity_pct, rule.humidity_pct, (0, 1)))
        return plateau(item.min_c, rule.min_temp_c) * humid
    if item.min_c is None or item.max_c is None or item.humidity_pct is None:
        return None
    dry = float(np.interp(item.humidity_pct, rule.humidity_pct, (1, 0.4)))
    washed = 0.3 if (item.rain_mm or 0) >= rule.washing_rain_mm else 1.0
    return plateau((item.min_c + item.max_c) / 2, rule.mean_temp_c) * dry * washed


def stage_susceptibility(pest: Pest, age: int | None) -> float:
    if age is None:
        return 0.0
    days, values = zip(*pest.stage_curve, strict=True)
    return float(np.interp(age, days, values, left=0, right=0))


def level_of(score: float, rules: Rules) -> Level:
    levels = rules.levels
    if score >= levels.alert:
        return "alert"
    if score >= levels.warning:
        return "warning"
    return "watch" if score >= levels.watch else "low"


def assess_risk(
    pest: Pest,
    rules: Rules,
    age: int | None,
    weather: Sequence[DayWeather],
    pressure: float,
    satellite: float | None,
    reports: int = 0,
) -> Risk | None:
    """`pressure` and `satellite` run from 0 to 1. None when there is too little weather data.

    Good weather and a weak field name no pest. So without a finding in the area, which is a
    `pressure` above 0, nothing passes "watch". Every score of the project is made here.
    """
    known = [(item, day_suitability(pest, item)) for item in weather]
    suitability = [(item.day, value) for item, value in known if value is not None]
    stage = stage_susceptibility(pest, age)
    if stage > 0 and len(suitability) < MIN_WEATHER_DAYS:
        return None
    sw = sum(value for _, value in suitability) / len(suitability) if suitability else 0.0
    weights = rules.fusion
    if stage == 0:
        score = 0
    else:
        total = (
            weights.bias
            + weights.weather * sw
            + weights.stage * stage
            + weights.pressure * pressure
            + weights.satellite * (satellite or 0)
        )
        score = round(100 / (1 + math.exp(-total)))
    held = pressure <= 0 and score >= rules.levels.warning
    if held:
        score = math.ceil(rules.levels.warning) - 1
    confidence = 0.35 if rules.status == "preview" else 0.55
    confidence += 0.15 if satellite is not None else 0
    confidence += 0.2 if reports else 0
    confidence *= min(1.0, len(suitability) / 14) if weather else 0
    return Risk(
        pest_id=pest.id,
        score=score,
        level=level_of(score, rules),
        confidence=round(confidence, 2),
        components={
            "weather": round(sw, 2),
            "stage": round(stage, 2),
            "pressure": round(pressure, 2),
            "satellite": None if satellite is None else round(satellite, 2),
            "favourableDays": sum(value >= FAVOURABLE for _, value in suitability),
            "weatherDays": len(suitability),
            "nearbyReports": reports,
            **({"heldAtWatch": True} if held else {}),
        },
    )
