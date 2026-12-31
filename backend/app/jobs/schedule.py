"""When each background job runs. The worker follows it; the API uses it to see what is late.

A new job needs a line here and its function in app/jobs/worker.py.
"""

from apscheduler.triggers.base import BaseTrigger
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

TIMEZONE = "Asia/Karachi"
SCHEDULE: dict[str, BaseTrigger] = {
    "purge_guest_chats": IntervalTrigger(hours=1, timezone=TIMEZONE),
    "purge_orphan_pictures": CronTrigger(hour=3, timezone=TIMEZONE),
    "ingest_mandi": CronTrigger(hour="0,6,12,18", timezone=TIMEZONE),
    # Each day's images are published in the afternoon, Pakistan time.
    "ingest_satellite": CronTrigger(hour="15,21", timezone=TIMEZONE),
    "ingest_new_fields": IntervalTrigger(minutes=5, timezone=TIMEZONE),
    "ingest_radar": CronTrigger(hour=22, timezone=TIMEZONE),
    "ingest_new_radar": IntervalTrigger(minutes=5, timezone=TIMEZONE),
    "watch_districts": CronTrigger(hour="12,16,20", timezone=TIMEZONE),
    # A small part each time, until every square has its earlier years.
    "load_past_years": IntervalTrigger(hours=1, timezone=TIMEZONE),
    "run_risk": CronTrigger(hour=5, timezone=TIMEZONE),
    "run_outlook": CronTrigger(hour=5, minute=30, timezone=TIMEZONE),
    "load_weather_history": IntervalTrigger(minutes=15, timezone=TIMEZONE),
    # After run_risk, which refreshes the weather of every field.
    "run_cotton_heat": CronTrigger(hour=6, timezone=TIMEZONE),
    "run_new_risk": IntervalTrigger(minutes=5, timezone=TIMEZONE),
    "make_surveys": IntervalTrigger(minutes=5, timezone=TIMEZONE),
    "deliver_alerts": IntervalTrigger(minutes=15, timezone=TIMEZONE),
    "ingest_official_reports": CronTrigger(day_of_week="mon-wed", hour=10, timezone=TIMEZONE),
    # After the days on which official reports arrive. An expert may approve them later: every
    # run compares the weeks of the last year again.
    "compare_forecasts": CronTrigger(day_of_week="thu", hour=11, timezone=TIMEZONE),
    "refresh_weather": IntervalTrigger(hours=3, timezone=TIMEZONE),
}
