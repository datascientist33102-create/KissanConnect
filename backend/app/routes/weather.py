import httpx
from fastapi import APIRouter, Query

from app.errors import ApiError
from app.services.weather import LOCATIONS, get_forecast

router = APIRouter(prefix="/api/weather", tags=["weather"])


@router.get("")
async def weather(district: str = Query(..., min_length=2, max_length=80)):
    if district not in LOCATIONS:
        raise ApiError(400, "unknown_location", "Choose one of the supported forecast locations.")
    try:
        return await get_forecast(district)
    except (httpx.HTTPError, ValueError) as exc:
        raise ApiError(
            502, "weather_unavailable", "Weather provider is temporarily unavailable."
        ) from exc
