"""Store the outlook for the coming week, every morning and for each new field."""

import logging
from collections.abc import Sequence
from datetime import date, timedelta
from typing import Any
from uuid import UUID

from geoalchemy2.shape import to_shape
from sqlalchemy import Select, delete, exists, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, selectinload

from app.db.models import Field, FieldSeason, RiskOutlook
from app.jobs.risk import (
    SATELLITE_STRESS,
    district_cells,
    district_place,
    fresh_cell,
    run_new_risk,
    today_in_pakistan,
)
from app.pest.features import cell_weather, regional_pressure
from app.pest.outlook import Value, week_ahead
from app.pest.rules import Pest, Rules, load_rules
from app.services.districts import crop_calendars, last_sowing
from app.services.field_health import field_health

logger = logging.getLogger("app.outlook")
# District rows wait for the comparison with official reports, also of the season before.
KEEP_DISTRICT_DAYS = 400
# Field rows are personal and many. One wheat season is enough to compare them with the answers.
KEEP_FIELD_DAYS = 180


def run_outlook(session: Session) -> dict[str, Any]:
    """The daily run over all districts and fields."""
    rules, today = load_rules(), today_in_pakistan()
    counts = {"districts": 0, "failed_districts": 0}
    for district_id, cell_id in sorted(district_cells(session).items()):
        try:
            counts["districts"] += outlook_district(session, district_id, cell_id, rules, today)
            session.commit()
        except Exception:
            session.rollback()
            logger.exception("district outlook failed", extra={"district": district_id})
            counts["failed_districts"] += 1
    counts |= _outlook_fields(session, session.scalars(_fields(rules)).all(), rules, today)
    for owner, days in (
        (RiskOutlook.district_id, KEEP_DISTRICT_DAYS),
        (RiskOutlook.field_id, KEEP_FIELD_DAYS),
    ):
        too_old = RiskOutlook.made_on < today - timedelta(days=days)
        session.execute(delete(RiskOutlook).where(owner.is_not(None), too_old))
    session.commit()
    for name in ("districts", "fields"):
        if counts[f"failed_{name}"] and not counts[name]:
            raise RuntimeError(f"No outlook could be made for any of the {name}")
    return counts


def run_new_fields(session: Session) -> dict[str, Any]:
    """First outlook and first risk score of a new field, within minutes."""
    rules = load_rules()
    waiting = session.scalars(_waiting_fields(rules)).all()
    outlooks = _outlook_fields(session, waiting, rules, today_in_pakistan())
    return {
        **run_new_risk(session),
        "outlooks": outlooks["fields"],
        "failed_outlooks": outlooks["failed_fields"],
    }


def _fields(rules: Rules) -> Select[tuple[UUID]]:
    return (
        select(Field.id)
        .join(FieldSeason)
        .where(
            FieldSeason.ended_on.is_(None),
            FieldSeason.crop.in_({pest.crop for pest in rules.pests}),
            FieldSeason.sowing_date.is_not(None),
        )
        .order_by(Field.id)
    )


def _waiting_fields(rules: Rules) -> Select[tuple[UUID]]:
    """Fields that are new, were changed after their last outlook, or had no weather."""
    current = exists().where(
        RiskOutlook.field_id == Field.id,
        RiskOutlook.sowing_date == FieldSeason.sowing_date,
        RiskOutlook.made_at >= Field.updated_at,
        or_(RiskOutlook.missing.is_(None), RiskOutlook.missing != "no_weather"),
    )
    return _fields(rules).where(~current)


def _outlook_fields(
    session: Session, ids: Sequence[UUID], rules: Rules, today: date
) -> dict[str, int]:
    counts = {"fields": 0, "failed_fields": 0}
    for field_id in ids:
        try:
            field = session.scalar(
                select(Field)
                .where(Field.id == field_id)
                .options(selectinload(Field.seasons))
                .execution_options(populate_existing=True)
            )
            if field is None or field.season.sowing_date is None:  # changed meanwhile
                continue
            outlook_field(session, field, field.season.sowing_date, rules, today)
            session.commit()
            counts["fields"] += 1
        except Exception:
            session.rollback()
            logger.exception("field outlook failed", extra={"field_id": str(field_id)})
            counts["failed_fields"] += 1
    return counts


def outlook_field(session: Session, field: Field, sowing: date, rules: Rules, today: date) -> None:
    centre = to_shape(field.boundary).centroid
    cell, _ = fresh_cell(session, centre.y, centre.x)
    days = cell_weather(session, cell.id, today)
    health, _ = field_health(session, field, today)
    stress = SATELLITE_STRESS.get(health.badge)
    place = select(Field.boundary).where(Field.id == field.id).scalar_subquery()
    for pest in rules.for_crop(field.season.crop):
        pressure = regional_pressure(session, pest, place, today)
        values = week_ahead(pest, rules, sowing, days, today, pressure, stress)
        _save(session, {"field_id": field.id}, pest, sowing, values, rules, today)


def outlook_district(
    session: Session, district_id: str, cell_id: int, rules: Rules, today: date
) -> bool:
    """False for a district without a crop calendar: nothing is known, so nothing is stored."""
    days = cell_weather(session, cell_id, today)
    place = district_place(district_id)
    saved = False
    for pest in rules.pests:
        calendars = crop_calendars(session, district_id, pest.crop)
        if not calendars:
            continue
        sowing = last_sowing(calendars[0], today)
        pressure = regional_pressure(session, pest, place, today)
        values = week_ahead(pest, rules, sowing, days, today, pressure, None)
        _save(session, {"district_id": district_id}, pest, sowing, values, rules, today)
        saved = True
    return saved


def _save(
    session: Session,
    owner: dict[str, Any],
    pest: Pest,
    sowing: date,
    values: Sequence[Value],
    rules: Rules,
    today: date,
) -> None:
    """Replaces today's outlook if the job runs twice. That of an earlier day is never touched."""
    rows = [
        {
            **owner,
            "pest": pest.id,
            "made_on": today,
            "valid_on": value.valid_on,
            "sowing_date": sowing,
            "score": value.risk.score if value.risk else None,
            "level": value.risk.level if value.risk else None,
            "missing": value.missing,
            "confidence": value.risk.confidence if value.risk else None,
            "components": value.risk.components if value.risk else {},
            "rule_version": rules.version,
        }
        for value in values
    ]
    keys = [*owner, "pest", "made_on", "valid_on"]
    statement = insert(RiskOutlook).values(rows)
    changed: dict[str, Any] = {
        name: statement.excluded[name] for name in rows[0] if name not in keys
    }
    changed["made_at"] = func.now()
    session.execute(statement.on_conflict_do_update(index_elements=keys, set_=changed))
