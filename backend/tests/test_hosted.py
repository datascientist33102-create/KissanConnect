"""The website, the API and light daily work in one process, for a small free host."""

import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from starlette.testclient import TestClient

from app import hosted
from app.db.models import JobRun

POLICY = "default-src 'self'"


@pytest.fixture
def site(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<h1>Kissan Connect</h1>", "utf-8")
    (tmp_path / "assets" / "app-1a2b.js").write_text("start()", "utf-8")
    (tmp_path / hosted.HEADERS_FILE).write_text(
        json.dumps({"Content-Security-Policy": POLICY}), "utf-8"
    )
    return TestClient(hosted.create_site(tmp_path))  # not "with": the jobs stay off


@pytest.mark.parametrize("path", ["/", "/forecast", "/farm/some-id/edit", "/apiary"])
def test_every_page_is_the_website_with_its_security_rules(site, path):
    answer = site.get(path)
    assert (answer.status_code, answer.text) == (200, "<h1>Kissan Connect</h1>")
    assert answer.headers["Content-Security-Policy"] == POLICY
    assert answer.headers["Cache-Control"] == "no-cache"
    assert answer.headers["X-Robots-Tag"] == "noindex"
    assert "max-age" in answer.headers["Strict-Transport-Security"]


def test_built_files_are_kept_for_long_and_missing_ones_are_not_a_page(site):
    assert "immutable" in site.get("/assets/app-1a2b.js").headers["Cache-Control"]
    assert site.get("/assets/old-9z.js").status_code == 404
    assert "Kissan" not in site.get("/..%2f..%2f.env").text


def test_the_api_keeps_its_own_rules(site):
    answer = site.get("/api/health")
    assert answer.json()["ok"] is True
    assert "'none'" in answer.headers["Content-Security-Policy"]
    unknown = site.get("/api/no-such-thing")
    assert unknown.status_code == 404
    assert "Kissan Connect" not in unknown.text


def test_a_build_without_security_rules_does_not_start(tmp_path):
    with pytest.raises(FileNotFoundError):
        hosted.create_site(tmp_path)


def test_work_is_done_when_it_is_old_enough(db, monkeypatch):
    def broken(_session):
        raise RuntimeError("source is away")

    jobs = (
        ("hourly", lambda _session: {}, timedelta(hours=1)),
        ("broken", broken, timedelta(hours=1)),
        ("daily", lambda _session: {}, timedelta(hours=12)),
    )
    monkeypatch.setattr(hosted, "JOBS", jobs)
    assert hosted.run_due_jobs() == ["hourly", "broken", "daily"]
    assert hosted.run_due_jobs() == []
    for run in db.scalars(select(JobRun)):
        run.started_at = datetime.now(UTC) - timedelta(hours=2)
    db.commit()
    assert hosted.run_due_jobs() == ["hourly", "broken"]


def test_failed_mandi_rates_are_tried_again_soon_but_good_ones_are_not(db, monkeypatch):
    def away(_session):
        raise RuntimeError("the source is away")

    def tried(minutes_ago, job):
        monkeypatch.setattr(hosted, "JOBS", (("ingest_mandi", job, timedelta(hours=6)),))
        hosted.run_due_jobs()
        for run in db.scalars(select(JobRun)):
            run.started_at = datetime.now(UTC) - timedelta(minutes=minutes_ago)
        db.commit()
        return hosted.run_due_jobs()

    assert tried(20, away) == []
    assert tried(40, away) == ["ingest_mandi"]
    for run in db.scalars(select(JobRun)):
        db.delete(run)
    db.commit()
    assert tried(40, lambda _session: {}) == []
