"""Farmers' own checks, the weekly comparison with forecasts, and crop growth by district."""

from datetime import UTC, date, datetime, time, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from test_pest import FIELDS, add_field, make_reviewer

from app.db.models import (
    Alert,
    AlertFeedback,
    FarmerReport,
    Field,
    FieldCheck,
    FieldObservation,
    FieldSeason,
    ForecastComparison,
    OfficialReport,
    OfficialReportRow,
    RiskOutlook,
    SatelliteScene,
    User,
)
from app.jobs import accuracy as job
from app.pest import accuracy
from app.pest.accuracy import measures, season_of, week_of
from app.pest.features import regional_pressure, verified_nearby
from app.pest.rules import load_rules
from app.routes import accuracy as accuracy_routes
from app.routes import checks as check_routes
from app.routes import me
from app.services import checks as check_service
from app.services import growth
from app.services.rate_limit import SlidingWindowRateLimiter
from app.services.weather import PAKISTAN

RUST = load_rules().pest("wheat_yellow_rust")
TODAY = date(2027, 2, 10)
WEEK = date(2027, 1, 15)  # to 21 January, one week of the official reports
SAHIWAL = "sahiwal"


@pytest.fixture
def clock(monkeypatch):
    for module in (job, accuracy_routes):
        monkeypatch.setattr(module, "today_in_pakistan", lambda: TODAY)


def at(day, hour=12):
    return datetime.combine(day, time(hour), PAKISTAN)


def farmer(db, name=None):
    user = User(firebase_uid=name or uuid4().hex)
    db.add(user)
    db.flush()
    return user


def field_of(db, user, district=SAHIWAL, crop="wheat", sowing=date(2026, 11, 10)):
    ring = "73.10 30.66, 73.102 30.66, 73.102 30.662, 73.10 30.662, 73.10 30.66"
    field = Field(
        user_id=user.id,
        name="Plot",
        boundary=f"SRID=4326;POLYGON(({ring}))",
        area_ha=4,
        district_id=district,
    )
    db.add(field)
    db.flush()
    db.add(FieldSeason(field_id=field.id, crop=crop, sowing_date=sowing))
    db.flush()
    return field


def look(db, field, day, found, alert=None, hour=12):
    db.add(
        FieldCheck(
            field_id=field.id,
            pest=RUST.id,
            checked_on=day,
            found=found,
            alert_id=alert.id if alert else None,
            answered_at=at(day, hour),
        )
    )


def warn(db, field, day, level="warning", hour=6, category="disease_forecast"):
    season = db.scalar(select(FieldSeason.id).where(FieldSeason.field_id == field.id))
    alert = Alert(
        user_id=field.user_id,
        field_id=field.id,
        season_id=season,
        category=category,
        subject=RUST.id,
        level=level,
        evidence={},
        rule_version="test",
        created_at=at(day, hour),
    )
    db.add(alert)
    db.flush()
    return alert


def forecast(db, made_on, scores, district=SAHIWAL, hour=5):
    for i, score in enumerate(scores):
        level = "low" if score < 25 else "watch" if score < 50 else "warning"
        db.add(
            RiskOutlook(
                district_id=district,
                pest=RUST.id,
                made_on=made_on,
                valid_on=made_on + timedelta(days=i),
                sowing_date=date(2026, 11, 10),
                score=score,
                level=level,
                components={},
                rule_version="test",
                made_at=at(made_on, hour),
            )
        )


def official(db, percent, start=WEEK, status="approved", district=SAHIWAL):
    report = OfficialReport(
        source_url="https://example.com",
        sha256=uuid4().hex,
        crop="wheat",
        week_start=start,
        week_end=start + timedelta(days=6),
        problems=[],
    )
    report.rows = [
        OfficialReportRow(
            district_name="Sahiwal",
            district_id=district,
            values={RUST.report_measure: percent},
            status=status,
        )
    ]
    db.add(report)


def report(db, field, day, status="approved"):
    db.add(
        FarmerReport(
            user_id=field.user_id,
            field_id=field.id,
            place="SRID=4326;POINT(73.101 30.661)",
            crop="wheat",
            symptoms="Yellow stripes",
            has_photo=False,
            created_at=at(day),
            status=status,
            confirmed_pest=RUST.id if status == "approved" else None,
        )
    )


def run(db):
    db.commit()
    counts = job.compare_forecasts(db)
    db.commit()
    rows = db.scalars(select(ForecastComparison).order_by(ForecastComparison.week_start)).all()
    return counts, rows


def answer(call, pest=RUST.id, **more):
    query = "".join(f"&{name}={value}" for name, value in more.items())
    return call("GET", f"/api/v1/accuracy?pest={pest}{query}")


# --- Found or not found ----------------------------------------------------------------


def test_one_answer_per_pest_and_day_and_the_last_one_counts(db, call):
    field = add_field(call)
    path = f"{FIELDS}/{field['id']}/checks"
    first = call(
        "POST", path, user="alice", json={"pest": RUST.id, "found": True, "note": " Lower leaves "}
    )
    assert first.status_code == 201
    assert (first.json()["found"], first.json()["note"]) == (True, "Lower leaves")
    second = call("POST", path, user="alice", json={"pest": RUST.id, "found": False}).json()
    assert (second["id"], second["found"], second["note"]) == (first.json()["id"], False, None)
    assert call("POST", path, user="alice", json={"pest": "wheat_aphid", "found": True}).is_success
    listed = call("GET", path, user="alice").json()["checks"]
    assert [(item["pest"], item["found"]) for item in listed] == [
        ("wheat_aphid", True), (RUST.id, False),
    ]  # fmt: skip


def test_checks_are_refused_to_others_and_for_wrong_content(db, call, monkeypatch):
    field = add_field(call)
    path, good = f"{FIELDS}/{field['id']}/checks", {"pest": RUST.id, "found": True}
    assert call("POST", path, json=good).status_code == 401
    assert call("GET", path).status_code == 401
    saved = call("POST", path, user="alice", json=good).json()
    make_reviewer(call)
    for other in ("bob", "rita"):
        assert call("GET", path, user=other).status_code == 404
        assert call("POST", path, user=other, json=good).status_code == 404
        assert call("DELETE", f"{path}/{saved['id']}", user=other).status_code == 404
    for change in (
        {"pest": "pink_bollworm"},  # not a pest of wheat
        {"found": "yes"},
        {"note": "x" * 301},
        {"date": "2020-01-01"},
    ):
        assert call("POST", path, user="alice", json={**good, **change}).status_code == 422
    # A check of one field cannot be deleted through another one.
    other = add_field(call)
    wrong = f"{FIELDS}/{other['id']}/checks/{saved['id']}"
    assert call("DELETE", wrong, user="alice").status_code == 404
    monkeypatch.setattr(check_routes, "daily_limit", SlidingWindowRateLimiter(1, 60_000))
    assert call("POST", path, user="alice", json=good).status_code == 201
    refused = call("POST", path, user="alice", json=good)
    assert (refused.status_code, refused.json()["code"]) == (429, "rate_limited")
    assert int(refused.headers["Retry-After"]) > 0


def test_cotton_has_its_own_pest(db, call):
    path = f"{FIELDS}/{add_field(call, crop='cotton')['id']}/checks"
    good = {"pest": "pink_bollworm", "found": False}
    assert call("POST", path, user="alice", json=good).status_code == 201


def own_alert(db, call, category="disease_forecast", days_ago=1):
    field = add_field(call)
    row = db.scalars(select(Field)).first()
    alert = warn(db, row, TODAY, category=category)
    alert.created_at = datetime.now(UTC) - timedelta(days=days_ago)
    db.commit()
    return f"{FIELDS}/{field['id']}/checks", alert


def test_an_answer_to_an_alert_and_a_check_are_one_and_the_same(db, call):
    path, alert = own_alert(db, call)
    feedback = f"/api/v1/alerts/{alert.id}/feedback"
    good = {"pest": RUST.id, "found": True, "alertId": str(alert.id)}
    assert call("POST", path, user="alice", json=good).json()["alertId"] == str(alert.id)
    assert db.scalars(select(AlertFeedback.answer)).all() == ["found_pest"]
    assert call("POST", feedback, user="alice", json={"answer": "not_accurate"}).is_success
    # Without the alert it is still the same look of the same day.
    for expected in (False, True):
        listed = call("GET", path, user="alice").json()["checks"]
        assert [(item["found"], item["alertId"]) for item in listed] == [(expected, str(alert.id))]
        call("POST", path, user="alice", json={"pest": RUST.id, "found": True})
    db.expire_all()
    assert db.scalars(select(AlertFeedback.answer)).all() == ["found_pest"]
    # "Helpful" says nothing about the field, so it takes the answer of today back.
    assert call("POST", feedback, user="alice", json={"answer": "helpful"}).is_success
    assert call("GET", path, user="alice").json()["checks"] == []


def test_deleting_a_check_also_clears_the_answer_to_its_alert(db, call):
    path, alert = own_alert(db, call)
    good = {"pest": RUST.id, "found": True, "alertId": str(alert.id)}
    saved = call("POST", path, user="alice", json=good).json()
    assert call("DELETE", f"{path}/{saved['id']}", user="alice").status_code == 204
    for model in (FieldCheck, AlertFeedback):
        assert db.scalar(select(func.count()).select_from(model)) == 0
    assert db.get(Alert, alert.id)


def test_only_an_own_alert_about_this_pest_can_be_answered(db, call):
    path, alert = own_alert(db, call)
    good = {"pest": RUST.id, "found": True, "alertId": str(alert.id)}
    assert call("POST", path, user="alice", json={**good, "pest": "wheat_aphid"}).status_code == 404
    assert (
        call("POST", path, user="alice", json={**good, "alertId": str(uuid4())}).status_code == 404
    )
    bobs = f"{FIELDS}/{add_field(call, user='bob')['id']}/checks"
    assert call("POST", bobs, user="bob", json=good).status_code == 404
    second = f"{FIELDS}/{add_field(call)['id']}/checks"
    assert call("POST", second, user="alice", json=good).status_code == 404
    assert db.scalar(select(func.count()).select_from(FieldCheck)) == 0


@pytest.mark.parametrize(("category", "days_ago"), [("crop_health", 1), ("disease_forecast", 20)])
def test_other_alerts_and_late_answers_say_nothing_about_the_field(db, call, category, days_ago):
    _, alert = own_alert(db, call, category, days_ago)
    path = f"/api/v1/alerts/{alert.id}/feedback"
    assert call("POST", path, user="alice", json={"answer": "not_accurate"}).status_code == 204
    assert db.scalars(select(AlertFeedback.answer)).all() == ["not_accurate"]
    assert db.scalar(select(func.count()).select_from(FieldCheck)) == 0


def test_a_farmers_own_check_never_raises_the_risk_of_a_neighbour(db, call):
    path = f"{FIELDS}/{add_field(call)['id']}/checks"
    assert call("POST", path, user="alice", json={"pest": RUST.id, "found": True}).is_success
    place = select(Field.boundary).limit(1).scalar_subquery()
    today = datetime.now(PAKISTAN).date()
    pressure = regional_pressure(db, RUST, place, today)
    assert (pressure.value, pressure.reports) == (0, 0)
    assert verified_nearby(db, "wheat", place, today) == {}


def test_export_and_deletion_include_checks(db, call, monkeypatch):
    monkeypatch.setattr(me, "delete_legacy_chats", lambda _uid: None)
    fields = [add_field(call), add_field(call)]
    for field in fields:
        good = {"pest": RUST.id, "found": True, "note": "By the canal"}
        assert call("POST", f"{FIELDS}/{field['id']}/checks", user="alice", json=good).is_success
    exported = call("POST", "/api/v1/me/export", user="alice").json()["fieldChecks"]
    assert {item["fieldId"] for item in exported} == {field["id"] for field in fields}
    assert exported[0]["note"] == "By the canal"
    call("DELETE", f"{FIELDS}/{fields[0]['id']}", user="alice")
    assert db.scalar(select(func.count()).select_from(FieldCheck)) == 1
    assert call("DELETE", "/api/v1/me", user="alice").status_code == 204
    assert db.scalar(select(func.count()).select_from(FieldCheck)) == 0


# --- The weekly comparison -------------------------------------------------------------


@pytest.mark.parametrize(
    ("day", "start", "end"),
    [
        (date(2027, 1, 1), date(2027, 1, 1), date(2027, 1, 7)),
        (date(2027, 1, 21), date(2027, 1, 15), date(2027, 1, 21)),
        (date(2027, 1, 31), date(2027, 1, 29), date(2027, 1, 31)),
        (date(2027, 2, 28), date(2027, 2, 22), date(2027, 2, 28)),
        (date(2028, 2, 29), date(2028, 2, 29), date(2028, 2, 29)),
    ],
)
def test_weeks_are_those_of_the_official_reports(day, start, end):
    assert week_of(day) == (start, end)


def test_a_season_runs_from_july_to_june():
    assert season_of(date(2026, 6, 30)) == "2025-26"
    assert season_of(date(2026, 7, 1)) == season_of(date(2027, 6, 30)) == "2026-27"
    assert season_of(date(2099, 12, 1)) == "2099-00"


def test_only_a_forecast_made_before_the_week_is_used(db, clock):
    """The outlook made during the week knows more, so it must never replace the earlier one."""
    forecast(db, WEEK - timedelta(days=8), [99] * 7)
    forecast(db, WEEK - timedelta(days=1), [90] * 7)
    forecast(db, WEEK, [10, 20, 40, 30, 5, 5, 5])
    forecast(db, WEEK + timedelta(days=1), [80] * 7)
    official(db, 4)
    _, rows = run(db)
    assert [(row.week_start, row.score, row.level) for row in rows] == [(WEEK, 40, "watch")]
    assert (rows[0].official_pct, rows[0].warned) == (4, False)


def test_a_day_without_a_run_uses_the_outlook_just_before(db, clock):
    forecast(db, WEEK - timedelta(days=2), [90, 90, 55, 30, 30, 30, 30])
    forecast(db, WEEK - timedelta(days=3), [99] * 7)
    official(db, 0)
    _, rows = run(db)
    assert (rows[0].score, rows[0].warned) == (55, True)


def test_only_an_early_forecast_that_is_too_old_means_no_forecast(db, clock):
    forecast(db, WEEK - timedelta(days=3), [99] * 7)
    official(db, 2)
    counts, rows = run(db)
    assert (rows[0].score, rows[0].warned, counts["with_forecast"]) == (None, False, 0)


def test_an_answer_from_before_the_forecast_does_not_test_it(db, clock):
    """The outlook was made again in the evening. What was found at noon was known by then."""
    forecast(db, WEEK, [60] * 7, hour=18)
    look(db, field_of(db, farmer(db)), WEEK, True, hour=12)
    look(db, field_of(db, farmer(db)), WEEK, False, hour=20)
    _, rows = run(db)
    assert (rows[0].farmers, rows[0].farmers_found) == (1, 0)


def test_the_present_week_waits_until_it_is_over(db, clock):
    start = week_of(TODAY)[0]
    forecast(db, start, [60] * 7)
    look(db, field_of(db, farmer(db)), start, True)
    assert run(db)[1] == []


def test_no_answer_is_never_not_found(db, clock):
    forecast(db, WEEK, [70] * 7)
    fields = [field_of(db, farmer(db)) for _ in range(3)]
    alerts = [warn(db, field, WEEK) for field in fields]
    look(db, fields[0], WEEK + timedelta(days=2), True, alerts[0])
    counts, rows = run(db)
    row = rows[0]
    assert (row.warnings, row.answered, row.confirmed, row.lead_days) == (3, 1, 1, 2)
    assert (row.farmers, row.farmers_found) == (1, 1)
    assert counts["warnings_answered"] == 1


def test_a_week_with_forecast_and_silence_makes_no_case(db, clock):
    forecast(db, WEEK, [70] * 7)
    field_of(db, farmer(db))
    official(db, 5, status="pending")
    official(db, 5, status="rejected")
    counts, rows = run(db)
    assert rows == [] and counts["weeks"] == 0


def test_one_farmer_with_several_answers_counts_once(db, clock):
    forecast(db, WEEK, [70] * 7)
    user = farmer(db)
    first, second = field_of(db, user), field_of(db, user)
    alert = warn(db, first, WEEK)
    look(db, first, WEEK + timedelta(days=1), False, alert)
    look(db, first, WEEK + timedelta(days=3), True)  # an ordinary visit later
    look(db, second, WEEK + timedelta(days=3), True)
    report(db, first, WEEK + timedelta(days=3))
    _, rows = run(db)
    row = rows[0]
    assert (row.farmers, row.farmers_found, row.expert_confirmed) == (1, 1, True)
    assert (row.warnings, row.answered, row.confirmed, row.lead_days) == (1, 1, 1, 3)


def test_one_answer_never_confirms_two_warnings(db, clock):
    field = field_of(db, farmer(db))
    warn(db, field, WEEK)
    warn(db, field, WEEK + timedelta(days=5))
    look(db, field, WEEK + timedelta(days=6), True)
    _, rows = run(db)
    assert (rows[0].warnings, rows[0].answered, rows[0].confirmed) == (2, 1, 1)
    assert rows[0].lead_days == 1


def test_what_does_not_answer_a_warning(db, clock):
    fields = [field_of(db, farmer(db)) for _ in range(3)]
    warn(db, fields[0], WEEK, hour=14)
    look(db, fields[0], WEEK, True, hour=12)  # found before the warning came
    warn(db, fields[1], WEEK)
    look(db, fields[1], WEEK + timedelta(days=15), True)  # too late
    warn(db, fields[2], WEEK, level="watch")  # "Watch" is no warning
    look(db, fields[2], WEEK + timedelta(days=1), True)
    warn(db, fields[2], WEEK, category="nearby_outbreak")  # repeats findings, forecasts nothing
    _, rows = run(db)
    row = next(row for row in rows if row.week_start == WEEK)
    assert (row.warnings, row.answered, row.confirmed) == (2, 0, 0)


def test_an_outbreak_is_missed_unless_the_warning_came_first(db, clock):
    forecast(db, WEEK, [30] * 7)
    forecast(db, WEEK, [30] * 7, district="lahore")
    for district, day in (
        (SAHIWAL, WEEK - timedelta(days=2)),
        ("lahore", WEEK + timedelta(days=5)),
    ):
        field = field_of(db, farmer(db), district)
        warn(db, field, day)
        official(db, 3, district=district)
    _, rows = run(db)
    warned = {row.district_id: row.warned for row in rows if row.week_start == WEEK}
    assert warned == {SAHIWAL: True, "lahore": False}


def test_running_again_replaces_and_forgets_deleted_farmers(db, clock):
    forecast(db, WEEK, [70] * 7)
    users = [farmer(db), farmer(db)]
    for user in users:
        look(db, field_of(db, user), WEEK + timedelta(days=1), True)
    assert [row.farmers for row in run(db)[1]] == [2]
    db.delete(users[0])
    db.expire_all()
    assert [row.farmers for row in run(db)[1]] == [1]
    # An expert approves the official row weeks later.
    official(db, 7)
    assert [(row.farmers, row.official_pct) for row in run(db)[1]] == [(1, 7)]


# --- The public answer -----------------------------------------------------------------


def made(score=60, **more):
    values = {
        "official_pct": None, "farmers": 0, "farmers_found": 0, "expert_confirmed": False,
        "warned": False, "warnings": 0, "answered": 0, "confirmed": 0, "lead_days": 0,
    }  # fmt: skip
    level = None if score is None else "warning"
    return ForecastComparison(score=score, level=level, **{**values, **more})


def test_a_percentage_needs_enough_cases():
    few = measures([made(answered=29, confirmed=20, warnings=40, lead_days=60)])
    assert few["warnings"] == {"cases": 29, "percent": None}
    assert few["leadTime"] == {"cases": 20, "days": None}
    enough = measures([made(answered=50, confirmed=30, warnings=90, lead_days=75)])
    assert enough["warnings"] == {"cases": 50, "percent": 60}
    assert enough["leadTime"] == {"cases": 30, "days": 2.5}


def test_brier_score_and_missed_outbreaks_of_a_worked_example():
    """40 weeks at 60 of 100, found in 30: 30 * 0.16 + 10 * 0.36 = 8.4, and 8.4 / 40 = 0.21.

    The average rate is 0.75, so always saying 0.75 scores 0.75 * 0.25 = 0.1875.
    """
    rows = [made(official_pct=5.0, warned=i < 21) for i in range(30)]
    rows += [made(official_pct=0.0) for _ in range(10)]
    result = measures(rows)
    assert result["brier"] == {"cases": 40, "score": 0.21, "reference": 0.188}
    assert result["missed"] == {"cases": 30, "percent": 30}


def test_what_may_judge_a_whole_district():
    """Too few farmers judge nothing. Confirmed reports alone can only ever say "found"."""
    lonely = [made(farmers=4, farmers_found=4)] * 40
    assert (measures(lonely)["brier"]["cases"], measures(lonely)["missed"]["cases"]) == (0, 0)
    confirmed = [made(expert_confirmed=True)] * 40
    assert measures(confirmed)["brier"]["cases"] == 0
    assert measures(confirmed)["missed"] == {"cases": 40, "percent": 100}
    assert measures([made(farmers=5)] * 40)["brier"]["cases"] == 40
    without_forecast = [made(score=None, official_pct=5.0)] * 40
    assert measures(without_forecast)["missed"]["cases"] == 0


def test_a_cell_with_fewer_than_five_farmers_is_hidden(db, call, clock):
    for district, count in ((SAHIWAL, 4), ("lahore", 5), ("multan", 1)):
        forecast(db, WEEK, [70] * 7, district=district)
        for i in range(count):
            look(db, field_of(db, farmer(db), district), WEEK + timedelta(days=1), i == 0)
    official(db, 0, district="multan")
    forecast(db, WEEK, [70] * 7, district="attock")
    warn(db, field_of(db, farmer(db), "attock"), WEEK)  # nobody answered: not a hidden finding
    run(db)
    response = answer(call)
    assert (
        "public" in response.headers["Cache-Control"] and "600" in response.headers["Cache-Control"]
    )
    body = response.json()
    weeks = {week["district"]["id"]: week for week in body["weeks"]}
    assert weeks.keys() == {"lahore", "multan"}
    assert (weeks["lahore"]["farmers"], weeks["lahore"]["farmersPercent"]) == (5, 20)
    # The official figure is public. That one farmer there found something is not.
    assert (weeks["multan"]["officialPercent"], weeks["multan"]["farmers"]) == (0, None)
    assert weeks["multan"]["farmersPercent"] is None
    assert body["hiddenWeeks"] == 1 and "sahiwal" not in response.text
    assert (body["minCases"], body["minFarmers"]) == (accuracy.MIN_CASES, 5)


def test_the_answer_names_no_field_farmer_or_note(db, call, clock):
    forecast(db, WEEK, [70] * 7)
    secrets = []
    for _ in range(5):
        field = field_of(db, farmer(db))
        look(db, field, WEEK, True)
        secrets += [str(field.id), str(field.user_id)]
    run(db)
    text = answer(call).text
    assert "sahiwal" in text and not any(secret in text for secret in secrets)


def test_nothing_compared_yet_is_said_plainly(db, call, clock):
    body = answer(call).json()
    assert (body["season"], body["seasons"], body["weeks"]) == ("2026-27", [], [])
    assert body["comparedAt"] is None and body["preview"] is True
    for name in ("warnings", "missed", "leadTime", "brier"):
        measure = body[name]
        assert measure.pop("cases") == 0 and set(measure.values()) == {None}


def test_seasons_and_wrong_requests(db, call, clock):
    forecast(db, WEEK, [70] * 7)
    official(db, 5)
    official(db, 5, start=date(2026, 4, 1))
    run(db)
    assert answer(call).json()["seasons"] == ["2026-27", "2025-26"]
    assert answer(call).json()["season"] == "2026-27"
    assert answer(call, season="2025-26").json()["season"] == "2025-26"
    assert answer(call, season="2025-26").json()["weeks"] == []  # there was no forecast
    assert answer(call, season="last").status_code == 422
    assert answer(call, pest="unknown").status_code == 404
    assert call("GET", "/api/v1/accuracy").status_code == 422


# --- Crop growth by district -----------------------------------------------------------

MONDAY = date(2027, 2, 1)


def seen(db, field, day, ndvi):
    if db.get(SatelliteScene, "scene") is None:
        db.add(
            SatelliteScene(id="scene", provider="t", tile="43R", acquired_at=at(day), cloud_pct=0)
        )
        db.flush()
    db.add(
        FieldObservation(
            field_id=field.id,
            scene_id="scene",
            day=day,
            valid_fraction=1,
            ndvi=ndvi,
            stats=None if ndvi is None else {},
        )
    )


def grown(db, call, query="district=sahiwal"):
    db.commit()
    return call("GET", f"/api/v1/growth?{query}")


def test_growth_is_the_mean_of_ten_fields_of_ten_owners(db, call, clock):
    for i in range(10):
        field = field_of(db, farmer(db))
        seen(db, field, MONDAY, 0.4 if i < 5 else 0.6)
        if i == 0:  # a second picture of the week does not count this field twice
            seen(db, field, MONDAY + timedelta(days=5), 0.6)
        if i < 9:  # one field too few in the week before
            seen(db, field, MONDAY - timedelta(days=1), 0.3)
        seen(db, field, MONDAY + timedelta(days=7), 0.9)  # the present week
    response = grown(db, call)
    body = response.json()
    assert body["reason"] is None and "600" in response.headers["Cache-Control"]
    assert len(body["weeks"]) == growth.WEEKS_SHOWN
    assert body["weeks"][-1] == {"from": "2027-02-01", "to": "2027-02-07", "greenness": 0.51}
    assert [week["greenness"] for week in body["weeks"][:-1]] == [None] * 25


@pytest.mark.parametrize(("fields", "owners"), [(9, 9), (12, 9), (20, 1)])
def test_too_few_fields_or_owners_give_no_number_at_all(db, call, clock, fields, owners):
    users = [farmer(db) for _ in range(owners)]
    for i in range(fields):
        seen(db, field_of(db, users[i % owners]), MONDAY, 0.4)
    body = grown(db, call).json()
    assert (body["reason"], body["weeks"]) == ("not_enough_fields", [])
    empty = grown(db, call, "district=lahore").json()
    # Nine fields and none give the same answer, so nobody learns how many there are.
    assert {**empty, "district": None} == {**body, "district": None}


def test_growth_counts_only_fields_with_this_crop_on_that_day(db, call, clock):
    for i in range(10):
        user = farmer(db)
        crop, sowing = ("cotton", date(2026, 5, 1)) if i == 0 else ("wheat", date(2026, 11, 10))
        seen(db, field_of(db, user, crop=crop, sowing=sowing), MONDAY, 0.4)
        seen(db, field_of(db, user, sowing=TODAY, district="lahore"), MONDAY, 0.4)  # sown later
        seen(db, field_of(db, user, district="multan"), MONDAY, None)  # hidden by clouds
    for district in (SAHIWAL, "lahore", "multan"):
        assert grown(db, call, f"district={district}").json()["reason"] == "not_enough_fields"


def test_growth_refuses_unknown_places_and_crops(db, call):
    assert grown(db, call, "district=nowhere").status_code == 404
    assert grown(db, call, "district=sahiwal&crop=other").status_code == 422


def test_the_constants_that_protect_farmers():
    assert (accuracy.MIN_FARMERS, growth.MIN_FIELDS, growth.MIN_OWNERS) == (5, 10, 10)
    assert accuracy.ANSWER_DAYS == check_service.ANSWER_DAYS == 14
