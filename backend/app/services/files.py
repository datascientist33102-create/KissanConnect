"""Pictures live on disk, outside git: satellite chips per field and farmers' photos."""

import shutil
from collections.abc import Iterable
from pathlib import Path
from uuid import UUID

from app.settings import settings


def chips_folder() -> Path:
    return settings.data_dir / "chips"


def field_folder(field_id: UUID) -> Path:
    return chips_folder() / str(field_id)


def save_chip(field_id: UUID, name: str, content: bytes) -> None:
    folder = field_folder(field_id)
    folder.mkdir(parents=True, exist_ok=True)
    partial = folder / f"{name}.part"
    partial.write_bytes(content)
    partial.replace(folder / name)  # readers never see half a picture


def photo_path(report_id: UUID) -> Path:
    return settings.data_dir / "reports" / f"{report_id}.jpg"


def save_photo(report_id: UUID, content: bytes) -> None:
    """An older photo of the report goes only when the new one is completely on the disk."""
    path = photo_path(report_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = _partial(path)
    try:
        partial.write_bytes(content)
        partial.replace(path)
    finally:
        partial.unlink(missing_ok=True)


def _partial(path: Path) -> Path:
    return path.with_name(f"{path.name}.part")


def delete_photos(report_ids: Iterable[UUID]) -> None:
    for report_id in report_ids:
        path = photo_path(report_id)
        for file in (path, _partial(path)):  # a crash can leave half a photo
            file.unlink(missing_ok=True)


def delete_field_files(field_id: UUID) -> None:
    shutil.rmtree(field_folder(field_id), ignore_errors=True)
