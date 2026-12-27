"""Cotton: past temperatures for the heat of the pink bollworm, and one look a day for alerts."""

import logging
from typing import Any
from uuid import UUID

from geoalchemy2.shape import to_shape
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.db.models import District, Field, FieldSeason, WeatherCell
from app.jobs.risk import fresh_cell, today_in_pakistan
from app.pest.outlook import districts_with_calendar
from app.services.cotton import send_alerts
from app.services.push import alerts_paused
from app.services.rules_review import cotton_confirmed
from app.services.weather import WeatherUnavailable, cell_for, refresh_cells
from app.services.weather_history import load_history, purge_history

logger = logging.getLogger("app.cotton")
COTTON_FIELDS = (FieldSeason.crop == "cotton", FieldSeason.ended_on.is_(None))


def cotton_cells(session: Session) -> list[WeatherCell]:
    """The squares of all cotton fields, then of all districts with a cotton calendar."""
    centres = [
        to_shape(boundary).centroid
        for boundary in session.scalars(
            select(Field.boundary).join(FieldSeason).where(*COTTON_FIELDS).order_by(Field.id)
        )
    ]
    places = [(centre.y, centre.x) for centre in centres]
    places += session.execute(
        select(District.latitude, District.longitude)
        .where(District.id.in_(districts_with_calendar(session, "cotton")))
        .order_by(District.id)
    ).tuples()
    cells: dict[tuple[int, int], WeatherCell] = {}
    for latitude, longitude in places:
        square = round(latitude * 10), round(longitude * 10)
        if square not in cells:
            cells[square] = cell_for(session, latitude, longitude)
    session.commit()
    return list(cells.values())


def load_weather_history(session: Session) -> dict[str, Any]:
    """Runs often. A complete square costs nothing, so a new field has its curve within minutes."""
    cells = cotton_cells(session)
    counts: dict[str, Any] = {"squares": len(cells)}
    without_forecast = [cell for cell in cells if cell.fetched_at is None]
    if without_forecast:
        try:
            counts["forecasts"] = refresh_cells(session, without_forecast)["refreshed"]
        except WeatherUnavailable as exc:  # another service: the archive may still answer
            session.rollback()
            logger.warning("weather not refreshed", extra={"reason": str(exc)})
            counts["forecasts"] = 0
    return {**counts, **load_history(session, cells, today_in_pakistan())}


def run_cotton_heat(session: Session) -> dict[str, Any]:
    """Every morning: fresh weather for the cotton fields, then the alerts that are allowed."""
    today = today_in_pakistan()
    purge_history(session, today)
    session.commit()
    counts: dict[str, Any] = {
        "confirmed": cotton_confirmed(session),
        "paused": alerts_paused(session)[0],
        "fields": 0,
        "failed_fields": 0,
        "alerts": 0,
        "stale_weather": 0,
    }
    ids = session.scalars(
        select(Field.id).join(FieldSeason).where(*COTTON_FIELDS).order_by(Field.id)
    ).all()
    for field_id in ids:
        try:
            _look_at(session, field_id, counts)
        except Exception:
            session.rollback()
            logger.exception("cotton field failed", extra={"field_id": str(field_id)})
            counts["failed_fields"] += 1
    if counts["failed_fields"] and not counts["fields"]:
        raise RuntimeError("No cotton field could be looked at")
    return counts


def _look_at(session: Session, field_id: UUID, counts: dict[str, Any]) -> None:
    field = session.scalar(
        select(Field)
        .where(Field.id == field_id)
        .options(selectinload(Field.seasons))
        .execution_options(populate_existing=True)
    )
    if field is None:  # deleted while this job was running
        return
    centre = to_shape(field.boundary).centroid
    _, stale = fresh_cell(session, centre.y, centre.x)
    counts["alerts"] += send_alerts(session, field, today_in_pakistan())
    session.commit()
    counts["fields"] += 1
    counts["stale_weather"] += stale
