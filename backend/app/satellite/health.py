"""Turn a field's observations into a health badge. Numbers in, facts out: no database, no LLM."""

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Literal

import numpy as np

STEP_DAYS = 5
MAX_AGE_DAYS = 14  # an older image cannot say how the field is now
GAP_DAYS = 15
SMOOTHNESS = 100.0
SPIKE = 0.15
SPIKE_DAYS = 30
CHANGE_DAYS = 10
FAST_FALL = {"ndvi": -0.08, "ndre": -0.06}
SEASON_WINDOW_DAYS = 10
MIN_HISTORY = 3
MIN_PEERS = 5
PEER_WINDOW_DAYS = 5
# Differences smaller than this are ordinary measurement noise, however alike the fields are.
MIN_SPREAD = 0.05
TENTH_TO_NINETIETH = 2.563  # width of the 10-90% range of a normal curve, in standard deviations
# From about this day the crop ripens, so losing greenness is expected. Starting values.
RIPENING_DAY = {
    "wheat": 100,
    "cotton": 140,
    "rice": 85,
    "maize": 80,
    "sugarcane": 280,
    "potato": 70,
}
FULL_COVER_DAY = 25  # before this, old weeds being ploughed in also looks like a fall

Badge = Literal["good", "watch", "stress", "unknown"]


@dataclass(frozen=True)
class Observation:
    day: date
    ndvi: float
    ndre: float
    ndmi: float


@dataclass(frozen=True)
class Season:
    crop: str
    sowing: date | None
    observations: Sequence[Observation]


@dataclass(frozen=True)
class BandPoint:
    day: date
    low: float
    middle: float
    high: float


@dataclass(frozen=True)
class Health:
    badge: Badge
    reasons: list[str]
    last_clear: date | None = None
    change_10d: float | None = None
    moisture_change_10d: float | None = None
    z_history: float | None = None
    z_peers: float | None = None
    percent_vs_normal: int | None = None
    curve: list[tuple[date, float | None]] = field(default_factory=list)
    band: list[BandPoint] = field(default_factory=list)


def remove_spikes(observations: Sequence[Observation]) -> list[Observation]:
    """Drop single dips between two higher neighbours: usually thin cloud the mask missed."""
    kept = []
    for i, item in enumerate(observations):
        if 0 < i < len(observations) - 1:
            before, after = observations[i - 1], observations[i + 1]
            near = (after.day - before.day).days <= SPIKE_DAYS
            if near and min(before.ndvi, after.ndvi) - item.ndvi > SPIKE:
                continue
        kept.append(item)
    return kept


def whittaker(days: Sequence[int], values: Sequence[float]) -> np.ndarray:
    """Smooth uneven observations onto every day from the first to the last."""
    length = days[-1] - days[0] + 1
    if length < 3:
        return np.interp(np.arange(length), np.array(days) - days[0], values)
    weights, targets = np.zeros(length), np.zeros(length)
    for day, value in zip(days, values, strict=True):
        weights[day - days[0]], targets[day - days[0]] = 1.0, value
    bends = np.diff(np.eye(length), 2, axis=0)
    matrix = np.diag(weights) + SMOOTHNESS * bends.T @ bends
    if weights.sum() < 2:
        return np.full(length, values[0])
    return np.linalg.solve(matrix, weights * targets)


def _daily(observations: Sequence[Observation], index: str) -> np.ndarray:
    days = [item.day.toordinal() for item in observations]
    return whittaker(days, [getattr(item, index) for item in observations])


def smooth_curve(observations: Sequence[Observation]) -> list[tuple[date, float | None]]:
    """The curve every five days, with None inside long gaps instead of an invented value."""
    if len(observations) < 2:
        return []
    daily = _daily(observations, "ndvi")
    first = observations[0].day
    known = np.array([item.day.toordinal() for item in observations])
    points = sorted({*range(0, len(daily), STEP_DAYS), len(daily) - 1})
    curve: list[tuple[date, float | None]] = []
    for point in points:
        day = first + timedelta(days=point)
        earlier = known[known <= day.toordinal()].max()
        later = known[known >= day.toordinal()].min()
        known_here = later - earlier <= GAP_DAYS
        curve.append((day, round(float(daily[point]), 3) if known_here else None))
    return curve


def change(observations: Sequence[Observation], index: str) -> float | None:
    """Change over the ten days before the last clear image."""
    if len(observations) < 2:
        return None
    last, previous = observations[-1].day, observations[-2].day
    if (last - observations[0].day).days < CHANGE_DAYS or (last - previous).days > GAP_DAYS:
        return None
    daily = _daily(observations, index)
    return round(float(daily[-1] - daily[-1 - CHANGE_DAYS]), 3)


def _typical(values: Sequence[float]) -> tuple[float, float]:
    """The middle and the spread, ignoring extremes."""
    low, middle, high = np.percentile(values, (10, 50, 90))
    return float(middle), max(float(high - low) / TENTH_TO_NINETIETH, MIN_SPREAD)


def _history_on(day_of_season: int, past: Sequence[Season]) -> tuple[float, float] | None:
    values = [
        item.ndvi
        for season in past
        if season.sowing
        for item in season.observations
        if abs((item.day - season.sowing).days - day_of_season) <= SEASON_WINDOW_DAYS
    ]
    return _typical(values) if len(values) >= MIN_HISTORY else None


def _peers_on(day: date, peers: Sequence[Season]) -> tuple[float, float] | None:
    values = []
    for peer in peers:
        near = [o for o in peer.observations if abs((o.day - day).days) <= PEER_WINDOW_DAYS]
        if near:
            values.append(min(near, key=lambda o: abs((o.day - day).days)).ndvi)
    return _typical(values) if len(values) >= MIN_PEERS else None


def _z(item: Observation, typical: tuple[float, float] | None) -> float | None:
    return None if typical is None else round((item.ndvi - typical[0]) / typical[1], 2)


def _falling(season: Season, observations: Sequence[Observation]) -> bool:
    if season.sowing:
        age = (observations[-1].day - season.sowing).days
        if age < FULL_COVER_DAY or age >= RIPENING_DAY.get(season.crop, 10_000):
            return False
    changes = {index: change(observations, index) for index in FAST_FALL}
    return any(value is not None and value <= FAST_FALL[index] for index, value in changes.items())


def assess(season: Season, past: Sequence[Season], peers: Sequence[Season], today: date) -> Health:
    """Compare a field with its own past seasons and with similar fields nearby."""
    observations = remove_spikes(season.observations)
    if not observations:
        return Health("unknown", ["no_recent_image"])
    past = [old for old in past if old.crop == season.crop]
    last = observations[-1]

    def compare(item: Observation) -> tuple[float | None, float | None, float | None]:
        history = _history_on((item.day - season.sowing).days, past) if season.sowing else None
        own, near = _z(item, history), _z(item, _peers_on(item.day, peers))
        available = [value for value in (own, near) if value is not None]
        return own, near, sum(available) / len(available) if available else None

    band = []
    if season.sowing:
        for offset in range(0, (last.day - season.sowing).days + STEP_DAYS, STEP_DAYS):
            typical = _history_on(offset, past)
            if typical:
                reach = typical[1] * TENTH_TO_NINETIETH / 2
                day = season.sowing + timedelta(days=offset)
                low, high = typical[0] - reach, typical[0] + reach
                band.append(BandPoint(day, round(low, 3), round(typical[0], 3), round(high, 3)))

    z_history, z_peers, z = compare(last)
    percent = None
    typical_now = (
        _history_on((last.day - season.sowing).days, past) if season.sowing else None
    ) or _peers_on(last.day, peers)
    if typical_now and typical_now[0] > 0.1:
        percent = round((last.ndvi / typical_now[0] - 1) * 100)

    falling = _falling(season, observations)
    badge: Badge
    if (today - last.day).days > MAX_AGE_DAYS:
        badge, reasons = "unknown", ["no_recent_image"]
    else:
        z_before = compare(observations[-2])[2] if len(observations) > 1 else None
        reasons = ["falling"] if falling else []
        if z is not None and z < -2 and z_before is not None and z_before < -2:
            badge, reasons = "stress", ["far_below_normal", *reasons]
        elif z is not None and z < -1:
            badge, reasons = "watch", ["below_normal", *reasons]
        elif falling:
            badge = "watch"
        elif z is None:
            badge, reasons = "unknown", ["no_comparison"]
        else:
            badge, reasons = "good", ["within_normal"]
    return Health(
        badge=badge,
        reasons=reasons,
        last_clear=last.day,
        change_10d=change(observations, "ndvi"),
        moisture_change_10d=change(observations, "ndmi"),
        z_history=z_history,
        z_peers=z_peers,
        percent_vs_normal=percent,
        curve=smooth_curve(observations),
        band=band,
    )
