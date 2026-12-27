"""The daily outlook: one risk value for each coming day.

It uses the same engine and rule values as the alerts and runs beside them; alerts do not read it.
A day's value uses that day's weather and the week before it, never a later day.
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.orm import Session

from app.db.models import CropCalendar, District, Field, RiskOutlook
from app.pest.engine import DayWeather, Risk, assess_risk, day_suitability, level_of
from app.pest.features import DAYS_AHEAD, DAYS_BACK, Pressure
from app.pest.rules import Pest, Rules, load_rules, pest_json
from app.services import weather
from app.services.districts import crop_calendars, last_sowing

OLD_AFTER = timedelta(hours=30)  # one daily run was missed


@dataclass(frozen=True)
class Value:
    valid_on: date
    risk: Risk | None
    missing: str | None = None


def week_ahead(
    pest: Pest,
    rules: Rules,
    sowing: date,
    days: Sequence[DayWeather],
    made_on: date,
    pressure: Pressure,
    satellite: float | None,
) -> list[Value]:
    """Findings and the satellite signal are what is known on `made_on`; they stay the same."""
    values = []
    for ahead in range(DAYS_AHEAD):
        day = made_on + timedelta(days=ahead)
        age = (day - sowing).days
        if age < 0:
            values.append(Value(day, None, "not_sown"))
            continue
        window = [item for item in days if 0 <= (day - item.day).days <= DAYS_BACK]
        risk = None
        if any(item.day == day and day_suitability(pest, item) is not None for item in window):
            risk = assess_risk(
                pest, rules, age, window, pressure.value, satellite, pressure.reports
            )
        if risk is None:
            values.append(Value(day, None, "no_weather"))
        else:
            values.append(Value(day, _hold(risk, rules, pressure)))
    return values


def _hold(risk: Risk, rules: Rules, pressure: Pressure) -> Risk:
    """Without a finding in the area nothing passes "watch", not even with a weak field."""
    if pressure.value > 0 or risk.score < rules.levels.warning:
        return risk
    score = math.ceil(rules.levels.warning) - 1
    return replace(
        risk,
        score=score,
        level=level_of(score, rules),
        components={**risk.components, "heldAtWatch": True},
    )


def districts_with_calendar(db: Session, crop: str) -> set[str]:
    return set(
        db.scalars(
            select(District.id)
            .join(CropCalendar, CropCalendar.province == District.province)
            .where(
                CropCalendar.crop == crop,
                or_(
                    func.jsonb_array_length(CropCalendar.districts) == 0,
                    CropCalendar.districts.contains(func.jsonb_build_array(District.id)),
                ),
            )
        )
    )


def _newest(db: Session, owner: ColumnElement[bool], today: date) -> list[RiskOutlook]:
    """The coming days of the newest outlook."""
    newest = select(func.max(RiskOutlook.made_on)).where(owner).scalar_subquery()
    return list(
        db.scalars(
            select(RiskOutlook)
            .where(owner, RiskOutlook.made_on == newest, RiskOutlook.valid_on >= today)
            .order_by(RiskOutlook.valid_on)
        )
    )


def about(rules: Rules, updated: datetime | None, old_after: timedelta = OLD_AFTER) -> dict:
    """Status, source and age: part of every public answer."""
    return {
        "preview": rules.status == "preview",
        "source": {"name": weather.provider.attribution, "url": weather.provider.url},
        "updatedAt": updated.isoformat() if updated else None,
        "old": updated is not None and datetime.now(UTC) - updated >= old_after,
    }


def _outlook_json(rules: Rules, crop: str, rows: Sequence[RiskOutlook]) -> dict[str, Any]:
    pests = [
        {
            "pest": pest_json(pest),
            "days": [
                {
                    "date": row.valid_on.isoformat(),
                    "score": row.score,
                    "level": row.level,
                    "missing": row.missing,
                    "cropAge": max(0, (row.valid_on - row.sowing_date).days),
                    "components": row.components or None,
                }
                for row in rows
                if row.pest == pest.id
            ],
        }
        for pest in rules.for_crop(crop)
    ]
    return {
        "crop": crop,
        **about(rules, min((row.made_at for row in rows), default=None)),
        "madeOn": rows[0].made_on.isoformat() if rows else None,
        "ruleVersion": rules.version,
        "levels": rules.levels.model_dump(),
        "pests": [item for item in pests if item["days"]],
    }


def district_outlook(db: Session, district_id: str, crop: str, today: date) -> dict[str, Any]:
    rules = load_rules()
    calendars = crop_calendars(db, district_id, crop)
    rows: list[RiskOutlook] = []
    reason = None
    if not rules.for_crop(crop):
        reason = "crop_not_covered"
    elif not calendars:
        reason = "no_calendar"
    else:
        rows = _newest(db, RiskOutlook.district_id == district_id, today)
        reason = None if rows else "not_ready"
    sowing = None
    if calendars:
        first = calendars[0]
        used = rows[0].sowing_date if rows else last_sowing(first, today)
        sowing = {
            "date": used.isoformat(),
            "source": {"name": first.source_name, "url": first.source_url},
            "status": first.status,
        }
    return {"reason": reason, "sowing": sowing, **_outlook_json(rules, crop, rows)}


def field_outlook(db: Session, field: Field, today: date) -> dict[str, Any]:
    rules, season = load_rules(), field.season
    rows: list[RiskOutlook] = []
    reason = None
    if not rules.for_crop(season.crop):
        reason = "crop_not_covered"
    elif season.sowing_date is None:
        reason = "no_sowing_date"
    else:
        # After a corrected date the old values are wrong. The worker makes new ones in minutes.
        rows = [
            row
            for row in _newest(db, RiskOutlook.field_id == field.id, today)
            if row.sowing_date == season.sowing_date
        ]
        reason = None if rows else "not_ready"
    sowing = season.sowing_date.isoformat() if season.sowing_date else None
    return {"reason": reason, "sowingDate": sowing, **_outlook_json(rules, season.crop, rows)}
