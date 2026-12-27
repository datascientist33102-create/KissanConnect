"""The outlook for the coming week: worked examples, past weather and the public answers."""

from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select, update
from test_pest import FIELDS, Sky, add_field

from app.db.models import (
    Alert,
    District,
    OfficialAlert,
    RiskOutlook,
    WeatherCell,
    WeatherDaily,
    WeatherHourly,
)
from app.jobs import outlook as outlook_job
from app.jobs import risk as risk_job
from app.pest.engine import DayWeather
from app.pest.features import Pressure
from app.pest.outlook import districts_with_calendar, week_ahead
from app.pest.rules import load_rules
from app.services import weather
from app.services.districts import crop_calendars

RULES = load_rules()
RUST, APHID = RULES.pest("wheat_yellow_rust"), RULES.pest("wheat_aphid")
MADE = date(2026, 12, 29)  # the week runs over New Year
SOWN = MADE - timedelta(days=70)
NOTHING = Pressure(0, 0, [])
OUTLOOK = "/api/v1/outlook"


def day_of(offset, good=True):
    """A cool humid night suits rust fully, a dry one not at all."""
    return DayWeather(MADE + timedelta(days=offset), 10, 19, 80, 92 if good else 40, 0)


GOOD_WEEKS = [day_of(offset) for offset in range(-7, 7)]


def rust(days, sowing=SOWN, pressure=NOTHING, satellite=None, made=MADE):
    return week_ahead(RUST, RULES, sowing, days, made, pressure, satellite)


# --- Worked examples -------------------------------------------------------------------


def test_each_day_uses_its_own_weather_and_the_week_before():
    """Bad nights until yesterday, good ones from today: 1 of 8 days counts today, 7 of 8 last.

    Day 0: -5.2 + 3.8 * 1/8 + 1.2 = -3.525, so 100 / (1 + e^3.525) = 2.9.
    Day 3: -5.2 + 3.8 * 4/8 + 1.2 = -2.1, so 10.9. Day 6: -0.675, so 33.7.
    """
    values = rust([day_of(offset, good=offset >= 0) for offset in range(-7, 7)])
    assert [value.valid_on for value in values] == [MADE + timedelta(days=i) for i in range(7)]
    assert [values[i].risk.score for i in (0, 3, 6)] == [3, 11, 34]
    assert [values[i].risk.level for i in (0, 3, 6)] == ["low", "low", "watch"]
    assert [value.risk.components["favourableDays"] for value in values] == list(range(1, 8))


def test_a_later_day_never_changes_an_earlier_value():
    storm = [day_of(offset, good=offset <= 2) for offset in range(-7, 7)]
    assert rust(storm)[:3] == rust(GOOD_WEEKS)[:3]
    assert rust(storm)[3] != rust(GOOD_WEEKS)[3]


def test_the_crop_grows_during_the_week_and_over_new_year():
    """Aphid stage: 0.4 on day 50 and 1 on day 85, so 0.4 + 6/35 * 0.6 = 0.50 on day 56."""
    days = [DayWeather(MADE + timedelta(days=i), 12, 27, 55, 65, 0) for i in range(-7, 7)]
    values = week_ahead(APHID, RULES, MADE - timedelta(days=50), days, MADE, NOTHING, None)
    assert values[-1].valid_on == date(2027, 1, 4)
    assert [values[i].risk.components["stage"] for i in (0, 6)] == [0.4, 0.5]
    assert values[6].risk.score > values[0].risk.score


def test_nothing_passes_watch_without_a_finding_nearby():
    assert {value.risk.score for value in rust(GOOD_WEEKS)} == {45}
    # A weak field alone would give 65. It names no pest, so the value stops below "warning".
    weak = rust(GOOD_WEEKS, satellite=1.0)[0].risk
    assert (weak.score, weak.level, weak.components["heldAtWatch"]) == (49, "watch", True)
    # A scout who looked and found nothing is not a finding.
    looked = rust(GOOD_WEEKS, satellite=1.0, pressure=Pressure(0, 3, []))[0].risk
    assert looked.level == "watch"
    found = rust(GOOD_WEEKS, pressure=Pressure(0.4, 1, []))[0].risk
    assert (found.score, found.level) == (70, "warning")


def test_missing_weather_gives_a_missing_value():
    gap = [item for item in GOOD_WEEKS if item.day != MADE + timedelta(days=2)]
    values = rust(gap)
    assert [value.missing for value in values] == [None, None, "no_weather", None, None, None, None]
    assert values[2].risk is None
    assert values[3].risk.components["weatherDays"] == 7
    # Four known days are too few for a value.
    assert rust(GOOD_WEEKS[7:])[3].missing == "no_weather"
    assert rust(GOOD_WEEKS[7:])[4].missing is None
    assert {value.missing for value in rust([])} == {"no_weather"}


def test_before_sowing_there_is_no_value():
    values = rust(GOOD_WEEKS, sowing=MADE + timedelta(days=3))
    assert [value.missing for value in values[:4]] == ["not_sown"] * 3 + [None]
    assert values[3].risk.score == 0


# --- Past weather in the database ------------------------------------------------------


def store_weather(db, cell_id, first, count, humidity):
    start = datetime.combine(first, datetime.min.time(), weather.PAKISTAN)
    for i in range(count):
        day = first + timedelta(days=i)
        db.merge(WeatherDaily(cell_id=cell_id, day=day, temp_min_c=10, temp_max_c=19, rain_mm=0))
    for i in range(count * 24):
        at = start + timedelta(hours=i)
        db.merge(WeatherHourly(cell_id=cell_id, at=at, temp_c=12, humidity_pct=humidity))
    db.commit()


def scores(db, made):
    rows = db.scalars(
        select(RiskOutlook)
        .where(RiskOutlook.made_on == made, RiskOutlook.pest == RUST.id)
        .order_by(RiskOutlook.valid_on)
        .execution_options(populate_existing=True)
    )
    return [(row.valid_on, row.score, row.sowing_date) for row in rows]


def test_an_outlook_made_earlier_stays_when_the_weather_turns_out_different(db):
    lahore = db.get(District, "lahore")
    cell = weather.cell_for(db, lahore.latitude, lahore.longitude)
    store_weather(db, cell.id, MADE - timedelta(days=7), 14, humidity=92)
    assert outlook_job.outlook_district(db, "lahore", cell.id, RULES, MADE)
    db.commit()
    before = scores(db, MADE)
    assert len(before) == 7 and before[6][0] == date(2027, 1, 4)
    # The calendar's sowing date does not jump when the year changes.
    assert {row[2] for row in before} == {date(2026, 11, 23)}

    later = MADE + timedelta(days=5)
    store_weather(db, cell.id, MADE, 12, humidity=30)  # it stayed dry after all
    outlook_job.outlook_district(db, "lahore", cell.id, RULES, later)
    db.commit()
    assert scores(db, MADE) == before
    after = scores(db, later)
    assert {row[2] for row in after} == {date(2026, 11, 23)}
    same_day = dict((row[0], row[1]) for row in before)
    assert after[1][0] == date(2027, 1, 4) and after[1][1] < same_day[date(2027, 1, 4)]


def test_a_second_run_on_the_same_day_replaces_the_first(db):
    cell = weather.cell_for(db, 31.52, 74.36)
    for humidity in (92, 30):
        store_weather(db, cell.id, MADE - timedelta(days=7), 14, humidity)
        outlook_job.outlook_district(db, "lahore", cell.id, RULES, MADE)
        db.commit()
    assert len(scores(db, MADE)) == 7 and scores(db, MADE)[0][1] < 10


# --- The job and the answers -----------------------------------------------------------


@pytest.fixture
def sky(monkeypatch):
    source = Sky()
    monkeypatch.setattr(weather, "provider", source)
    return source


def read(call, field, user="alice"):
    return call("GET", f"{FIELDS}/{field['id']}/outlook", user=user)


def test_the_daily_run_and_every_public_answer(db, call, sky):
    field = add_field(call)
    old = {"pest": RUST.id, "components": {}, "rule_version": "x", "missing": "no_weather"}
    today = risk_job.today_in_pakistan()
    for owner, age in (
        ({"district_id": "lahore"}, 399),
        ({"district_id": "lahore"}, 401),
        ({"field_id": field["id"]}, 179),
        ({"field_id": field["id"]}, 181),
    ):
        day = today - timedelta(days=age)
        db.add(RiskOutlook(**owner, **old, made_on=day, valid_on=day, sowing_date=day))
    db.commit()
    counts = outlook_job.run_outlook(db)
    assert counts == {"districts": 133, "failed_districts": 0, "fields": 1, "failed_fields": 0}
    made = select(func.count()).select_from(RiskOutlook)
    assert db.scalar(made.where(RiskOutlook.made_on == today)) == (133 + 1) * 2 * 7
    assert db.scalar(made.where(RiskOutlook.made_on < today)) == 2  # the older two are gone
    assert db.scalar(select(func.count()).select_from(Alert)) == 0  # alerts have their own job

    answer = call("GET", f"{OUTLOOK}?district=lahore&crop=wheat")
    assert answer.headers["cache-control"] == "public, max-age=600"
    body = answer.json()
    assert (body["reason"], body["preview"], body["old"]) == (None, True, False)
    assert body["updatedAt"] and body["source"]["name"] == "Test weather"
    assert body["sowing"]["source"]["url"].startswith("https://")
    assert body["levels"] == {"watch": 25, "warning": 50, "alert": 75}
    assert [item["pest"]["id"] for item in body["pests"]] == [RUST.id, APHID.id]
    first = body["pests"][0]["days"][0]
    assert len(body["pests"][0]["days"]) == 7 and first["date"] == today.isoformat()
    assert first["components"]["weather"] == 1

    empty = call("GET", f"{OUTLOOK}?district=gilgit").json()
    assert (empty["reason"], empty["pests"], empty["sowing"]) == ("no_calendar", [], None)
    cotton = call("GET", f"{OUTLOOK}?district=multan&crop=cotton").json()
    assert (cotton["reason"], cotton["pests"]) == ("crop_not_covered", [])
    assert call("GET", f"{OUTLOOK}?district=atlantis").status_code == 404
    assert call("GET", f"{OUTLOOK}?district=lahore&crop=mango").status_code == 422
    assert call("GET", OUTLOOK).status_code == 422

    day = (today + timedelta(days=3)).isoformat()
    answer = call("GET", f"{OUTLOOK}/map?pest={RUST.id}&day={day}")
    body = answer.json()
    assert (len(body["districts"]), len(body["days"]), body["day"]) == (163, 7, day)
    assert len(answer.content) < 16_000
    by_id = {item["id"]: item for item in body["districts"]}
    assert by_id["gilgit"] == {
        "id": "gilgit", "score": None, "level": None, "reason": "no_calendar",
    }  # fmt: skip
    assert by_id["lahore"]["level"] in ("low", "watch") and by_id["lahore"]["reason"] is None
    assert field["id"] not in answer.text
    assert call("GET", f"{OUTLOOK}/map?pest={RUST.id}").json()["day"] == today.isoformat()
    far = (today + timedelta(days=30)).isoformat()
    refused = call("GET", f"{OUTLOOK}/map?pest={RUST.id}&day={far}")
    assert (refused.status_code, refused.json()["code"]) == (404, "no_outlook")
    assert call("GET", f"{OUTLOOK}/map?pest=nothing").status_code == 404

    body = call("GET", f"{OUTLOOK}/weather?district=lahore").json()
    assert (len(body["days"]), sum(item["forecast"] for item in body["days"])) == (14, 7)
    assert body["days"][-1] == {
        "date": (today + timedelta(days=6)).isoformat(), "forecast": True, "minC": 10, "maxC": 19,
        "humidity": 92, "nightHumidity": 92, "rainMm": 0,
    }  # fmt: skip

    body = call("GET", f"{OUTLOOK}/nights").json()
    places = {item["id"]: item for item in body["places"]}
    assert len(places) == 163 and sum(item["main"] for item in places.values()) == 23
    lahore = places["lahore"]
    assert (lahore["nights"], lahore["nightC"], lahore["nightHumidity"]) == (7, 14, 92)
    assert (body["preview"], body["from"]) == (True, today.isoformat())


def test_nothing_is_invented_before_the_first_run(db, call):
    body = call("GET", f"{OUTLOOK}?district=lahore").json()
    assert (body["reason"], body["pests"], body["updatedAt"]) == ("not_ready", [], None)
    body = call("GET", f"{OUTLOOK}/map?pest={RUST.id}").json()
    assert {item["reason"] for item in body["districts"]} == {"not_ready", "no_calendar"}
    assert (body["days"], body["madeOn"]) == ([], None)
    body = call("GET", f"{OUTLOOK}/weather?district=lahore").json()
    assert (body["days"], body["updatedAt"]) == ([], None)
    body = call("GET", f"{OUTLOOK}/nights").json()
    assert {item["nightC"] for item in body["places"]} == {None}


def test_an_old_outlook_is_marked_and_expires(db, call, sky):
    outlook_job.outlook_district(
        db, "lahore", weather.cell_for(db, 31.52, 74.36).id, RULES, risk_job.today_in_pakistan()
    )
    long_ago = datetime.now(UTC) - timedelta(days=3)
    db.execute(
        update(RiskOutlook).values(
            made_at=long_ago,
            made_on=RiskOutlook.made_on - 3,
            valid_on=RiskOutlook.valid_on - 3,
        )
    )
    db.commit()
    body = call("GET", f"{OUTLOOK}?district=lahore").json()
    assert body["old"] is True and len(body["pests"][0]["days"]) == 4
    db.execute(update(RiskOutlook).values(made_on=RiskOutlook.made_on - 9))
    db.execute(update(RiskOutlook).values(valid_on=RiskOutlook.valid_on - 9))
    db.commit()
    assert call("GET", f"{OUTLOOK}?district=lahore").json()["reason"] == "not_ready"


def test_a_new_field_gets_its_outlook_within_minutes_and_only_its_owner_sees_it(db, call, sky):
    field = add_field(call)
    assert read(call, field).json()["reason"] == "not_ready"
    counts = outlook_job.run_new_fields(db)
    assert (counts["outlooks"], counts["fields"], counts["failed_outlooks"]) == (1, 1, 0)
    body = read(call, field).json()
    assert (body["reason"], len(body["pests"]), len(body["pests"][0]["days"])) == (None, 2, 7)
    assert [day["cropAge"] for day in body["pests"][0]["days"]] == list(range(70, 77))
    assert read(call, field, "bob").status_code == 404
    assert read(call, field, None).status_code == 401
    assert outlook_job.run_new_fields(db)["outlooks"] == 0

    # A corrected sowing date hides the old values until the new ones are there.
    sown = (risk_job.today_in_pakistan() - timedelta(days=5)).isoformat()
    path = f"{FIELDS}/{field['id']}"
    call("PATCH", path, user="alice", json={"crop": "wheat", "sowingDate": sown})
    assert read(call, field).json()["reason"] == "not_ready"
    assert outlook_job.run_new_fields(db)["outlooks"] == 1
    assert read(call, field).json()["pests"][0]["days"][0]["score"] == 0
    # A new shape may lie elsewhere.
    ring = [[73.2, 30.7], [73.202, 30.7], [73.202, 30.702], [73.2, 30.702], [73.2, 30.7]]
    call("PATCH", path, user="alice", json={"boundary": {"type": "Polygon", "coordinates": [ring]}})
    assert outlook_job.run_new_fields(db)["outlooks"] == 1

    call("PATCH", path, user="alice", json={"crop": "wheat", "sowingDate": None})
    body = read(call, field).json()
    assert (body["reason"], body["pests"]) == ("no_sowing_date", [])
    assert outlook_job.run_new_fields(db)["outlooks"] == 0
    call("PATCH", path, user="alice", json={"crop": "rice", "sowingDate": sown})
    assert read(call, field).json()["reason"] == "crop_not_covered"
    call("DELETE", path, user="alice")
    assert db.scalar(select(func.count()).select_from(RiskOutlook)) == 0


def test_a_field_without_weather_is_tried_again(db, call, sky):
    field = add_field(call)
    sky.down = True
    assert outlook_job.run_new_fields(db)["outlooks"] == 1
    days = read(call, field).json()["pests"][0]["days"]
    assert {day["missing"] for day in days} == {"no_weather"}
    assert {day["score"] for day in days} == {None} and days[0]["components"] is None
    sky.down = False
    assert outlook_job.run_new_fields(db)["outlooks"] == 1
    assert read(call, field).json()["pests"][0]["days"][0]["missing"] is None


def test_one_broken_field_does_not_stop_the_others(db, call, sky, monkeypatch):
    first, second = add_field(call), add_field(call, user="bob")
    original = outlook_job.outlook_field

    def sometimes(session, field, *rest):
        if str(field.id) == first["id"]:
            raise RuntimeError("broken")
        original(session, field, *rest)

    monkeypatch.setattr(outlook_job, "outlook_field", sometimes)
    counts = outlook_job.run_new_fields(db)
    assert (counts["outlooks"], counts["failed_outlooks"], counts["fields"]) == (1, 1, 2)
    assert {str(i) for i in db.scalars(select(RiskOutlook.field_id))} == {second["id"]}


def test_the_calendar_list_agrees_with_the_calendar_of_each_district(db):
    for crop in ("wheat", "cotton"):
        listed = districts_with_calendar(db, crop)
        for district in db.scalars(select(District.id)):
            assert (district in listed) == bool(crop_calendars(db, district, crop)), district


def test_the_weather_square_is_the_one_the_job_fills(db):
    from app.routes.outlook import MAIN_PLACES, _square

    assert set(MAIN_PLACES) <= set(db.scalars(select(District.id)))
    ids = {}
    for district in db.scalars(select(District)):
        ids[district.id] = weather.cell_for(db, district.latitude, district.longitude).id
        lat10, lon10 = _square(district)
        assert db.get(WeatherCell, ids[district.id]).lat10 == lat10
        assert db.get(WeatherCell, ids[district.id]).lon10 == lon10
    assert len(ids) == 163


def test_official_alerts_are_entered_by_a_person(db, call, capsys):
    from app.db.official_alerts import main

    url = "/api/v1/official-alerts"
    body = call("GET", url).json()
    assert (body["alerts"], body["updatedAt"], body["preview"]) == ([], None, False)
    base = ["--issued", "2027-01-15", "--source", "Test office", "--url", "https://example.com/a"]
    base += ["--ur", "کنگی"]
    main([*base, "--province", "punjab", "--en", "Rust seen in two places."])
    main([*base, "--en", "Cold nights in the whole country."])
    for wrong in (
        [*base, "--en", "x", "--province", "atlantis"],
        [*base, "--en", "x", "--url", "http://example.com"],
        [*base, "--en", "Spray 200 ml propiconazole per acre."],
        ["--en", "x"],
    ):
        with pytest.raises(SystemExit):
            main(wrong)
    assert len(call("GET", url).json()["alerts"]) == 2
    [country] = call("GET", f"{url}?province=sindh").json()["alerts"]
    assert country["province"] is None and country["source"]["url"] == "https://example.com/a"
    assert len(call("GET", f"{url}?province=punjab").json()["alerts"]) == 2
    assert call("GET", f"{url}?province=atlantis").status_code == 422
    main(["--remove", str(country["id"])])
    assert db.scalar(select(func.count()).select_from(OfficialAlert)) == 1


def test_the_export_holds_the_outlooks_of_own_fields_only(db, call, sky):
    field = add_field(call)
    add_field(call, user="bob")
    outlook_job.run_new_fields(db)
    exported = call("POST", "/api/v1/me/export", user="alice").json()["riskOutlooks"]
    assert len(exported) == 14 and {row["fieldId"] for row in exported} == {field["id"]}
