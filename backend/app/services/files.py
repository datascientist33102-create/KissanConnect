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
    path = photo_path(report_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)


def delete_photos(report_ids: Iterable[UUID]) -> None:
    for report_id in report_ids:
        photo_path(report_id).unlink(missing_ok=True)


def delete_field_files(field_id: UUID) -> None:
    shutil.rmtree(field_folder(field_id), ignore_errors=True)
