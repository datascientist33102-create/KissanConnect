from sqlalchemy import select

from app.db.models import JobRun, User
from app.jobs import worker
from app.jobs.runner import close_interrupted_runs, run_job


def test_success_and_counts_are_recorded(db):
    assert run_job("demo", lambda _session: {"rows": 3})
    run = db.scalars(select(JobRun)).one()
    assert (run.status, run.counts, run.error) == ("succeeded", {"rows": 3}, None)
    assert run.finished_at


def test_failure_rolls_back_the_job_but_keeps_the_record(db):
    def broken(session):
        session.add(User(firebase_uid="half-done"))
        session.flush()
        raise RuntimeError("source down")

    assert run_job("demo", broken) is False
    assert db.scalars(select(User)).all() == []
    assert "source down" in db.scalars(select(JobRun)).one().error


def test_runs_left_by_a_crash_are_closed(db):
    db.add(JobRun(job="demo", status="running"))
    db.commit()
    assert close_interrupted_runs() == 1


def test_single_job_from_the_command_line(db):
    assert worker.main(["purge_guest_chats"]) == 0
    assert worker.main(["no_such_job"]) == 2


def test_migrations_match_the_models(test_engine):
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext

    from app.db.models import Base

    tables = set(Base.metadata.tables)

    def include(_object, name, kind, _reflected, _other):
        return kind != "table" or name in tables

    with test_engine.connect() as connection:
        options = {"include_object": include, "compare_type": True}
        context = MigrationContext.configure(connection, opts=options)
        assert compare_metadata(context, Base.metadata) == []
