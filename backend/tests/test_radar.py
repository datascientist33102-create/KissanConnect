"""Radar on tiny made-up images. Only the test marked "network" talks to the real source."""

import json
import logging
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import httpx
import numpy as np
import pytest
import rasterio
from pystac import Item
from rasterio.transform import from_origin
from rasterio.warp import transform_geom
from shapely.geometry import box, mapping, shape
from sqlalchemy import func, select

from app.db.models import (
    Alert,
    Field,
    FieldObservation,
    FieldSeason,
    RadarObservation,
    RiskScore,
    SatelliteScene,
)
from app.jobs import radar as job
from app.jobs.risk import run_risk
from app.jobs.satellite import ingest_new_fields
from app.satellite import radar_reader as reader
from app.satellite.catalog import CatalogUnavailable
from app.satellite.radar import MAX_AGE_DAYS, Pass, assess_radar
from app.satellite.radar_reader import RadarScene, SceneUnreadable, best_per_pass, read_echoes

FIELDS = "/api/v1/fields"
UTM = "EPSG:32643"
LEFT, TOP = 317_600, 3_394_400
SECRET = "se=2026&sig=very-secret-token"
RECORDED = json.loads(
    (Path(__file__).parent / "fixtures" / "stac-radar-sahiwal-2026-12.json").read_text("utf-8")
)


def ground(left, bottom, right, top):
    """A shape in degrees from metres to the right of and below the image corner."""
    square = box(LEFT + left, TOP - bottom, LEFT + right, TOP - top)
    return shape(transform_geom(UTM, "EPSG:4326", mapping(square)))


PLOT = ground(500, 700, 700, 500)  # 400 dots
SMALL = ground(100, 160, 160, 100)  # 36 dots


def ago(days):
    return datetime.now(UTC).date() - timedelta(days=days)


class FixedToken:
    def __init__(self):
        self.asked = 0

    def get(self):
        self.asked += 1
        return SECRET


@pytest.fixture(autouse=True)
def token(monkeypatch):
    fixed = FixedToken()
    monkeypatch.setattr(reader, "token", fixed)
    return fixed


@pytest.fixture
def make_scene(tmp_path):
    def make(day=None, vv=0.1, vh=0.01, orbit="ascending", number=173):
        day = day or ago(2)
        name = f"S1_{day:%Y%m%d}_{number}"
        bands = {}
        for band, values in (("vv", vv), ("vh", vh)):
            image = np.broadcast_to(np.asarray(values, dtype="float32"), (120, 120))
            bands[band] = str(tmp_path / f"{name}_{band}.tif")
            grid = from_origin(LEFT, TOP, 10, 10)
            options = {"driver": "GTiff", "width": 120, "height": 120, "count": 1, "crs": UTM}
            with rasterio.open(
                bands[band], "w", **options, dtype="float32", nodata=-32768, transform=grid
            ) as target:
                target.write(image, 1)
        return RadarScene(
            id=name,
            acquired_at=datetime(day.year, day.month, day.day, 13, tzinfo=UTC),
            orbit=orbit,
            relative_orbit=number,
            footprint=PLOT.buffer(0.05),
            bands=bands,
        )

    return make


# --- Catalogue and token ---------------------------------------------------------------


def test_recorded_items_carry_their_orbit_and_clean_paths():
    scenes = reader.parse([Item.from_dict(item) for item in RECORDED])
    assert [(s.day, s.orbit, s.relative_orbit) for s in scenes] == [
        (date(2026, 12, 20), "ascending", 173),
        (date(2026, 12, 16), "descending", 107),
    ]
    assert scenes[0].bands["vh"].startswith("/vsiaz/sentinel1-grd-rtc/GRD/2026/12/20/")
    assert scenes[0].bands["vh"].endswith("/iw-vh.rtc.tiff")


@pytest.mark.parametrize(
    "address",
    [
        "https://attacker.example/iw-vh.tiff",
        "https://sentinel1euwestrtc.blob.core.windows.net.attacker.example/a/b.tiff",
        reader.ASSET_PREFIX + "a/../../b.tiff",
        reader.ASSET_PREFIX + "a/b.tiff?x=1",
        reader.ASSET_PREFIX,
    ],
)
def test_an_image_address_somewhere_else_is_refused(address):
    item = Item.from_dict(RECORDED[0])
    item.assets["vh"].href = address
    assert reader.parse([item]) == []


def test_one_pass_counts_once_but_two_orbits_on_a_day_stay_apart(make_scene):
    whole = make_scene()
    part = replace(whole, id="A_part", footprint=ground(500, 700, 560, 500))
    other = replace(whole, id="other", orbit="descending", relative_orbit=107)
    assert best_per_pass([part, other, whole], PLOT) == [other, whole]


def answer(monkeypatch, *answers):
    left = list(answers)

    def get(url, **_kwargs):
        reply = left.pop(0)
        status, headers, content = reply
        request = httpx.Request("GET", url)
        return httpx.Response(status, headers=headers, content=content, request=request)

    monkeypatch.setattr(reader.httpx, "get", get)
    return left


def token_reply(value, minutes):
    expiry = (datetime.now(UTC) + timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")
    return 200, {}, json.dumps({"token": value, "msft:expiry": expiry}).encode()


def test_a_token_is_shared_and_renewed_before_it_runs_out(monkeypatch):
    left = answer(monkeypatch, token_reply("one", 5), token_reply("two", 45))
    tokens = reader.Token()
    assert tokens.get() == "one"
    assert [tokens.get(), tokens.get()] == ["two", "two"]
    assert left == []


def test_a_bad_token_answer_tells_nothing(monkeypatch):
    body = json.dumps({"token": SECRET}).encode()
    answer(monkeypatch, (200, {}, body), (500, {}, SECRET.encode()))
    for _ in range(2):
        with pytest.raises(CatalogUnavailable) as caught:
            reader.Token().get()
        assert SECRET not in str(caught.value)
        assert caught.value.__context__ is None


def test_what_the_image_library_logs_about_a_token_is_hidden(caplog):
    with caplog.at_level(logging.WARNING):
        logging.getLogger("rasterio._env").warning("%s failed: Signature did not match", SECRET)
        logging.getLogger("rasterio._env").warning("Timeout was reached")
    assert [record.getMessage() for record in caplog.records] == [
        "The image store refused the token",
        "Timeout was reached",
    ]


# --- Reading ---------------------------------------------------------------------------


def test_the_mean_is_taken_before_the_decibels(make_scene):
    vh = np.full((120, 120), 0.001)
    vh[:, 60:] = 0.019  # a mean of 0.01, or -20 dB; the mean of the dB values is -23.6
    [echo] = read_echoes(make_scene(vh=vh), [PLOT])
    assert echo.vh == pytest.approx(-20, abs=0.3)
    assert echo.vv == pytest.approx(-10, abs=0.01)
    assert echo.dots == pytest.approx(400, abs=20)


def test_a_small_or_half_seen_field_gives_none(make_scene):
    vv = np.full((120, 120), 0.1)
    vv[:, 58:] = -32768  # no data over 60% of the field
    assert read_echoes(make_scene(vv=vv), [PLOT]) == [None]
    [small, whole, outside] = read_echoes(
        make_scene(ago(3)), [SMALL, PLOT, ground(5000, 5300, 5300, 5000)]
    )
    assert (small, outside) == (None, None) and whole is not None


def test_an_unreadable_scene_names_only_the_kind_of_error(make_scene):
    scene = make_scene()
    Path(scene.bands["vh"]).unlink()
    with pytest.raises(SceneUnreadable) as caught:
        read_echoes(scene, [PLOT])
    assert str(caught.value) == "RasterioIOError"
    assert caught.value.__context__ is None


# --- Meaning ---------------------------------------------------------------------------

TODAY = date(2026, 12, 28)


def passes(*values, number=173, last=3, every=12):
    """The newest value was measured `last` days ago."""
    orbit = "ascending" if number == 173 else "descending"
    return [
        Pass(TODAY - timedelta(days=last + every * back), orbit, number, -10.0, vh)
        for back, vh in enumerate(reversed(values))
    ]


@pytest.mark.parametrize(
    ("values", "state", "change"),
    [
        ((-17, -17, -15.5, -15.5), "rising", 1.5),
        ((-17, -17, -15.51, -15.51), "steady", 1.49),
        ((-13, -13, -14.5, -14.5), "falling", -1.5),
        ((-14, -14.2, -14.1, -13.9), "steady", 0.1),
        ((-16, -14, -14), "rising", 2),  # one earlier pass is enough
        ((-25, -14, -14, -14, -14), "steady", 0),  # too long ago to count
    ],
)
def test_the_newest_two_passes_are_compared_with_the_weeks_before(values, state, change):
    result = assess_radar(passes(*values), TODAY)
    assert (result.state, result.reason) == (state, "compared")
    assert result.orbits[0].change_db == change
    assert result.until == TODAY - timedelta(days=3)


def test_too_few_or_old_passes_give_no_direction():
    for given, reason in (
        ([], "no_passes"),
        (passes(-17, -12), "too_few_passes"),
        (passes(-17, -17, -12, -12, last=MAX_AGE_DAYS + 1), "no_recent_pass"),
        (passes(-17, -12, -12, every=20), "too_few_passes"),
    ):
        result = assess_radar(given, TODAY)
        assert (result.state, result.reason) == ("not_enough_passes", reason)


def test_orbits_are_never_joined():
    # Bare ground, seen 1.5 dB brighter by the other orbit, in turn: nothing has changed.
    both = passes(-14, -14, -14, -14, last=8) + passes(-12.5, -12.5, -12.5, -12.5, number=107)
    result = assess_radar(both, TODAY)
    assert result.state == "steady"
    assert [orbit.change_db for orbit in result.orbits] == [0, 0]
    # Three passes, but only two from one side.
    mixed = passes(-14, -14, last=8) + passes(-10, number=107)
    assert assess_radar(mixed, TODAY).state == "not_enough_passes"
    # The same number from the other direction is another orbit too.
    turned = [replace(item, orbit="descending") for item in passes(-14, last=1)]
    assert len(assess_radar(passes(-14) + turned, TODAY).orbits) == 2


def test_orbits_that_disagree_are_unclear():
    up = passes(-17, -17, -15, -15)
    for other in ((-12, -12, -15, -15), (-12, -12, -12, -12)):
        result = assess_radar(up + passes(*other, number=107), TODAY)
        assert (result.state, result.reason) == ("unclear", "orbits_disagree")
    # An orbit without enough passes has no say.
    assert assess_radar(up + passes(-12, number=107), TODAY).state == "rising"


# --- Job and API -----------------------------------------------------------------------


@pytest.fixture
def field(db, call):
    return add_field(call, PLOT)


def add_field(call, plot, user="alice"):
    body = {"name": "North", "crop": "wheat", "sowingDate": ago(40).isoformat()}
    response = call("POST", FIELDS, user=user, json=body | {"boundary": mapping(plot)})
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def sky(monkeypatch):
    scenes, asked = [], []

    def find(_bbox, start, end):
        asked.append((start, end))
        return [scene for scene in scenes if start <= scene.day <= end]

    monkeypatch.setattr(reader, "find_radar_scenes", find)
    return scenes, asked


def radar(call, field, user="alice"):
    return call("GET", f"{FIELDS}/{field['id']}/radar", user=user)


def checked(db):
    db.expire_all()
    return db.scalars(select(FieldSeason.radar_checked_until)).one()


def count(db, model=RadarObservation):
    return db.scalar(select(func.count()).select_from(model))


def test_the_job_stores_each_pass_once_and_the_owner_sees_the_change(
    db, call, field, sky, make_scene
):
    waiting = radar(call, field).json()
    assert (waiting["reason"], waiting["checkedUntil"]) == ("not_checked_yet", None)
    scenes, asked = sky
    for days, vh in ((38, 0.01), (26, 0.01), (14, 0.02), (2, 0.02)):
        scenes.append(make_scene(ago(days), vh=vh))
    scenes.append(make_scene(ago(2), orbit="descending", number=107))
    counts = job.ingest_new_radar(db)
    assert (counts["seasons"], counts["scenes"], counts["stored"]) == (1, 5, 5)
    assert asked == [(ago(70), ago(0))]  # from 30 days before sowing
    assert job.ingest_new_radar(db)["seasons"] == 0
    assert job.ingest_radar(db)["scenes"] == 0
    assert asked[-1] == (ago(10), ago(0))

    seen = radar(call, field).json()
    assert (seen["state"], seen["reason"]) == ("rising", "compared")
    assert (seen["comparedFrom"], seen["comparedTo"]) == (
        ago(38).isoformat(),
        ago(2).isoformat(),
    )
    assert (seen["lastRadarDate"], seen["lastClearDate"]) == (ago(2).isoformat(), None)
    assert seen["noClearImage"] is True
    up, down = seen["orbits"]
    assert (up["direction"], up["relativeOrbit"], up["changeDb"]) == ("ascending", 173, 3.01)
    assert [item["vh"] for item in up["passes"]] == [-20, -20, -16.99, -16.99]
    assert (down["reason"], len(down["passes"])) == ("too_few_passes", 1)
    assert "Copernicus Sentinel" in seen["credit"]
    assert "Planetary Computer" in seen["source"]["name"]

    assert radar(call, field, "bob").status_code == 404
    assert radar(call, field, None).status_code == 401
    exported = call("POST", "/api/v1/me/export", user="alice").json()["fields"][0]["radar"]
    assert len(exported) == 5
    assert exported[0] == {
        "date": ago(38).isoformat(),
        "direction": "ascending",
        "relativeOrbit": 173,
        "vv": -10,
        "vh": -20,
        "dots": exported[0]["dots"],
        "scene": scenes[0].id,
    }


def test_a_clear_image_is_new_for_ten_days(db, call, field):
    db.add(
        SatelliteScene(
            id="s", provider="test", tile="43RCP", acquired_at=datetime.now(UTC), cloud_pct=1
        )
    )
    db.flush()
    own = db.scalars(select(Field.id)).one()
    values = {"ndvi": 0.5, "ndre": 0.2, "ndmi": 0.1, "stats": {}}
    db.add(FieldObservation(field_id=own, scene_id="s", day=ago(11), valid_fraction=1, **values))
    db.add(FieldObservation(field_id=own, scene_id="s", day=ago(1), valid_fraction=0))  # cloud
    db.commit()
    seen = radar(call, field).json()
    assert (seen["lastClearDate"], seen["noClearImage"]) == (ago(11).isoformat(), True)
    db.add(FieldObservation(field_id=own, scene_id="s", day=ago(10), valid_fraction=1, **values))
    db.commit()
    assert radar(call, field).json()["noClearImage"] is False


def test_a_small_field_is_told_so_and_never_read(db, call, sky):
    small = add_field(call, ground(100, 160, 160, 100))
    assert job.ingest_new_radar(db)["seasons"] == 0
    assert sky[1] == []
    assert radar(call, small).json()["reason"] == "field_too_small"


def test_only_a_named_window_of_the_present_season_is_read(db, call, field, sky):
    season = db.scalars(select(FieldSeason)).one()
    season.sowing_date = ago(400)
    db.add(
        FieldSeason(field_id=season.field_id, crop="wheat", sowing_date=ago(800), ended_on=ago(600))
    )
    db.commit()
    job.ingest_radar(db)
    assert sky[1] == [(ago(job.MAX_WINDOW_DAYS), ago(0))]


def test_a_scene_that_cannot_be_read_does_not_stop_the_rest(
    db, field, sky, make_scene, caplog, token
):
    good, broken = make_scene(ago(14)), make_scene(ago(4))
    path = Path(broken.bands["vh"])
    content = path.read_bytes()
    path.unlink()
    sky[0].extend([good, broken])
    counts = job.ingest_new_radar(db)
    assert (counts["stored"], counts["failed_scenes"]) == (1, 1)
    assert token.asked == 3
    assert "sig=" not in caplog.text and SECRET not in repr([vars(r) for r in caplog.records])
    assert checked(db) == ago(5)
    path.write_bytes(content)
    assert job.ingest_radar(db)["stored"] == 1
    assert checked(db) == ago(0)


def test_nothing_readable_or_no_token_is_a_failed_job(
    db, field, sky, make_scene, monkeypatch, token
):
    scene = make_scene()
    Path(scene.bands["vv"]).unlink()
    sky[0].append(scene)
    with pytest.raises(RuntimeError):
        job.ingest_new_radar(db)

    def refused():
        raise CatalogUnavailable("radar token: ConnectError")

    monkeypatch.setattr(token, "get", refused)
    asked = len(sky[1])
    with pytest.raises(CatalogUnavailable):
        job.ingest_radar(db)
    assert len(sky[1]) == asked


def test_two_runs_do_not_overlap(db, field, monkeypatch):
    results = []

    def find(*_args):
        results.append(job.ingest_new_radar(db))
        return []

    monkeypatch.setattr(reader, "find_radar_scenes", find)
    job.ingest_radar(db)
    assert results == [{"skipped": "another run is active"}]


def test_a_new_outline_forgets_the_radar_and_a_deleted_field_too(db, call, field, sky, make_scene):
    sky[0].append(make_scene())
    job.ingest_new_radar(db)
    path = f"{FIELDS}/{field['id']}"
    assert call("PATCH", path, user="alice", json={"name": "South"}).status_code == 200
    assert (count(db), checked(db)) == (1, ago(0))
    call("PATCH", path, user="alice", json={"sowingDate": ago(60).isoformat()})
    assert (count(db), checked(db)) == (1, None)  # an earlier start needs earlier passes
    moved = mapping(PLOT.buffer(0.0002).envelope)
    assert call("PATCH", path, user="alice", json={"boundary": moved}).status_code == 200
    assert (count(db), checked(db)) == (0, None)
    job.ingest_new_radar(db)
    assert count(db) == 1
    assert call("DELETE", path, user="alice").status_code == 204
    assert count(db) == 0


def test_a_field_redrawn_during_the_run_gets_no_old_numbers(
    db, call, field, sky, make_scene, monkeypatch
):
    sky[0].append(make_scene())
    read = job._read

    def read_while_moving(work):
        moved = mapping(PLOT.buffer(0.0002).envelope)
        call("PATCH", f"{FIELDS}/{field['id']}", user="alice", json={"boundary": moved})
        return read(work)

    monkeypatch.setattr(job, "_read", read_while_moving)
    assert job.ingest_new_radar(db)["outdated"] == 1
    assert (count(db), checked(db)) == (0, None)


# --- Radar decides nothing -------------------------------------------------------------


def test_radar_changes_no_risk_no_alert_and_no_greenness(db, call, field, monkeypatch):
    from test_pest import Sky

    from app.services import weather

    monkeypatch.setattr(weather, "provider", Sky())
    path = f"{FIELDS}/{field['id']}"

    def results():
        db.expire_all()
        run_risk(db)
        db.commit()
        scores = db.execute(
            select(RiskScore.pest, RiskScore.day, RiskScore.score, RiskScore.components).order_by(
                RiskScore.pest, RiskScore.day
            )
        ).all()
        health = call("GET", f"{path}/health", user="alice").json()
        outlook = call("GET", f"{path}/outlook", user="alice").json()
        outlook.pop("updatedAt")
        return [tuple(row) for row in scores], count(db, Alert), health, outlook

    before = results()
    assert before[0]
    own = db.scalars(select(Field.id)).one()
    for back, vh in enumerate((-25, -25, -12, -12)):  # a violent fall
        db.add(
            RadarObservation(
                field_id=own,
                scene_id=f"r{back}",
                day=ago(2 + 12 * back),
                orbit="ascending",
                relative_orbit=173,
                vv_db=-10,
                vh_db=vh,
                dots=400,
            )
        )
    db.commit()
    assert radar(call, field).json()["state"] == "falling"
    assert results() == before


def test_only_the_radar_parts_of_the_server_know_radar():
    """A new reader of these numbers must be a decision, not an accident."""
    app = Path(reader.__file__).parents[1]
    known = {
        path.relative_to(app).as_posix()
        for path in app.rglob("*.py")
        if "radar" in path.read_text(encoding="utf-8").lower()
    }
    assert known == {
        "db/models.py",
        "hosted.py",  # only when the job runs
        "jobs/radar.py",
        "jobs/schedule.py",
        "jobs/worker.py",
        "routes/fields.py",
        "routes/me.py",
        "satellite/radar.py",
        "satellite/radar_reader.py",
        "services/field_health.py",  # deletes the rows when the outline changes
        "services/radar.py",
    }


@pytest.mark.network
def test_live_field_from_drawing_to_both_answers(db, call, monkeypatch):
    """Run with: pytest -m network"""
    monkeypatch.setattr(reader, "token", reader.Token())
    field = add_field(call, box(73.0928, 30.6428, 73.0956, 30.6454))
    optical, echoes = ingest_new_fields(db), job.ingest_new_radar(db)
    health = call("GET", f"{FIELDS}/{field['id']}/health", user="alice")
    seen = radar(call, field).json()
    print(optical, echoes, health.json(), seen, sep="\n")
    assert health.status_code == 200
    assert optical["scenes"] and not optical["failed_scenes"]
    assert echoes["stored"] and not echoes["failed_scenes"]
    assert (date.today() - date.fromisoformat(seen["lastRadarDate"])).days <= MAX_AGE_DAYS
    assert all(-35 < item["vh"] < 0 for orbit in seen["orbits"] for item in orbit["passes"])
