"""Pictures live on disk, outside git, in one folder per field."""

import shutil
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


def delete_field_files(field_id: UUID) -> None:
    shutil.rmtree(field_folder(field_id), ignore_errors=True)
