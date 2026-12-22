from fastapi import APIRouter, HTTPException, Query

from app.services.weather import LOCATIONS, get_forecast

router = APIRouter(prefix="/api/weather", tags=["weather"])


@router.get("")
async def weather(district: str = Query(..., min_length=2, max_length=80)):
    if district not in LOCATIONS:
        raise HTTPException(
            status_code=400, detail="Choose one of the supported forecast locations."
        )
    try:
        return await get_forecast(district)
    except Exception as exc:
        raise HTTPException(
            status_code=502, detail="Weather provider is temporarily unavailable."
        ) from exc
