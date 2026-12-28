"""Pictures live on disk, outside git: satellite chips per field and farmers' photos.

A small host loses its disk at every restart. There the database keeps a copy, and `stored()`
puts a missing picture back on the disk.
"""

import shutil
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from app.db.models import EvidenceAsset, FarmerReport, PhotoCheck, StoredFile, WatchArea
from app.db.session import new_session
from app.settings import settings

ORPHAN_AGE = timedelta(days=1)  # a picture is saved shortly before its row


def chips_folder() -> Path:
    return settings.data_dir / "chips"


def field_folder(field_id: UUID) -> Path:
    return chips_folder() / str(field_id)


def photo_path(report_id: UUID) -> Path:
    return settings.data_dir / "reports" / f"{report_id}.jpg"


def check_photo_path(check_id: UUID) -> Path:
    return settings.data_dir / "photo-checks" / f"{check_id}.jpg"


def area_picture_path(area_id: int) -> Path:
    return settings.data_dir / "watch" / f"{area_id}.png"


def save_area_picture(area_id: int, content: bytes) -> None:
    path = area_picture_path(area_id)
    _write(path, content)
    _copy_to_database(path, content)


def save_chip(field_id: UUID, name: str, content: bytes) -> None:
    path = field_folder(field_id) / name
    _write(path, content)
    _copy_to_database(path, content)


def save_photo(report_id: UUID, content: bytes) -> None:
    """An older photo of the report goes only when the new one is completely on the disk."""
    path = photo_path(report_id)
    _write(path, content)
    _copy_to_database(path, content)


def save_check_photo(check_id: UUID, content: bytes) -> None:
    path = check_photo_path(check_id)
    _write(path, content)
    _copy_to_database(path, content)


def stored(path: Path) -> Path:
    """The same path, after bringing the picture back from the database if the disk lost it."""
    if settings.small_host and not path.is_file():
        with new_session() as session:
            content = session.scalar(select(StoredFile.content).filter_by(path=_key(path)))
        if content is not None:
            _write(path, content)
    return path


def delete_photos(report_ids: Iterable[UUID]) -> None:
    _delete([photo_path(report_id) for report_id in report_ids])


def delete_check_photos(check_ids: Iterable[UUID]) -> None:
    _delete([check_photo_path(check_id) for check_id in check_ids])


def _delete(paths: list[Path]) -> None:
    for path in paths:
        for file in (path, _partial(path)):  # a crash can leave half a photo
            file.unlink(missing_ok=True)
    if settings.small_host and paths:
        with new_session() as session:
            keys = [_key(path) for path in paths]
            session.execute(delete(StoredFile).where(StoredFile.path.in_(keys)))
            session.commit()


def delete_field_files(field_id: UUID) -> None:
    folder = field_folder(field_id)
    shutil.rmtree(folder, ignore_errors=True)
    if settings.small_host:
        with new_session() as session:
            session.execute(
                delete(StoredFile).where(StoredFile.path.startswith(f"{_key(folder)}/"))
            )
            session.commit()


def delete_orphan_copies() -> int:
    """Remove copies whose owner in the database is gone, after a deletion stopped halfway."""
    with new_session() as session:
        old = StoredFile.saved_at < datetime.now(UTC) - ORPHAN_AGE
        paths = set(session.scalars(select(StoredFile.path).where(old)))
        chips = session.scalars(select(EvidenceAsset))
        known = {_key(field_folder(chip.field_id) / chip.filename) for chip in chips}
        known |= {_key(photo_path(report_id)) for report_id in session.scalars(_with_photo())}
        known |= {_key(check_photo_path(check)) for check in session.scalars(select(PhotoCheck.id))}
        known |= {_key(area_picture_path(area)) for area in session.scalars(select(WatchArea.id))}
        orphans = paths - known
        session.execute(delete(StoredFile).where(StoredFile.path.in_(orphans)))
        session.commit()
    return len(orphans)


def _with_photo():
    return select(FarmerReport.id).where(FarmerReport.has_photo)


def _key(path: Path) -> str:
    return path.relative_to(settings.data_dir).as_posix()


def _partial(path: Path) -> Path:
    return path.with_name(f"{path.name}.part")


def _write(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = _partial(path)
    try:
        partial.write_bytes(content)
        partial.replace(path)  # readers never see half a picture
    finally:
        partial.unlink(missing_ok=True)


def _copy_to_database(path: Path, content: bytes) -> None:
    if not settings.small_host:
        return
    new = insert(StoredFile).values(path=_key(path), content=content, saved_at=datetime.now(UTC))
    with new_session() as session:
        session.execute(
            new.on_conflict_do_update(
                index_elements=[StoredFile.path],
                set_={"content": new.excluded.content, "saved_at": new.excluded.saved_at},
            )
        )
        session.commit()
