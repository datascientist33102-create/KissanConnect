"""Risk rules, official reports, alerts, farmer reports and the review queue."""

import io
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

import pytest
from PIL import Image
from sqlalchemy import func, select

from app.db.models import (
    ALERT_CATEGORIES,
    Alert,
    AlertFeedback,
    AuditLog,
    DistrictRisk,
    FarmerReport,
    Field,
    OfficialReport,
    RiskScore,
    SystemSwitch,
    User,
)
from app.db.roles import set_role
from app.jobs import reports as report_job
from app.jobs import risk as risk_job
from app.pest.alerts import (
    Candidate,
    Forecast,
    Previous,
    hazard_alerts,
    health_alerts,
    outbreak_alerts,
    settle,
    stage_alerts,
)
from app.pest.engine import DayWeather, assess_risk, stage_susceptibility
from app.pest.official_reports import UnreadableReport, district_id, parse_report
from app.pest.rules import load_rules
from app.pest.texts import HAZARDS, STAGES, alert_text
from app.satellite.health import Health
from app.services import weather
from app.services.districts import crop_calendars
from app.services.files import photo_path
from app.services.push import PAUSE_SWITCH
from app.services.weather import DailyWeather, HourlyWeather, WeatherUnavailable

RULES = load_rules()
RUST = RULES.pest("wheat_yellow_rust")
APHID = RULES.pest("wheat_aphid")
FIXTURES = Path(__file__).parent / "fixtures"
FIELDS = "/api/v1/fields"
REPORTS = "/api/v1/pest/reports"
NOW = datetime(2027, 1, 20, 12, tzinfo=UTC)
TODAY = NOW.date()


def days(count=14, **values):
    return [DayWeather(TODAY - timedelta(days=7 - i), **values) for i in range(count)]


COOL_WET = days(min_c=10, max_c=19, humidity_pct=80, night_humidity_pct=92, rain_mm=0)
HOT_DRY = days(min_c=24, max_c=39, humidity_pct=30, night_humidity_pct=40, rain_mm=0)
MILD_DRY = days(min_c=12, max_c=27, humidity_pct=55, night_humidity_pct=65, rain_mm=0)


# --- Engine ----------------------------------------------------------------------------


def test_the_right_weather_raises_the_right_risk():
    assert assess_risk(RUST, RULES, 70, COOL_WET, 0, 0).level == "watch"
    assert assess_risk(RUST, RULES, 70, HOT_DRY, 0, 0).level == "low"
    assert assess_risk(APHID, RULES, 100, MILD_DRY, 0, 0).level == "watch"
    assert assess_risk(APHID, RULES, 100, HOT_DRY, 0, 0).level == "low"


def test_weather_alone_never_warns_while_the_rules_are_a_preview():
    risk = assess_risk(RUST, RULES, 70, COOL_WET, 0, 0)
    assert RULES.status == "preview"
    assert risk.score < RULES.levels.warning
    # Reports from the area are what turns favourable weather into a warning.
    assert assess_risk(RUST, RULES, 70, COOL_WET, 0.4, 0, reports=2).level == "warning"
    assert assess_risk(RUST, RULES, 70, COOL_WET, 1, 1, reports=5).level == "alert"


def test_nothing_passes_watch_without_a_finding_nearby():
    """A weak field and good weather gave 65: a "warning" about a pest that nobody had seen."""
    for pest in RULES.pests:
        for sky in (COOL_WET, HOT_DRY, MILD_DRY):
            for age in range(0, 140, 5):
                for reports in (0, 3):  # scouts who looked and found nothing are no finding
                    risk = assess_risk(pest, RULES, age, sky, 0, 1, reports=reports)
                    assert risk.score <= 49 and risk.level in ("low", "watch")
    held = assess_risk(RUST, RULES, 70, COOL_WET, 0, 1)
    assert (held.score, held.level, held.components["heldAtWatch"]) == (49, "watch", True)
    found = assess_risk(RUST, RULES, 70, COOL_WET, 0.1, 1, reports=1)
    assert found.level == "warning" and "heldAtWatch" not in found.components
    assert "heldAtWatch" not in assess_risk(RUST, RULES, 70, COOL_WET, 0, 0).components


@pytest.mark.parametrize("age", [None, 0, 14, 136, 400])
def test_outside_the_susceptible_stage_there_is_no_risk(age):
    risk = assess_risk(RUST, RULES, age, COOL_WET, 1, 1, reports=9)
    assert (risk.score, risk.level) == (0, "low")


def test_missing_weather_gives_no_score_instead_of_a_guess():
    assert assess_risk(RUST, RULES, 70, COOL_WET[:4], 1, 1) is None
    assert assess_risk(RUST, RULES, 70, days(min_c=None), 0, 0) is None


def test_confidence_grows_with_evidence_and_shrinks_with_gaps():
    plain = assess_risk(RUST, RULES, 70, COOL_WET, 0, None).confidence
    seen = assess_risk(RUST, RULES, 70, COOL_WET, 0, 0).confidence
    reported = assess_risk(RUST, RULES, 70, COOL_WET, 0, 0, reports=1).confidence
    short = assess_risk(RUST, RULES, 70, COOL_WET[:7], 0, None).confidence
    assert short < plain < seen < reported < 1


def test_every_stage_curve_starts_and_ends_at_zero():
    for pest in RULES.pests:
        first, last = pest.stage_curve[0][0], pest.stage_curve[-1][0]
        assert stage_susceptibility(pest, int(first)) == 0
        assert stage_susceptibility(pest, int(last)) == 0


# --- Alert rules -----------------------------------------------------------------------


def candidate(level="watch", score=40, category="disease_forecast"):
    return Candidate(category, "wheat_yellow_rust", level, {}, score, 0.5)


def previous(level, hours, score=40):
    return Previous(level, score, NOW - timedelta(hours=hours))


@pytest.mark.parametrize(
    ("level", "score", "before", "sent"),
    [
        ("watch", 40, None, "watch"),
        ("watch", 40, previous("watch", 24), None),  # same thing yesterday
        ("watch", 40, previous("watch", 24 * 4), None),  # still within five days
        ("watch", 40, previous("watch", 24 * 6), "watch"),
        ("watch", 40, previous("warning", 24), None),  # calmer, but within 48 hours
        ("watch", 40, previous("warning", 72), "watch"),
        ("warning", 60, previous("watch", 1), "warning"),  # a rise is sent at once
        ("alert", 80, previous("warning", 24, 60), "alert"),  # rose by 20
        ("alert", 76, previous("warning", 24, 70), None),  # rose by 6: still a warning
        ("alert", 76, previous("warning", 24 * 6, 70), "warning"),
    ],
)
def test_repeat_cooldown_and_escalation(level, score, before, sent):
    result = settle(candidate(level, score), before, NOW)
    assert (result.level if result else None) == sent


def test_a_verified_report_nearby_allows_the_highest_level():
    before = previous("warning", 24, 70)
    assert settle(candidate("alert", 76), before, NOW, outbreak=True).level == "alert"


def test_a_stage_is_announced_once_and_image_notices_rarely():
    old = previous("info", 24 * 60)
    assert settle(candidate("info", None, "growth_stage"), old, NOW) is None
    notice = candidate("info", None, "data_quality")
    assert settle(notice, previous("info", 24 * 10), NOW) is None
    assert settle(notice, previous("info", 24 * 15), NOW)


def coming(**values):
    base = {"min_c": 8, "max_c": 22, "rain_mm": 0, "wind_kmh": 10, "code": 0}
    return [Forecast(TODAY + timedelta(days=i), **{**base, **values}) for i in range(7)]


@pytest.mark.parametrize(
    ("values", "crop", "age", "expected"),
    [
        ({"min_c": 1}, "wheat", 60, ["frost"]),
        ({"max_c": 34}, "wheat", 60, []),
        ({"max_c": 34}, "wheat", 110, ["heat"]),  # hot for grain filling only
        ({"max_c": 34}, "cotton", 110, []),
        ({"max_c": 46}, "cotton", None, ["heat"]),
        ({"rain_mm": 70, "wind_kmh": 80, "code": 96}, "rice", 20, ["heavy_rain", "wind", "hail"]),
        ({"min_c": None, "max_c": None, "rain_mm": None, "wind_kmh": None}, "wheat", 60, []),
    ],
)
def test_weather_hazards(values, crop, age, expected):
    found = hazard_alerts(RULES, coming(**values), crop, age)
    assert [item.subject for item in found] == expected


def test_a_distant_hazard_is_not_announced_yet():
    week = coming()
    week[5] = Forecast(week[5].day, -2, 10, 0, 0, 0)
    assert hazard_alerts(RULES, week, "wheat", 60) == []


def test_stage_reminders_start_with_the_stage():
    assert [item.subject for item in stage_alerts(RULES, "wheat", 60)] == ["jointing"]
    assert stage_alerts(RULES, "wheat", 70) == []
    assert stage_alerts(RULES, "wheat", 1) == []
    assert stage_alerts(RULES, "rice", 60) == []


def test_water_stress_needs_both_drying_leaves_and_no_rain():
    dry = Health("good", ["within_normal"], TODAY, moisture_change_10d=-0.1)
    assert [i.category for i in health_alerts(dry, 0.5, "wheat", 60, True)] == ["water_stress"]
    assert health_alerts(dry, 12, "wheat", 60, True) == []
    assert health_alerts(dry, None, "wheat", 60, True) == []
    assert health_alerts(dry, 0.5, "wheat", 120, True) == []  # ripening wheat dries anyway


def test_hidden_fields_are_reported_only_after_images_were_looked_for():
    hidden = Health("unknown", ["no_recent_image"], TODAY - timedelta(days=20))
    assert [i.category for i in health_alerts(hidden, 0, "wheat", 40, True)] == ["data_quality"]
    assert health_alerts(hidden, 0, "wheat", 40, False) == []
    assert health_alerts(hidden, 0, "wheat", 5, True) == []


def test_an_outbreak_needs_three_verified_reports():
    assert outbreak_alerts({"wheat_aphid": 2}) == []
    assert outbreak_alerts({"wheat_aphid": 3})[0].category == "nearby_outbreak"


# --- Wording ---------------------------------------------------------------------------


def every_alert():
    base = {"lastClearDate": "2027-01-18"}
    risk = {"favourableDays": 9, "weatherDays": 14, "districts": [{"district": "sahiwal"}]}
    evidence = {
        "pest_forecast": [
            ("wheat_aphid", {**base, **risk}),
            (
                "pink_bollworm",
                {"kind": "heat", "generation": 3, "date": "2027-07-05", "cropAge": 65},
            ),
            (
                "pink_bollworm",
                {
                    "kind": "count",
                    "date": "2027-07-05",
                    "limitsReached": ["moths", "damage"],
                    "mothsPerTrap": 9.5,
                    "mothLimit": 8,
                    "part": "bolls",
                    "damagePercent": 12.5,
                    "damageLimit": 10,
                },
            ),
        ],
        "disease_forecast": [("wheat_yellow_rust", {**base, **risk})],
        "crop_health": [
            ("greenness", {**base, "percentVsNormal": -18, "reasons": ["falling"]}),
            ("greenness", {"lastClearDate": None, "percentVsNormal": None, "reasons": []}),
        ],
        "water_stress": [("moisture", {**base, "rainMm": 0.0, "rainDays": 6})],
        "weather_hazard": [(name, {"date": "2027-01-21", "value": 1}) for name in HAZARDS],
        "growth_stage": [(name, {"day": 60}) for name in STAGES],
        "nearby_outbreak": [("wheat_aphid", {"reports": 3, "km": 10})],
        "data_quality": [("no_clear_image", base)],
    }
    assert set(evidence) == set(ALERT_CATEGORIES)
    for category, cases in evidence.items():
        for subject, facts in cases:
            level = "warning" if category.endswith("forecast") else "info"
            yield SimpleNamespace(
                category=category,
                subject=subject,
                level=level,
                confidence=0.5,
                evidence=facts,
                texts=None,
            )


def test_every_alert_can_be_said_safely_in_both_languages():
    from app.ai.guardrails import find_violations

    for alert in every_alert():
        for language in ("en", "ur"):
            text = alert_text(alert, language)
            words = " ".join([text["title"], text["body"], *text["steps"], text["disclaimer"]])
            assert "None" not in words and "{" not in words
            assert text["steps"]
            assert any("\u0600" <= letter <= "\u06ff" for letter in words) == (language == "ur")
            assert find_violations(words) == [], "the guardrail must accept our own text"


def test_all_stages_in_the_rules_have_words():
    assert {stage.id for stage in RULES.stages["wheat"]} - {"emergence"} == set(STAGES)


# --- Official reports ------------------------------------------------------------------


@pytest.fixture(scope="module")
def names(test_engine):
    from app.db.models import District

    with test_engine.connect() as connection:
        return dict(connection.execute(select(District.name_en, District.id)).all())


@pytest.fixture(scope="module")
def february(names):
    return parse_report((FIXTURES / "wheat-2026-02-week3.pdf").read_bytes(), names)


def test_the_real_february_report(february):
    assert february.crop == "wheat"
    assert (february.week_start, february.week_end) == (date(2026, 2, 15), date(2026, 2, 21))
    # 36 districts whose spots add up to the total printed in the report.
    assert february.problems == []
    assert len({row.district_id for row in february.rows}) == 36
    rows = {row.district_id: row.values for row in february.rows}
    assert rows["lahore"]["aphid_above_etl_pct"] == 2.33
    assert rows["muzaffargarh"]["yellow_rust_pct"] == 0.38
    # This name is printed beside the table and not in it.
    assert rows["sargodha"]["spots"] == 109


def test_a_week_with_other_columns_is_read_by_its_headings(names):
    january = parse_report((FIXTURES / "wheat-2026-01-week3.pdf").read_bytes(), names)
    assert january.week_end == date(2026, 1, 21)
    assert january.problems == []
    rows = {row.district_id: row.values for row in january.rows}
    assert rows["muzaffargarh"]["aphid_below_etl_pct"] == 13.16
    assert rows["muzaffargarh"]["brown_rust_pct"] == 1.05
    assert rows["gujranwala"]["yellow_rust_pct"] == 0


def test_other_files_are_refused(names):
    with pytest.raises(UnreadableReport):
        parse_report(b"%PDF-1.4 broken", names)
    with pytest.raises(UnreadableReport):
        parse_report(b"<html>not found</html>", names)


def test_unknown_districts_are_not_guessed():
    assert district_id("T.T.SING", {}) == "toba-tek-singh"
    assert district_id("SOMEWHERE", {"lahore": "lahore"}) is None


@pytest.mark.parametrize(
    "url",
    [
        "http://agripunjab.punjab.gov.pk/a.pdf",
        "https://agripunjab.punjab.gov.pk.evil.example/a.pdf",
        "https://agripunjab.punjab.gov.pk@127.0.0.1/a.pdf",
        "file:///etc/passwd",
    ],
)
def test_reports_come_from_the_official_host_only(url):
    with pytest.raises(ValueError):
        report_job.download(url)


# --- With the database -----------------------------------------------------------------


class Sky:
    """Cool, humid nights everywhere, unless it is told to fail."""

    name, attribution, url = "test", "Test weather", "https://example.com"

    def __init__(self):
        self.down = False

    def fetch(self, _latitude, _longitude):
        if self.down:
            raise WeatherUnavailable("down")
        today = risk_job.today_in_pakistan()
        dates = [today + timedelta(days=i) for i in range(-7, 7)]
        start = datetime.combine(dates[0], datetime.min.time(), weather.PAKISTAN)
        return (
            [DailyWeather(day, 10, 19, 0, 0, 10, 2, 0) for day in dates],
            [HourlyWeather(start + timedelta(hours=i), 14, 92, 0) for i in range(14 * 24)],
        )

    def fetch_many(self, places):
        return [self.fetch(*place) for place in places]


@pytest.fixture
def sky(monkeypatch):
    source = Sky()
    monkeypatch.setattr(weather, "provider", source)
    return source


def add_field(call, user="alice", crop="wheat", age=70, lon=73.10, lat=30.66):
    ring = [[lon, lat], [lon + 0.002, lat], [lon + 0.002, lat + 0.002], [lon, lat + 0.002]]
    body = {
        "name": "North plot",
        "crop": crop,
        "sowingDate": (risk_job.today_in_pakistan() - timedelta(days=age)).isoformat(),
        "boundary": {"type": "Polygon", "coordinates": [[*ring, ring[0]]]},
    }
    response = call("POST", FIELDS, user=user, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def make_reviewer(call, name="rita"):
    call("GET", "/api/v1/me", user=name)
    assert set_role(f"{name}@example.com", "reviewer")
    return name


def test_the_daily_run_scores_and_alerts_once(db, call, sky):
    field = add_field(call)
    counts = risk_job.run_risk(db)
    assert (counts["fields"], counts["failed_fields"], counts["districts"]) == (1, 0, 133)
    risks = call("GET", f"{FIELDS}/{field['id']}/risks", user="alice").json()
    levels = {item["pest"]["id"]: item["level"] for item in risks["risks"]}
    assert levels["wheat_yellow_rust"] == "watch"
    assert risks["preview"] is True

    alerts = call("GET", "/api/v1/alerts?language=ur", user="alice").json()["alerts"]
    assert "disease_forecast" in {item["category"] for item in alerts}
    assert alerts[0]["field"]["name"] == "North plot"
    assert "North plot" not in json.dumps([item["evidence"] for item in alerts])
    # The next run on the same day sends nothing new.
    assert risk_job.run_risk(db)["alerts"] == 0
    assert risk_job.run_new_risk(db)["fields"] == 0

    assert call("GET", "/api/v1/alerts/unread", user="alice").json() == {"unread": len(alerts)}
    assert call("POST", "/api/v1/alerts/read", user="alice").status_code == 204
    assert call("GET", "/api/v1/alerts/unread", user="alice").json() == {"unread": 0}


def test_a_weak_field_alone_never_sends_a_warning_about_a_pest(db, call, sky, monkeypatch):
    add_field(call)
    stressed = Health("stress", ["far_below_normal"], last_clear=NOW.date())
    monkeypatch.setattr(risk_job, "field_health", lambda *_args: (stressed, []))
    risk_job.run_risk(db)
    score = db.scalars(select(RiskScore).where(RiskScore.pest == RUST.id)).one()
    assert (score.score, score.level, score.components["heldAtWatch"]) == (49, "watch", True)
    alert = db.scalars(select(Alert).where(Alert.subject == RUST.id)).one()
    assert (alert.level, alert.score) == ("watch", 49)
    # The weak field itself is a fact and may be said with a "warning".
    assert db.scalar(select(Alert.level).where(Alert.category == "crop_health")) == "warning"


def test_alerts_are_private_and_feedback_is_kept(db, call, sky):
    add_field(call)
    risk_job.run_new_risk(db)
    alert = call("GET", "/api/v1/alerts", user="alice").json()["alerts"][0]
    path = f"/api/v1/alerts/{alert['id']}/feedback"
    assert call("GET", "/api/v1/alerts", user="bob").json() == {"alerts": []}
    assert call("POST", path, user="bob", json={"answer": "helpful"}).status_code == 404
    assert call("GET", "/api/v1/alerts").status_code == 401
    for answer in ("helpful", "found_pest"):
        assert call("POST", path, user="alice", json={"answer": answer}).status_code == 204
    assert db.scalars(select(AlertFeedback.answer)).all() == ["found_pest"]
    assert call("POST", path, user="alice", json={"answer": "spam"}).status_code == 422
    listed = call("GET", "/api/v1/alerts", user="alice").json()["alerts"]
    assert [item["feedback"] for item in listed if item["id"] == alert["id"]] == ["found_pest"]


def test_no_weather_means_no_score(db, call, sky):
    sky.down = True
    field = add_field(call)
    assert risk_job.run_new_risk(db) == {
        "fields": 1, "failed_fields": 0, "alerts": 0, "stale_weather": 1,
    }  # fmt: skip
    risks = call("GET", f"{FIELDS}/{field['id']}/risks", user="alice").json()
    assert (risks["covered"], risks["risks"]) == (True, [])


def test_one_broken_field_does_not_stop_the_others(db, call, sky, monkeypatch):
    first, second = add_field(call), add_field(call, user="bob")
    original = risk_job.assess_field

    def sometimes(session, field, *rest):
        if str(field.id) == first["id"]:
            raise RuntimeError("broken")
        return original(session, field, *rest)

    monkeypatch.setattr(risk_job, "assess_field", sometimes)
    counts = risk_job.run_new_risk(db)
    assert (counts["fields"], counts["failed_fields"]) == (1, 1)
    assert {str(i) for i in db.scalars(select(RiskScore.field_id))} == {second["id"]}


def test_crops_without_rules_say_so(db, call, sky):
    field = add_field(call, crop="cotton")
    risk_job.run_risk(db)
    risks = call("GET", f"{FIELDS}/{field['id']}/risks", user="alice").json()
    assert (risks["covered"], risks["risks"]) == (False, [])


def test_official_reports_count_only_after_approval(db, call, sky, february, monkeypatch):
    """Rust is reported from the district next door, first unapproved and then approved."""
    today = risk_job.today_in_pakistan()
    recent = SimpleNamespace(
        crop="wheat", week_start=today - timedelta(days=8), week_end=today - timedelta(days=2),
        problems=["Page 1: district not recognised: SAHIWAAL"],
        rows=[SimpleNamespace(name="SAHIWAAL", district_id=None, values={"yellow_rust_pct": 3.0})],
    )  # fmt: skip
    monkeypatch.setattr(report_job, "parse_report", lambda *_: recent)
    stored = report_job.store_report(db, b"file", "https://agripunjab.punjab.gov.pk/x.pdf")
    db.commit()
    assert report_job.store_report(db, b"file", "again") is None

    field = add_field(call)
    risk_job.run_new_risk(db)
    path = f"{FIELDS}/{field['id']}/risks"

    def rust():
        items = call("GET", path, user="alice").json()["risks"]
        return next(item for item in items if item["pest"]["id"] == "wheat_yellow_rust")

    assert rust()["components"]["pressure"] == 0

    rita = make_reviewer(call)
    queue = call("GET", "/api/v1/admin/review", user=rita).json()
    [waiting] = queue["official"]
    assert waiting["problems"] == recent.problems
    url = f"/api/v1/admin/official-reports/{stored.id}/review"
    row = waiting["rows"][0]["id"]
    wrong = {"decision": "approved", "districts": {row: "atlantis"}}
    assert call("POST", url, user=rita, json=wrong).status_code == 422
    decision = {"decision": "approved", "districts": {row: "sahiwal"}}
    assert call("POST", url, user=rita, json=decision).status_code == 204
    assert call("POST", url, user=rita, json=decision).status_code == 404  # already decided

    risk_job.run_risk(db)
    after = rust()
    assert after["components"]["pressure"] > 0.9
    assert after["components"]["districts"][0]["district"] == "sahiwal"
    assert after["level"] in ("warning", "alert")
    alerts = call("GET", "/api/v1/alerts", user="alice").json()["alerts"]
    assert alerts[0]["level"] in ("warning", "alert")
    assert db.scalar(select(AuditLog.action).where(AuditLog.action == "report.approved"))


def test_only_reviewers_see_the_queue(db, call):
    call("GET", "/api/v1/me", user="alice")
    assert call("GET", "/api/v1/admin/review", user="alice").status_code == 404
    assert call("GET", "/api/v1/admin/review").status_code == 401
    url = "/api/v1/admin/official-reports/1/review"
    assert call("POST", url, user="alice", json={"decision": "approved"}).status_code == 404
    assert call("PATCH", "/api/v1/me", user="alice", json={"role": "admin"}).status_code == 422
    assert set_role("nobody@example.com", "reviewer") is False


def photo(size=(2400, 1200), gps=True):
    image = Image.new("RGB", size, (40, 120, 40))
    exif = image.getexif()
    if gps:
        exif.get_ifd(0x8825)[1] = "N"
        exif[0x010F] = "SecretPhone"
        exif[0x0112] = 6  # stored sideways
    output = io.BytesIO()
    image.save(output, "JPEG", exif=exif)
    return output.getvalue()


def report(call, field, user="alice", content=None):
    data = {"fieldId": field["id"], "symptoms": "Yellow stripes on the leaves"}
    files = {"photo": ("leaf.jpg", content, "image/jpeg")} if content else None
    return call("POST", REPORTS, user=user, data=data, files=files)


def test_a_farmer_report_with_a_photo(db, call):
    field = add_field(call)
    sent = report(call, field, content=photo())
    assert sent.status_code == 201, sent.text
    body = sent.json()
    assert (body["status"], body["hasPhoto"]) == ("pending", True)
    picture = call("GET", f"{REPORTS}/{body['id']}/photo", user="alice")
    with Image.open(io.BytesIO(picture.content)) as image:
        assert image.size == (800, 1600)  # turned upright and made smaller
        assert not dict(image.getexif())
    assert b"SecretPhone" not in picture.content
    assert call("GET", f"{REPORTS}/{body['id']}/photo", user="bob").status_code == 404
    assert call("DELETE", f"{REPORTS}/{body['id']}", user="bob").status_code == 404
    assert call("DELETE", f"{REPORTS}/{body['id']}", user="alice").status_code == 204
    assert not photo_path(body["id"]).exists()


@pytest.mark.parametrize("content", [b"<svg/>", b"GIF89a" + b"0" * 50, photo()[:300]])
def test_files_that_are_not_photos_are_refused(db, call, content):
    assert report(call, add_field(call), content=content).status_code == 422
    assert db.scalar(select(func.count()).select_from(FarmerReport)) == 0


@pytest.fixture
def asked(db, call):
    """A report of alice for which the expert wants a better photo."""
    sent = report(call, add_field(call), content=photo()).json()
    path = f"/api/v1/farmer-reports/{sent['id']}/review"
    body = {"decision": "better_photo", "note": "Please come closer."}
    assert call("POST", path, user=make_reviewer(call), json=body).status_code == 200
    return sent["id"]


def send_photo(call, report_id, user="alice", content=None):
    files = {"photo": ("leaf.jpg", content or photo(size=(900, 600)), "image/jpeg")}
    return call("PUT", f"{REPORTS}/{report_id}/photo", user=user, files=files)


def test_a_better_photo_replaces_the_old_one_on_the_same_report(db, call, asked):
    before = photo_path(asked).read_bytes()
    sent = send_photo(call, asked)
    assert sent.status_code == 200, sent.text
    body = sent.json()
    assert (body["id"], body["status"], body["hasPhoto"]) == (asked, "pending", True)
    assert body["reviewNote"] == "Please come closer."  # readable until the next decision
    picture = call("GET", f"{REPORTS}/{asked}/photo", user="alice")
    assert "no-cache" in picture.headers["cache-control"]  # the address is the same as before
    assert picture.content != before and b"SecretPhone" not in picture.content
    with Image.open(io.BytesIO(picture.content)) as image:
        assert image.size == (600, 900) and not dict(image.getexif())
    assert [item.name for item in photo_path(asked).parent.glob(f"{asked}*")] == [f"{asked}.jpg"]

    waiting = call("GET", "/api/v1/farmer-reports?status=waiting", user="rita").json()["reports"]
    assert [(item["id"], item["status"]) for item in waiting] == [(asked, "waiting")]
    path = f"/api/v1/farmer-reports/{asked}/review"
    assert call("POST", path, user="rita", json={"decision": "not_confirmed"}).status_code == 200
    [mine] = call("GET", REPORTS, user="alice").json()["reports"]
    assert (mine["status"], mine["reviewNote"]) == ("rejected", None)
    refused = send_photo(call, asked)  # decided: nothing can be changed any more
    assert (refused.status_code, refused.json()["code"]) == (409, "photo_not_requested")


def test_only_the_farmer_may_replace_a_photo_and_only_when_asked(db, call, asked):
    before = photo_path(asked).read_bytes()
    add_field(call, user="bob")
    for user in ("bob", "rita"):
        refused = send_photo(call, asked, user=user)
        assert (refused.status_code, refused.json()["code"]) == (404, "not_found")
    assert send_photo(call, asked, user=None).status_code == 401
    assert send_photo(call, asked, content=b"<svg/>").json()["code"] == "bad_photo"
    assert call("PUT", f"{REPORTS}/{asked}/photo", user="alice").status_code == 422
    url = f"{REPORTS}/{asked}/photo"
    assert call("PUT", url, user="alice", content=b"0" * 11_000_000).status_code == 413
    assert db.scalar(select(FarmerReport.status)) == "needs_photo"
    assert photo_path(asked).read_bytes() == before

    waiting = report(call, add_field(call), content=photo()).json()["id"]
    refused = send_photo(call, waiting)
    assert (refused.status_code, refused.json()["code"]) == (409, "photo_not_requested")


def test_a_photo_that_cannot_be_saved_changes_nothing(db, call, asked, monkeypatch):
    before = photo_path(asked).read_bytes()

    def full(*_args):
        raise OSError("disk full")

    monkeypatch.setattr(Path, "replace", full)
    assert send_photo(call, asked).status_code == 500
    monkeypatch.undo()
    assert photo_path(asked).read_bytes() == before
    assert not list(photo_path(asked).parent.glob("*.part"))


def test_of_two_photos_sent_at_once_only_one_counts(db, call, asked):
    photos = [photo(size=(900, 600)), photo(size=(800, 600))]
    with ThreadPoolExecutor(2) as pool:
        answers = list(pool.map(lambda item: send_photo(call, asked, content=item), photos))
    assert sorted(answer.status_code for answer in answers) == [200, 409]
    winner = [answer.status_code for answer in answers].index(200)
    with Image.open(photo_path(asked)) as image:
        assert image.size == ((600, 900), (600, 800))[winner]


def test_new_photos_have_a_daily_limit(db, call, asked):
    for _ in range(20):  # refused files count too: reading them costs the most
        assert send_photo(call, asked, content=b"<svg/>").status_code == 422
    limited = send_photo(call, asked)
    assert (limited.status_code, limited.json()["code"]) == (429, "rate_limited")
    assert int(limited.headers["retry-after"]) > 0


def test_reports_need_an_own_field_and_have_a_daily_limit(db, call):
    field = add_field(call)
    assert report(call, field, user="bob").status_code == 404
    for _ in range(10):
        assert report(call, field).status_code == 201
    assert report(call, field).status_code == 429


def test_requests_that_are_too_large_are_refused(db, call):
    import httpx

    big = call("PATCH", "/api/v1/me", user="alice", json={"fullName": "a" * 300_000})
    assert (big.status_code, big.json()["code"]) == (413, "too_large")
    assert call("POST", REPORTS, user="alice", content=b"0" * 11_000_000).status_code == 413

    async def pieces():  # no Content-Length, so only counting can stop it
        for _ in range(40):
            yield b"0" * 10_000

    assert call("PATCH", "/api/v1/me", user="alice", content=pieces()).status_code == 413
    assert httpx  # the client that sends the request in pieces


def test_verified_reports_warn_neighbours_without_naming_anyone(db, call, sky):
    rita = make_reviewer(call)
    for i in range(3):
        sender = add_field(call, user=f"sender{i}", lon=73.12 + i / 100)
        sent = report(call, sender, user=f"sender{i}", content=photo()).json()
        [item] = call("GET", "/api/v1/admin/review", user=rita).json()["farmers"]
        assert set(item) == {"id", "crop", "symptoms", "hasPhoto", "createdAt", "districtId"}
        assert call("GET", f"{REPORTS}/{sent['id']}/photo", user=rita).status_code == 200
        url = f"/api/v1/admin/farmer-reports/{sent['id']}/review"
        assert call("POST", url, user=rita, json={"decision": "approved"}).status_code == 422
        decision = {"decision": "approved", "pest": "wheat_yellow_rust"}
        assert call("POST", url, user=rita, json=decision).status_code == 204
    add_field(call)
    far = add_field(call, user="far", lat=31.40, lon=73.10)
    risk_job.run_new_risk(db)
    alerts = call("GET", "/api/v1/alerts", user="alice").json()["alerts"]
    outbreak = next(item for item in alerts if item["category"] == "nearby_outbreak")
    assert outbreak["evidence"] == {"reports": 3, "km": 10}
    assert "sender" not in json.dumps(alerts)
    distant = db.scalars(select(Alert.category).where(Alert.field_id == far["id"])).all()
    assert "nearby_outbreak" not in distant


def test_the_public_map_has_districts_only(db, call, sky):
    field = add_field(call)
    risk_job.run_risk(db)
    risk_map = call("GET", "/api/v1/pest/risk-map?pest=wheat_yellow_rust").json()
    # 133 of 163 districts have a wheat calendar. The others are named, and never look "low".
    shown = {item["id"] for item in risk_map["features"]}
    assert (len(shown), len(risk_map["withoutCalendar"])) == (133, 30)
    assert "gilgit" in risk_map["withoutCalendar"] and not shown & {*risk_map["withoutCalendar"]}
    assert all(item["geometry"] for item in risk_map["features"])
    assert db.scalar(select(func.count()).select_from(DistrictRisk)) == 266
    assert field["id"] not in json.dumps(risk_map) and "North plot" not in json.dumps(risk_map)
    assert call("GET", "/api/v1/pest/risk-map?pest=nothing").status_code == 404


def test_export_and_deletion_include_alerts_reports_and_photos(db, call, sky, monkeypatch):
    from app.routes import me

    monkeypatch.setattr(me, "delete_legacy_chats", lambda _uid: None)
    field = add_field(call)
    risk_job.run_new_risk(db)
    first = report(call, field, content=photo()).json()
    exported = call("POST", "/api/v1/me/export", user="alice").json()
    assert exported["alerts"] and exported["pestReports"][0]["symptoms"]
    assert call("DELETE", f"{FIELDS}/{field['id']}", user="alice").status_code == 204
    assert not photo_path(first["id"]).exists()

    second = report(call, add_field(call), content=photo()).json()
    assert call("DELETE", "/api/v1/me", user="alice").status_code == 204
    assert not photo_path(second["id"]).exists()
    for model in (User, Field, Alert, RiskScore, FarmerReport):
        assert db.scalar(select(func.count()).select_from(model)) == 0


def test_a_deleted_reviewer_leaves_the_report_usable(db, call):
    rita = make_reviewer(call)
    user = db.scalars(select(User)).one()
    db.add(
        OfficialReport(
            source_url="x", sha256="0" * 64, crop="wheat", week_start=TODAY, week_end=TODAY,
            problems=[], status="approved", reviewed_by=user.id,
        )
    )  # fmt: skip
    db.commit()
    db.delete(db.get(User, user.id))
    db.commit()
    db.expire_all()
    assert rita and db.scalars(select(OfficialReport.reviewed_by)).one() is None


def test_each_district_uses_the_sowing_date_of_its_own_calendar(db, sky, monkeypatch):
    ages = {}

    def note(pest, _rules, age, *_):
        ages.setdefault(pest.id, set()).add(age)

    monkeypatch.setattr(risk_job, "assess_risk", note)
    risk_job.assess_districts(db, RULES, date(2027, 1, 20))
    # Middles of the sowing periods: 23 and 3 November for Punjab, 10 November for south Sindh,
    # 3 December for north Sindh, 23 October and 7 November for Balochistan, 25 November for KP.
    middles = [(11, 23), (11, 2), (11, 10), (12, 3), (10, 23), (11, 7), (11, 25)]
    expected = {(date(2027, 1, 20) - date(2026, *day)).days for day in middles}
    assert ages[RUST.id] == expected


def test_a_weather_failure_is_asked_once_for_all_districts(db, sky, monkeypatch):
    calls = []

    def down(places):
        calls.append(len(places))
        raise WeatherUnavailable("down")

    monkeypatch.setattr(sky, "fetch_many", down)
    risk_job.assess_districts(db, RULES, risk_job.today_in_pakistan())
    assert len(calls) <= 2
    # Without weather the engine only knows that a crop of the wrong age is not at risk.
    assert set(db.scalars(select(DistrictRisk.score))) <= {0}


def test_paused_alerts_are_not_made_but_scores_are(db, call, sky):
    add_field(call)
    switch = SystemSwitch(name=PAUSE_SWITCH, is_on=True, changed_at=NOW)
    db.add(switch)
    db.commit()
    assert risk_job.run_new_risk(db)["alerts"] == 0
    assert db.scalar(select(func.count()).select_from(Alert)) == 0
    assert db.scalar(select(func.count()).select_from(RiskScore)) == 2
    switch.is_on = False
    db.commit()
    assert risk_job.run_risk(db)["alerts"] > 0
    assert db.scalar(select(func.count()).select_from(Alert)) > 0


def test_the_backtest_replays_reports_without_looking_ahead(names, db):
    from app.pest.backtest import Case, brier, describe, measure_cases, replay

    files = ("wheat-2026-01-week3.pdf", "wheat-2026-02-week3.pdf")
    reports = [parse_report((FIXTURES / name).read_bytes(), names) for name in files]
    start = date(2026, 1, 1)
    calendar = [DayWeather(start + timedelta(days=i), 10, 19, 80, 92, 0) for i in range(80)]
    sowing = {(name, "wheat"): crop_calendars(db, name, "wheat") for name in names.values()}
    calendars = {key: rows[0] for key, rows in sowing.items() if rows}
    cases = replay(RULES, reports, dict.fromkeys(names.values(), calendar), calendars)
    assert len(cases) == 2 * 36 * 2
    assert {case.day for case in cases} == {date(2026, 1, 15), date(2026, 2, 15)}
    # Neither week's own finding may raise that week's score.
    rust = [case for case in cases if case.pest == RUST.id and case.day == date(2026, 2, 15)]
    assert len({case.score for case in rust}) == 1 and any(case.found for case in rust)
    assert "preview" in describe(RULES, reports, cases)

    few = [Case("p", "a", start, 60, "warning", True), Case("p", "b", start, 60, "warning", False)]
    few.append(Case("p", "c", start, 10, "low", True))
    result = measure_cases(few, "warning")
    assert (result["precision"], result["recall"]) == (0.5, 0.5)
    assert brier(few) == pytest.approx((0.16 + 0.36 + 0.81) / 3, abs=0.001)
