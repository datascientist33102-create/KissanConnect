"""Mandi (market) prices from AMIS, stored with history in PostgreSQL."""

import logging
import re
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.models import MandiRate
from app.settings import settings

logger = logging.getLogger("app.market")
STALE_AFTER = timedelta(hours=48)
PAKISTAN = ZoneInfo("Asia/Karachi")
_DATE_FORMATS = ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%b-%Y", "%d %b %Y", "%d %B %Y")


class MarketSourceError(Exception):
    pass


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


def parse_report_date(value: str) -> date | None:
    for pattern in _DATE_FORMATS:
        try:
            return datetime.strptime(value.strip(), pattern).date()
        except ValueError:
            continue
    return None


def store_rates(db: Session, rates: list[dict], fetched_at: datetime) -> dict[str, int]:
    """Keep complete rows only: a price without a unit or a date cannot be compared."""
    today = fetched_at.astimezone(PAKISTAN).date()
    rows: dict[tuple, dict[str, Any]] = {}
    for rate in rates:
        reported = parse_report_date(rate["reportedDate"])
        if not rate["unit"] or reported is None or reported > today or rate["priceNumeric"] <= 0:
            continue
        key = (rate["market"], rate["crop"], rate["unit"], reported)
        rows[key] = {
            "market": rate["market"],
            "district": rate.get("district"),
            "crop": rate["crop"],
            "unit": rate["unit"],
            "price": rate["priceNumeric"],
            "reported_on": reported,
            "fetched_at": fetched_at,
            "source_url": settings.amis_url,
        }
    if rows:
        statement = insert(MandiRate).values(list(rows.values()))
        db.execute(
            statement.on_conflict_do_update(
                constraint="uq_mandi_rates_row",
                set_={
                    "price": statement.excluded.price,
                    "fetched_at": statement.excluded.fetched_at,
                },
            )
        )
    return {"stored": len(rows), "skipped": len(rates) - len(rows)}


def fetch_page() -> str:
    try:
        response = httpx.get(
            settings.amis_url,
            timeout=25,
            follow_redirects=True,
            headers={
                "User-Agent": "KissanConnect/2.0 public market reader",
                "Accept": "text/html",
            },
        )
        response.raise_for_status()
        return response.text
    except httpx.HTTPError as exc:
        raise MarketSourceError(f"AMIS request failed: {exc!r}") from exc


def ingest_mandi(db: Session) -> dict[str, int]:
    """Daily job. A failed run changes nothing; earlier prices stay and become stale."""
    rates = parse_amis_tables(fetch_page())
    if not rates:
        raise MarketSourceError("No recognised price table on the AMIS page")
    return store_rates(db, rates, datetime.now(UTC))


def latest_rates(db: Session) -> dict:
    newest = select(
        MandiRate,
        func.row_number()
        .over(
            partition_by=(MandiRate.market, MandiRate.crop, MandiRate.unit),
            order_by=MandiRate.reported_on.desc(),
        )
        .label("position"),
    ).subquery()
    rows = db.execute(
        select(newest).where(newest.c.position == 1).order_by(newest.c.market, newest.c.crop)
    ).all()
    last_fetch = db.scalar(select(func.max(MandiRate.fetched_at)))
    if last_fetch is None:
        status = "unavailable"
    else:
        status = "stale" if datetime.now(UTC) - last_fetch > STALE_AFTER else "available"
    return {
        "status": status,
        "source": settings.amis_url,
        "fetchedAt": last_fetch.isoformat() if last_fetch else None,
        "rates": [
            {
                "market": row.market,
                "district": row.district,
                "crop": row.crop,
                "unit": row.unit,
                "price": float(row.price),
                "reportedOn": row.reported_on.isoformat(),
            }
            for row in rows
        ],
    }


def rate_history(db: Session, market: str, crop: str, unit: str, days: int) -> list[dict]:
    since = datetime.now(PAKISTAN).date() - timedelta(days=days)
    rows = db.execute(
        select(MandiRate.reported_on, MandiRate.price)
        .where(
            MandiRate.market == market,
            MandiRate.crop == crop,
            MandiRate.unit == unit,
            MandiRate.reported_on >= since,
        )
        .order_by(MandiRate.reported_on)
    )
    return [{"date": row.reported_on.isoformat(), "price": float(row.price)} for row in rows]
