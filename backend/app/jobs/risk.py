"""The daily run: weather, risk scores and alerts for every field, and the public risk map."""

import logging
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from geoalchemy2.shape import to_shape
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, defer, selectinload

from app.db.models import (
    Alert,
    District,
    DistrictRisk,
    Field,
    FieldSeason,
    RiskScore,
    WeatherCell,
    WeatherDaily,
)
from app.pest.alerts import (
    DRY_DAYS,
    Candidate,
    Forecast,
    Previous,
    hazard_alerts,
    health_alerts,
    outbreak_alerts,
    risk_alerts,
    settle,
    stage_alerts,
)
from app.pest.engine import Risk, assess_risk
from app.pest.features import cell_weather, regional_pressure, verified_nearby
from app.pest.rules import Rules, load_rules
from app.satellite.health import Health
from app.services.districts import crop_calendars, last_sowing
from app.services.field_health import field_health
from app.services.fields import days_since_sowing
from app.services.push import alerts_paused
from app.services.weather import (
    FRESH_FOR,
    PAKISTAN,
    WeatherUnavailable,
    cell_for,
    refresh_cell,
    refresh_cells,
)

logger = logging.getLogger("app.risk")
SATELLITE_STRESS = {"good": 0.0, "watch": 0.5, "stress": 1.0}


def today_in_pakistan() -> date:
    return datetime.now(PAKISTAN).date()


def run_risk(session: Session) -> dict[str, Any]:
    """The daily run over everything."""
    counts = _assess_fields(session, session.scalars(select(Field.id).order_by(Field.id)).all())
    counts["districts"] = assess_districts(session, load_rules(), today_in_pakistan())
    session.commit()
    return counts


def run_new_risk(session: Session) -> dict[str, Any]:
    """Runs often, so that a new field has its first estimate within minutes."""
    crops = {pest.crop for pest in load_rules().pests}
    query = (
        select(Field.id)
        .join(FieldSeason)
        .outerjoin(RiskScore)
        .where(
            RiskScore.id.is_(None),
            FieldSeason.ended_on.is_(None),
            FieldSeason.crop.in_(crops),
            FieldSeason.sowing_date <= today_in_pakistan(),
        )
    )
    return _assess_fields(session, session.scalars(query).all())


def _assess_fields(session: Session, ids: Sequence[UUID]) -> dict[str, Any]:
    rules, today = load_rules(), today_in_pakistan()
    counts = {"fields": 0, "failed_fields": 0, "alerts": 0, "stale_weather": 0}
    for field_id in ids:
        try:
            field = session.scalar(
                select(Field).where(Field.id == field_id).options(selectinload(Field.seasons))
            )
            if field is None:  # deleted while this job was running
                continue
            stale, alerts = assess_field(session, field, rules, today)
            session.commit()
            counts["fields"] += 1
            counts["alerts"] += alerts
            counts["stale_weather"] += stale
        except Exception:
            # One bad field must not leave every other farmer without a warning.
            session.rollback()
            logger.exception("field not assessed", extra={"field_id": str(field_id)})
            counts["failed_fields"] += 1
    if counts["failed_fields"] and not counts["fields"]:
        raise RuntimeError("No field could be assessed")
    return counts


def fresh_cell(session: Session, latitude: float, longitude: float) -> tuple[WeatherCell, bool]:
    """The weather square of a place, refreshed if needed. True means it is still out of date."""
    cell = cell_for(session, latitude, longitude)
    if cell.fetched_at and datetime.now(UTC) - cell.fetched_at < FRESH_FOR:
        return cell, False
    try:
        refresh_cell(session, cell)
        session.commit()
        return cell, False
    except WeatherUnavailable as exc:
        logger.warning("weather not refreshed", extra={"reason": str(exc)})
        return cell, True


def district_cells(session: Session) -> dict[str, int]:
    """The weather square of every district. Old ones are fetched together, not one by one."""
    districts = session.scalars(select(District).options(defer(District.boundary))).all()
    cells = {d.id: cell_for(session, d.latitude, d.longitude) for d in districts}
    now = datetime.now(UTC)
    old = {
        cell.id: cell
        for cell in cells.values()
        if cell.fetched_at is None or now - cell.fetched_at >= FRESH_FOR
    }
    ids = {district: cell.id for district, cell in cells.items()}
    session.commit()
    if old:
        try:
            refresh_cells(session, list(old.values()))
        except WeatherUnavailable as exc:
            logger.warning("weather not refreshed", extra={"reason": str(exc)})
    return ids


def district_place(district_id: str):
    """The outline of a district, or its main town, as a column expression."""
    point = func.ST_SetSRID(func.ST_Point(District.longitude, District.latitude), 4326)
    return (
        select(func.coalesce(District.boundary, point))
        .where(District.id == district_id)
        .scalar_subquery()
    )


def assess_field(session: Session, field: Field, rules: Rules, today: date) -> tuple[bool, int]:
    centre = to_shape(field.boundary).centroid
    cell, stale = fresh_cell(session, centre.y, centre.x)
    season = field.season
    age = days_since_sowing(season.sowing_date, today)
    health, _ = field_health(session, field, today)
    weather = cell_weather(session, cell.id, today)
    place = select(Field.boundary).where(Field.id == field.id).scalar_subquery()

    risks: list[Risk] = []
    for pest in rules.for_crop(season.crop):
        pressure = regional_pressure(session, pest, place, today)
        stress = SATELLITE_STRESS.get(health.badge)
        risk = assess_risk(pest, rules, age, weather, pressure.value, stress, pressure.reports)
        if risk is None:
            continue
        risk.components["districts"] = pressure.districts
        risk.components["lastClearDate"] = (
            health.last_clear.isoformat() if health.last_clear else None
        )
        risks.append(risk)
        _save(session, RiskScore, {"field_id": field.id}, risk, rules, today)

    coming = [
        Forecast(d.day, d.temp_min_c, d.temp_max_c, d.rain_mm, d.wind_max_kmh, d.weather_code)
        for d in session.scalars(
            select(WeatherDaily)
            .where(WeatherDaily.cell_id == cell.id, WeatherDaily.day >= today)
            .order_by(WeatherDaily.day)
        )
    ]
    outbreaks = verified_nearby(session, season.crop, place, today)
    candidates = [
        *risk_alerts(rules, risks, weather),
        *_health_candidates(health, coming, season, age),
        *hazard_alerts(rules, coming, season.crop, age),
        *stage_alerts(rules, season.crop, age),
        *outbreak_alerts(outbreaks),
    ]
    return stale, _send(session, field, season, candidates, rules, outbreaks)


def _health_candidates(
    health: Health, coming: list[Forecast], season: FieldSeason, age: int | None
) -> list[Candidate]:
    rain = [day.rain_mm for day in coming[:DRY_DAYS] if day.rain_mm is not None]
    rain_ahead = sum(rain) if len(rain) == DRY_DAYS else None
    checked = season.images_checked_until is not None
    return health_alerts(health, rain_ahead, season.crop, age, checked)


def _save(
    session: Session, model: type, owner: dict, risk: Risk, rules: Rules, today: date
) -> None:
    values = {
        "score": risk.score,
        "level": risk.level,
        "confidence": risk.confidence,
        "components": risk.components,
        "rule_version": rules.version,
    }
    session.execute(
        insert(model)
        .values(**owner, pest=risk.pest_id, day=today, **values)
        .on_conflict_do_update(index_elements=[*owner, "pest", "day"], set_=values)
    )


def _send(
    session: Session,
    field: Field,
    season: FieldSeason,
    candidates: list[Candidate],
    rules: Rules,
    outbreaks: dict[str, int],
) -> int:
    if alerts_paused(session)[0]:  # an administrator doubts the data; scores are still kept
        return 0
    now = datetime.now(UTC)
    sent = 0
    for candidate in candidates:
        last = session.scalar(
            select(Alert)
            .where(
                Alert.field_id == field.id,
                Alert.season_id == season.id,
                Alert.category == candidate.category,
                Alert.subject == candidate.subject,
            )
            .order_by(Alert.created_at.desc())
            .limit(1)
        )
        previous = Previous(last.level, last.score, last.created_at) if last else None
        chosen = settle(candidate, previous, now, outbreak=candidate.subject in outbreaks)
        if chosen is None:
            continue
        session.add(
            Alert(
                user_id=field.user_id,
                field_id=field.id,
                season_id=season.id,
                category=chosen.category,
                subject=chosen.subject,
                level=chosen.level,
                score=chosen.score,
                confidence=chosen.confidence,
                evidence=chosen.evidence,
                rule_version=rules.version,
            )
        )
        sent += 1
    return sent


def assess_districts(session: Session, rules: Rules, today: date) -> int:
    """Returns how many districts have a score. One without a crop calendar gets none."""
    scored = 0
    for district_id, cell_id in sorted(district_cells(session).items()):
        weather = cell_weather(session, cell_id, today)
        place = district_place(district_id)
        saved = False
        for pest in rules.pests:
            calendars = crop_calendars(session, district_id, pest.crop)
            if not calendars:
                continue
            age = (today - last_sowing(calendars[0], today)).days
            pressure = regional_pressure(session, pest, place, today)
            risk = assess_risk(pest, rules, age, weather, pressure.value, None, pressure.reports)
            if risk is not None:
                _save(session, DistrictRisk, {"district_id": district_id}, risk, rules, today)
                saved = True
        scored += saved
    # A little over a year is enough to compare with the season before.
    session.execute(delete(DistrictRisk).where(DistrictRisk.day < today - timedelta(days=400)))
    return scored
