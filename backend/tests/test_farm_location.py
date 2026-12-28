"""Where the farm is. Often a home, so only its owner may ever see it."""

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from test_districts import old_database  # noqa: F401  a fixture
from test_panels import ADDRESSES, SOME_ID, WHEAT_RULE, account

from app.db.models import FarmerProfile
from app.routes import me

ME = "/api/v1/me"
FARM = {"lat": 30.66123, "lon": 73.10456}


def save(call, place, user="alice"):
    return call("PATCH", ME, user=user, json={"farmLocation": place})


def saved(call, user="alice"):
    return call("GET", ME, user=user).json()["profile"]["farmLocation"]


def test_the_place_is_saved_kept_and_removed(db, call):
    assert saved(call) is None
    exact = {"lat": 30.661234567, "lon": 73.104561234}
    assert save(call, exact).json()["profile"]["farmLocation"] == FARM
    call("PATCH", ME, user="alice", json={"village": "Chak 9"})
    assert saved(call) == FARM
    assert save(call, None).status_code == 200
    assert saved(call) is None


@pytest.mark.parametrize("place", [(33.99, 71.46), (24.86, 67.0), (35.92, 74.31), (30.18, 66.99)])
def test_places_all_over_pakistan_are_accepted(db, call, place):
    assert save(call, {"lat": place[0], "lon": place[1]}).status_code == 200


@pytest.mark.parametrize(
    "place", [(28.61, 77.21), (34.53, 69.17), (25.2, 55.27), (24.0, 65.0), (0, 0), (73.1, 30.66)]
)
def test_places_outside_pakistan_are_refused_and_nothing_changes(db, call, place):
    """Delhi, Kabul, Dubai, the sea, nowhere, and the two numbers in the wrong order."""
    save(call, FARM)
    changes = {"village": "Chak 9", "farmLocation": {"lat": place[0], "lon": place[1]}}
    answer = call("PATCH", ME, user="alice", json=changes)
    assert (answer.status_code, answer.json()["code"]) == (422, "farm_outside_region")
    assert saved(call) == FARM
    assert call("GET", ME, user="alice").json()["profile"]["village"] is None


@pytest.mark.parametrize(
    "place",
    [
        {"lat": 30.66},
        {"lon": 73.1},
        {"lat": 30.66, "lon": None},
        {"lat": 91, "lon": 73.1},
        {"lat": "north", "lon": 73.1},
        {**FARM, "accuracy": 5},
        [30.66, 73.1],
    ],
)
def test_half_a_place_or_a_wrong_one_is_refused(db, call, place):
    assert save(call, place).json()["code"] == "invalid_request"
    assert saved(call) is None


def test_the_database_refuses_half_a_place_too(db, call):
    save(call, FARM)
    with pytest.raises(IntegrityError):
        db.execute(text("UPDATE farmer_profiles SET farm_longitude = NULL"))
    db.rollback()


def test_nobody_else_gets_the_place(db, call):
    farmer = account(call, db, "fatima", fullName="Fatima", farmLocation=FARM)
    account(call, db, "rita", "reviewer")
    account(call, db, "adam", "admin")
    assert save(call, FARM, user=None).json()["code"] == "unauthenticated"
    assert saved(call, "rita") is None
    for method, path, _, role in ADDRESSES:
        if method != "GET":
            continue
        address = path.format(
            user_id=farmer, report_id=SOME_ID, row_id=1, rule_id=WHEAT_RULE, scheme_id="none",
            name="run_risk",
        )  # fmt: skip
        answer = call("GET", address, user="rita" if role == "reviewer" else "adam").text
        assert "farmLocation" not in answer and "30.66" not in answer and "73.10" not in answer


def test_the_place_is_never_logged(db, call, caplog):
    caplog.set_level("DEBUG")
    save(call, FARM)
    save(call, {"lat": 28.61234, "lon": 77.21234})
    save(call, {"lat": 95.66123, "lon": 73.10456})
    logged = caplog.text + "".join(str(vars(record)) for record in caplog.records)
    for number in ("30.66", "73.10", "28.61", "77.21", "95.66"):
        assert number not in logged


def test_the_place_is_in_the_export_and_goes_with_the_account(db, call, monkeypatch):
    monkeypatch.setattr(me, "delete_legacy_chats", lambda _uid: None)
    save(call, FARM)
    data = call("POST", f"{ME}/export", user="alice").json()
    assert data["account"]["profile"]["farmLocation"] == FARM
    assert call("DELETE", ME, user="alice").status_code == 204
    assert db.scalar(select(func.count()).select_from(FarmerProfile)) == 0


def test_the_columns_can_be_added_removed_and_added_again(old_database):  # noqa: F811
    engine, *_, move = old_database
    columns = text(
        "SELECT count(*) FROM information_schema.columns "
        "WHERE table_name = 'farmer_profiles' AND column_name LIKE 'farm\\_%'"
    )
    move("0016")
    with engine.begin() as connection:
        connection.execute(
            text("INSERT INTO users (id, firebase_uid) VALUES (gen_random_uuid(), 'a')")
        )
        connection.execute(text("INSERT INTO farmer_profiles (user_id) SELECT id FROM users"))
    for revision, expected in (("0017", 2), ("0016", 0), ("0017", 2)):
        move(revision, back=revision == "0016")
        with engine.connect() as connection:
            assert connection.scalar(columns) == expected
            assert connection.scalar(text("SELECT count(*) FROM farmer_profiles")) == 1
