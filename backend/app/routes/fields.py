from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from fastapi.responses import FileResponse
from geoalchemy2.shape import to_shape
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)
from sqlalchemy import func, select

from app.db.models import EvidenceAsset, FarmerReport, FieldSeason, PhotoCheck, RiskScore
from app.db.models import Field as FieldRow
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.pest.rules import load_rules
from app.routes.pest import pest_json
from app.services.field_health import evidence_json, forget_images, health_json
from app.services.fields import (
    MAX_CORNERS,
    MAX_FIELDS,
    MAX_SEASON_DAYS,
    MAX_SEASONS,
    MIN_SOWING_DATE,
    field_json,
    get_own_field,
    locate,
    lock_account,
    own_fields,
    parse_boundary,
)
from app.services.files import (
    delete_check_photos,
    delete_field_files,
    delete_photos,
    field_folder,
    stored,
)
from app.services.radar import radar_json

router = APIRouter(prefix="/api/v1/fields", tags=["fields"])

Longitude = Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
Latitude = Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
Ring = Annotated[list[tuple[Longitude, Latitude]], Field(min_length=3, max_length=MAX_CORNERS + 1)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Notes = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Crop = Literal["wheat", "cotton", "rice", "maize", "sugarcane", "potato", "other"]
# Letters of any language and digits: a name such as "CIM-602" or "ایف ایچ 142", never a sentence.
Variety = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=60, pattern=r"^[\w .()/-]*$")
]
Irrigation = Literal["canal", "tubewell", "canal_and_tubewell", "rainfed", "drip", "other"]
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
    variety: Variety | None = None
    irrigation: Irrigation | None = None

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


class PastSeason(Strict):
    crop: Crop
    sowingDate: date
    endedOn: date

    @model_validator(mode="after")
    def sensible_dates(self) -> "PastSeason":
        days = (self.endedOn - self.sowingDate).days
        if self.sowingDate < MIN_SOWING_DATE or self.endedOn > datetime.now(UTC).date():
            raise ValueError("A past season must lie between 2017 and today.")
        if not 30 <= days <= MAX_SEASON_DAYS:
            raise ValueError("A season lasts between one month and 18 months.")
        return self


class Estimate(Strict):
    """The calculator's inputs. The result is worked out again whenever it is shown."""

    acres: Money
    unit: Literal["maund", "kg"]
    yieldPerAcre: Money
    pricePerUnit: Money
    costsPerAcre: dict[Literal["seed", "fertilizer", "labor", "water", "transport", "other"], Money]


def new_season(payload: SeasonInput) -> FieldSeason:
    return FieldSeason(
        crop=payload.crop,
        sowing_date=payload.sowingDate,
        variety=payload.variety or None,
        irrigation=payload.irrigation,
    )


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
        seasons=[new_season(payload)],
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
    moved = False
    if "name" in sent:
        field.name = changes.name
    if "notes" in sent:
        field.notes = changes.notes or None
    if "crop" in sent and field.season.crop != changes.crop:
        field.season.crop = changes.crop
        field.season.variety = None  # it named a variety of the other crop
    if "variety" in sent:
        field.season.variety = changes.variety or None
    if "irrigation" in sent:
        field.season.irrigation = changes.irrigation
    if "sowingDate" in sent and field.season.sowing_date != changes.sowingDate:
        field.season.images_checked_until = field.season.radar_checked_until = None
        field.season.sowing_date = changes.sowingDate
    if changes.boundary is not None:
        polygon = parse_boundary(changes.boundary.coordinates[0])
        if not polygon.equals(to_shape(field.boundary)):
            field.boundary, field.area_ha, field.district_id = locate(db, polygon)
            forget_images(db, field)
            moved = True
    db.commit()
    if moved:
        delete_field_files(field_id)
    db.refresh(field)
    return field_json(field)


@router.delete("/{field_id}", status_code=204)
def delete_field(field_id: UUID, user: CurrentUser, db: Db):
    field = get_own_field(db, user, field_id)
    photos = db.scalars(select(FarmerReport.id).where(FarmerReport.field_id == field_id)).all()
    checks = db.scalars(select(PhotoCheck.id).where(PhotoCheck.field_id == field_id)).all()
    db.delete(field)
    db.commit()
    delete_field_files(field_id)
    delete_photos(photos)
    delete_check_photos(checks)


@router.post("/{field_id}/seasons", status_code=201)
def start_season(field_id: UUID, payload: SeasonInput, user: CurrentUser, db: Db):
    """End the current season and start the next one, keeping the old one as history."""
    lock_account(db, user)
    field = get_own_field(db, user, field_id)
    field.season.ended_on = datetime.now(UTC).date()
    db.flush()
    season = new_season(payload)
    season.field_id = field.id
    db.add(season)
    db.commit()
    db.expire(field)
    return field_json(field)


@router.post("/{field_id}/past-seasons", status_code=201)
def add_past_season(field_id: UUID, payload: PastSeason, user: CurrentUser, db: Db):
    """An earlier season shows what is normal for this field."""
    lock_account(db, user)
    field = get_own_field(db, user, field_id)
    if len(field.seasons) >= MAX_SEASONS:
        raise ApiError(409, "too_many_seasons", f"You can save up to {MAX_SEASONS} seasons.")
    for season in field.seasons:
        begins = season.sowing_date or season.created_at.date()
        if payload.sowingDate <= (season.ended_on or date.max) and begins <= payload.endedOn:
            raise ApiError(409, "season_overlap", "These dates overlap another season.")
    db.add(
        FieldSeason(
            field_id=field.id,
            crop=payload.crop,
            sowing_date=payload.sowingDate,
            ended_on=payload.endedOn,
        )
    )
    db.commit()
    db.expire(field)
    return field_json(field)


@router.get("/{field_id}/health")
def read_health(field_id: UUID, user: CurrentUser, db: Db):
    return health_json(db, get_own_field(db, user, field_id))


@router.get("/{field_id}/radar")
def read_radar(field_id: UUID, user: CurrentUser, db: Db):
    return radar_json(db, get_own_field(db, user, field_id))


@router.get("/{field_id}/risks")
def read_risks(field_id: UUID, user: CurrentUser, db: Db):
    """The newest score of each pest. Scores older than two days are not shown as current."""
    field = get_own_field(db, user, field_id)
    rules = load_rules()
    since = datetime.now(UTC).date() - timedelta(days=2)
    rows = db.scalars(
        select(RiskScore)
        .where(RiskScore.field_id == field_id, RiskScore.day >= since)
        .order_by(RiskScore.pest, RiskScore.day.desc())
        .distinct(RiskScore.pest)
    ).all()
    return {
        "covered": bool(rules.for_crop(field.season.crop)),
        "preview": rules.status == "preview",
        "risks": [
            {
                "pest": pest_json(pest),
                "day": row.day.isoformat(),
                "score": row.score,
                "level": row.level,
                "confidence": row.confidence,
                "components": row.components,
                "ruleVersion": row.rule_version,
            }
            for row in rows
            if (pest := rules.pest(row.pest)) is not None
        ],
    }


@router.get("/{field_id}/evidence")
def list_evidence(
    field_id: UUID,
    user: CurrentUser,
    db: Db,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
):
    return evidence_json(db, get_own_field(db, user, field_id), start, end)


@router.get("/{field_id}/evidence/{asset_id}", response_class=FileResponse)
def read_picture(field_id: UUID, asset_id: UUID, user: CurrentUser, db: Db):
    get_own_field(db, user, field_id)
    asset = db.get(EvidenceAsset, asset_id)
    if asset is None or asset.field_id != field_id:
        raise ApiError(404, "not_found", "This picture was not found.")
    path = stored(field_folder(field_id) / asset.filename)
    if not path.is_file():
        raise ApiError(404, "not_found", "This picture was not found.")
    return FileResponse(
        path, media_type="image/png", headers={"Cache-Control": "private, max-age=86400"}
    )


@router.put("/{field_id}/estimate", status_code=204)
def save_estimate(field_id: UUID, estimate: Estimate, user: CurrentUser, db: Db):
    get_own_field(db, user, field_id).season.estimate = estimate.model_dump()
    db.commit()
