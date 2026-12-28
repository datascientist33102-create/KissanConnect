"""On a small host pictures survive the loss of the disk, and still disappear when they must."""

import shutil
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select, update

from app import hosted
from app.db.models import JobRequest, StoredFile
from app.jobs.maintenance import purge_orphan_pictures
from app.jobs.schedule import SCHEDULE
from app.services import files
from app.services.files import delete_field_files, delete_photos, photo_path, save_chip, save_photo


@pytest.fixture
def small_host(db, monkeypatch, tmp_path):
    monkeypatch.setattr(
        files, "settings", replace(files.settings, small_host=True, data_dir=tmp_path)
    )
    return db


def test_a_lost_photo_comes_back_from_the_database(small_host, tmp_path):
    report = uuid4()
    save_photo(report, b"first")
    save_photo(report, b"second")
    shutil.rmtree(tmp_path)
    assert files.stored(photo_path(report)).read_bytes() == b"second"
    delete_photos([report])
    assert not files.stored(photo_path(report)).exists()


def test_deleting_a_field_removes_only_its_own_pictures(small_host):
    gone, kept = uuid4(), uuid4()
    for field in (gone, kept):
        save_chip(field, "a.png", b"x")
    delete_field_files(gone)
    paths = small_host.scalars(select(StoredFile.path)).all()
    assert paths == [f"chips/{kept}/a.png"]


def test_copies_without_an_owner_are_removed_after_a_day(small_host):
    save_photo(uuid4(), b"old")
    assert purge_orphan_pictures(small_host)["copies"] == 0
    small_host.execute(update(StoredFile).values(saved_at=datetime.now(UTC) - timedelta(days=2)))
    small_host.commit()
    save_photo(uuid4(), b"new")
    assert purge_orphan_pictures(small_host)["copies"] == 1
    assert len(small_host.scalars(select(StoredFile.path)).all()) == 1


def test_an_ordinary_server_keeps_no_copies(db):
    save_photo(report := uuid4(), b"x")
    assert db.scalar(select(StoredFile.path)) is None
    delete_photos([report])


def test_the_small_host_runs_every_job():
    assert set(hosted.AGES) == set(SCHEDULE)
    assert set(hosted.FIRST_JOBS) <= set(hosted.AGES)


def test_a_job_an_administrator_asked_for_runs_early(db, monkeypatch):
    jobs = tuple((name, lambda _session: {}, timedelta(hours=9)) for name in ("one", "two"))
    monkeypatch.setattr(hosted, "JOBS", jobs)
    assert hosted.run_due_jobs(only=("one",)) == ["one"]
    assert hosted.run_due_jobs() == ["two"]
    db.add(JobRequest(job="one"))
    db.commit()
    assert hosted.run_due_jobs() == ["one"]
    assert hosted.run_due_jobs() == []
