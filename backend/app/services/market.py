"""Mandi (market) prices from AMIS, stored with history in PostgreSQL."""

import logging
import re
import time
from datetime import UTC, datetime, timedelta
from statistics import median
from typing import Any
from urllib.parse import urljoin
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.models import MandiRate

logger = logging.getLogger("app.market")
STALE_AFTER = timedelta(hours=48)
PAKISTAN = ZoneInfo("Asia/Karachi")
AMIS_URL = "http://www.amis.pk/"  # its https does not work
PAGE_PAUSE = 0.7  # between two pages, to be a polite guest
MAX_FAILED_PAGES = 3  # in a row: then the site is down, and asking for the rest is pointless
MAX_SPREAD = 3  # a highest price above this many times the lowest one is a typing error
MIN_MARKETS = 5  # needed before a price can be called out of line with other markets
_sleep = time.sleep

# The crops shown: number on AMIS -> its name there, and our name. The name is
# compared on every read, so a renumbered list cannot put a price under the wrong crop.
# Fruit sold by the hundred pieces stays out: markets mix pieces, kilos and crates there.
CROPS: dict[int, tuple[str, str]] = {
    1: ("Wheat", "Wheat"),
    53: ("Wheat Straw", "Wheat straw"),
    3: ("Rice Basmati Super (New)", "Rice, Basmati Super (new)"),
    57: ("Rice Basmati Super (Old)", "Rice, Basmati Super (old)"),
    4: ("Rice (IRRI)", "Rice, IRRI"),
    5: ("Paddy Basmati", "Paddy, Basmati"),
    112: ("Paddy Kainat", "Paddy, Kainat"),
    6: ("Paddy (IRRI)", "Paddy, IRRI"),
    49: ("Seed Cotton(Phutti)", "Seed cotton (phutti)"),
    50: ("Banola", "Cottonseed (banola)"),
    51: ("Banola Cake", "Cottonseed cake (khal)"),
    17: ("Maize", "Maize"),
    18: ("Millet", "Millet (bajra)"),
    19: ("Sorghum", "Sorghum (jowar)"),
    138: ("Barley", "Barley"),
    20: ("RapeSeed (Torya)", "Rapeseed (toria)"),
    117: ("Canola", "Canola"),
    122: ("Mustard seed", "Mustard seed"),
    118: ("Sesame", "Sesame"),
    116: ("Sunflower", "Sunflower"),
    63: ("Groundnut", "Groundnut"),
    9: ("Gram Black Bareek", "Gram, black"),
    8: ("Gram White Bareek", "Gram, white"),
    11: ("Moong", "Moong"),
    13: ("Mash", "Mash"),
    15: ("Masoor Whole(local)", "Masoor"),
    7: ("Sugar", "Sugar"),
    65: ("Jaggery", "Jaggery (gur)"),
    52: ("Green Fodder", "Green fodder"),
    21: ("Potato Fresh", "Potato, fresh"),
    22: ("Potato Store", "Potato, stored"),
    23: ("Onion", "Onion"),
    26: ("Tomato", "Tomato"),
    24: ("Garlic (China)", "Garlic, China"),
    73: ("Garlic (Local)", "Garlic, local"),
    25: ("Ginger(China)", "Ginger, China"),
    84: ("Green Chilli", "Green chilli"),
    29: ("Red Chilli Whole (Dry)", "Red chilli, dry"),
    28: ("Brinjal", "Brinjal"),
    30: ("Lady Finger/Okra", "Okra"),
    34: ("Cauliflower", "Cauliflower"),
    64: ("Cabbage", "Cabbage"),
    35: ("Peas", "Peas"),
    38: ("Carrot", "Carrot"),
    42: ("Banana(DOZEN)", "Banana"),
    43: ("Guava", "Guava"),
}
# Names that AMIS shortens or runs together in a way that splitting at capitals does not mend.
MARKETS = {
    "TTSingh": "Toba Tek Singh",
    "DGKHAN": "Dera Ghazi Khan",
    "BahawalPur": "Bahawalpur",
    "BahawalNagar": "Bahawalnagar",
    "KabirWala": "Kabirwala",
    "ArifWala": "Arifwala",
    "PakPattan": "Pakpattan",
    "DunyaPur": "Dunyapur",
    "JamPur": "Jampur",
    "RajanPur": "Rajanpur",
    "MuzafarGhar": "Muzaffargarh",
    "Bhakhar": "Bhakkar",
    "MandiBahaudin": "Mandi Bahauddin",
    "Chistian": "Chishtian",
    "Fortabas": "Fort Abbas",
    "Kahrorpacca": "Kahror Pacca",
    "TALAGANG": "Talagang",
    "Taunsasharif": "Taunsa Sharif",
    "Kotradhakishan": "Kot Radha Kishan",
    "Sraialamgir": "Sarai Alamgir",
    "Sanglahill": "Sangla Hill",
    "ChackJhumra": "Chak Jhumra",
    "kotmoman": "Kot Momin",
}


class MarketSourceError(Exception):
    pass


def _clean(value: str) -> str:
    return " ".join(value.split())


def _text(soup: BeautifulSoup, element_id: str) -> str:
    element = soup.find(id=element_id)
    return _clean(element.get_text(" ", strip=True)) if element else ""


def _market(cell: str) -> str:
    name = re.sub(r"^\d+\s*", "", cell)
    return MARKETS.get(name) or re.sub(r"(?<=[a-z])(?=[A-Z])", " ", name)


def _number(cell: str) -> float | None:
    cell = cell.replace(",", "")
    return float(cell) if re.fullmatch(r"\d+(\.\d+)?", cell) else None


def _believable(rates: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Leave out typing errors of the source: 850 to 9500 for wheat, or ten times the others."""
    kept = [r for r in rates if 0 < r["low"] <= r["price"] <= r["high"] <= MAX_SPREAD * r["low"]]
    if len(kept) < MIN_MARKETS:
        return kept
    middle = median(r["price"] for r in kept)
    return [r for r in kept if middle / MAX_SPREAD <= r["price"] <= middle * MAX_SPREAD]


def parse_crop_page(html: str, label: str, crop: str) -> tuple[list[dict[str, Any]], int]:
    """The fair price (FQP) of one crop in every market that reported, and how many were left out.
    A page with another crop, unit or layout is refused: a wrong price is worse than none."""
    soup = BeautifulSoup(html, "html.parser")
    shown = re.sub(r"\s*\([^()A-Za-z]+\)$", "", _text(soup, "ctl00_cphPage_lblMsg"))  # Urdu name
    if shown != label:
        raise MarketSourceError(f"AMIS shows {shown[:40]!r} where {label!r} is expected")
    if "Rs/100Kg" not in _text(soup, "ctl00_cphPage_lblquintal"):
        raise MarketSourceError(f"AMIS changed the unit of {label!r}")
    unit = "dozen" if "DOZEN" in label else "100 kg"
    for table in soup.find_all("table"):
        first = table.find("tr", recursive=False)
        cells = [_clean(c.get_text(" ", strip=True)) for c in first.find_all("td")] if first else []
        dated = re.fullmatch(r"Dated:\s*(\d{2}-\d{2}-\d{4})", cells[0]) if cells else None
        if dated and cells[2:5] == ["Min", "Max", "FQP"]:
            break
    else:
        raise MarketSourceError(f"No price table on the AMIS page of {label!r}")
    reported = datetime.strptime(dated.group(1), "%d-%m-%Y").date()
    rates = []
    for row in table.find_all("tr", recursive=False)[1:]:
        cells = [_clean(cell.get_text(" ", strip=True)) for cell in row.find_all("td")]
        if len(cells) < 5:
            continue
        low, high, price = (_number(cell) for cell in cells[2:5])
        if low is None or high is None or price is None:
            continue  # "-": this market has not reported
        rates.append(
            {
                "market": _market(cells[0]),
                "crop": crop,
                "unit": unit,
                "low": low,
                "high": high,
                "price": price,
                "reported_on": reported,
            }
        )
    kept = _believable(rates)
    return kept, len(rates) - len(kept)


def store_rates(db: Session, rates: list[dict[str, Any]], fetched_at: datetime) -> int:
    today = fetched_at.astimezone(PAKISTAN).date()
    rows = {
        (rate["market"], rate["crop"], rate["unit"], rate["reported_on"]): {
            "market": rate["market"],
            "crop": rate["crop"],
            "unit": rate["unit"],
            "price": rate["price"],
            "reported_on": rate["reported_on"],
            "fetched_at": fetched_at,
            "source_url": AMIS_URL,
        }
        for rate in rates
        if rate["reported_on"] <= today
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
    return len(rows)


def fetch_page(client: httpx.Client, number: int) -> str:
    try:
        response = client.get(
            urljoin(AMIS_URL, "ViewPrices.aspx"),
            params={"searchType": 0, "commodityId": number},
        )
        response.raise_for_status()
        return response.text
    except httpx.HTTPError as exc:
        raise MarketSourceError(f"AMIS request failed: {exc!r}") from exc


def ingest_mandi(db: Session) -> dict[str, int]:
    """Read one page per crop. A failed run changes nothing; earlier prices stay and get old."""
    rates: list[dict[str, Any]] = []
    left_out = failed = in_a_row = 0
    problem: MarketSourceError | None = None
    with httpx.Client(
        timeout=25,
        follow_redirects=True,
        headers={"User-Agent": "farm-tools/1.0", "Accept": "text/html"},
    ) as client:
        for position, (number, (label, crop)) in enumerate(CROPS.items()):
            if position:
                _sleep(PAGE_PAUSE)
            try:
                found, odd = parse_crop_page(fetch_page(client, number), label, crop)
            except MarketSourceError as exc:
                logger.warning("mandi page failed", extra={"crop": crop, "reason": str(exc)})
                problem = exc
                failed += 1
                in_a_row += 1
                if in_a_row == MAX_FAILED_PAGES:
                    break
                continue
            in_a_row = 0
            rates += found
            left_out += odd
    if problem and not rates:
        raise problem
    stored = store_rates(db, rates, datetime.now(UTC))
    return {"stored": stored, "left_out": left_out, "failed_pages": failed}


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
        "source": AMIS_URL,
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
