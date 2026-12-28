"""Is the farmland of a district greener than in earlier years? Numbers in, facts out."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import fmean, median
from typing import Literal

from app.satellite.health import MAX_AGE_DAYS, MIN_SPREAD

PAST_YEARS = 3
MIN_YEARS = 2
PAST_WINDOW_DAYS = 12  # an earlier year counts with its images this close to the same date

Compared = Literal["greener", "usual", "less_green"]


@dataclass(frozen=True)
class Pass:
    """One look at one square. Greenness and water are empty when clouds hid it."""

    day: date
    greenness: float | None
    water: float | None


@dataclass(frozen=True)
class Condition:
    day: date
    squares: int
    greenness: float
    water: float
    usual_low: float | None = None
    usual_high: float | None = None
    years: int = 0
    compared: Compared | None = None


def same_day(day: date, years_back: int) -> date:
    """The same date in an earlier year; 29 February becomes the 28th."""
    try:
        return day.replace(year=day.year - years_back)
    except ValueError:
        return day.replace(year=day.year - years_back, day=28)


def past_years(passes: Sequence[Pass], day: date) -> dict[int, float]:
    """The greenness of one square around the same date, for each earlier year with an image."""
    window = timedelta(days=PAST_WINDOW_DAYS)
    values = {}
    for back in range(1, PAST_YEARS + 1):
        then = same_day(day, back)
        near = [
            item.greenness
            for item in passes
            if item.greenness is not None and abs(item.day - then) <= window
        ]
        if near:
            values[back] = median(near)
    return values


def condition(squares: Mapping[int, Sequence[Pass]], today: date) -> Condition | None:
    """The district as the mean of its squares. None without a clear image of the last days."""
    newest = {}
    for square, passes in squares.items():
        clear = [
            item
            for item in passes
            if item.greenness is not None and 0 <= (today - item.day).days <= MAX_AGE_DAYS
        ]
        if clear:
            newest[square] = max(clear, key=lambda item: item.day)
    if not newest:
        return None
    result = Condition(
        day=max(item.day for item in newest.values()),
        squares=len(newest),
        greenness=round(fmean(item.greenness or 0 for item in newest.values()), 2),
        water=round(fmean(item.water or 0 for item in newest.values()), 2),
    )
    past = {square: past_years(squares[square], item.day) for square, item in newest.items()}
    # A year counts only when it shows every square, so that like is compared with like.
    years = [back for back in range(1, PAST_YEARS + 1) if all(back in had for had in past.values())]
    if len(years) < MIN_YEARS:
        return result
    means = [fmean(had[back] for had in past.values()) for back in years]
    low, high = round(min(means), 2), round(max(means), 2)
    compared: Compared = "usual"
    if result.greenness > high + MIN_SPREAD:
        compared = "greener"
    elif result.greenness < low - MIN_SPREAD:
        compared = "less_green"
    return Condition(
        day=result.day,
        squares=result.squares,
        greenness=result.greenness,
        water=result.water,
        usual_low=low,
        usual_high=high,
        years=len(years),
        compared=compared,
    )
