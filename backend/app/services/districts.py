"""Districts of Pakistan and their crop calendars."""

from datetime import date
from functools import lru_cache
from pathlib import Path

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db.models import CropCalendar, District

OUTLINES = Path(__file__).resolve().parents[1] / "data" / "pakistan-outlines.json"


def district_json(district: District) -> dict:
    return {
        "id": district.id,
        "name": {"en": district.name_en, "ur": district.name_ur},
        "province": district.province,
        "supportLevel": district.support_level,
        "lat": district.latitude,
        "lon": district.longitude,
    }


@lru_cache
def outlines() -> bytes:
    """GeoJSON made by scripts/build_districts.py, simple enough for a map of the country."""
    return OUTLINES.read_bytes()


def crop_calendars(db: Session, district_id: str, crop: str) -> list[CropCalendar]:
    """The calendars that serve a district, best first. Empty when no source gives one.

    Rows that name the district win over rows for its whole province.
    """
    rows = db.scalars(
        select(CropCalendar)
        .join(District, District.province == CropCalendar.province)
        .where(
            District.id == district_id,
            CropCalendar.crop == crop,
            or_(
                CropCalendar.districts.contains([district_id]),
                func.jsonb_array_length(CropCalendar.districts) == 0,
            ),
        )
        .order_by(CropCalendar.id)
    ).all()
    named = [row for row in rows if row.districts]
    return named or list(rows)


def last_sowing(calendar: CropCalendar, today: date) -> date:
    """The middle of the newest sowing period whose middle is not in the future."""
    for year in (today.year, today.year - 1):
        start = date.fromisoformat(f"{year}-{calendar.sowing_start}")
        end = date.fromisoformat(f"{year}-{calendar.sowing_end}")
        if end < start:  # the period runs over New Year
            start = start.replace(year=year - 1)
        middle = start + (end - start) / 2
        if middle <= today:
            break
    return middle
