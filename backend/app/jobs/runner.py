import logging
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Update, update
from sqlalchemy.orm import Session

from app.db.models import JobRequest, JobRun
from app.db.session import new_session

logger = logging.getLogger("app.jobs")
Job = Callable[[Session], dict[str, Any]]


def run_job(name: str, job: Job) -> bool:
    """Run a job in its own transaction and record the outcome in `job_runs`."""
    with new_session() as log:
        run = JobRun(job=name, status="running")
        log.add(run)
        # This run also answers an administrator who asked for it.
        log.execute(
            update(JobRequest)
            .where(JobRequest.job == name, JobRequest.started_at.is_(None))
            .values(started_at=datetime.now(UTC))
        )
        log.commit()
        counts: dict[str, Any] = {}
        error: str | None = None
        try:
            with new_session() as session:
                counts = job(session)
                session.commit()
        except Exception as exc:
            logger.exception("job failed", extra={"job": name})
            error = f"{type(exc).__name__}: {exc}"[:500]
        run.status = "failed" if error else "succeeded"
        run.finished_at = datetime.now(UTC)
        run.counts = counts
        run.error = error
        log.execute(_finish_requests().where(JobRequest.job == name))
        log.commit()
    if error is None:
        logger.info("job succeeded", extra={"job": name, "counts": counts})
    return error is None


def _finish_requests() -> Update:
    return (
        update(JobRequest)
        .where(JobRequest.started_at.is_not(None), JobRequest.finished_at.is_(None))
        .values(finished_at=datetime.now(UTC))
    )


def close_interrupted_runs() -> int:
    """At start-up no job can really be running, so mark leftovers from a crash as failed."""
    with new_session() as session:
        result = session.execute(
            update(JobRun)
            .where(JobRun.status == "running")
            .values(status="failed", finished_at=datetime.now(UTC), error="Worker stopped")
        )
        session.execute(_finish_requests())
        session.commit()
        return result.rowcount  # type: ignore[attr-defined]
