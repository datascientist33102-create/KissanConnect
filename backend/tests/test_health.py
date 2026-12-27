from datetime import date, timedelta

import pytest

from app.satellite.health import (
    Observation,
    Season,
    assess,
    change,
    remove_spikes,
    smooth_curve,
)

TODAY = date(2027, 1, 20)
SOWING = date(2026, 11, 15)


def seen(values, last=TODAY, step=5):
    """Observations every `step` days, ending on `last`."""
    start = last - timedelta(days=step * (len(values) - 1))
    return [
        Observation(start + timedelta(days=step * i), value, value / 2, 0.1)
        for i, value in enumerate(values)
    ]


def season(values, crop="wheat", sowing=SOWING, last=TODAY, step=5):
    return Season(crop, sowing, seen(values, last, step))


def year_before(values, crop="wheat"):
    return season(values, crop, SOWING - timedelta(days=365), TODAY - timedelta(days=365))


NORMAL = [0.4, 0.45, 0.5, 0.55, 0.6]


def test_within_its_normal_range_is_good():
    result = assess(season(NORMAL), [year_before(NORMAL)], [], TODAY)
    assert (result.badge, result.reasons) == ("good", ["within_normal"])
    assert result.z_history == pytest.approx(0, abs=1)
    assert result.band and all(p.low < p.middle < p.high for p in result.band)


def test_slightly_low_is_watch_and_two_very_low_images_are_stress():
    past = [year_before([0.6] * 5)]
    assert assess(season([0.6, 0.6, 0.6, 0.6, 0.53]), past, [], TODAY).badge == "watch"
    # One very low image may be haze that the cloud map missed.
    once = assess(season([0.6, 0.6, 0.6, 0.6, 0.45]), past, [], TODAY)
    assert once.badge == "watch"
    twice = assess(season([0.6, 0.6, 0.6, 0.45, 0.44]), past, [], TODAY)
    assert (twice.badge, twice.reasons[0]) == ("stress", "far_below_normal")
    assert twice.percent_vs_normal == -27


def test_another_crop_last_year_says_nothing_about_normal():
    result = assess(season(NORMAL), [year_before([0.9] * 5, crop="potato")], [], TODAY)
    assert (result.badge, result.reasons) == ("unknown", ["no_comparison"])


def test_an_old_image_never_gives_a_verdict():
    old = season([0.6, 0.45, 0.44], last=TODAY - timedelta(days=15))
    result = assess(old, [year_before([0.6] * 9)], [], TODAY)
    assert (result.badge, result.reasons) == ("unknown", ["no_recent_image"])
    assert result.last_clear == TODAY - timedelta(days=15)
    assert assess(season([]), [], [], TODAY).badge == "unknown"


def test_a_fast_fall_is_noticed_without_any_history_but_not_while_ripening():
    values = [0.7, 0.7, 0.66, 0.58, 0.5]
    result = assess(season(values), [], [], TODAY)
    assert (result.badge, result.reasons) == ("watch", ["falling"])
    assert result.change_10d < -0.08
    ripe = season(values, sowing=TODAY - timedelta(days=130))
    assert assess(ripe, [], [], TODAY).reasons == ["no_comparison"]


def test_neighbours_need_to_be_enough():
    peers = [season([0.6] * 5) for _ in range(5)]
    low = season([0.4, 0.4, 0.4, 0.4, 0.4])
    assert assess(low, [], peers, TODAY).badge == "stress"
    assert assess(low, [], peers[:4], TODAY).z_peers is None


def test_a_single_dip_between_good_images_is_removed():
    kept = remove_spikes(seen([0.6, 0.3, 0.62, 0.63]))
    assert [item.ndvi for item in kept] == [0.6, 0.62, 0.63]
    # The newest image has nothing after it, so it stays.
    assert len(remove_spikes(seen([0.6, 0.6, 0.3]))) == 3


def test_the_curve_follows_the_data_and_leaves_gaps_empty():
    flat = smooth_curve(seen([0.5] * 5))
    assert [value for _, value in flat] == [0.5] * 5
    gap = seen([0.5, 0.5], last=TODAY - timedelta(days=30)) + seen([0.5, 0.5])
    middle = [value for day, value in smooth_curve(gap) if day == TODAY - timedelta(days=15)]
    assert middle == [None]


@pytest.mark.parametrize("values", [[], [0.5], [0.5, 0.6]])
def test_too_little_data_gives_no_trend(values):
    assert change(seen(values), "ndvi") is None
