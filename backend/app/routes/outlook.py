from datetime import date, datetime, time, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Response
from sqlalchemy import Date, cast, func, or_, select
from sqlalchemy.orm import defer

from app.db.models import District, OfficialAlert, RiskOutlook, WeatherCell, WeatherHourly
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.jobs.risk import today_in_pakistan
from app.pest.features import DAYS_AHEAD, NIGHT_ENDS, NIGHT_STARTS, cell_weather
from app.pest.outlook import about, district_outlook, districts_with_calendar, field_outlook
from app.pest.rules import load_rules, pest_json
from app.services.fields import CROPS, get_own_field
from app.services.weather import FRESH_FOR, PAKISTAN

router = APIRouter(prefix="/api/v1", tags=["outlook"])
CACHE = {"Cache-Control": "public, max-age=600"}
WEATHER_OLD = 2 * FRESH_FOR
HOURS_FOR_A_NIGHT = 6
MIN_NIGHTS = 5
ALERTS_SHOWN = 50
# Capitals of the provinces and areas, then the towns of the main farming districts.
MAIN_PLACES = (
    "lahore", "karachi-south", "peshawar", "quetta", "islamabad", "gilgit", "muzaffarabad",
    "bahawalpur", "dera-ghazi-khan", "dera-ismail-khan", "faisalabad", "gujranwala", "hyderabad",
    "larkana", "mardan", "mirpur-khas", "multan", "nasirabad", "rahim-yar-khan", "sahiwal",
    "sargodha", "shaheed-benazirabad", "sukkur",
)  # fmt: skip

DistrictId = Annotated[str, Query(max_length=40)]
Province = Literal[
    "punjab",
    "sindh",
    "khyber-pakhtunkhwa",
    "balochistan",
    "islamabad",
    "gilgit-baltistan",
    "azad-kashmir",
]


def find_district(db: Db, district_id: str) -> District:
    row = db.get(District, district_id, options=[defer(District.boundary)])
    if row is None:
        raise ApiError(404, "unknown_location", "Choose a district from the list.")
    return row


def place_json(district: District) -> dict:
    return {
        "id": district.id,
        "name": {"en": district.name_en, "ur": district.name_ur},
        "province": district.province,
    }


def _square(district: District) -> tuple[int, int]:
    """The weather square, counted as in services.weather.cell_for."""
    return round(district.latitude * 10), round(district.longitude * 10)


@router.get("/outlook")
def read_outlook(
    db: Db,
    response: Response,
    district: DistrictId,
    crop: Annotated[str, Query(max_length=20)] = "wheat",
):
    """Risk for each coming day in one district."""
    if crop not in CROPS:
        raise ApiError(422, "invalid_request", "This crop is not known.")
    place = find_district(db, district)
    response.headers.update(CACHE)
    return {
        "district": place_json(place),
        **district_outlook(db, place.id, crop, today_in_pakistan()),
    }


@router.get("/outlook/map")
def read_map(
    db: Db,
    response: Response,
    pest: Annotated[str, Query(max_length=40)],
    day: date | None = None,
):
    """One level for each district. The outlines come from /districts/outlines."""
    rules, today = load_rules(), today_in_pakistan()
    known = rules.pest(pest)
    if known is None:
        raise ApiError(404, "not_found", "This pest is not covered.")
    owner = (RiskOutlook.district_id.is_not(None), RiskOutlook.pest == pest)
    made_on = db.scalar(select(func.max(RiskOutlook.made_on)).where(*owner))
    days = db.scalars(
        select(RiskOutlook.valid_on)
        .where(*owner, RiskOutlook.made_on == made_on, RiskOutlook.valid_on >= today)
        .distinct()
        .order_by(RiskOutlook.valid_on)
    ).all()
    if day is not None and days and day not in days:
        raise ApiError(404, "no_outlook", "There is no outlook for this day.")
    shown = day or (days[0] if days else today)
    values = {
        row.district_id: row
        for row in db.execute(
            select(
                RiskOutlook.district_id,
                RiskOutlook.score,
                RiskOutlook.level,
                RiskOutlook.missing,
                RiskOutlook.made_at,
            ).where(*owner, RiskOutlook.made_on == made_on, RiskOutlook.valid_on == shown)
        )
        if days
    }
    with_calendar = districts_with_calendar(db, known.crop)

    def item(district_id: str) -> dict[str, Any]:
        row = values.get(district_id)
        if row is None:
            reason = "not_ready" if district_id in with_calendar else "no_calendar"
            return {"id": district_id, "score": None, "level": None, "reason": reason}
        return {"id": district_id, "score": row.score, "level": row.level, "reason": row.missing}

    response.headers.update(CACHE)
    return {
        "pest": pest_json(known),
        "day": shown.isoformat(),
        "days": [value.isoformat() for value in days],
        **about(rules, min((row.made_at for row in values.values()), default=None)),
        "madeOn": made_on.isoformat() if made_on and days else None,
        "ruleVersion": rules.version,
        "districts": [item(name) for name in db.scalars(select(District.id).order_by(District.id))],
    }


@router.get("/outlook/weather")
def read_weather(db: Db, response: Response, district: DistrictId):
    """The stored weather behind the risk: the week before today and the coming week."""
    place, today = find_district(db, district), today_in_pakistan()
    lat10, lon10 = _square(place)
    cell = db.scalar(select(WeatherCell).filter_by(lat10=lat10, lon10=lon10))
    days = cell_weather(db, cell.id, today) if cell else []
    response.headers.update(CACHE)
    return {
        "district": place_json(place),
        **about(load_rules(), cell.fetched_at if cell else None, WEATHER_OLD),
        "days": [
            {
                "date": item.day.isoformat(),
                "forecast": item.day >= today,
                "minC": item.min_c,
                "maxC": item.max_c,
                "humidity": _rounded(item.humidity_pct),
                "nightHumidity": _rounded(item.night_humidity_pct),
                "rainMm": item.rain_mm,
            }
            for item in days
        ],
    }


def _rounded(value: float | None) -> float | None:
    return None if value is None else round(value, 1)


@router.get("/outlook/nights")
def read_nights(db: Db, response: Response):
    """Average night of the coming week in every district, from stored weather."""
    today = today_in_pakistan()
    # The first night began yesterday evening.
    first = datetime.combine(today, time(NIGHT_STARTS), PAKISTAN) - timedelta(days=1)
    local = func.timezone("Asia/Karachi", WeatherHourly.at)
    hour = func.extract("hour", local)
    # A night belongs to the day on which it ends, as in the risk rules.
    night = cast(local + timedelta(hours=24 - NIGHT_STARTS), Date).label("night")
    nights = (
        select(
            WeatherHourly.cell_id,
            func.avg(WeatherHourly.temp_c).label("temp"),
            func.avg(WeatherHourly.humidity_pct).label("humidity"),
        )
        .where(
            WeatherHourly.at >= first,
            WeatherHourly.at < first + timedelta(days=DAYS_AHEAD),
            or_(hour >= NIGHT_STARTS, hour < NIGHT_ENDS),
        )
        .group_by(WeatherHourly.cell_id, night)
        .having(
            func.count(WeatherHourly.temp_c) >= HOURS_FOR_A_NIGHT,
            func.count(WeatherHourly.humidity_pct) >= HOURS_FOR_A_NIGHT,
        )
        .subquery()
    )
    rows = db.execute(
        select(
            WeatherCell.lat10,
            WeatherCell.lon10,
            WeatherCell.fetched_at,
            func.count(),
            func.avg(nights.c.temp),
            func.avg(nights.c.humidity),
        )
        .join(nights, nights.c.cell_id == WeatherCell.id)
        .group_by(WeatherCell.id)
        .having(func.count() >= MIN_NIGHTS)
    )
    squares = {(lat, lon): rest for lat, lon, *rest in rows}
    places, updated = [], []
    districts = db.scalars(
        select(District).options(defer(District.boundary)).order_by(District.name_en)
    )
    for district in districts:
        fetched, count, temp, humidity = squares.get(_square(district)) or (None, 0, None, None)
        if fetched:
            updated.append(fetched)
        places.append(
            {
                **place_json(district),
                "main": district.id in MAIN_PLACES,
                "nights": count,
                "nightC": _rounded(temp),
                "nightHumidity": _rounded(humidity),
            }
        )
    response.headers.update(CACHE)
    return {
        "from": today.isoformat(),
        "to": (today + timedelta(days=DAYS_AHEAD - 1)).isoformat(),
        **about(load_rules(), min(updated, default=None), WEATHER_OLD),
        "places": places,
    }


@router.get("/official-alerts")
def list_official_alerts(db: Db, response: Response, province: Province | None = None):
    """Newest first. Alerts for the whole country are part of every province's list."""
    query = select(OfficialAlert).order_by(OfficialAlert.issued_on.desc(), OfficialAlert.id.desc())
    if province:
        query = query.where(
            or_(OfficialAlert.province == province, OfficialAlert.province.is_(None))
        )
    rows = db.scalars(query.limit(ALERTS_SHOWN)).all()
    response.headers.update(CACHE)
    return {
        "province": province,
        "preview": False,
        "updatedAt": max(row.added_at for row in rows).isoformat() if rows else None,
        "alerts": [
            {
                "id": row.id,
                "province": row.province,
                "issuedOn": row.issued_on.isoformat(),
                "summary": {"en": row.summary_en, "ur": row.summary_ur},
                "source": {"name": row.source_name, "url": row.source_url},
            }
            for row in rows
        ],
    }


@router.get("/fields/{field_id}/outlook")
def read_field_outlook(field_id: UUID, user: CurrentUser, db: Db):
    return field_outlook(db, get_own_field(db, user, field_id), today_in_pakistan())
