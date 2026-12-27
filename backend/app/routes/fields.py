from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator
from sqlalchemy import func, select

from app.db.models import Field as FieldRow
from app.db.models import FieldSeason
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.services.fields import (
    MAX_CORNERS,
    MAX_FIELDS,
    MIN_SOWING_DATE,
    field_json,
    get_own_field,
    locate,
    lock_account,
    own_fields,
    parse_boundary,
)

router = APIRouter(prefix="/api/v1/fields", tags=["fields"])

Longitude = Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
Latitude = Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
Ring = Annotated[list[tuple[Longitude, Latitude]], Field(min_length=3, max_length=MAX_CORNERS + 1)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Notes = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Crop = Literal["wheat", "cotton", "rice", "maize", "sugarcane", "potato", "other"]
Money = Annotated[float, Field(ge=0, le=1_000_000_000, allow_inf_nan=False)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Boundary(Strict):
    """GeoJSON polygon with one ring, so without holes."""

    type: Literal["Polygon"]
    coordinates: Annotated[list[Ring], Field(min_length=1, max_length=1)]


class SeasonInput(Strict):
    crop: Crop
    sowingDate: date | None = None

    @field_validator("sowingDate")
    @classmethod
    def sensible_date(cls, value: date | None) -> date | None:
        latest = datetime.now(UTC).date() + timedelta(days=60)
        if value is not None and not MIN_SOWING_DATE <= value <= latest:
            raise ValueError("Choose a sowing date from 2017 up to two months ahead.")
        return value


class FieldInput(SeasonInput):
    name: Name
    notes: Notes = ""
    boundary: Boundary


class FieldChanges(SeasonInput):
    """Only what is present changes. Crop and sowing date correct the current season."""

    crop: Crop = "other"
    name: Name = ""
    notes: Notes = ""
    boundary: Boundary | None = None


class Estimate(Strict):
    """The calculator's inputs. The result is worked out again whenever it is shown."""

    acres: Money
    unit: Literal["maund", "kg"]
    yieldPerAcre: Money
    pricePerUnit: Money
    costsPerAcre: dict[Literal["seed", "fertilizer", "labor", "water", "transport", "other"], Money]


@router.get("")
def list_fields(user: CurrentUser, db: Db):
    return {"fields": [field_json(field) for field in own_fields(db, user)]}


@router.post("", status_code=201)
def create_field(payload: FieldInput, user: CurrentUser, db: Db):
    shape, hectares, district = locate(db, parse_boundary(payload.boundary.coordinates[0]))
    lock_account(db, user)
    count = db.scalar(select(func.count()).where(FieldRow.user_id == user.id)) or 0
    if count >= MAX_FIELDS:
        raise ApiError(409, "too_many_fields", f"You can save up to {MAX_FIELDS} fields.")
    field = FieldRow(
        user_id=user.id,
        name=payload.name,
        notes=payload.notes or None,
        boundary=shape,
        area_ha=hectares,
        district_id=district,
        seasons=[FieldSeason(crop=payload.crop, sowing_date=payload.sowingDate)],
    )
    db.add(field)
    db.commit()
    return field_json(field)


@router.get("/{field_id}")
def read_field(field_id: UUID, user: CurrentUser, db: Db):
    return field_json(get_own_field(db, user, field_id))


@router.patch("/{field_id}")
def update_field(field_id: UUID, changes: FieldChanges, user: CurrentUser, db: Db):
    field = get_own_field(db, user, field_id)
    sent = changes.model_fields_set
    if "name" in sent:
        field.name = changes.name
    if "notes" in sent:
        field.notes = changes.notes or None
    if "crop" in sent:
        field.season.crop = changes.crop
    if "sowingDate" in sent:
        field.season.sowing_date = changes.sowingDate
    if changes.boundary is not None:
        polygon = parse_boundary(changes.boundary.coordinates[0])
        field.boundary, field.area_ha, field.district_id = locate(db, polygon)
    db.commit()
    db.refresh(field)
    return field_json(field)


@router.delete("/{field_id}", status_code=204)
def delete_field(field_id: UUID, user: CurrentUser, db: Db):
    db.delete(get_own_field(db, user, field_id))
    db.commit()


@router.post("/{field_id}/seasons", status_code=201)
def start_season(field_id: UUID, payload: SeasonInput, user: CurrentUser, db: Db):
    """End the current season and start the next one, keeping the old one as history."""
    lock_account(db, user)
    field = get_own_field(db, user, field_id)
    field.season.ended_on = datetime.now(UTC).date()
    db.flush()
    db.add(FieldSeason(field_id=field.id, crop=payload.crop, sowing_date=payload.sowingDate))
    db.commit()
    db.expire(field)
    return field_json(field)


@router.put("/{field_id}/estimate", status_code=204)
def save_estimate(field_id: UUID, estimate: Estimate, user: CurrentUser, db: Db):
    get_own_field(db, user, field_id).season.estimate = estimate.model_dump()
    db.commit()
