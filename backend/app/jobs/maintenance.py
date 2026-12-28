from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, defer

from app.db.models import District, Field, WeatherCell
from app.services.advisor_store import purge
from app.services.files import chips_folder, delete_field_files, delete_orphan_copies
from app.services.weather import cell_for, refresh_cells


def purge_guest_chats(session: Session) -> dict[str, Any]:
    return {"deleted": purge(session)}


def purge_orphan_pictures(session: Session) -> dict[str, Any]:
    """Delete pictures whose field is gone, in case the server stopped halfway through."""
    copies = delete_orphan_copies()
    if not chips_folder().exists():
        return {"deleted": 0, "copies": copies}
    # List folders first: a field created after this point cannot look like an orphan.
    folders = [folder.name for folder in chips_folder().iterdir() if folder.is_dir()]
    fields = {str(field_id) for field_id in session.scalars(select(Field.id))}
    orphans = [name for name in folders if name not in fields]
    for name in orphans:
        delete_field_files(UUID(name))
    return {"deleted": len(orphans), "copies": copies}


def refresh_weather(session: Session) -> dict[str, Any]:
    """Keep district cells fresh. Other cells are fetched when somebody opens them."""
    cells: dict[int, WeatherCell] = {}
    for district in session.scalars(select(District).options(defer(District.boundary))):
        cell = cell_for(session, district.latitude, district.longitude)
        cells[cell.id] = cell
    return refresh_cells(session, list(cells.values()))
