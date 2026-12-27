import logging
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.db.models import JobRun
from app.db.session import new_session

logger = logging.getLogger("app.jobs")
Job = Callable[[Session], dict[str, Any]]


def run_job(name: str, job: Job) -> bool:
    """Run a job in its own transaction and record the outcome in `job_runs`."""
    with new_session() as log:
        run = JobRun(job=name, status="running")
        log.add(run)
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
        log.commit()
    if error is None:
        logger.info("job succeeded", extra={"job": name, "counts": counts})
    return error is None


def close_interrupted_runs() -> int:
    """At start-up no job can really be running, so mark leftovers from a crash as failed."""
    with new_session() as session:
        result = session.execute(
            update(JobRun)
            .where(JobRun.status == "running")
            .values(status="failed", finished_at=datetime.now(UTC), error="Worker stopped")
        )
        session.commit()
        return result.rowcount  # type: ignore[attr-defined]
