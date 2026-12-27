"""Once a week: compare the stored forecasts with what was found."""

from datetime import timedelta
from typing import Any

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.db.models import ForecastComparison
from app.jobs.outlook import KEEP_DISTRICT_DAYS
from app.jobs.risk import today_in_pakistan
from app.pest.accuracy import compare, week_of
from app.pest.rules import load_rules

# Ten days less than the outlooks are kept, so that no week has lost its forecast.
COMPARE_DAYS = KEEP_DISTRICT_DAYS - 10


def compare_forecasts(session: Session) -> dict[str, Any]:
    """Makes the weeks of the last year anew: reports are approved and accounts deleted later."""
    today = today_in_pakistan()
    first = week_of(today - timedelta(days=COMPARE_DAYS))[0]
    counts = {"weeks": 0, "with_forecast": 0, "warnings_answered": 0}
    for pest in load_rules().pests:
        rows = compare(session, pest, first, today)
        session.execute(
            delete(ForecastComparison).where(
                ForecastComparison.pest == pest.id, ForecastComparison.week_start >= first
            )
        )
        session.add_all(rows)
        counts["weeks"] += len(rows)
        counts["with_forecast"] += sum(row.score is not None for row in rows)
        counts["warnings_answered"] += sum(row.answered for row in rows)
    return counts
