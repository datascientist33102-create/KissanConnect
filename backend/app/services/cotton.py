"""Pink bollworm for a district or a field: heat, trap counts and the few alerts they may raise."""

import logging
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any

from geoalchemy2.shape import to_shape
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import Alert, District, Field, FieldSeason, TrapCount, WeatherCell
from app.pest.alerts import ORDER, Candidate
from app.pest.cotton import (
    PEST_ID,
    Cotton,
    Curve,
    Start,
    heat_curve,
    load_cotton,
    over_limits,
    season_end,
)
from app.pest.outlook import OLD_AFTER, about
from app.pest.rules import load_rules
from app.services.districts import crop_calendars, last_sowing
from app.services.push import alerts_paused
from app.services.rules_review import confirmed_cotton_values, cotton_confirmed
from app.services.weather import FORECAST_DAYS
from app.services.weather_history import cell_temperatures

logger = logging.getLogger("app.cotton")
# Not a pest value: nobody needs an alert about what they counted longer ago.
COUNT_IS_NEWS = timedelta(days=7)
HIGH_RISK = "alert"  # the website says "High risk" for this level


def words(item: Any, key: str) -> dict[str, str]:
    return {"en": getattr(item, f"{key}_en"), "ur": getattr(item, f"{key}_ur")}


def cell_at(db: Session, latitude: float, longitude: float) -> WeatherCell | None:
    """The weather square, counted as in services.weather.cell_for, but never created here."""
    position = {"lat10": round(latitude * 10), "lon10": round(longitude * 10)}
    return db.scalar(select(WeatherCell).filter_by(**position))


def field_cell(db: Session, field: Field) -> WeatherCell | None:
    centre = to_shape(field.boundary).centroid
    return cell_at(db, centre.y, centre.x)


def _curve(
    db: Session, cell: WeatherCell | None, sowing: date, today: date, start: Start | None = None
) -> Curve | None:
    """None while the first weather of this square is not loaded yet."""
    if cell is None or cell.history_until is None or cell.fetched_at is None:
        return None
    return heat_curve(sowing, today, *cell_temperatures(db, cell, today), load_cotton(), start)


# --- Answers ---------------------------------------------------------------------------


def values_json(confirmed: set[str]) -> list[dict[str, Any]]:
    """Every value with what the guide says, what is used, why, and what is still open."""
    return [
        {
            "id": value.id,
            "label": words(value, "label"),
            "guide": words(value, "value"),
            "used": words(value, "used"),
            "why": words(value, "why"),
            "toSettle": words(value, "settle"),
            "confirmed": value.id in confirmed,
        }
        for value in load_cotton().file.values
    ]


def _heat_json(curve: Curve | None, sowing: date | None, today: date) -> dict[str, Any]:
    if curve is None or sowing is None:
        return {"now": None, "generations": [], "days": [], "weather": None}
    values = load_cotton()
    known = [item for item in curve.days if item.day < today]
    now = None
    if known:
        number = curve.number_on(known[-1].day)
        coming = curve.generations[number] if number < len(curve.generations) else None
        now = {
            "date": known[-1].day.isoformat(),
            "total": round(known[-1].total, 1),
            "generation": number,
            "next": {"number": coming.number, "date": coming.day.isoformat()}
            if coming and coming.day
            else None,
            "seasonOver": today > season_end(sowing, values),
        }

    def state(day: date | None) -> str:
        if day is None:
            return "unknown" if curve.stopped_on else "not_reached"
        return "reached" if day < today else "expected"

    parts = [item.part for item in curve.days]
    return {
        "now": now,
        "generations": [
            {
                "number": item.number,
                "heatLimit": item.limit,
                "state": state(item.day),
                "date": item.day.isoformat() if item.day else None,
                "part": item.part,
                "cropAge": (item.day - sowing).days if item.day and item.day >= sowing else None,
            }
            for item in curve.generations
        ],
        "days": [
            {
                "date": item.day.isoformat(),
                "heat": round(item.heat, 1),
                "total": round(item.total, 1),
                "part": item.part,
            }
            for item in curve.days
        ],
        "weather": {
            **{f"{part}Days": parts.count(part) for part in ("past", "forecast", "average")},
            "averageYears": list(curve.average_years),
            "filledDays": [day.isoformat() for day in curve.filled],
            "stoppedOn": curve.stopped_on.isoformat() if curve.stopped_on else None,
        },
    }


def _about(
    db: Session, cell: WeatherCell | None, start: Start | None, old_after: timedelta
) -> dict[str, Any]:
    values, confirmed = load_cotton(), confirmed_cotton_values(db)
    ready = len(confirmed) == len(values.file.values)
    return {
        **about(load_rules(), cell.fetched_at if cell else None, old_after),
        "preview": not ready,
        "status": "confirmed" if ready else "unconfirmed",
        "ruleVersion": values.version,
        "countedFrom": start or values.start,
        "values": values_json(confirmed),
    }


def district_heat(
    db: Session,
    district: District,
    sowing: date | None,
    start: Start | None,
    today: date,
    old_after: timedelta,
) -> dict[str, Any]:
    calendars = crop_calendars(db, district.id, "cotton")
    cell = cell_at(db, district.latitude, district.longitude)
    curve, reason, calendar = None, None, None
    if not calendars:
        reason = "no_calendar"
    else:
        usual = last_sowing(calendars[0], today)
        sowing = sowing or usual
        calendar = {
            "date": usual.isoformat(),
            "source": {"name": calendars[0].source_name, "url": calendars[0].source_url},
            "status": calendars[0].status,
        }
        curve = _curve(db, cell, sowing, today, start)
        reason = None if curve else "not_ready"
    return {
        "reason": reason,
        "sowingDate": sowing.isoformat() if sowing else None,
        "usualSowing": calendar,
        **_about(db, cell, start, old_after),
        **_heat_json(curve, sowing, today),
    }


def field_heat(db: Session, field: Field, start: Start | None, today: date) -> dict[str, Any]:
    season = field.season
    sowing, cell, curve, reason = season.sowing_date, None, None, None
    if season.crop != "cotton":
        reason = "crop_not_covered"
    elif sowing is None:
        reason = "no_sowing_date"
    elif sowing < date(today.year - 1, 1, 1):
        reason = "season_over"  # sown before last year: a season that was never closed
    else:
        cell = field_cell(db, field)
        curve = _curve(db, cell, sowing, today, start)
        reason = None if curve else "not_ready"
    return {
        "reason": reason,
        "sowingDate": sowing.isoformat() if sowing else None,
        **_about(db, cell, start, OLD_AFTER),
        **_heat_json(curve, sowing, today),
        "risk": risk_json(db, field, today),
    }


# --- Counts ----------------------------------------------------------------------------


def season_counts(db: Session, season: FieldSeason) -> list[TrapCount]:
    """Newest first."""
    return list(
        db.scalars(
            select(TrapCount)
            .where(TrapCount.season_id == season.id)
            .order_by(TrapCount.counted_on.desc(), TrapCount.id.desc())
        )
    )


def _over(count: TrapCount) -> list[str]:
    return over_limits(load_cotton(), count.traps, count.moths, count.checked, count.damaged)


def count_json(count: TrapCount) -> dict[str, Any]:
    per_trap = damage = None
    if count.traps and count.moths is not None:
        per_trap = round(count.moths / count.traps, 1)
    if count.checked and count.damaged is not None:
        damage = round(100 * count.damaged / count.checked, 1)
    return {
        "id": count.id,
        "date": count.counted_on.isoformat(),
        "traps": count.traps,
        "moths": count.moths,
        "nights": count.nights,
        "part": count.part,
        "checked": count.checked,
        "damaged": count.damaged,
        "mothsPerTrap": per_trap,
        "damagePercent": damage,
        "limitsReached": _over(count),
        "createdAt": count.created_at.isoformat(),
    }


def limits_json(db: Session) -> dict[str, Any]:
    values = load_cotton()
    return {
        "mothsPerTrap": values.moths_per_trap,
        "damagePercent": values.damage_percent,
        "confirmed": {"warning_limits", "count_basis"} <= confirmed_cotton_values(db),
        "ruleVersion": values.version,
    }


def _own_curve(db: Session, field: Field, today: date) -> Curve | None:
    """The curve that decides, always with the start of counting from the values file."""
    sowing = field.season.sowing_date
    if field.season.crop != "cotton" or sowing is None or sowing > today:
        return None
    return _curve(db, field_cell(db, field), sowing, today)


def _counts_in_force(
    counts: Sequence[TrapCount], curve: Curve | None, today: date
) -> list[TrapCount]:
    """The newest moth count and the newest damage count of the present generation.

    A new generation needs a new count. While the generation is not known, a week counts.
    """
    since = today - COUNT_IS_NEWS
    if curve and curve.days:
        number = curve.number_on(today)
        since = (curve.generations[number - 1].day if number else None) or date.min
    current = [count for count in counts if count.counted_on >= since]
    newest = (
        next((count for count in current if count.traps), None),
        next((count for count in current if count.checked), None),
    )
    return sorted(
        {count.id: count for count in newest if count}.values(),
        key=lambda count: (count.counted_on, count.id),
        reverse=True,
    )


def risk_json(db: Session, field: Field, today: date) -> dict[str, Any]:
    """Only a count from the field gives a level. Heat never does, and few moths prove nothing."""
    if field.season.crop != "cotton":
        return {"level": None, "basedOn": []}
    counts = season_counts(db, field.season)
    current = _counts_in_force(counts, _own_curve(db, field, today), today)
    return {
        "level": HIGH_RISK if any(_over(count) for count in current) else None,
        "basedOn": [count_json(count) for count in current],
    }


# --- Alerts ----------------------------------------------------------------------------


def _heat_candidate(
    cell: WeatherCell, curve: Curve, sowing: date, today: date, values: Cotton
) -> tuple[int, Candidate] | None:
    """The newest generation that is reached or forecast. Averages of past years never warn."""
    fresh = cell.fetched_at is not None and datetime.now(UTC) - cell.fetched_at < OLD_AFTER
    if not fresh or curve.filled or today > season_end(sowing, values):
        return None
    horizon = today + timedelta(days=FORECAST_DAYS - 1)
    due = [
        item
        for item in curve.generations
        if item.day is not None and item.day <= horizon and item.part != "average"
    ]
    if not due or due[-1].day is None:
        return None
    item = due[-1]
    return item.number, Candidate(
        category="pest_forecast",
        subject=PEST_ID,
        level="watch",
        evidence={
            "kind": "heat",
            "generation": item.number,
            "date": due[-1].day.isoformat(),
            "heatLimit": item.limit,
            "cropAge": (due[-1].day - sowing).days,
        },
    )


def _count_candidate(
    counts: Sequence[TrapCount], curve: Curve | None, today: date, values: Cotton
) -> tuple[int, Candidate] | None:
    for count in _counts_in_force(counts, curve, today):
        reached = _over(count)
        if not reached or today - count.counted_on > COUNT_IS_NEWS:
            continue
        shown = count_json(count)
        return curve.number_on(today) if curve else 0, Candidate(
            category="pest_forecast",
            subject=PEST_ID,
            level=HIGH_RISK,
            evidence={
                "kind": "count",
                "countId": count.id,
                "date": shown["date"],
                "limitsReached": reached,
                "mothsPerTrap": shown["mothsPerTrap"],
                "nights": count.nights,
                "part": count.part,
                "damagePercent": shown["damagePercent"],
                "mothLimit": values.moths_per_trap,
                "damageLimit": values.damage_percent,
            },
        )
    return None


def send_alerts(session: Session, field: Field, today: date) -> int:
    """At most one alert for each generation, and one more only if its level rises.

    THE GATE: nothing is made until an expert has confirmed every cotton value of this version.
    The caller commits; the lock on the season is held until then, so two runs take turns.
    """
    season = field.season
    if season.crop != "cotton":
        return 0
    locked = session.scalar(
        select(FieldSeason.id).where(FieldSeason.id == season.id).with_for_update()
    )
    if locked is None or alerts_paused(session)[0] or not cotton_confirmed(session):
        return 0
    values, cell = load_cotton(), field_cell(session, field)
    curve = _own_curve(session, field, today)
    found: dict[int, Candidate] = {}
    if cell and curve and season.sowing_date:
        heat = _heat_candidate(cell, curve, season.sowing_date, today, values)
        if heat:
            found[heat[0]] = heat[1]
    counted = _count_candidate(season_counts(session, season), curve, today, values)
    if counted:  # always the higher level
        found[counted[0]] = counted[1]
    earlier = session.scalars(
        select(Alert).where(
            Alert.season_id == season.id, Alert.subject == PEST_ID, Alert.generation.is_not(None)
        )
    ).all()
    sent = 0
    for generation, candidate in sorted(found.items()):
        rank = ORDER.index(candidate.level)
        if any(
            alert.generation == generation and ORDER.index(alert.level) >= rank for alert in earlier
        ):
            continue
        count_id = candidate.evidence.get("countId")
        if count_id and any(alert.evidence.get("countId") == count_id for alert in earlier):
            continue  # told already, while the generation was not known
        session.add(
            Alert(
                user_id=field.user_id,
                field_id=field.id,
                season_id=season.id,
                category=candidate.category,
                subject=candidate.subject,
                level=candidate.level,
                evidence=candidate.evidence,
                rule_version=values.version,
                generation=generation,
            )
        )
        sent += 1
    session.flush()
    return sent


# --- Advisor ---------------------------------------------------------------------------


def advisor_cotton_facts(db: Session, field: Field, today: date) -> dict[str, Any]:
    """Calculated facts only. The model explains them; it decides no level."""
    if field.season.crop != "cotton":
        return {}
    heat = field_heat(db, field, None, today)
    now, counts = heat["now"], heat["risk"]["basedOn"]
    facts: dict[str, Any] = {
        "note": "Calculated from heat with values no expert has confirmed yet. "
        if heat["preview"]
        else "Calculated from heat. ",
    }
    facts["note"] += "It does not show that the insect is present; only a count in the field does."
    if now and not now["seasonOver"]:
        facts["heat_total_degree_days"] = now["total"]
        facts["generation_expected_now"] = now["generation"]
        facts["next_generation_expected_on"] = now["next"]["date"] if now["next"] else None
    else:
        facts["heat_missing_because"] = heat["reason"] or ("season_over" if now else "not_sown")
    facts["newest_counts"] = [
        {
            "date": count["date"],
            "moths_per_trap": count["mothsPerTrap"],
            "damage_percent": count["damagePercent"],
            "guide_limits_reached": count["limitsReached"],
        }
        for count in counts
    ]
    return {"pink_bollworm": facts}
