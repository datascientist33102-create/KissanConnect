"""What radar says about a whole field: a direction of change, and nothing more.

Radar sees through clouds. Its echo changes with plants, but also with irrigation, rain and
ploughing. So this is no greenness, no health and no sign of a pest, and it must never feed a
risk score, an alert, an NDVI value or the weak areas. Numbers in, facts out: no database, and
none of the image libraries, so the API can use it.
"""

from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import median
from typing import Literal

# Every number below is an assumption of this project, not a published limit. Near Sahiwal
# (21 October to 20 December 2026) unchanged ground stayed within 0.2 dB as a group, and cleared
# ground fell by 6 dB. A single field is noisier than a group.
CHANGE_DB = 1.5
NEWEST_PASSES = 2
# From the newest pass back to the oldest one used. The same orbit returns after 12 days, so this
# holds two new and two earlier passes whose middles lie about four weeks apart.
COMPARE_DAYS = 36
MAX_AGE_DAYS = 18  # one missed pass is allowed; an older one cannot say how the field is now
MIN_DOTS = 50  # half a hectare; radar speckle hides the change in a smaller field
MIN_KNOWN_SHARE = 0.8  # of the field: otherwise two passes would show two different parts
NO_CLEAR_IMAGE_DAYS = 10  # after this many days radar is the newest view of the field
DOTS_PER_HECTARE = 100

State = Literal["rising", "falling", "steady", "unclear", "not_enough_passes"]
Reason = Literal[
    "compared",
    "orbits_disagree",
    "too_few_passes",
    "no_recent_pass",
    "no_passes",
    "not_checked_yet",
    "field_too_small",
]


@dataclass(frozen=True)
class Pass:
    """The mean echo of one field on one day, in dB."""

    day: date
    orbit: str
    relative_orbit: int
    vv: float
    vh: float


@dataclass(frozen=True)
class OrbitChange:
    """One orbit looks from one side only. Other orbits differ by over 1 dB for the same soil."""

    orbit: str
    relative_orbit: int
    passes: list[Pass]
    state: State
    reason: Reason
    change_db: float | None = None
    since: date | None = None  # the first pass that was compared


@dataclass(frozen=True)
class RadarChange:
    state: State
    reason: Reason
    orbits: list[OrbitChange]
    since: date | None = None
    until: date | None = None


def too_small(hectares: float) -> bool:
    return hectares * DOTS_PER_HECTARE < MIN_DOTS


def by_orbit(passes: Sequence[Pass]) -> list[list[Pass]]:
    groups: dict[tuple[str, int], list[Pass]] = defaultdict(list)
    for item in sorted(passes, key=lambda item: item.day):
        groups[(item.orbit, item.relative_orbit)].append(item)
    return [groups[key] for key in sorted(groups)]


def _compare(passes: list[Pass], today: date) -> OrbitChange:
    first, last = passes[0], passes[-1]

    def result(state: State, reason: Reason, *numbers) -> OrbitChange:
        return OrbitChange(first.orbit, first.relative_orbit, passes, state, reason, *numbers)

    if (today - last.day).days > MAX_AGE_DAYS:
        return result("not_enough_passes", "no_recent_pass")
    used = [item for item in passes if item.day >= last.day - timedelta(days=COMPARE_DAYS)]
    before, newest = used[:-NEWEST_PASSES], used[-NEWEST_PASSES:]
    if not before:
        return result("not_enough_passes", "too_few_passes")
    change = round(median(p.vh for p in newest) - median(p.vh for p in before), 2)
    state: State = "steady"
    if abs(change) >= CHANGE_DB:
        state = "rising" if change > 0 else "falling"
    return result(state, "compared", change, before[0].day)


def assess_radar(passes: Sequence[Pass], today: date) -> RadarChange:
    """Every orbit is compared with itself only. Orbits that disagree give no direction."""
    orbits = [_compare(group, today) for group in by_orbit(passes)]
    if not orbits:
        return RadarChange("not_enough_passes", "no_passes", [])
    compared = [item for item in orbits if item.reason == "compared"]
    if not compared:
        old = all(item.reason == "no_recent_pass" for item in orbits)
        return RadarChange(
            "not_enough_passes", "no_recent_pass" if old else "too_few_passes", orbits
        )
    states = {item.state for item in compared}
    agreed = len(states) == 1
    return RadarChange(
        compared[0].state if agreed else "unclear",
        "compared" if agreed else "orbits_disagree",
        orbits,
        since=min(item.since for item in compared if item.since),
        until=max(item.passes[-1].day for item in compared),
    )
