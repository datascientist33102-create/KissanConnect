from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import District, WeatherCell
from app.services.advisor_store import purge
from app.services.weather import WeatherUnavailable, cell_for, refresh_cell


def purge_guest_chats(session: Session) -> dict[str, Any]:
    return {"deleted": purge(session)}


def refresh_weather(session: Session) -> dict[str, Any]:
    """Keep district cells fresh. Other cells are fetched when somebody opens them."""
    cells: dict[int, WeatherCell] = {}
    for district in session.scalars(select(District)):
        cell = cell_for(session, district.latitude, district.longitude)
        cells[cell.id] = cell
    refreshed = failed = 0
    for cell in cells.values():
        try:
            refresh_cell(session, cell)
            session.commit()  # keep finished cells if a later one fails
            refreshed += 1
        except WeatherUnavailable:
            failed += 1
            if failed >= 3 and refreshed == 0:
                raise  # the provider is down; do not keep calling it
    return {"refreshed": refreshed, "failed": failed}
