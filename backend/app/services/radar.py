"""Load what radar measured of a field and describe how it changed."""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import Field, FieldObservation, FieldSeason, RadarObservation
from app.satellite import CREDIT
from app.satellite.radar import (
    NO_CLEAR_IMAGE_DAYS,
    Pass,
    RadarChange,
    assess_radar,
    too_small,
)
from app.services.field_health import season_start

# Passes over the bare field, before sowing, are what the young crop is compared with.
DAYS_BEFORE_SOWING = 30
SOURCE = {
    "name": "Microsoft Planetary Computer, Sentinel-1 RTC",
    "url": "https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc",
}


def radar_start(season: FieldSeason, today: date) -> date:
    return season_start(season, today) - timedelta(days=DAYS_BEFORE_SOWING)


def _rows(db: Session, field: Field) -> list[RadarObservation]:
    return list(
        db.scalars(
            select(RadarObservation)
            .where(RadarObservation.field_id == field.id)
            .order_by(RadarObservation.day, RadarObservation.relative_orbit)
        )
    )


def exported_radar(db: Session, field: Field) -> list[dict]:
    return [
        {
            "date": row.day.isoformat(),
            "direction": row.orbit,
            "relativeOrbit": row.relative_orbit,
            "vv": row.vv_db,
            "vh": row.vh_db,
            "dots": row.dots,
            "scene": row.scene_id,
        }
        for row in _rows(db, field)
    ]


def _assess(field: Field, rows: list[RadarObservation], today: date) -> RadarChange:
    if too_small(field.area_ha):
        return RadarChange("not_enough_passes", "field_too_small", [])
    if radar_start(field.season, today) > today:  # sown much later
        return RadarChange("not_enough_passes", "no_passes", [])
    if field.season.radar_checked_until is None and not rows:
        return RadarChange("not_enough_passes", "not_checked_yet", [])
    return assess_radar(
        [Pass(row.day, row.orbit, row.relative_orbit, row.vv_db, row.vh_db) for row in rows], today
    )


def _day(value: date | None) -> str | None:
    return value.isoformat() if value else None


def radar_json(db: Session, field: Field, today: date | None = None) -> dict:
    today = today or datetime.now(UTC).date()
    start = radar_start(field.season, today)
    result = _assess(field, [row for row in _rows(db, field) if row.day >= start], today)
    last_clear = db.scalar(
        select(func.max(FieldObservation.day)).where(
            FieldObservation.field_id == field.id, FieldObservation.ndvi.is_not(None)
        )
    )
    days = [item.day for orbit in result.orbits for item in orbit.passes]
    return {
        "state": result.state,
        "reason": result.reason,
        "comparedFrom": _day(result.since),
        "comparedTo": _day(result.until),
        "checkedUntil": _day(field.season.radar_checked_until),
        "lastRadarDate": _day(max(days, default=None)),
        "lastClearDate": _day(last_clear),
        "noClearImage": last_clear is None or (today - last_clear).days > NO_CLEAR_IMAGE_DAYS,
        "orbits": [
            {
                "direction": orbit.orbit,
                "relativeOrbit": orbit.relative_orbit,
                "state": orbit.state,
                "reason": orbit.reason,
                "changeDb": orbit.change_db,
                "passes": [
                    {"date": item.day.isoformat(), "vv": item.vv, "vh": item.vh}
                    for item in orbit.passes
                ],
            }
            for orbit in result.orbits
        ],
        "source": SOURCE,
        "credit": CREDIT,
    }
