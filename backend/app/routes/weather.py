from typing import Annotated

from fastapi import APIRouter, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import defer

from app.db.models import District
from app.db.session import Db
from app.errors import ApiError
from app.services.advisor_store import client_network
from app.services.rate_limit import SlidingWindowRateLimiter
from app.services.weather import WeatherUnavailable, forecast

router = APIRouter(prefix="/api/v1/weather", tags=["weather"])
# New grid cells cost a provider call, so stop one client from walking the whole map.
weather_limiter = SlidingWindowRateLimiter(limit=60, window_ms=15 * 60 * 1000)

Latitude = Annotated[float | None, Query(ge=23.5, le=37.2)]
Longitude = Annotated[float | None, Query(ge=60.8, le=77.9)]


@router.get("/districts")
def districts(db: Db):
    rows = db.scalars(select(District).options(defer(District.boundary)).order_by(District.name_en))
    return {
        "districts": [
            {"id": d.id, "en": d.name_en, "ur": d.name_ur, "lat": d.latitude, "lon": d.longitude}
            for d in rows
        ]
    }


@router.get("")
def weather(
    request: Request,
    db: Db,
    district: Annotated[str | None, Query(max_length=40)] = None,
    lat: Latitude = None,
    lon: Longitude = None,
):
    host = request.client.host if request.client else "unknown"
    wait = weather_limiter.consume(client_network(host))
    if wait is not None:
        raise ApiError(
            429, "rate_limited", "Too many requests.", headers={"Retry-After": str(wait)}
        )
    if district is not None:
        place = db.get(District, district)
        if place is None:
            raise ApiError(404, "unknown_location", "Choose a district from the list.")
        lat, lon = place.latitude, place.longitude
    if lat is None or lon is None:
        raise ApiError(422, "invalid_request", "Choose a district or share your location.")
    try:
        return forecast(db, lat, lon)
    except WeatherUnavailable as exc:
        raise ApiError(502, "weather_unavailable", "Weather is temporarily unavailable.") from exc
