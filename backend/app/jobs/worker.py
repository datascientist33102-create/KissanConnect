"""Background worker. Run it in its own terminal: python -m app.jobs.worker

To run one job now: python -m app.jobs.worker purge_guest_chats
"""

import sys
from datetime import UTC, datetime

from apscheduler.schedulers.base import BaseScheduler
from apscheduler.schedulers.blocking import BlockingScheduler
from apscheduler.triggers.base import BaseTrigger
from apscheduler.triggers.interval import IntervalTrigger
from sqlalchemy import select

from app.db.models import JobRequest
from app.db.session import new_session
from app.jobs.accuracy import compare_forecasts
from app.jobs.cotton import load_weather_history, run_cotton_heat
from app.jobs.deliver import deliver_alerts
from app.jobs.maintenance import purge_guest_chats, purge_orphan_pictures, refresh_weather
from app.jobs.outlook import run_new_fields, run_outlook
from app.jobs.radar import ingest_new_radar, ingest_radar
from app.jobs.reports import ingest_official_reports
from app.jobs.risk import run_risk
from app.jobs.runner import Job, close_interrupted_runs, run_job
from app.jobs.satellite import ingest_new_fields, ingest_satellite
from app.jobs.schedule import SCHEDULE, TIMEZONE
from app.jobs.surveys import make_surveys
from app.jobs.watch import load_past_years, watch_districts
from app.logging_config import configure_logging
from app.services.market import ingest_mandi

REQUEST_CHECK_SECONDS = 20
FUNCTIONS: dict[str, Job] = {
    "purge_guest_chats": purge_guest_chats,
    "purge_orphan_pictures": purge_orphan_pictures,
    "ingest_mandi": ingest_mandi,
    "ingest_satellite": ingest_satellite,
    "ingest_new_fields": ingest_new_fields,
    "ingest_radar": ingest_radar,
    "ingest_new_radar": ingest_new_radar,
    "watch_districts": watch_districts,
    "load_past_years": load_past_years,
    "run_risk": run_risk,
    "run_outlook": run_outlook,
    "load_weather_history": load_weather_history,
    "run_cotton_heat": run_cotton_heat,
    "run_new_risk": run_new_fields,
    "make_surveys": make_surveys,
    "deliver_alerts": deliver_alerts,
    "ingest_official_reports": ingest_official_reports,
    "compare_forecasts": compare_forecasts,
    "refresh_weather": refresh_weather,
}
JOBS: dict[str, tuple[Job, BaseTrigger]] = {
    name: (FUNCTIONS[name], trigger) for name, trigger in SCHEDULE.items()
}


def start_requested(scheduler: BaseScheduler) -> None:
    """Bring forward the jobs an administrator asked for.

    The scheduler itself starts them, so one job never runs twice at once. A request stays open
    until its job starts, so nothing is lost while the job is busy or the worker is off.
    """
    with new_session() as session:
        names = session.scalars(select(JobRequest.job).where(JobRequest.started_at.is_(None))).all()
    for name in names:
        if scheduler.get_job(name):
            scheduler.modify_job(name, next_run_time=datetime.now(UTC))


def main(arguments: list[str]) -> int:
    configure_logging()
    if arguments:
        unknown = [name for name in arguments if name not in JOBS]
        if unknown:
            print(f"Unknown job: {', '.join(unknown)}. Available: {', '.join(JOBS)}")
            return 2
        return 0 if all([run_job(name, JOBS[name][0]) for name in arguments]) else 1
    close_interrupted_runs()
    scheduler = BlockingScheduler(timezone=TIMEZONE)
    for name, (job, trigger) in JOBS.items():
        # One run at a time; runs missed while the PC slept or was busy collapse into one.
        # Without misfire_grace_time=None a job that starts over a second late is dropped.
        scheduler.add_job(
            run_job,
            trigger,
            args=[name, job],
            id=name,
            max_instances=1,
            coalesce=True,
            misfire_grace_time=None,
        )
    scheduler.add_job(
        start_requested,
        IntervalTrigger(seconds=REQUEST_CHECK_SECONDS, timezone=TIMEZONE),
        args=[scheduler],
        coalesce=True,
        misfire_grace_time=None,
    )
    try:
        scheduler.start()
    except (KeyboardInterrupt, SystemExit):
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
