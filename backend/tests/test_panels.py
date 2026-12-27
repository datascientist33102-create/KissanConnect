"""The crop expert's and the administrator's side: who may do what, and what it changes."""

import json
import threading
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import DBAPIError
from test_pest import FIELDS, REPORTS, add_field, photo, sky  # noqa: F401

from app.db import session as session_module
from app.db.models import (
    Alert,
    AlertFeedback,
    AuditLog,
    FarmerReport,
    JobRequest,
    JobRun,
    OfficialReport,
    OfficialReportRow,
    PushSubscription,
    RuleReview,
    SystemSwitch,
    User,
)
from app.db.reference import load_schemes
from app.db.roles import set_role
from app.errors import ApiError
from app.jobs import risk as risk_job
from app.jobs import worker
from app.jobs.deliver import deliver_alerts
from app.jobs.runner import close_interrupted_runs, run_job
from app.jobs.schedule import SCHEDULE
from app.main import app
from app.services import push, rules_review
from app.services.admin import change_user, short_phone

ADMIN = "/api/v1/admin"
ME = "/api/v1/me"
SOME_ID = "00000000-0000-0000-0000-000000000001"
WHEAT_RULE = "pests.wheat_yellow_rust.weather.humidity_pct"
COTTON_RULE = "pink_bollworm.base_temperature"
ROW_OK = {"decision": "approved"}

# method, address, body, who may use it
ADDRESSES = [
    ("GET", f"{ADMIN}/overview", None, "admin"),
    ("GET", f"{ADMIN}/users", None, "admin"),
    ("PATCH", f"{ADMIN}/users/{{user_id}}", {"paused": True}, "admin"),
    ("GET", f"{ADMIN}/alerts", None, "admin"),
    ("PUT", f"{ADMIN}/alerts/pause", {"paused": True}, "admin"),
    ("GET", f"{ADMIN}/schemes", None, "admin"),
    ("PATCH", f"{ADMIN}/schemes/{{scheme_id}}", {"shown": False}, "admin"),
    ("GET", f"{ADMIN}/jobs", None, "admin"),
    ("POST", f"{ADMIN}/jobs/{{name}}/run", None, "admin"),
    ("GET", f"{ADMIN}/log", None, "admin"),
    ("GET", "/api/v1/review", None, "reviewer"),
    ("GET", "/api/v1/farmer-reports", None, "reviewer"),
    ("POST", "/api/v1/farmer-reports/{report_id}/review", {"decision": "confirmed"}, "reviewer"),
    ("GET", "/api/v1/weekly-figures", None, "reviewer"),
    ("POST", "/api/v1/weekly-figures/{row_id}/review", ROW_OK, "reviewer"),
    ("GET", "/api/v1/rules", None, "reviewer"),
    (
        "POST",
        "/api/v1/rules/{rule_id}/review",
        {"decision": "confirmed", "version": "x"},
        "reviewer",
    ),
    ("GET", f"{ADMIN}/review", None, "reviewer"),
    ("POST", f"{ADMIN}/official-reports/{{report_id}}/review", ROW_OK, "reviewer"),
    ("POST", f"{ADMIN}/farmer-reports/{{report_id}}/review", ROW_OK, "reviewer"),
]
PANEL_PATHS = tuple(
    f"/api/v1/{part}" for part in ("admin", "review", "rules", "farmer-reports", "weekly-figures")
)


def account(call, db, name, role="farmer", **profile):
    """A signed-in account with a role. Returns its id."""
    assert call("PATCH", ME, user=name, json=profile).status_code == 200
    user_id = UUID(call("GET", ME, user=name).json()["id"])
    db.execute(update(User).where(User.id == user_id).values(role=role))
    db.commit()
    return user_id


@pytest.fixture
def people(db, call):
    return {
        "fatima": account(call, db, "fatima"),
        "rita": account(call, db, "rita", "reviewer"),
        "adam": account(call, db, "adam", "admin"),
    }


def pause(call, user_id, paused=True):
    answer = call("PATCH", f"{ADMIN}/users/{user_id}", user="adam", json={"paused": paused})
    assert answer.status_code == 200, answer.text
    return answer.json()


# --- Who may use what ------------------------------------------------------------------


def test_the_table_names_every_panel_address():
    real = {
        (method.upper(), path)
        for path, methods in app.openapi()["paths"].items()
        if path.startswith(PANEL_PATHS)
        for method in methods
    }
    assert {(method, path) for method, path, _, _ in ADDRESSES} == real


@pytest.mark.parametrize(("method", "path", "body", "allowed"), ADDRESSES)
def test_every_address_is_for_one_role_only(db, call, people, method, path, body, allowed):
    address = path.format(
        user_id=people["fatima"], report_id=1 if "official" in path else SOME_ID,
        row_id=1, rule_id=WHEAT_RULE, scheme_id="none", name="run_risk",
    )  # fmt: skip
    role = {"farmer": "fatima", "reviewer": "rita", "admin": "adam"}

    def ask(user):
        return call(method, address, user=user, json=body)

    assert (ask(None).status_code, ask(None).json()["code"]) == (401, "unauthenticated")
    for name in ("farmer", "reviewer", "admin"):
        if name != allowed:
            refused = ask(role[name])
            assert (refused.status_code, refused.json()["error"]) == (404, "Not found."), name
    db.expire_all()
    assert db.scalar(select(func.count()).select_from(AuditLog)) == 0  # nothing was changed

    accepted = ask(role[allowed])
    assert accepted.json().get("error") != "Not found."
    assert accepted.status_code in (200, 202, 404, 409, 422), accepted.text

    # The right role does not help while the account is paused.
    db.execute(update(User).values(paused_at=datetime.now(UTC)))
    db.commit()
    for user in role.values():
        refused = ask(user)
        assert (refused.status_code, refused.json()["code"]) == (403, "account_paused")


def test_a_paused_account_can_only_export_and_delete(db, call, people, monkeypatch):
    from app.routes import advisor, me

    monkeypatch.setattr(me, "delete_legacy_chats", lambda _uid: None)
    configured = replace(advisor.settings, openrouter_api_key="test-key")
    monkeypatch.setattr(advisor, "settings", configured)
    assert pause(call, people["fatima"])["paused"] is True
    question = {"question": "Hello", "sessionId": str(uuid4())}
    for method, path, body in (
        ("GET", ME, None),
        ("PATCH", ME, {"language": "ur"}),
        ("GET", FIELDS, None),
        ("GET", "/api/v1/alerts", None),
        ("GET", REPORTS, None),
        ("POST", "/api/advisor", question),
    ):
        refused = call(method, path, user="fatima", json=body)
        assert (refused.status_code, refused.json()["code"]) == (403, "account_paused"), path
    exported = call("POST", f"{ME}/export", user="fatima")
    assert exported.json()["account"]["pausedAt"]
    assert call("DELETE", ME, user="fatima").status_code == 204
    assert db.scalar(select(User).where(User.id == people["fatima"])) is None


def test_an_allowed_account_works_again(db, call, people):
    pause(call, people["fatima"])
    assert pause(call, people["fatima"], False)["pausedAt"] is None
    assert call("GET", ME, user="fatima").status_code == 200


# --- People ----------------------------------------------------------------------------


def test_people_are_found_without_showing_private_details(db, call, people):
    account(
        call, db, "zara", fullName="Zara Khan", district="okara", village="Chak 9",
        phone="+92 345 1234570",
    )  # fmt: skip
    for search in ("zara", "KHAN", "okar", "اوکاڑہ"):
        found = call("GET", f"{ADMIN}/users", user="adam", params={"q": search}).json()
        assert [item["name"] for item in found["users"]] == ["Zara Khan"], search
        assert found["total"] == 1
    [zara] = found["users"]
    assert set(zara) == {
        "id", "name", "phone", "district", "role", "paused", "pausedAt", "createdAt", "isYou",
    }  # fmt: skip
    assert (zara["phone"], zara["district"]["en"]) == ("0345 ••• ••70", "Okara")
    everyone = call("GET", f"{ADMIN}/users", user="adam")
    assert everyone.json()["total"] == 4
    for secret in ("example.com", "1234570", "Chak 9"):
        assert secret not in everyone.text
    assert [item["isYou"] for item in everyone.json()["users"]].count(True) == 1
    assert call("GET", f"{ADMIN}/users?q=%25", user="adam").json()["total"] == 0
    assert call("GET", f"{ADMIN}/users?page=2", user="adam").json()["users"] == []
    assert call("GET", f"{ADMIN}/users?page=0", user="adam").status_code == 422


@pytest.mark.parametrize(
    ("phone", "shown"),
    [
        ("0300 1234512", "0300 ••• ••12"),
        ("+923001234512", "0300 ••• ••12"),
        ("0092-300-1234512", "0300 ••• ••12"),
        ("1234567", "•••"),
        (None, None),
    ],
)
def test_phone_numbers_are_shortened(phone, shown):
    assert short_phone(phone) == shown


def test_a_role_change_opens_the_other_panel(db, call, people):
    path = f"{ADMIN}/users/{people['fatima']}"
    changed = call("PATCH", path, user="adam", json={"role": "reviewer"})
    assert changed.json()["role"] == "reviewer"
    assert call("GET", "/api/v1/review", user="fatima").status_code == 200
    entry = db.scalars(select(AuditLog)).one()
    assert (entry.action, entry.actor_role) == ("role.changed", "admin")
    assert entry.detail == {"user": str(people["fatima"]), "from": "farmer", "to": "reviewer"}
    call("PATCH", path, user="adam", json={"role": "reviewer"})  # no change, so no entry
    assert db.scalar(select(func.count()).select_from(AuditLog)) == 1
    for bad in ({}, {"role": "owner"}, {"paused": "yes"}, {"role": "admin", "email": "x"}):
        assert call("PATCH", path, user="adam", json=bad).status_code == 422
    missing = call("PATCH", f"{ADMIN}/users/{SOME_ID}", user="adam", json={"paused": True})
    assert missing.status_code == 404


@pytest.mark.parametrize("change", [{"role": "farmer"}, {"role": "admin"}, {"paused": True}])
def test_nobody_changes_their_own_account(db, call, people, change):
    refused = call("PATCH", f"{ADMIN}/users/{people['adam']}", user="adam", json=change)
    assert (refused.status_code, refused.json()["code"]) == (403, "own_account")


@pytest.mark.parametrize("change", [("farmer", None), (None, True)])
def test_two_administrators_cannot_remove_each_other(db, call, people, change):
    """Both pass the role check first; then their changes arrive together."""
    eve = account(call, db, "eve", "admin")
    both = [people["adam"], eve]
    ready, results = threading.Barrier(2), []

    def remove(actor_id, target_id):
        with session_module.new_session() as own:
            actor = own.get(User, actor_id)
            ready.wait(timeout=10)
            try:
                change_user(own, actor, target_id, *change)
                results.append("changed")
            except ApiError as refusal:
                results.append(refusal.code)

    threads = [threading.Thread(target=remove, args=pair) for pair in (both, both[::-1])]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)
    assert sorted(results) == ["changed", "not_found"]
    active = select(func.count()).where(User.role == "admin", User.paused_at.is_(None))
    assert db.scalar(active) == 1


def test_the_last_administrator_cannot_leave(db, call, people, auth, monkeypatch):
    from app.routes import me

    monkeypatch.setattr(me, "delete_legacy_chats", lambda _uid: None)
    refused = call("DELETE", ME, user="adam")
    assert (refused.status_code, refused.json()["code"]) == (409, "last_admin")
    assert auth.deleted == []
    with pytest.raises(ApiError):
        set_role("adam@example.com", "farmer")
    account(call, db, "eve", "admin")
    assert call("DELETE", ME, user="adam").status_code == 204


def test_the_first_administrator_is_made_on_the_command_line(db, call):
    call("GET", ME, user="alice")
    assert set_role("alice@example.com", "admin")
    assert call("GET", f"{ADMIN}/overview", user="alice").status_code == 200
    entry = db.scalars(select(AuditLog)).one()
    assert (entry.actor_id, entry.actor_role, entry.detail["to"]) == (None, None, "admin")


# --- Alerts ----------------------------------------------------------------------------


@pytest.fixture
def sent(db, call, people, sky, monkeypatch):  # noqa: F811
    """One farmer with a warning, a phone that wants it, and the list of sent messages."""
    monkeypatch.setattr(push, "public_key", lambda: "key")
    monkeypatch.setattr(push, "is_quiet", lambda _now: False)
    monkeypatch.setattr("app.jobs.deliver.explain_alerts", lambda _session: {})
    messages = []
    monkeypatch.setattr(push, "send_push", lambda target, message: messages.append(message))
    add_field(call, user="fatima")
    risk_job.run_new_risk(db)
    db.execute(update(Alert).values(level="warning"))
    db.add(
        PushSubscription(
            user_id=people["fatima"], endpoint="https://fcm.googleapis.com/x",
            p256dh="p", auth="a", language="en",
        )
    )  # fmt: skip
    db.commit()
    return messages


def switch(call, paused):
    answer = call("PUT", f"{ADMIN}/alerts/pause", user="adam", json={"paused": paused})
    assert answer.status_code == 200, answer.text
    return answer.json()


def test_the_pause_really_stops_delivery(db, call, people, sent):
    assert switch(call, True)["paused"] is True
    assert deliver_alerts(db) == {"skipped": "paused"}
    assert push.push_alerts(db) == {"skipped_push": "paused"}
    assert sent == []
    assert db.scalar(select(func.count()).where(Alert.pushed_at.is_not(None))) == 0
    # The switch is a row in the database, so a restart does not lose it.
    assert db.scalars(select(SystemSwitch)).one().is_on
    assert call("GET", f"{ADMIN}/overview", user="adam").json()["alertsPause"]["paused"] is True

    before = switch(call, True)["changedAt"]
    assert before == switch(call, True)["changedAt"]  # pressing twice changes nothing
    assert switch(call, False)["paused"] is False
    deliver_alerts(db)
    assert sent == []  # what the wrong data may have caused is not sent later
    db.execute(update(Alert).values(created_at=datetime.now(UTC)))
    db.commit()
    deliver_alerts(db)
    assert len(sent) == 1
    actions = db.scalars(select(AuditLog.action).order_by(AuditLog.id)).all()
    assert actions == ["alerts.paused", "alerts.resumed"]


def test_the_pause_also_stops_a_job_that_is_already_sending(db, call, people, sent):
    add_field(call, user="zara", lon=73.2)
    risk_job.run_new_risk(db)
    db.execute(update(Alert).values(level="warning"))
    zara = db.scalar(select(User.id).where(User.firebase_uid == "zara"))
    db.add(
        PushSubscription(
            user_id=zara, endpoint="https://fcm.googleapis.com/z", p256dh="p", auth="a",
            language="en",
        )
    )  # fmt: skip
    db.commit()

    def send_then_pause(_target, message):
        sent.append(message)
        switch(call, True)

    push.push_alerts(db, send=send_then_pause)
    assert len(sent) == 1


def test_a_paused_farmer_gets_no_notifications(db, call, people, sent):
    pause(call, people["fatima"])
    deliver_alerts(db)
    assert sent == []


def test_sent_alerts_are_grouped_with_their_answers(db, call, people, sent):
    alert = db.scalars(select(Alert).where(Alert.subject == "wheat_yellow_rust")).one()
    db.add(AlertFeedback(alert_id=alert.id, answer="helpful"))
    db.commit()
    answer = call("GET", f"{ADMIN}/alerts", user="adam")
    group = next(g for g in answer.json()["groups"] if g["subject"] == "wheat_yellow_rust")
    assert group["name"]["en"] == "Yellow rust"
    assert (group["fields"], group["districts"], group["alerts"]) == (1, 1, 1)
    assert group["answers"] == {"helpful": 1, "notAccurate": 0, "foundPest": 0}
    for secret in ("North plot", str(people["fatima"]), str(alert.field_id), "73.1"):
        assert secret not in answer.text
    seen = call("GET", f"{ADMIN}/overview", user="adam").json()
    assert seen["alertsByDistrict"][0]["districtId"] == "sahiwal"
    assert seen["alertsByProvince"] == [{"province": "punjab", "alerts": seen["alertsThisWeek"]}]
    assert (seen["farmers"], seen["fields"]) == (1, 1)


# --- Schemes ---------------------------------------------------------------------------


def test_a_hidden_scheme_is_invisible_to_farmers(db, call, people):
    load_schemes(db)
    db.commit()
    first = call("GET", "/api/v1/schemes").json()["schemes"][0]["id"]

    def visible():
        return first in [s["id"] for s in call("GET", "/api/v1/schemes").json()["schemes"]]

    path = f"{ADMIN}/schemes/{first}"
    assert call("PATCH", path, user="adam", json={"shown": False}).json()["shown"] is False
    assert not visible()
    load_schemes(db)  # an update of the list does not bring it back
    db.commit()
    assert not visible()
    listed = call("GET", f"{ADMIN}/schemes", user="adam").json()["schemes"]
    assert [s["shown"] for s in listed if s["id"] == first] == [False]
    call("PATCH", path, user="adam", json={"shown": True})
    assert visible()
    actions = db.scalars(select(AuditLog.action).order_by(AuditLog.id)).all()
    assert actions == ["scheme.hidden", "scheme.shown"]
    unknown = call("PATCH", f"{ADMIN}/schemes/none", user="adam", json={"shown": True})
    assert unknown.status_code == 404


# --- Jobs ------------------------------------------------------------------------------


def ran(db, job, status, ago, error=None):
    at = datetime.now(UTC) - ago
    db.add(JobRun(job=job, status=status, started_at=at, finished_at=at, error=error))
    db.commit()


def job(call, name):
    jobs = call("GET", f"{ADMIN}/jobs", user="adam").json()["jobs"]
    return next(item for item in jobs if item["name"] == name)


def test_the_worker_has_a_function_for_every_scheduled_job():
    assert worker.FUNCTIONS.keys() == SCHEDULE.keys()


def test_late_and_failing_jobs_are_shown(db, call, people):
    assert job(call, "refresh_weather")["state"] == "never_run"
    ran(db, "refresh_weather", "succeeded", timedelta(hours=3))
    ran(db, "run_risk", "succeeded", timedelta(days=2))
    assert job(call, "refresh_weather")["state"] == "working"  # still inside its half hour
    assert job(call, "run_risk")["state"] == "late"
    leak = "OperationalError: password=hunter2 at https://secret.example"
    ran(db, "refresh_weather", "failed", timedelta(minutes=9), leak)
    assert job(call, "refresh_weather")["failedTwice"] is False
    ran(db, "refresh_weather", "failed", timedelta(minutes=5), leak)
    weather = job(call, "refresh_weather")
    assert (weather["state"], weather["failedTwice"]) == ("failing", True)
    assert weather["lastFailure"] == "OperationalError"
    overview = call("GET", f"{ADMIN}/overview", user="adam")
    assert set(overview.json()["attention"]) == {"refresh_weather", "run_risk"}
    assert "hunter2" not in overview.text
    ran(db, "refresh_weather", "succeeded", timedelta(0))
    assert job(call, "refresh_weather")["state"] == "working"


def test_a_job_is_requested_once_and_run_by_the_worker(db, call, people, monkeypatch):
    path = f"{ADMIN}/jobs/run_risk/run"
    asked = call("POST", path, user="adam")
    assert asked.status_code == 202 and asked.json()["requestedAt"]
    assert db.scalars(select(JobRun)).all() == []  # the API itself runs nothing
    again = call("POST", path, user="adam")
    assert (again.status_code, again.json()["code"]) == (409, "job_requested")
    assert call("POST", f"{ADMIN}/jobs/rm/run", user="adam").status_code == 404

    from apscheduler.schedulers.background import BackgroundScheduler

    scheduler, done = BackgroundScheduler(timezone="UTC"), threading.Event()

    def work():
        run_job("run_risk", lambda _session: {"fields": 0})
        done.set()

    scheduler.add_job(
        work, SCHEDULE["run_risk"], id="run_risk", max_instances=1, misfire_grace_time=None
    )
    scheduler.start()
    try:
        worker.start_requested(scheduler)
        assert done.wait(timeout=20)
    finally:
        scheduler.shutdown()
    request = db.scalars(select(JobRequest)).one()
    assert request.started_at and request.finished_at
    assert job(call, "run_risk")["requestedAt"] is None
    assert call("POST", path, user="adam").status_code == 202


def test_a_running_job_is_not_requested_and_a_crash_frees_it(db, call, people):
    db.add(JobRun(job="run_risk", status="running"))
    db.add(JobRequest(job="run_risk", started_at=datetime.now(UTC)))
    db.commit()
    path = f"{ADMIN}/jobs/run_risk/run"
    assert call("POST", path, user="adam").json()["code"] == "job_running"
    close_interrupted_runs()
    assert call("POST", path, user="adam").status_code == 202


# --- Activity log ----------------------------------------------------------------------


def test_the_log_is_readable_and_holds_no_personal_data(db, call, people):
    account(call, db, "zara", fullName="Zara Khan", phone="03451234570")
    zara = db.scalar(select(User.id).where(User.firebase_uid == "zara"))
    pause(call, zara)
    answer = call("GET", f"{ADMIN}/log", user="adam").json()
    [entry] = answer["entries"]
    assert (entry["action"], entry["role"], entry["personName"]) == (
        "account.paused", "admin", "Zara Khan",
    )  # fmt: skip
    assert answer["total"] == 1
    stored = json.dumps(db.scalars(select(AuditLog.detail)).all())
    for secret in ("Zara", "0345", "example.com"):
        assert secret not in stored
    # The name is only looked up, so it disappears together with the account.
    db.delete(db.get(User, zara))
    db.commit()
    assert call("GET", f"{ADMIN}/log", user="adam").json()["entries"][0]["personName"] is None


@pytest.mark.parametrize(
    "attack", ["UPDATE audit_log SET action = 'x'", "DELETE FROM audit_log", "TRUNCATE audit_log"]
)
def test_the_database_refuses_to_change_the_log(db, attack):
    db.add(AuditLog(action="scheme.shown"))
    db.commit()
    with pytest.raises(DBAPIError, match="cannot be changed"):
        db.execute(text(attack))
    db.rollback()
    assert db.scalar(select(AuditLog.action)) == "scheme.shown"


# --- Crop expert: farmer reports -------------------------------------------------------


def write_report(call, words="Yellow stripes. Call Fatima 0300-1234567 or f@example.com"):
    field = add_field(call, user="fatima", age=49)
    data = {"fieldId": field["id"], "symptoms": words}
    files = {"photo": ("leaf.jpg", photo(), "image/jpeg")}
    sent = call("POST", REPORTS, user="fatima", data=data, files=files)
    assert sent.status_code == 201, sent.text
    return sent.json()


def test_an_expert_sees_the_report_but_not_the_farmer(db, call, people):
    sent = write_report(call)
    answer = call("GET", "/api/v1/farmer-reports", user="rita")
    [item] = answer.json()["reports"]
    assert (item["crop"], item["cropDay"], item["district"]["id"]) == ("wheat", 49, "sahiwal")
    assert (item["status"], item["hasPhoto"]) == ("waiting", True)
    for secret in (
        "1234567", "example.com", "North plot", str(people["fatima"]), sent["fieldId"], "73.1",
    ):  # fmt: skip
        assert secret not in answer.text
    path = f"{REPORTS}/{sent['id']}/photo"
    assert call("GET", path, user="rita").status_code == 200
    assert call("GET", path, user="adam").status_code == 404  # administrators see counts only
    overview = call("GET", "/api/v1/review", user="rita").json()
    assert overview["waiting"]["farmerReports"] == 1
    assert overview["reportsByDistrict"][0]["reports"] == 1


def test_the_answers_to_a_farmer_report(db, call, people):
    sent = write_report(call)
    path = f"/api/v1/farmer-reports/{sent['id']}/review"

    def decide(**body):
        return call("POST", path, user="rita", json=body)

    assert decide(decision="confirmed").status_code == 422
    assert decide(decision="confirmed", pest="unknown").status_code == 422
    assert decide(decision="not_confirmed", note="x" * 201).status_code == 422
    unsafe = decide(decision="not_confirmed", note="Spray Confidor 250 ml per acre")
    assert unsafe.json()["code"] == "unsafe_note"

    asked = decide(decision="better_photo", note="Please come closer to one leaf.")
    assert asked.json()["status"] == "photo_requested"
    [mine] = call("GET", REPORTS, user="fatima").json()["reports"]
    assert (mine["status"], mine["reviewNote"]) == (
        "needs_photo", "Please come closer to one leaf.",
    )  # fmt: skip
    done = decide(decision="confirmed", pest="wheat_yellow_rust")
    assert (done.json()["status"], done.json()["confirmedPest"]) == (
        "confirmed", "wheat_yellow_rust",
    )  # fmt: skip
    assert decide(decision="not_confirmed").status_code == 404  # decided once
    entry = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(1)).one()
    assert entry.action == "report.approved"
    assert entry.detail == {
        "kind": "farmer", "report": sent["id"], "crop": "wheat", "pest": "wheat_yellow_rust",
        "district": "sahiwal",
    }  # fmt: skip
    waiting = call("GET", "/api/v1/farmer-reports?status=waiting", user="rita").json()
    assert (waiting["reports"], waiting["total"]) == ([], 0)
    assert call("GET", "/api/v1/farmer-reports", user="rita").json()["total"] == 1


def test_only_a_confirmed_report_counts_as_a_finding(db, call, people):
    sent = write_report(call)
    path = f"/api/v1/farmer-reports/{sent['id']}/review"
    call("POST", path, user="rita", json={"decision": "better_photo"})
    assert db.scalar(select(FarmerReport.confirmed_pest)) is None


# --- Crop expert: weekly figures -------------------------------------------------------


@pytest.fixture
def weekly(db):
    today = risk_job.today_in_pakistan()
    stored = OfficialReport(
        source_url="https://agripunjab.punjab.gov.pk/x.pdf", sha256="0" * 64, crop="wheat",
        week_start=today - timedelta(days=8), week_end=today - timedelta(days=2), problems=[],
        rows=[
            OfficialReportRow(
                district_name="SAHIWAAL", district_id=None, values={"yellow_rust_pct": 3.0}
            ),
            OfficialReportRow(
                district_name="Okara", district_id="okara", values={"yellow_rust_pct": 3.0}
            ),
        ],
    )  # fmt: skip
    db.add(stored)
    db.commit()
    return [row.id for row in stored.rows]


def test_rows_are_decided_one_by_one_and_only_approved_ones_count(
    db, call, people, sky, weekly  # noqa: F811
):  # fmt: skip
    field = add_field(call, user="fatima")
    unknown, okara = weekly

    def districts():
        risk_job.run_risk(db)
        risks = call("GET", f"{FIELDS}/{field['id']}/risks", user="fatima").json()["risks"]
        rust = next(item for item in risks if item["pest"]["id"] == "wheat_yellow_rust")
        return [item["district"] for item in rust["components"]["districts"]]

    def decide(row, **body):
        return call("POST", f"/api/v1/weekly-figures/{row}/review", user="rita", json=body)

    assert districts() == []
    assert decide(unknown, decision="approved").json()["code"] == "district_needed"
    assert decide(unknown, decision="approved", districtId="atlantis").status_code == 422
    assert decide(unknown, decision="approved", districtId="sahiwal").json()["status"] == "approved"
    assert districts() == ["sahiwal"]  # used at once, while the other row still waits
    assert db.scalars(select(OfficialReport.status)).one() == "pending"
    assert decide(okara, decision="rejected").status_code == 200
    assert decide(okara, decision="approved").status_code == 404
    db.expire_all()
    assert db.scalars(select(OfficialReport.status)).one() == "approved"
    assert districts() == ["sahiwal"]
    [listed] = call("GET", "/api/v1/weekly-figures", user="rita").json()["reports"]
    assert [row["status"] for row in listed["rows"]] == ["approved", "rejected"]


# --- Crop expert: rules ----------------------------------------------------------------


def test_every_rule_value_is_listed_in_plain_words(db, call, people):
    rules = {item["id"]: item for item in call("GET", "/api/v1/rules", user="rita").json()["rules"]}
    assert set(rules_review.wheat_values()) < set(rules)
    assert rules[WHEAT_RULE]["value"]["en"] == (
        "Does not suit it below 75%, suits it fully from 85%"
    )
    curve = rules["pests.wheat_yellow_rust.stage_curve"]["value"]
    assert curve["en"].startswith("day 15: 0%, day 35: 60%")
    cotton = [item for item in rules.values() if item["crop"] == "cotton"]
    assert len(cotton) == 8
    assert rules[COTTON_RULE]["value"]["en"] == "12.8 to 13 °C"
    # Whoever confirms accepts the value in use, so the panel names it.
    assert rules[COTTON_RULE]["toSettle"]["en"] == "One value. Used now: 12.8 °C"
    for item in rules.values():
        assert item["status"] == "waiting" and item["source"] is None
        for words in (item["group"], item["label"], item["value"]):
            assert words["en"] and words["ur"]
            assert "{" not in words["en"] + words["ur"]


def test_a_rule_decision_is_kept_until_the_rule_changes(db, call, people, monkeypatch):
    path = f"/api/v1/rules/{COTTON_RULE}/review"
    version = rules_review.rule_values()[COTTON_RULE].version

    def decide(**body):
        return call("POST", path, user="rita", json={"version": version, **body})

    def shown():
        rules = call("GET", "/api/v1/rules", user="rita").json()["rules"]
        return next(item for item in rules if item["id"] == COTTON_RULE)

    assert decide(decision="needs_change").status_code == 422  # say what has to change
    assert decide(decision="needs_change", comment="Use 13 °C").status_code == 200
    assert decide(decision="confirmed", comment="13 °C").json()["status"] == "confirmed"
    assert (shown()["status"], shown()["review"]["byYou"]) == ("confirmed", True)
    stored = db.scalars(select(RuleReview).order_by(RuleReview.id.desc()).limit(1)).one()
    assert (stored.reviewed_by, stored.rule_version) == (people["rita"], version)
    state = call("GET", f"{ADMIN}/overview", user="adam").json()["rules"]
    assert (state["confirmed"], state["waiting"]) == (1, state["total"] - 1)
    unknown = call(
        "POST", "/api/v1/rules/none/review", user="rita",
        json={"decision": "confirmed", "version": version},
    )  # fmt: skip
    assert unknown.status_code == 404

    changed = dict(rules_review.rule_values())
    changed[COTTON_RULE] = replace(changed[COTTON_RULE], version="a-newer-guide")
    monkeypatch.setattr(rules_review, "rule_values", lambda: changed)
    assert (shown()["status"], shown()["review"]) == ("waiting", None)
    assert decide(decision="confirmed").json()["code"] == "rule_changed"


def test_an_experts_decisions_are_exported_and_outlive_the_account(db, call, people, monkeypatch):
    from app.routes import me

    monkeypatch.setattr(me, "delete_legacy_chats", lambda _uid: None)
    version = rules_review.rule_values()[COTTON_RULE].version
    body = {"decision": "confirmed", "version": version, "comment": "13 °C"}
    call("POST", f"/api/v1/rules/{COTTON_RULE}/review", user="rita", json=body)
    exported = call("POST", f"{ME}/export", user="rita").json()
    assert exported["ruleReviews"][0]["comment"] == "13 °C"
    assert exported["activity"][0]["action"] == "rule.confirmed"
    assert call("DELETE", ME, user="rita").status_code == 204
    db.expire_all()
    assert db.scalars(select(RuleReview.reviewed_by)).one() is None
