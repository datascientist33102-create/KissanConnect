"""Background worker. Run it in its own terminal: python -m app.jobs.worker

To run one job now: python -m app.jobs.worker purge_guest_chats
"""

import sys

from apscheduler.schedulers.blocking import BlockingScheduler
from apscheduler.triggers.base import BaseTrigger
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from app.jobs.deliver import deliver_alerts
from app.jobs.maintenance import purge_guest_chats, purge_orphan_pictures, refresh_weather
from app.jobs.reports import ingest_official_reports
from app.jobs.risk import run_new_risk, run_risk
from app.jobs.runner import Job, close_interrupted_runs, run_job
from app.jobs.satellite import ingest_new_fields, ingest_satellite
from app.logging_config import configure_logging
from app.services.market import ingest_mandi

TIMEZONE = "Asia/Karachi"
JOBS: dict[str, tuple[Job, BaseTrigger]] = {
    "purge_guest_chats": (purge_guest_chats, IntervalTrigger(hours=1, timezone=TIMEZONE)),
    "purge_orphan_pictures": (purge_orphan_pictures, CronTrigger(hour=3, timezone=TIMEZONE)),
    "ingest_mandi": (ingest_mandi, CronTrigger(hour=18, timezone=TIMEZONE)),
    # Each day's images are published in the afternoon, Pakistan time.
    "ingest_satellite": (ingest_satellite, CronTrigger(hour="15,21", timezone=TIMEZONE)),
    "ingest_new_fields": (ingest_new_fields, IntervalTrigger(minutes=5, timezone=TIMEZONE)),
    "run_risk": (run_risk, CronTrigger(hour=5, timezone=TIMEZONE)),
    "run_new_risk": (run_new_risk, IntervalTrigger(minutes=5, timezone=TIMEZONE)),
    "deliver_alerts": (deliver_alerts, IntervalTrigger(minutes=15, timezone=TIMEZONE)),
    "ingest_official_reports": (
        ingest_official_reports,
        CronTrigger(day_of_week="mon-wed", hour=10, timezone=TIMEZONE),
    ),
    "refresh_weather": (refresh_weather, IntervalTrigger(hours=3, timezone=TIMEZONE)),
}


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
        # One run at a time; runs missed while the PC slept collapse into one.
        scheduler.add_job(
            run_job, trigger, args=[name, job], id=name, max_instances=1, coalesce=True
        )
    try:
        scheduler.start()
    except (KeyboardInterrupt, SystemExit):
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
