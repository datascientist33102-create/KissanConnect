"""Public: how forecasts compare with findings, and crop growth. Districts and weeks only."""

from typing import Annotated, Literal

from fastapi import APIRouter, Query, Response
from sqlalchemy import func, select

from app.db.models import District, ForecastComparison
from app.db.session import Db
from app.errors import ApiError
from app.jobs.risk import today_in_pakistan
from app.pest.accuracy import accuracy_json, season_of
from app.pest.rules import load_rules, pest_json
from app.routes.outlook import CACHE, DistrictId, find_district, place_json
from app.services.admin import NO_OUTLINE
from app.services.growth import district_growth

router = APIRouter(prefix="/api/v1", tags=["accuracy"])
Crop = Literal["wheat", "cotton", "rice", "maize", "sugarcane", "potato"]


@router.get("/accuracy")
def read_accuracy(
    db: Db,
    response: Response,
    pest: Annotated[str, Query(max_length=40)],
    season: Annotated[str | None, Query(pattern=r"^20\d\d-\d\d$")] = None,
):
    """Without a season: the newest one with a comparison."""
    rules = load_rules()
    known = rules.pest(pest)
    if known is None:
        raise ApiError(404, "not_found", "This pest is not covered.")
    row = ForecastComparison
    seasons = list(
        db.scalars(
            select(row.season).where(row.pest == pest).distinct().order_by(row.season.desc())
        )
    )
    shown = season or (seasons[0] if seasons else season_of(today_in_pakistan()))
    rows = db.execute(
        select(row, District)
        .join(District, District.id == row.district_id)
        .where(row.pest == pest, row.season == shown)
        .order_by(row.week_start.desc(), District.name_en)
        .options(NO_OUTLINE)
    ).all()
    compared_at = db.scalar(select(func.max(row.compared_at)).where(row.pest == pest))
    response.headers.update(CACHE)
    return {
        "pest": pest_json(known),
        "season": shown,
        "seasons": seasons,
        **accuracy_json(rules, [(item, district) for item, district in rows], compared_at),
    }


@router.get("/growth")
def read_growth(db: Db, response: Response, district: DistrictId, crop: Crop = "wheat"):
    """Mean greenness for each week with enough fields of different owners."""
    place = find_district(db, district)
    response.headers.update(CACHE)
    return {
        "district": place_json(place),
        **district_growth(db, place.id, crop, today_in_pakistan()),
    }
