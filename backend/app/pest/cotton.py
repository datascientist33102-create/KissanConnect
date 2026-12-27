"""Pink bollworm: heat added up from daily temperatures, and when each generation is expected.

Every number comes from app/data/pink-bollworm-values.json. The guide gives no sources, so all of
them wait for a cotton expert. A generation is a calculation, never proof that the pest is there.
"""

import hashlib
import json
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta
from functools import cache
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

PEST_ID = "pink_bollworm"
VALUES_FILE = Path(__file__).resolve().parents[1] / "data" / "pink-bollworm-values.json"
AVERAGE_YEARS = 3
Start = Literal["sowing", "january"]
Part = Literal["past", "forecast", "average"]
Temperatures = Mapping[date, tuple[float, float]]  # low and high of a day


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class CottonValue(_Model):
    """One value of the guide, what an expert must settle, and what the preview counts with."""

    id: str
    label_en: str
    label_ur: str
    value_en: str
    value_ur: str
    settle_en: str
    settle_ur: str
    used: Any
    used_en: str
    used_ur: str
    why_en: str
    why_ur: str


class CottonFile(_Model):
    version: str
    # The file alone never confirms anything: only the decisions of experts do.
    status: Literal["unconfirmed"]
    about: str
    group_en: str
    group_ur: str
    signs_en: str
    signs_ur: str
    season_ends: str
    values: list[CottonValue]


@dataclass(frozen=True)
class Cotton:
    version: str
    file: CottonFile
    base_c: float
    upper_c: float
    generations: tuple[float, ...]
    start: Start
    moths_per_trap: float
    damage_percent: float


def parse_values(text: str) -> Cotton:
    file = CottonFile.model_validate_json(text)
    used = {value.id: value.used for value in file.values}
    limits = used["warning_limits"]
    generations = tuple(float(limit) for limit in used["later_generation"])
    if generations[0] != used["first_generation"] or list(generations) != sorted(generations):
        raise ValueError("the generations do not fit together")
    if len(generations) > 7 or used["start_of_counting"] not in ("sowing", "january"):
        raise ValueError("unknown generation or start of counting")
    # Part of the version, so that a changed value can never keep an old confirmation.
    seen = [[value.id, value.value_en, value.used, value.used_en] for value in file.values]
    digest = hashlib.sha256(json.dumps(seen).encode()).hexdigest()[:6]
    return Cotton(
        version=f"{file.version}.{digest}",
        file=file,
        base_c=used["base_temperature"],
        upper_c=used["upper_limit"],
        generations=generations,
        start=used["start_of_counting"],
        moths_per_trap=limits["moths_per_trap"],
        damage_percent=limits["damage_percent"],
    )


@cache
def load_cotton() -> Cotton:
    return parse_values(VALUES_FILE.read_text(encoding="utf-8"))


def day_heat(low: float, high: float, base: float, upper: float) -> float:
    """Degree days of one day: both ends capped, averaged, minus the base, never below 0."""
    return max(0.0, (min(low, upper) + min(high, upper)) / 2 - base)


@dataclass(frozen=True)
class HeatDay:
    day: date
    heat: float
    total: float
    part: Part


@dataclass(frozen=True)
class Generation:
    number: int
    limit: float
    day: date | None  # the first day whose total reaches the limit
    part: Part | None


@dataclass(frozen=True)
class Curve:
    days: list[HeatDay]
    generations: list[Generation]
    average_years: tuple[int, ...]  # all years that an average in this curve used
    filled: list[date]  # past days without a measured value; the average stands in
    stopped_on: date | None  # the first day for which nothing at all is known

    def number_on(self, day: date) -> int:
        return sum(1 for item in self.generations if item.day is not None and item.day <= day)


def season_end(sowing: date, values: Cotton) -> date:
    end = date.fromisoformat(f"{sowing.year}-{values.file.season_ends}")
    return end if end >= sowing else end.replace(year=end.year + 1)


def _same_day(day: date, year: int) -> date:
    if (day.month, day.day) == (2, 29):
        day = day.replace(day=28)
    return day.replace(year=year)


def heat_curve(
    sowing: date,
    today: date,
    past: Temperatures,
    forecast: Temperatures,
    values: Cotton,
    start: Start | None = None,
) -> Curve:
    """Past weather, then the forecast, then the mean heat of the same day in three years.

    `past` may hold days before `today` only, `forecast` only today and later.
    """
    first = date(sowing.year, 1, 1) if (start or values.start) == "january" else sowing
    days: list[HeatDay] = []
    filled: list[date] = []
    years: set[int] = set()
    stopped = None
    total = 0.0
    day, last = first, season_end(sowing, values)
    while day <= last:
        known = past.get(day) if day < today else forecast.get(day)
        part: Part = "past" if day < today else "forecast"
        if known is not None:
            heat = day_heat(*known, values.base_c, values.upper_c)
        else:
            before = [
                (year, past[_same_day(day, year)])
                for year in range(today.year, today.year - AVERAGE_YEARS - 2, -1)
                if year != day.year and _same_day(day, year) in past
            ][:AVERAGE_YEARS]
            if len(before) < AVERAGE_YEARS:
                stopped = day
                break
            years.update(year for year, _ in before)
            heat = (
                sum(day_heat(*item, values.base_c, values.upper_c) for _, item in before)
                / AVERAGE_YEARS
            )
            part = "average"
            if day < today:
                filled.append(day)
        total += heat
        days.append(HeatDay(day, heat, total, part))
        day += timedelta(days=1)
    generations = []
    for number, limit in enumerate(values.generations, start=1):
        # Added decimals can end a hair below a limit that they reach.
        hit = next((item for item in days if round(item.total, 6) >= limit), None)
        generations.append(
            Generation(number, limit, hit.day if hit else None, hit.part if hit else None)
        )
    return Curve(days, generations, tuple(sorted(years)), filled, stopped)


def over_limits(
    values: Cotton,
    traps: int | None,
    moths: int | None,
    checked: int | None,
    damaged: int | None,
) -> list[str]:
    """Which of the guide's limits a count reaches: "moths", "damage", both or none."""
    found = []
    if traps and moths is not None and moths >= values.moths_per_trap * traps:
        found.append("moths")
    if checked and damaged is not None and damaged * 100 >= values.damage_percent * checked:
        found.append("damage")
    return found
