import logging
import re
from datetime import UTC, datetime, timedelta

import httpx
from bs4 import BeautifulSoup

from app.settings import settings

logger = logging.getLogger("app.market")

_snapshot: dict = {"rates": [], "fetchedAt": None, "error": None}
_cache_time: datetime | None = None
_cache_for = timedelta(minutes=30)
STALE_AFTER = timedelta(hours=48)


def _clean(value: str) -> str:
    return " ".join(value.split())


def _number(value: str) -> float | None:
    match = re.search(r"-?\d[\d,]*(?:\.\d+)?", value)
    return float(match.group(0).replace(",", "")) if match else None


def parse_amis_tables(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    rates = {}
    for table in soup.find_all("table"):
        rows = table.find_all("tr")
        header_index = next(
            (
                index
                for index, row in enumerate(rows)
                if re.search(
                    r"commodity|crop|item|product", _clean(row.get_text(" ", strip=True)), re.I
                )
                and re.search(r"price|rate|fqp", _clean(row.get_text(" ", strip=True)), re.I)
            ),
            None,
        )
        if header_index is None:
            continue
        headers = [
            re.sub(r"[^a-z0-9%/ ]", "", _clean(cell.get_text(" ", strip=True)).lower())
            for cell in rows[header_index].find_all(["th", "td"])
        ]
        crop_index = next(
            (i for i, h in enumerate(headers) if re.search(r"commodity|crop|item|product", h)), None
        )
        market_index = next(
            (i for i, h in enumerate(headers) if re.search(r"market|mandi|city|district", h)), None
        )
        district_index = next((i for i, h in enumerate(headers) if "district" in h), None)
        price_index = next(
            (
                i
                for i, h in enumerate(headers)
                if re.search(r"fqp|fair quality|average|avg|modal", h)
            ),
            None,
        )
        if price_index is None:
            price_index = next(
                (
                    i
                    for i, h in enumerate(headers)
                    if re.search(r"price|rate", h) and not re.search(r"min|max|arrival", h)
                ),
                None,
            )
        if crop_index is None or price_index is None:
            continue
        previous_heading = table.find_previous(re.compile(r"^h[1-4]$"))
        heading_text = (
            _clean(previous_heading.get_text(" ", strip=True)) if previous_heading else ""
        )
        fallback_match = re.search(
            r"Lahore|Faisalabad|Multan|Gujranwala|Rawalpindi|Sargodha|Bahawalpur|Sahiwal|Okara|Sheikhupura|Karachi|Peshawar|Quetta|Islamabad",
            heading_text,
            re.I,
        )
        fallback_market = fallback_match.group(0) if fallback_match else ""
        unit_index = next((i for i, h in enumerate(headers) if "unit" in h), None)
        date_index = next(
            (i for i, h in enumerate(headers) if re.search(r"date|reported", h)), None
        )
        for row in rows[header_index + 1 :]:
            cells = [_clean(cell.get_text(" ", strip=True)) for cell in row.find_all(["th", "td"])]
            if max(crop_index, price_index) >= len(cells):
                continue
            crop, price = cells[crop_index], cells[price_index]
            market = (
                cells[market_index]
                if market_index is not None and market_index < len(cells)
                else fallback_market
            )
            numeric = _number(price)
            if not crop or not market or numeric is None:
                continue
            rate = {
                "market": market,
                "crop": crop,
                "price": price,
                "priceNumeric": numeric,
                "unit": cells[unit_index]
                if unit_index is not None and unit_index < len(cells)
                else "",
                "reportedDate": cells[date_index]
                if date_index is not None and date_index < len(cells)
                else "",
            }
            if district_index is not None and district_index < len(cells):
                rate["district"] = cells[district_index]
            rates[f"{market}|{crop}|{rate['unit']}".lower()] = rate
    return list(rates.values())


def _with_status(snapshot: dict, now: datetime) -> dict:
    fetched = datetime.fromisoformat(snapshot["fetchedAt"]) if snapshot["fetchedAt"] else None
    age = now - fetched if fetched else None
    if not snapshot["rates"]:
        status = "unavailable"
    elif snapshot["error"] or age is None or age > STALE_AFTER:
        status = "stale"
    else:
        status = "available"
    return {**snapshot, "status": status, "ageSeconds": int(age.total_seconds()) if age else None}


async def get_current_rates() -> dict:
    global _cache_time, _snapshot
    now = datetime.now(UTC)
    if _cache_time and now - _cache_time < _cache_for:
        return _with_status(_snapshot, now)
    _cache_time = now
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
            response = await client.get(
                settings.amis_url,
                headers={
                    "User-Agent": "KissanConnect/2.0 public market reader",
                    "Accept": "text/html",
                },
            )
            response.raise_for_status()
        rates = parse_amis_tables(response.text)
        if rates:
            _snapshot = {"rates": rates, "fetchedAt": now.isoformat(), "error": None}
        else:
            logger.warning("no recognised price table on the AMIS page")
            _snapshot = {**_snapshot, "error": "source_format_changed"}
    except httpx.HTTPError as exc:
        # Clients get a stable code; the exception text stays in the log.
        logger.warning("AMIS request failed", extra={"reason": repr(exc)})
        _snapshot = {**_snapshot, "error": "source_unreachable"}
    return _with_status(_snapshot, now)
