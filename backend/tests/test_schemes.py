import json
import re
from datetime import date

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.ai.guardrails import find_violations
from app.db.models import Scheme
from app.db.reference import DATA, load_schemes

URL = "/api/v1/schemes"


def test_every_scheme_shows_its_source_and_check_date(db, call):
    assert call("GET", URL).json() == {"schemes": []}
    count = load_schemes(db)
    assert load_schemes(db) == count  # running it again changes nothing
    db.commit()
    schemes = call("GET", URL).json()["schemes"]
    assert len(schemes) == count > 0
    for scheme in schemes:
        assert scheme["source"]["url"].startswith("https://agripunjab.punjab.gov.pk/")
        assert scheme["lastVerifiedAt"] and all(scheme["title"].values())


def test_closed_schemes_are_hidden(db, call):
    load_schemes(db)
    db.scalars(select(Scheme)).first().closes_on = date(2026, 1, 1)
    db.commit()
    assert len(call("GET", URL).json()["schemes"]) == len(db.scalars(select(Scheme)).all()) - 1


def test_the_database_refuses_a_scheme_without_a_source(db):
    texts = dict.fromkeys(("title_en", "title_ur", "summary_en", "summary_ur", "source_name"), "x")
    db.add(Scheme(id="x", **texts, source_url="", last_verified_at=date(2026, 1, 1)))
    with pytest.raises(IntegrityError):
        db.flush()


def test_scheme_texts_pass_the_advice_guardrail():
    for entry in json.loads((DATA / "schemes.json").read_text(encoding="utf-8")):
        assert find_violations(entry["summary_en"] + entry["summary_ur"]) == []


def test_urdu_year_ranges_are_isolated():
    """Without isolates a browser shows 2026-27 as 27-2026 inside Urdu text."""
    for entry in json.loads((DATA / "schemes.json").read_text(encoding="utf-8")):
        outside = re.sub("\u2066.*?\u2069", "", entry["title_ur"] + entry["summary_ur"])
        assert not re.search(r"\d-\d", outside)
