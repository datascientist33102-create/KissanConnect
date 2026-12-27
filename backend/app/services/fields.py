"""Field rules: a simple polygon, of a sensible size, inside the served region."""

from datetime import UTC, date, datetime
from uuid import UUID

from geoalchemy2 import Geography, WKBElement
from geoalchemy2.shape import from_shape, to_shape
from shapely.geometry import Polygon, mapping
from sqlalchemy import cast, func, select, text
from sqlalchemy.orm import Session, selectinload

from app.db.models import District, Field, User
from app.errors import ApiError

CROPS = ("wheat", "cotton", "rice", "maize", "sugarcane", "potato", "other")
MIN_HECTARES = 0.2
MAX_HECTARES = 200.0
MAX_FIELDS = 20
MAX_CORNERS = 200
# Stored outlines are simplified to about 300 m, so do not reject farms right on the border.
EDGE_TOLERANCE_M = 500
ACRES_PER_HECTARE = 2.47105
MAX_SEASONS = 20
MAX_SEASON_DAYS = 550  # sugarcane can stand for 18 months
MIN_SOWING_DATE = date(2017, 1, 1)


def parse_boundary(ring: list[tuple[float, float]]) -> Polygon:
    """Turn a list of (longitude, latitude) corners into a clean polygon."""
    corners = [corner for i, corner in enumerate(ring) if i == 0 or corner != ring[i - 1]]
    if len(corners) > 1 and corners[0] == corners[-1]:
        corners.pop()
    if len(set(corners)) < 3:
        raise ApiError(422, "field_shape", "Mark at least three corners.")
    polygon = Polygon(corners)
    if not polygon.is_valid or polygon.area == 0:
        raise ApiError(422, "field_shape", "The lines of the field must not cross.")
    return polygon


def locate(db: Session, polygon: Polygon) -> tuple[WKBElement, float, str]:
    """Return the stored shape, its area in hectares and its district, or explain the problem."""
    shape = func.ST_GeomFromWKB(polygon.wkb, 4326)
    # Geography measures on the globe, in metres; plain geometry would measure in degrees.
    on_globe = cast(shape, Geography)
    hectares = (db.scalar(select(func.ST_Area(on_globe))) or 0.0) / 10_000
    if hectares < MIN_HECTARES:
        raise ApiError(422, "field_too_small", "The field must be at least half an acre.")
    if hectares > MAX_HECTARES:
        raise ApiError(422, "field_too_large", "The field must be smaller than 200 hectares.")
    distance = func.ST_Distance(cast(District.boundary, Geography), on_globe)
    nearest = db.execute(
        select(District.id, distance)
        .where(District.boundary.is_not(None))
        .order_by(District.boundary.op("<->")(func.ST_Centroid(shape)))
        .limit(1)
    ).one()
    if nearest[1] > EDGE_TOLERANCE_M:
        raise ApiError(422, "field_outside_region", "The field must be inside Pakistan.")
    return from_shape(polygon, srid=4326), hectares, nearest[0]


def lock_account(db: Session, user: User) -> None:
    """Make parallel requests from one account take turns, so the field limit holds."""
    db.execute(text("SELECT 1 FROM users WHERE id = :id FOR UPDATE"), {"id": user.id})


def own_fields(db: Session, user: User) -> list[Field]:
    query = select(Field).where(Field.user_id == user.id).options(selectinload(Field.seasons))
    return list(db.scalars(query.order_by(Field.created_at)))


def get_own_field(db: Session, user: User, field_id: UUID) -> Field:
    """The only way routes load a field. Somebody else's field looks like a missing one."""
    field = db.scalar(select(Field).where(Field.id == field_id, Field.user_id == user.id))
    if field is None:
        raise ApiError(404, "not_found", "This field was not found.")
    return field


def days_since_sowing(sowing: date | None, today: date | None = None) -> int | None:
    if sowing is None:
        return None
    days = ((today or datetime.now(UTC).date()) - sowing).days
    return days if days >= 0 else None


def field_json(field: Field) -> dict:
    return {
        "id": str(field.id),
        "name": field.name,
        "notes": field.notes,
        "boundary": mapping(to_shape(field.boundary)),
        "acres": round(field.area_ha * ACRES_PER_HECTARE, 2),
        "districtId": field.district_id,
        "createdAt": field.created_at.isoformat(),
        "seasons": [
            {
                "id": season.id,
                "crop": season.crop,
                "sowingDate": season.sowing_date.isoformat() if season.sowing_date else None,
                "variety": season.variety,
                "irrigation": season.irrigation,
                "endedOn": season.ended_on.isoformat() if season.ended_on else None,
                "estimate": season.estimate,
                "imagesCheckedUntil": (
                    season.images_checked_until.isoformat() if season.images_checked_until else None
                ),
            }
            for season in field.seasons
        ],
    }


def advisor_facts(field: Field) -> dict:
    return {
        "crop": field.season.crop,
        "acres": round(field.area_ha * ACRES_PER_HECTARE, 1),
        "district": field.district_id,
        "days_since_sowing": days_since_sowing(field.season.sowing_date),
    }
