"""Mean greenness of one crop per district and week. No field can be recognised in it."""

from datetime import date, timedelta
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db.models import Field, FieldObservation, FieldSeason
from app.satellite import CREDIT

# Both are needed in each week. Otherwise the week says only that there are too few.
MIN_FIELDS = 10
MIN_OWNERS = 10
WEEKS_SHOWN = 26


def district_growth(db: Session, district_id: str, crop: str, today: date) -> dict[str, Any]:
    """The last half year in weeks from Monday. The present week is left out until it is over."""
    monday = today - timedelta(days=today.weekday())
    weeks = [monday - timedelta(weeks=i) for i in range(WEEKS_SHOWN, 0, -1)]
    week = func.date(func.date_trunc("week", FieldObservation.day)).label("week")
    # Each field counts once a week, however many clear pictures it has.
    fields = (
        select(week, Field.id, Field.user_id, func.avg(FieldObservation.ndvi).label("ndvi"))
        .join(Field, Field.id == FieldObservation.field_id)
        .where(
            Field.district_id == district_id,
            FieldObservation.ndvi.is_not(None),
            FieldObservation.day >= weeks[0],
            FieldObservation.day < monday,
            select(FieldSeason.id)
            .where(
                FieldSeason.field_id == Field.id,
                FieldSeason.crop == crop,
                FieldSeason.sowing_date <= FieldObservation.day,
                or_(FieldSeason.ended_on.is_(None), FieldSeason.ended_on >= FieldObservation.day),
            )
            .exists(),
        )
        .group_by(week, Field.id)
        .subquery()
    )
    rows = db.execute(
        select(fields.c.week, func.avg(fields.c.ndvi))
        .group_by(fields.c.week)
        .having(func.count() >= MIN_FIELDS, func.count(fields.c.user_id.distinct()) >= MIN_OWNERS)
    )
    known = {start: round(value, 2) for start, value in rows}
    return {
        "crop": crop,
        "reason": None if known else "not_enough_fields",
        "minFields": MIN_FIELDS,
        "weeks": [
            {
                "from": start.isoformat(),
                "to": (start + timedelta(days=6)).isoformat(),
                "greenness": known.get(start),
            }
            for start in weeks
        ]
        if known
        else [],
        "source": {"name": CREDIT, "url": "https://dataspace.copernicus.eu/"},
    }
