import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx

LOCATION_FILE = Path(__file__).resolve().parents[1] / "data" / "weather-locations.json"
LOCATIONS = json.loads(LOCATION_FILE.read_text(encoding="utf-8"))
WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
_cache: dict[str, tuple[datetime, dict]] = {}
CACHE_TTL = timedelta(minutes=15)


async def get_forecast(district: str) -> dict:
    location = LOCATIONS.get(district)
    if not location:
        raise ValueError("Choose a supported forecast location.")
    now = datetime.now(UTC)
    cached = _cache.get(district)
    if cached and now - cached[0] < CACHE_TTL:
        return {
            "district": district,
            "data": cached[1],
            "fetchedAt": cached[0].isoformat(),
            "cached": True,
            "stale": False,
        }
    params = {
        "latitude": location["latitude"],
        "longitude": location["longitude"],
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
        "timezone": "Asia/Karachi",
        "forecast_days": 5,
    }
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(WEATHER_URL, params=params)
            response.raise_for_status()
            data = response.json()
    except httpx.HTTPError:
        if cached:
            return {
                "district": district,
                "data": cached[1],
                "fetchedAt": cached[0].isoformat(),
                "cached": True,
                "stale": True,
            }
        raise
    _cache[district] = (now, data)
    return {
        "district": district,
        "data": data,
        "fetchedAt": now.isoformat(),
        "cached": False,
        "stale": False,
    }
