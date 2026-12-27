from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import District, Field, WeatherCell
from app.satellite.storage import chips_folder, delete_field_files
from app.services.advisor_store import purge
from app.services.weather import WeatherUnavailable, cell_for, refresh_cell


def purge_guest_chats(session: Session) -> dict[str, Any]:
    return {"deleted": purge(session)}


def purge_orphan_pictures(session: Session) -> dict[str, Any]:
    """Delete pictures whose field is gone, in case the server stopped halfway through."""
    if not chips_folder().exists():
        return {"deleted": 0}
    # List folders first: a field created after this point cannot look like an orphan.
    folders = [folder.name for folder in chips_folder().iterdir() if folder.is_dir()]
    fields = {str(field_id) for field_id in session.scalars(select(Field.id))}
    orphans = [name for name in folders if name not in fields]
    for name in orphans:
        delete_field_files(UUID(name))
    return {"deleted": len(orphans)}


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
