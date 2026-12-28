"""The satellite pipeline on tiny made-up images and recorded catalogue answers."""

import io
import json
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import numpy as np
import pytest
import rasterio
from PIL import Image
from pystac import Item
from rasterio.transform import from_origin
from rasterio.warp import transform_geom
from shapely.geometry import box, mapping, shape
from sqlalchemy import func, select

from app.db.models import (
    EvidenceAsset,
    FarmerProfile,
    Field,
    FieldObservation,
    FieldSeason,
    SatelliteScene,
    User,
)
from app.jobs import satellite as job
from app.jobs.maintenance import purge_orphan_pictures
from app.satellite import catalog
from app.satellite.catalog import Band, Scene, best_per_day
from app.satellite.chips import MAX_BYTES, SIZE, draw_chip
from app.satellite.reader import MAX_GRID_CELLS, read_fields
from app.satellite.weak_areas import find_weak_areas
from app.services.fields import locate
from app.services.files import chips_folder, field_folder

FIELDS = "/api/v1/fields"
UTM = "EPSG:32643"
LEFT, TOP = 317_600, 3_394_400  # near Sahiwal, on the 20 m grid
SIDE = 1_200
RECORDED = json.loads(
    (Path(__file__).parent / "fixtures" / "stac-sahiwal-2026-12.json").read_text(encoding="utf-8")
)
# A field of 200 by 200 m in the middle of the test images.
PLOT = shape(
    transform_geom(UTM, "EPSG:4326", mapping(box(LEFT + 500, TOP - 700, LEFT + 700, TOP - 500)))
)
SCALE, OFFSET = 0.0001, -0.1


def write(path, resolution, values, dtype="uint16"):
    """Save one number everywhere, or a (layers, rows, columns) array."""
    size = SIDE // resolution
    image = np.full((1, size, size), values) if np.ndim(values) == 0 else values
    grid = from_origin(LEFT, TOP, resolution, resolution)
    options = {"driver": "GTiff", "width": size, "height": size, "count": len(image)}
    with rasterio.open(path, "w", **options, dtype=dtype, crs=UTM, transform=grid) as target:
        target.write(image.astype(dtype))
    return str(path)


def number(reflectance):
    return round((reflectance - OFFSET) / SCALE)


@pytest.fixture
def make_scene(tmp_path):
    """A scene with even colours: NDVI 0.6, NDRE 0.25, NDMI 0.333 unless told otherwise."""

    def make(day=None, red=0.1, nir=0.4, scl=4, scene_id=None):
        day = day or datetime.now(UTC).date() - timedelta(days=2)
        name = scene_id or f"S2T_{day:%Y%m%d}"
        folder = tmp_path / name
        folder.mkdir()
        bands = {
            "red": Band(write(folder / "red.tif", 10, number(red)), SCALE, OFFSET),
            "nir": Band(write(folder / "nir.tif", 10, number(nir)), SCALE, OFFSET),
            "rededge1": Band(write(folder / "re.tif", 20, number(0.24)), SCALE, OFFSET),
            "nir08": Band(write(folder / "n8.tif", 20, number(0.4)), SCALE, OFFSET),
            "swir16": Band(write(folder / "sw.tif", 20, number(0.2)), SCALE, OFFSET),
            "scl": Band(write(folder / "scl.tif", 20, scl, "uint8")),
            "visual": Band(
                write(folder / "tci.tif", 10, np.full((3, SIDE // 10, SIDE // 10), 60), "uint8")
            ),
        }
        return Scene(
            id=name,
            provider="test",
            tile="43RCP",
            acquired_at=datetime(day.year, day.month, day.day, 6, tzinfo=UTC),
            cloud_pct=4.2,
            footprint=PLOT.buffer(0.05),
            bands=bands,
        )

    return make


# --- Catalogue -------------------------------------------------------------------------


def items(name):
    return [Item.from_dict(item) for item in RECORDED[name]]


def test_recorded_items_carry_scale_offset_and_dates():
    scenes = catalog.EARTH_SEARCH.parse(items("earth_search"))
    assert len(scenes) == len(RECORDED["earth_search"])
    scene = next(scene for scene in scenes if scene.id == "S2B_T43RCP_20261220T055245_L2A")
    assert (scene.day, scene.tile) == (date(2026, 12, 20), "43RCP")
    assert (scene.bands["red"].scale, scene.bands["red"].offset) == (0.0001, -0.1)
    assert scene.bands["red"].href.endswith("/B04.tif")
    assert scene.bands["scl"].scale == 1


def test_the_fallback_catalogue_is_understood_and_needs_keys():
    from app.settings import settings

    assert catalog.copernicus(settings) is None
    keyed = replace(settings, cdse_s3_access_key="a", cdse_s3_secret_key="b")
    fallback = catalog.copernicus(keyed)
    [scene] = fallback.parse(items("copernicus"))
    assert scene.tile == "43RCP"
    assert scene.bands["nir08"].href.endswith("_B8A_20m.jp2")
    assert (scene.bands["swir16"].scale, scene.bands["swir16"].offset) == (0.0001, -0.1)


def test_an_image_address_somewhere_else_is_refused():
    item = items("earth_search")[0]
    item.assets["red"].href = "https://attacker.example/B04.tif"
    assert catalog.EARTH_SEARCH.parse([item]) == []


def test_the_fallback_is_used_only_when_the_main_source_is_down(monkeypatch):
    class Down:
        def search(self, *_args):
            raise catalog.CatalogUnavailable("down")

    class Up:
        def search(self, *_args):
            return ["scene"]

    monkeypatch.setattr(catalog, "EARTH_SEARCH", Down())
    dates = (PLOT.bounds, date(2026, 12, 1), date(2026, 12, 2))
    with pytest.raises(catalog.CatalogUnavailable):
        catalog.find_scenes(*dates)
    monkeypatch.setattr(catalog, "copernicus", lambda _settings: Up())
    assert catalog.find_scenes(*dates) == ["scene"]


def test_overlapping_tiles_count_once_per_day():
    scenes = catalog.EARTH_SEARCH.parse(items("earth_search"))
    chosen = best_per_day(scenes, box(73.10, 30.66, 73.104, 30.664))
    assert len({scene.day for scene in chosen}) == len(chosen)
    assert {scene.tile for scene in chosen if scene.day == date(2026, 12, 20)} == {"43RCP"}


# --- Reading ---------------------------------------------------------------------------


def test_indices_use_the_scale_and_offset_of_the_scene(make_scene):
    [pixels] = read_fields(make_scene(), [PLOT])
    stats = pixels.statistics()
    assert pixels.valid_fraction == 1
    assert pixels.inside.sum() == pytest.approx(400, abs=20)
    assert stats["ndvi"]["mean"] == pytest.approx(0.6, abs=0.001)
    assert stats["ndre"]["mean"] == pytest.approx(0.25, abs=0.001)
    assert stats["ndmi"]["mean"] == pytest.approx(1 / 3, abs=0.001)
    assert stats["ndvi"]["std"] == 0


def test_clouds_are_left_out_and_a_mostly_hidden_field_gives_no_number(make_scene):
    classes = np.full((1, 60, 60), 4)
    classes[:, :, :28] = 9  # cloud over the west 560 m, 30% of the field
    [pixels] = read_fields(make_scene(scl=classes), [PLOT])
    assert pixels.valid_fraction == pytest.approx(0.7, abs=0.03)
    assert pixels.statistics()["ndvi"]["mean"] == pytest.approx(0.6, abs=0.001)

    classes[:, :, :31] = 3  # shadow, now over more than half of it
    scene = make_scene(scl=classes, scene_id="hidden")
    Path(scene.bands["red"].href).unlink()  # proves the large layers are not even opened
    [pixels] = read_fields(scene, [PLOT])
    assert pixels.valid_fraction < 0.6
    assert pixels.statistics() is None


def test_white_cloud_labelled_as_bare_soil_is_not_a_lost_crop(make_scene):
    # Seen near Sahiwal on 2026-12-27: the cloud map said "bare soil", red was 0.77.
    [pixels] = read_fields(make_scene(red=0.772, nir=0.819, scl=5), [PLOT])
    assert pixels.valid_fraction == 0
    assert pixels.statistics() is None
    assert pixels.visual is None
    [soil] = read_fields(make_scene(red=0.35, nir=0.42, scl=5, scene_id="soil"), [PLOT])
    assert soil.valid_fraction == 1


@pytest.mark.parametrize("code", [0, 1, 2, 3, 6, 7, 8, 9, 10, 11])
def test_only_plants_and_bare_soil_count_as_clear(make_scene, code):
    [pixels] = read_fields(make_scene(scl=code), [PLOT])
    assert pixels.valid_fraction == 0


def test_a_field_over_the_edge_of_the_image(make_scene):
    edge = shape(
        transform_geom(UTM, "EPSG:4326", mapping(box(LEFT - 50, TOP - 300, LEFT + 150, TOP - 100)))
    )
    [pixels, whole] = read_fields(make_scene(), [edge, PLOT])
    assert pixels.valid_fraction == pytest.approx(0.75, abs=0.05)
    assert pixels.statistics()["ndvi"]["mean"] == pytest.approx(0.6, abs=0.001)
    assert whole.valid_fraction == 1


def test_a_strip_narrower_than_a_pixel_still_gets_a_number(make_scene):
    strip = box(LEFT + 501, TOP - 900, LEFT + 504, TOP - 300)
    strip = shape(transform_geom(UTM, "EPSG:4326", mapping(strip)))
    [pixels] = read_fields(make_scene(), [strip])
    assert pixels.statistics()["ndvi"]["mean"] == pytest.approx(0.6, abs=0.001)


def test_the_grid_holds_only_clear_dots_inside_the_field(make_scene):
    classes = np.full((1, 60, 60), 4)
    classes[:, :, :28] = 9  # cloud over the west 60 m of the field
    red = np.full((1, 120, 120), number(0.1))
    red[:, 60:] = number(0.2)  # the south half is weaker
    scene = make_scene(scl=classes)
    write(Path(scene.bands["red"].href), 10, red)
    plot = box(LEFT + 505, TOP - 705, LEFT + 705, TOP - 505)  # its edge runs through dots
    [pixels] = read_fields(scene, [shape(transform_geom(UTM, "EPSG:4326", mapping(plot)))])
    grid = pixels.grid()
    values = np.array(grid["values"], dtype=float)
    assert grid["metres"] == 10
    assert values.shape == pytest.approx((20, 20), abs=2)
    for edge in (values[0], values[-1], values[:, 0], values[:, -1], values[:, 3]):
        assert np.isnan(edge).all()
    assert values[4, 12] == 0.6 and values[-4, 12] == 0.33
    assert np.isfinite(values).sum() < (pixels.inside & pixels.clear).sum()


def test_a_big_field_has_a_coarser_grid_and_a_hidden_one_none(make_scene):
    big = box(LEFT + 100, TOP - 1100, LEFT + 1100, TOP - 100)
    big = shape(transform_geom(UTM, "EPSG:4326", mapping(big)))
    [pixels] = read_fields(make_scene(), [big])
    grid = pixels.grid()
    cells = sum(len(row) for row in grid["values"])
    assert grid["metres"] == 40 and 600 <= cells <= MAX_GRID_CELLS
    assert len(json.dumps(grid)) < 7_000
    [hidden] = read_fields(make_scene(scl=9, scene_id="hidden"), [big])
    assert hidden.grid() is None


# --- Weak areas ------------------------------------------------------------------------


def part_of(rows, columns, shape=(18, 18), below=0.2, metres=10):
    """An even field with one weaker part."""
    values = np.full(shape, 0.7)
    values[rows, columns] -= below
    return {"metres": metres, "values": values.tolist()}


@pytest.mark.parametrize(
    ("rows", "columns", "direction"),
    [
        (slice(0, 5), slice(None), "north"),
        (slice(13, 18), slice(13, 18), "south_east"),
        (slice(None), slice(0, 4), "west"),
        (slice(0, 5), slice(0, 5), "north_west"),
        (slice(6, 12), slice(6, 12), "centre"),
    ],
)
def test_a_weak_part_has_a_direction_a_share_and_a_difference(rows, columns, direction):
    grid = part_of(rows, columns)
    found = find_weak_areas(grid)
    share = np.mean(np.array(grid["values"]) < 0.6)
    assert found["middle"] == 0.7
    assert found["areas"] == [
        {
            "direction": direction,
            "sharePercent": round(100 * share),
            "ndvi": 0.5,
            "belowMiddle": 0.2,
        }
    ]


def test_a_weak_rim_is_not_called_the_centre():
    values = np.full((18, 18), 0.5)
    values[2:16, 2:16] = 0.7
    [area] = find_weak_areas({"metres": 10, "values": values.tolist()})["areas"]
    assert area["direction"] == "several_sides"


def test_small_or_faint_differences_are_no_weak_part():
    noise = np.random.default_rng(1).normal(0.6, 0.05, (18, 18)).round(2)
    for grid in (
        {"metres": 10, "values": noise.tolist()},  # ordinary measurement noise
        part_of(slice(0, 9), slice(None), below=0.09),
        part_of(slice(0, 2), slice(0, 2)),  # four dots
        part_of(slice(0, 3), slice(0, 3)),  # nine dots, but under 5% of the field
    ):
        found = find_weak_areas(grid)
        assert (found["available"], found["areas"]) == (True, [])
    assert len(find_weak_areas(part_of(slice(0, 2), slice(0, 9)))["areas"]) == 1  # 18 dots
    assert len(find_weak_areas(part_of(slice(0, 8), slice(None), below=0.1))["areas"]) == 1


def test_without_enough_dots_nothing_is_said():
    assert find_weak_areas(None) == {"available": False, "reason": "no_pixel_map"}
    empty = {"metres": 10, "values": [[None] * 9] * 9}
    few = part_of(slice(0, 1), slice(None), shape=(2, 7))
    for grid in (empty, few):
        assert find_weak_areas(grid) == {"available": False, "reason": "too_few_dots"}
    # The same cells of 30 m stand for nine times as many dots.
    assert find_weak_areas({**few, "metres": 30})["available"] is True


# --- Pictures --------------------------------------------------------------------------


@pytest.mark.parametrize("kind", ["rgb", "ndvi"])
def test_pictures_are_small_even_when_the_image_is_noise(make_scene, kind):
    [pixels] = read_fields(make_scene(), [PLOT])
    noise = np.random.default_rng(1)
    size = pixels.view.size
    pixels = replace(
        pixels,
        visual=noise.integers(0, 255, (3, size, size), dtype=np.uint8),
        indices={"ndvi": noise.random((size, size))},
    )
    content = draw_chip(pixels, kind, date(2026, 12, 20), 21.7)
    assert len(content) <= MAX_BYTES
    assert Image.open(io.BytesIO(content)).size == (SIZE, SIZE)


# --- Job and API -----------------------------------------------------------------------


@pytest.fixture
def field(db, call):
    sowing = datetime.now(UTC).date() - timedelta(days=40)
    body = {
        "name": "North",
        "crop": "wheat",
        "sowingDate": sowing.isoformat(),
        "boundary": mapping(PLOT),
    }
    response = call("POST", FIELDS, user="alice", json=body)
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def sky(monkeypatch):
    """The scenes the catalogue will offer. Counts how often it is asked."""
    scenes, asked = [], []

    def find(_bbox, start, end):
        asked.append((start, end))
        return [scene for scene in scenes if start <= scene.day <= end]

    monkeypatch.setattr(job, "find_scenes", find)
    return scenes, asked


def ago(days):
    return datetime.now(UTC).date() - timedelta(days=days)


def test_the_job_stores_numbers_and_pictures_once(db, call, field, sky, make_scene):
    scenes, asked = sky
    scenes += [make_scene(ago(12)), make_scene(ago(7), scl=9), make_scene(ago(2), nir=0.5)]
    counts = job.ingest_new_fields(db)
    assert (counts["scenes"], counts["clear"], counts["cloudy"]) == (3, 2, 1)
    assert asked == [(ago(40), ago(0))]
    rows = db.scalars(select(FieldObservation).order_by(FieldObservation.day)).all()
    assert [round(row.ndvi, 2) if row.ndvi else None for row in rows] == [0.6, None, 0.67]
    assert len(list(field_folder(rows[0].field_id).iterdir())) == 4

    # Running again finds nothing new, and the quick job has nothing left to do.
    assert job.ingest_satellite(db)["scenes"] == 0
    assert asked[-1] == (ago(10), ago(0))
    assert job.ingest_new_fields(db)["seasons"] == 0
    assert db.scalar(select(func.count()).select_from(EvidenceAsset)) == 4

    path = f"{FIELDS}/{field['id']}"
    health = call("GET", f"{path}/health", user="alice").json()
    assert health["lastClearDate"] == ago(2).isoformat()
    assert (health["badge"], health["reasons"]) == ("unknown", ["no_comparison"])
    assert [item["clearPercent"] for item in health["observations"]] == [100, 0, 100]
    assert "Copernicus Sentinel" in health["credit"]

    pictures = call("GET", f"{path}/evidence?from={ago(5)}", user="alice").json()["pictures"]
    assert [(item["date"], item["kind"]) for item in pictures] == [
        (ago(2).isoformat(), "ndvi"),
        (ago(2).isoformat(), "rgb"),
    ]
    picture = call("GET", pictures[0]["url"], user="alice")
    assert picture.headers["content-type"] == "image/png"
    assert "private" in picture.headers["cache-control"]
    # Nobody else can see any of it.
    for url in (f"{path}/health", f"{path}/evidence", pictures[0]["url"]):
        assert call("GET", url, user="bob").status_code == 404
        assert call("GET", url).status_code == 401
    exported = call("POST", "/api/v1/me/export", user="alice").json()
    seen = exported["fields"][0]["satellite"]
    assert len(seen) == 3 and seen[1]["growthGrid"] is None
    assert seen[0]["growthGrid"]["metres"] == 10
    assert {value for row in seen[0]["growthGrid"]["values"] for value in row} == {None, 0.6}


def test_a_shape_made_in_this_session_counts_as_unchanged(db, sky, make_scene):
    """Its bytes differ from what the database returns, although the shape is the same."""
    user = User(firebase_uid="same-session", profile=FarmerProfile())
    db.add(user)
    db.flush()
    boundary, hectares, district = locate(db, PLOT)
    plot = Field(user_id=user.id, name="x", boundary=boundary, area_ha=hectares)
    plot.district_id = district
    plot.seasons = [FieldSeason(crop="wheat", sowing_date=ago(30))]
    db.add(plot)
    db.commit()
    sky[0].append(make_scene())
    assert job.ingest_new_fields(db)["clear"] == 1


def test_a_scene_that_cannot_be_read_is_tried_again(db, field, sky, make_scene):
    scenes, _ = sky
    good, broken = make_scene(ago(12)), make_scene(ago(4))
    red = Path(broken.bands["red"].href)
    content = red.read_bytes()
    red.unlink()
    scenes += [good, broken]
    assert job.ingest_new_fields(db)["failed_scenes"] == 1
    assert db.scalars(select(FieldSeason.images_checked_until)).one() == ago(5)
    red.write_bytes(content)
    assert job.ingest_satellite(db)["scenes"] == 1
    db.expire_all()
    assert db.scalars(select(FieldSeason.images_checked_until)).one() == ago(0)


def test_nothing_readable_is_a_failed_job(db, field, sky, make_scene):
    scene = make_scene()
    Path(scene.bands["scl"].href).unlink()
    sky[0].append(scene)
    with pytest.raises(RuntimeError):
        job.ingest_new_fields(db)


def test_two_runs_do_not_overlap(db, field, sky, monkeypatch):
    results = []

    def find(*_args):
        results.append(job.ingest_new_fields(db))
        return []

    monkeypatch.setattr(job, "find_scenes", find)
    job.ingest_satellite(db)
    assert results == [{"skipped": "another run is active"}]


def test_moving_a_field_forgets_its_images(db, call, field, sky, make_scene):
    sky[0].append(make_scene())
    job.ingest_new_fields(db)
    path = f"{FIELDS}/{field['id']}"
    folder = chips_folder() / field["id"]
    same = call("PATCH", path, user="alice", json={"boundary": field["boundary"]})
    assert same.status_code == 200 and folder.exists()
    moved = mapping(shape(field["boundary"]).buffer(0.0002).envelope)
    assert call("PATCH", path, user="alice", json={"boundary": moved}).status_code == 200
    assert not folder.exists()
    assert db.scalar(select(func.count()).select_from(FieldObservation)) == 0
    db.expire_all()
    assert db.scalars(select(FieldSeason.images_checked_until)).one() is None


def test_a_field_redrawn_during_the_run_gets_no_old_numbers(
    db, call, field, sky, make_scene, monkeypatch
):
    sky[0].append(make_scene())
    read = job._read

    def read_while_moving(work):
        moved = mapping(shape(field["boundary"]).buffer(0.0002).envelope)
        call("PATCH", f"{FIELDS}/{field['id']}", user="alice", json={"boundary": moved})
        return read(work)

    monkeypatch.setattr(job, "_read", read_while_moving)
    assert job.ingest_new_fields(db)["outdated"] == 1
    assert db.scalar(select(func.count()).select_from(FieldObservation)) == 0
    db.expire_all()
    assert db.scalars(select(FieldSeason.images_checked_until)).one() is None


def test_pictures_disappear_with_the_field_and_the_account(db, call, field, sky, make_scene, auth):
    sky[0].append(make_scene())
    job.ingest_new_fields(db)
    folder = chips_folder() / field["id"]
    assert folder.exists()
    assert call("DELETE", f"{FIELDS}/{field['id']}", user="alice").status_code == 204
    assert not folder.exists()

    second = call(
        "POST",
        FIELDS,
        user="alice",
        json={k: field[k] for k in ("name", "boundary")} | {"crop": "wheat"},
    ).json()
    job.ingest_new_fields(db)
    assert (chips_folder() / second["id"]).exists()
    assert call("DELETE", "/api/v1/me", user="alice").status_code == 204
    assert not (chips_folder() / second["id"]).exists()


def test_orphan_pictures_are_removed(db, field):
    chips_folder().mkdir(parents=True, exist_ok=True)
    kept = chips_folder() / field["id"]
    orphan = chips_folder() / "00000000-0000-4000-8000-000000000000"
    for folder in (kept, orphan):
        folder.mkdir(exist_ok=True)
    purge_orphan_pictures(db)
    assert kept.exists() and not orphan.exists()


def test_past_seasons_are_checked_and_searched(db, call, field, sky):
    path = f"{FIELDS}/{field['id']}/past-seasons"
    season = {
        "crop": "wheat",
        "sowingDate": ago(400).isoformat(),
        "endedOn": ago(250).isoformat(),
    }
    saved = call("POST", path, user="alice", json=season)
    assert saved.status_code == 201
    # The current season stays first.
    assert [item["endedOn"] for item in saved.json()["seasons"]] == [None, ago(250).isoformat()]
    assert call("POST", path, user="alice", json=season).status_code == 409
    current = {**season, "sowingDate": ago(60).isoformat(), "endedOn": ago(20).isoformat()}
    assert call("POST", path, user="alice", json=current).status_code == 409
    for wrong in ({"endedOn": ago(390).isoformat()}, {"endedOn": ago(-5).isoformat()}):
        assert call("POST", path, user="alice", json=season | wrong).status_code == 422
    assert call("POST", path, user="bob", json=season).status_code == 404

    job.ingest_new_fields(db)
    assert sorted(sky[1]) == [(ago(400), ago(250)), (ago(40), ago(0))]
    # A finished season is never searched again.
    sky[1].clear()
    job.ingest_satellite(db)
    assert sky[1] == [(ago(10), ago(0))]


def test_health_compares_with_similar_fields_nearby(db, call, field):
    """Five neighbours do well and this field does not. Their owners stay anonymous."""
    db.add(
        SatelliteScene(
            id="s", provider="test", tile="43RCP", acquired_at=datetime.now(UTC), cloud_pct=1
        )
    )
    mine = db.scalars(select(Field)).one()
    stats = {"ndvi": {"mean": 0.5}}
    for i in range(5):
        boundary = mapping(box(73.09 + i / 500, 30.65, 73.091 + i / 500, 30.651))
        body = {"name": f"n{i}", "crop": "wheat", "boundary": boundary}
        body["sowingDate"] = ago(38).isoformat()
        assert call("POST", FIELDS, user=f"neighbour{i}", json=body).status_code == 201
    for item in db.scalars(select(Field)):
        for day in (ago(9), ago(3)):
            value = 0.35 if item.id == mine.id else 0.6
            numbers = {"ndvi": value, "ndre": value / 2, "ndmi": 0.1, "stats": stats}
            db.add(
                FieldObservation(
                    field_id=item.id, scene_id="s", day=day, valid_fraction=1, **numbers
                )
            )
    db.commit()
    health = call("GET", f"{FIELDS}/{field['id']}/health", user="alice").json()
    assert (health["badge"], health["reasons"]) == ("stress", ["far_below_normal"])
    assert (health["zPeers"], health["zHistory"]) == (-5.0, None)
    assert health["percentVsNormal"] == -42


@pytest.mark.network
def test_live_search_and_read():
    """Run with: pytest -m network"""
    plot = box(73.1005, 30.6605, 73.1021, 30.6621)
    scenes = catalog.EARTH_SEARCH.search(plot.bounds, date(2026, 12, 13), date(2026, 12, 17))
    [scene] = best_per_day(scenes, plot)
    [pixels] = read_fields(scene, [plot], pictures=False)
    assert pixels.valid_fraction > 0.9
    assert -0.2 < pixels.statistics()["ndvi"]["mean"] < 1


def test_the_catalogue_is_not_told_exactly_where_a_field_is():
    from uuid import uuid4

    from app.jobs.satellite import Target, search_area

    day = date(2026, 12, 1)
    plot = Target(1, uuid4(), box(73.1012, 30.6634, 73.1041, 30.6655), day, day)
    assert search_area([plot]) == (73.1, 30.6, 73.2, 30.7)
    southwest = Target(1, uuid4(), box(-0.02, -0.03, -0.01, -0.02), day, day)
    assert search_area([southwest]) == (-0.1, -0.1, 0.0, 0.0)


def test_a_coarse_reading_gives_the_same_average_and_full_pictures(make_scene):
    scene = make_scene()
    fine, coarse = (
        read_fields(scene, [PLOT, PLOT], pictures=[True, False], coarse=detail) for detail in (1, 8)
    )
    assert coarse[0].statistics()["ndvi"]["mean"] == fine[0].statistics()["ndvi"]["mean"]
    assert coarse[0].valid_fraction == 1
    assert coarse[0].visual.shape == (3, coarse[0].view.size, coarse[0].view.size)
    assert coarse[1].visual is None
    assert coarse[0].view.size % 16 == 0
