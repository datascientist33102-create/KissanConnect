import json
from collections import Counter
from datetime import date
from uuid import uuid4

import pytest
import shapely
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import CropCalendar, District
from app.db.reference import DATA
from app.services.districts import crop_calendars, last_sowing
from app.services.fields import CROPS

URL = "/api/v1/districts"
PROVINCES = {
    "punjab": 37,
    "balochistan": 36,
    "khyber-pakhtunkhwa": 36,
    "sindh": 29,
    "gilgit-baltistan": 14,
    "azad-kashmir": 10,
    "islamabad": 1,
}


def test_the_public_list_has_every_district(db, call):
    response = call("GET", URL)
    assert response.headers["cache-control"] == "public, max-age=600"
    districts = response.json()["districts"]
    assert Counter(item["province"] for item in districts) == PROVINCES
    assert len({item["name"]["en"] for item in districts}) == 163
    assert all(item["name"]["ur"] for item in districts)
    lahore = next(item for item in districts if item["id"] == "lahore")
    assert lahore == {
        "id": "lahore",
        "name": {"en": "Lahore", "ur": "لاہور"},
        "province": "punjab",
        "supportLevel": "preview",
        "lat": 31.52,
        "lon": 74.36,
    }


def test_outlines_are_small_and_fit_the_list(db, call):
    response = call("GET", f"{URL}/outlines")
    assert response.headers["cache-control"] == "public, max-age=600"
    assert response.headers["content-type"] == "application/geo+json"
    assert len(response.content) < 200_000
    assert response.headers["content-encoding"] == "gzip"  # for slow phones
    body = response.json()
    assert body["source"]["licence"] == "CC BY 3.0 IGO"
    assert {item["id"] for item in body["features"]} == set(db.scalars(select(District.id)))


@pytest.mark.parametrize("file", ["pakistan-districts.json", "pakistan-outlines.json"])
def test_neighbours_share_their_border(file):
    """No gaps and no overlaps, so no field falls between two districts."""
    content = json.loads((DATA / file).read_text(encoding="utf-8"))
    rows = content.get("districts") or content["features"]
    shapes = [shapely.geometry.shape(row.get("boundary") or row["geometry"]) for row in rows]
    assert shapely.is_valid(shapes).all()
    assert shapely.coverage_is_valid(shapes)


def test_support_level_follows_the_wheat_calendar(db):
    levels = dict(db.execute(select(District.id, District.support_level)).all())
    for district, level in levels.items():
        expected = "preview" if crop_calendars(db, district, "wheat") else "basic"
        assert level == expected, district
    assert Counter(levels.values()) == {"preview": 133, "basic": 30}  # none is "full" yet
    assert levels["gilgit"] == levels["mirpur"] == levels["karachi-south"] == "basic"


def test_every_calendar_has_a_source_and_waits_for_an_expert(db):
    rows = db.scalars(select(CropCalendar)).all()
    known = {
        province: set(db.scalars(select(District.id).where(District.province == province)))
        for province in PROVINCES
    }
    assert len(rows) == 43
    for row in rows:
        assert row.source_name and row.source_url.startswith("https://")
        assert (row.status, row.checked_by, row.checked_at) == ("unchecked", None, None)
        assert row.crop in CROPS
        assert set(row.districts) <= known[row.province]


@pytest.mark.parametrize(
    ("district", "crop", "start"),
    [
        ("lahore", "wheat", "11-01"),
        ("chakwal", "wheat", "10-20"),
        ("islamabad", "wheat", "10-20"),
        ("larkana", "wheat", "11-07"),
        ("badin", "wheat", "11-01"),
        ("peshawar", "wheat", "11-05"),
        ("nasirabad", "wheat", "10-15"),
        ("quetta", "wheat", "09-15"),
        ("ghotki", "cotton", "06-15"),
        ("badin", "cotton", "03-15"),
        ("mirpur", "maize", "05-15"),
    ],
)
def test_calendar_of_a_district(db, district, crop, start):
    assert crop_calendars(db, district, crop)[0].sowing_start == start


@pytest.mark.parametrize(
    ("district", "crop"),
    [("gilgit", "wheat"), ("karachi-south", "wheat"), ("quetta", "cotton"), ("atlantis", "wheat")],
)
def test_a_missing_calendar_is_not_guessed(db, district, crop):
    assert crop_calendars(db, district, crop) == []


@pytest.mark.parametrize(
    ("start", "end", "today", "expected"),
    [
        ("11-01", "11-21", date(2026, 12, 28), date(2026, 11, 11)),
        ("11-01", "11-21", date(2026, 11, 11), date(2026, 11, 11)),
        ("11-01", "11-21", date(2026, 11, 10), date(2025, 11, 11)),
        ("11-01", "11-21", date(2027, 2, 1), date(2026, 11, 11)),
        ("12-22", "01-11", date(2027, 1, 5), date(2027, 1, 1)),
        ("12-22", "01-11", date(2026, 12, 28), date(2026, 1, 1)),
    ],
)
def test_last_sowing(start, end, today, expected):
    calendar = CropCalendar(sowing_start=start, sowing_end=end)
    assert last_sowing(calendar, today) == expected


@pytest.mark.parametrize(
    "change",
    [
        {"sowing_start": "13-01"},
        {"sowing_start": "1 Nov"},
        {"harvest_end": None},
        {"source_url": "http://example.com"},
        {"status": "approved"},
    ],
)
def test_the_database_refuses_bad_calendars(db, change):
    good = {
        "province": "punjab",
        "crop": "wheat",
        "planting": "main",
        "area": "Test",
        "districts": [],
        "sowing_start": "11-01",
        "sowing_end": "11-20",
        "harvest_start": "04-01",
        "harvest_end": "04-30",
        "source_name": "Test",
        "source_url": "https://example.com",
    }
    db.add(CropCalendar(**{**good, **change}))
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()


@pytest.fixture
def old_database(test_engine):
    """A database of its own at the revision before all of Pakistan was loaded."""
    from alembic import command
    from alembic.config import Config

    from app.db.bootstrap import BACKEND, create_database

    url = make_url(test_engine.url).set(database=f"kissanconnect_test_{uuid4().hex[:12]}")
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    config.attributes["url"] = url
    create_database(url)
    engine = create_engine(url)
    try:
        command.upgrade(config, "0008")
        yield (
            engine,
            lambda: command.upgrade(config, "0010"),
            lambda: command.downgrade(config, "0008"),
            lambda to, back=False: (command.downgrade if back else command.upgrade)(config, to),
        )
    finally:
        engine.dispose()
        admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
        with admin.connect() as connection:
            connection.execute(text(f"DROP DATABASE IF EXISTS {url.database} WITH (FORCE)"))
        admin.dispose()


ADD_FIELD = """
    INSERT INTO fields (id, user_id, name, boundary, area_ha, district_id)
    SELECT gen_random_uuid(), (SELECT id FROM users), CAST(:name AS varchar),
        ST_Expand(ST_SetSRID(ST_Point(:lon, :lat), 4326), 0.001), 4, CAST(:district AS varchar)
"""


def test_the_growth_grid_can_be_added_removed_and_added_again(old_database):
    engine, *_, move = old_database
    columns = text(
        "SELECT count(*) FROM information_schema.columns "
        "WHERE table_name = 'field_observations' AND column_name = 'grid'"
    )
    for revision, expected in (("0012", 1), ("0011", 0), ("0012", 1)):
        move(revision, back=revision == "0011")
        with engine.connect() as db:
            assert db.scalar(columns) == expected


def test_the_cotton_tables_can_be_added_removed_and_added_again(old_database):
    engine, *_, move = old_database
    tables = text(
        "SELECT count(*) FROM information_schema.tables "
        "WHERE table_name IN ('trap_counts', 'weather_history')"
    )
    width = text(
        "SELECT character_maximum_length FROM information_schema.columns "
        "WHERE table_name = 'alerts' AND column_name = 'rule_version'"
    )
    alert = text(
        "INSERT INTO alerts (id, user_id, field_id, season_id, category, subject, level, "
        "evidence, rule_version, generation) SELECT gen_random_uuid(), user_id, fields.id, "
        "field_seasons.id, 'pest_forecast', 'pink_bollworm', 'watch', '{}', "
        "'pink-bollworm-guide-2.abcdef', 1 FROM fields JOIN field_seasons ON true"
    )
    move("0013")
    with engine.begin() as db:
        db.execute(text("INSERT INTO users (id, firebase_uid) VALUES (gen_random_uuid(), 'a')"))
        place = {"name": "a", "lon": 71.5, "lat": 30.15, "district": "multan"}
        db.execute(text(ADD_FIELD), place)
        season = "INSERT INTO field_seasons (field_id, crop) SELECT id, 'cotton' FROM fields"
        db.execute(text(season))
        db.execute(alert)
    for revision, expected in (("0012", (0, 20)), ("0013", (2, 40))):
        move(revision, back=revision == "0012")
        with engine.connect() as db:
            assert (db.scalar(tables), db.scalar(width)) == expected
            assert db.scalar(text("SELECT count(*) FROM fields")) == 1


def test_migration_keeps_old_ids_and_can_be_undone(old_database):
    engine, upgrade, downgrade, _ = old_database
    outlines = text("SELECT id, md5(ST_AsBinary(boundary)) FROM districts ORDER BY id")
    points = "SELECT id, name_en, name_ur, latitude, longitude FROM districts"
    fields = text("SELECT name, district_id FROM fields ORDER BY name")
    with engine.begin() as db:
        before = db.execute(outlines).all()
        old_points = set(db.execute(text(points)).all())
        db.execute(text("INSERT INTO users (id, firebase_uid) VALUES (gen_random_uuid(), 'a')"))
        for name, lon, lat, district in (
            ("chiniot", 72.98, 31.72, "jhang"),  # had no outline of its own
            ("multan", 71.5, 30.15, "multan"),
        ):
            place = {"name": name, "lon": lon, "lat": lat, "district": district}
            db.execute(text(ADD_FIELD), place)
        db.execute(
            text(
                "INSERT INTO district_risks (district_id, pest, day, score, level, confidence, "
                "components, rule_version) VALUES "
                "('multan', 'p', '2026-12-01', 1, 'low', 0.5, '{}', 'v')"
            )
        )
    upgrade()
    with engine.begin() as db:
        assert db.scalar(text("SELECT count(*) FROM districts")) == 163
        assert old_points <= set(db.execute(text(points)).all())
        assert dict(db.execute(fields).all()) == {"chiniot": "chiniot", "multan": "multan"}
        quetta = {"name": "quetta", "lon": 66.99, "lat": 30.18, "district": "quetta"}
        db.execute(text(ADD_FIELD), quetta)
        db.execute(text("UPDATE district_risks SET district_id = 'quetta'"))
    downgrade()
    with engine.begin() as db:
        assert db.execute(outlines).all() == before
        assert db.scalar(text("SELECT count(*) FROM fields")) == 3  # nobody loses a field
        assert db.scalar(text("SELECT count(*) FROM district_risks")) == 0
        columns = "SELECT count(*) FROM information_schema.columns WHERE table_name = 'districts'"
        assert db.scalar(text(columns)) == 6
    upgrade()
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(CropCalendar)) == 43
        assert dict(db.execute(fields).all())["quetta"] == "quetta"
