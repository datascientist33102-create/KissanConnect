"""The live district watch: the squares, the comparison, the two jobs and the public addresses."""

# ruff: noqa: F811 (a fixture and the argument that receives it have the same name)

import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from geoalchemy2.shape import from_shape
from rasterio.warp import transform_geom
from shapely.geometry import box, shape
from sqlalchemy import func, select, text
from test_satellite import LEFT, TOP, make_scene  # noqa: F401

from app.db.models import AreaObservation, SatelliteScene, WatchArea
from app.jobs import watch as job
from app.jobs.satellite import run_alone
from app.satellite.catalog import CatalogUnavailable
from app.satellite.watch import Pass, condition, same_day
from app.services import files
from app.services.files import area_picture_path

DATA = Path(__file__).resolve().parents[1] / "app" / "data"
TODAY = date(2026, 12, 28)
SQUARE = shape(
    transform_geom(
        "EPSG:32643",
        "EPSG:4326",
        box(LEFT + 200, TOP - 1000, LEFT + 1000, TOP - 200).__geo_interface__,
    )
)


def test_every_square_lies_inside_its_district_on_farmland():
    data = json.loads((DATA / "watch-areas.json").read_text("utf-8"))
    districts = json.loads((DATA / "pakistan-districts.json").read_text("utf-8"))["districts"]
    borders = {row["id"]: shape(row["boundary"]) for row in districts}
    assert [row["district"] for row in data["districts"]] == sorted(borders)
    size = data["squareDegrees"]
    for row in data["districts"]:
        assert len(row["areas"]) <= 3
        for area in row["areas"]:
            square = box(area["west"], area["north"] - size, area["west"] + size, area["north"])
            assert borders[row["district"]].buffer(1e-6).contains(square), row["district"]
            assert area["cropland"] >= 0.6
    assert sum(bool(row["areas"]) for row in data["districts"]) == 122


# --- Comparison ------------------------------------------------------------------------


def passes(now, *past, age=2):
    day = TODAY - timedelta(days=age)
    earlier = [Pass(same_day(day, i), value, 0.1) for i, value in enumerate(past, start=1)]
    return [*earlier, Pass(day, now, 0.2)]


@pytest.mark.parametrize(
    ("now", "compared"),
    [(0.70, "greener"), (0.65, "usual"), (0.52, "usual"), (0.45, "usual"), (0.42, "less_green")],
)
def test_a_district_is_compared_with_the_range_of_earlier_years(now, compared):
    result = condition({1: passes(now, 0.5, 0.55, 0.6)}, TODAY)
    assert (result.usual_low, result.usual_high, result.years) == (0.5, 0.6, 3)
    assert result.compared == compared


def test_one_earlier_year_is_not_enough_to_compare():
    result = condition({1: passes(0.6, 0.5)}, TODAY)
    assert (result.greenness, result.compared, result.usual_low) == (0.6, None, None)


def test_a_year_that_misses_one_square_does_not_count():
    result = condition({1: passes(0.6, 0.5, 0.5, 0.5), 2: passes(0.4, 0.3, 0.3)}, TODAY)
    assert (result.squares, result.greenness, result.years) == (2, 0.5, 2)
    assert (result.usual_low, result.compared) == (0.4, "greener")


def test_old_and_cloudy_images_say_nothing_about_today():
    assert condition({1: passes(0.6, 0.5, 0.5, age=15)}, TODAY) is None
    assert condition({1: [Pass(TODAY, None, None)]}, TODAY) is None
    assert condition({}, TODAY) is None


def test_the_same_day_of_a_year_without_29_february():
    assert same_day(date(2028, 2, 29), 1) == date(2027, 2, 28)


# --- Jobs ------------------------------------------------------------------------------


@pytest.fixture
def area(db):
    row = WatchArea(
        district_id="sahiwal", part=1, boundary=from_shape(SQUARE, srid=4326), cropland=0.95
    )
    db.add(row)
    db.commit()
    return row


@pytest.fixture
def archive(monkeypatch):
    """The catalogue holds these scenes, wherever the search is."""
    scenes = []

    def search(_bounds, start, end):
        return [scene for scene in scenes if start <= scene.day <= end]

    monkeypatch.setattr(job, "find_scenes", search)
    return scenes


def ago(days):
    return datetime.now(UTC).date() - timedelta(days=days)


def test_new_images_are_read_once_and_the_newest_clear_one_is_shown(
    db,
    call,
    area,
    archive,
    make_scene,
):
    archive += [make_scene(ago(7)), make_scene(ago(2), nir=0.3), make_scene(ago(1), scl=9)]
    counts = job.watch_districts(db)
    assert (counts["images"], counts["clear"], counts["cloudy"], counts["left"]) == (3, 2, 1, 0)
    assert (area.picture_day, area.checked_until) == (ago(2), ago(0))
    assert area_picture_path(area.id).read_bytes().startswith(b"\x89PNG")
    assert job.watch_districts(db)["images"] == 0

    answer = call("GET", "/api/v1/satellite/districts/sahiwal").json()
    assert answer["state"] == "seen"
    assert answer["now"] == {
        "day": ago(2).isoformat(),
        "squares": 1,
        "greenness": 0.5,
        "water": 0.2,
        "usual": None,
        "compared": None,
    }
    assert [(item["day"], item["clear"]) for item in answer["passes"]] == [
        (ago(1).isoformat(), 0),
        (ago(2).isoformat(), 1),
        (ago(7).isoformat(), 1),
    ]
    assert "Copernicus" in answer["credit"]
    picture = call("GET", answer["picture"]["url"])
    assert (picture.status_code, picture.headers["content-type"]) == (200, "image/png")

    everything = call("GET", "/api/v1/satellite/districts").json()
    assert (everything["seen"], everything["watched"]) == (1, 1)
    assert everything["newestDay"] == ago(2).isoformat()
    assert len(everything["places"]) == 163


def test_an_image_that_fails_is_tried_again(
    db,
    area,
    archive,
    make_scene,
    monkeypatch,
):
    archive += [make_scene(ago(12)), make_scene(ago(2))]
    real = job.read_fields

    def broken(scene, *args, **options):
        if scene.day == ago(12):
            raise OSError("connection lost")
        return real(scene, *args, **options)

    monkeypatch.setattr(job, "read_fields", broken)
    assert job.watch_districts(db)["left"] == 1
    monkeypatch.setattr(job, "read_fields", real)
    counts = job.watch_districts(db)
    assert (counts["images"], counts["left"]) == (1, 0)
    assert db.scalar(select(func.count()).select_from(AreaObservation)) == 2


def test_the_run_fails_loudly_when_no_image_can_be_read(
    db,
    area,
    archive,
    make_scene,
    monkeypatch,
):
    archive.append(make_scene(ago(2)))

    def broken(*_args, **_options):
        raise OSError("connection lost")

    monkeypatch.setattr(job, "read_fields", broken)
    with pytest.raises(RuntimeError, match="No image could be read"):
        job.watch_districts(db)


def test_a_run_that_is_out_of_time_goes_on_the_next_time(
    db, area, archive, make_scene, monkeypatch
):
    archive += [make_scene(ago(12)), make_scene(ago(2))]
    monkeypatch.setattr(job, "MAX_SECONDS", -1)
    assert job.watch_districts(db)["images"] == 0
    monkeypatch.setattr(job, "MAX_SECONDS", 600)
    assert job.watch_districts(db)["images"] == 2


def test_earlier_years_are_read_and_compared(
    db,
    call,
    area,
    archive,
    make_scene,
):
    today = ago(0)
    archive.append(make_scene(ago(1), nir=0.4))
    for back in (1, 2, 3):
        archive.append(make_scene(same_day(today, back) + timedelta(days=1), nir=0.2))
    job.watch_districts(db)
    counts = job.load_past_years(db)
    assert (counts["waiting"], counts["done"], counts["clear"]) == (1, 1, 3)
    assert area.past_until == today + timedelta(days=job.PAST_STEP_DAYS)
    assert job.load_past_years(db)["waiting"] == 0
    now = call("GET", "/api/v1/satellite/districts/sahiwal").json()["now"]
    assert (now["compared"], now["usual"]["years"]) == ("greener", 3)


def test_a_dead_catalogue_keeps_what_is_known(db, area, monkeypatch):
    def dead(*_args):
        raise CatalogUnavailable("earth-search: ConnectTimeout")

    monkeypatch.setattr(job, "find_scenes", dead)
    with pytest.raises(CatalogUnavailable):
        job.watch_districts(db)
    db.rollback()
    assert area.checked_until is None


# --- Public addresses ------------------------------------------------------------------


def test_states_without_an_image(db, call, area):
    address = "/api/v1/satellite/districts/"
    assert call("GET", address + "hunza").json()["state"] == "no_farmland"
    waiting = call("GET", address + "sahiwal").json()
    assert (waiting["state"], waiting["now"], waiting["picture"]) == ("waiting", None, None)
    assert call("GET", address + "sahiwal/picture").status_code == 404
    assert call("GET", address + "atlantis").status_code == 404
    db.add(
        SatelliteScene(
            id="S2T", provider="test", tile="43RCP", acquired_at=datetime.now(UTC), cloud_pct=90
        )
    )
    db.flush()
    db.add(AreaObservation(area_id=area.id, scene_id="S2T", day=ago(1), valid_fraction=0.1))
    db.commit()
    assert call("GET", address + "sahiwal").json()["state"] == "cloudy"


def test_the_orphan_check_keeps_the_picture_of_a_square(db, area, monkeypatch):
    from dataclasses import replace

    from app.db.models import StoredFile

    monkeypatch.setattr(files, "settings", replace(files.settings, small_host=True))
    files.save_area_picture(area.id, b"picture")
    db.query(StoredFile).update({"saved_at": datetime.now(UTC) - timedelta(days=3)})
    db.commit()
    assert files.delete_orphan_copies() == 0


def test_finished_work_counts_when_the_connection_of_the_lock_is_lost(db):
    """A hosted database cuts connections that are silent during a long run."""
    find = text("SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND objid = :lock")

    def work():
        holder = db.scalar(find, {"lock": job.WATCH_LOCK})
        assert db.scalar(text("SELECT pg_terminate_backend(:pid, 5000)"), {"pid": holder})
        return {"images": 3}

    assert run_alone(db, job.WATCH_LOCK, work) == {"images": 3}
    # The lock is free again for the next run.
    assert run_alone(db, job.WATCH_LOCK, lambda: {"images": 1}) == {"images": 1}
