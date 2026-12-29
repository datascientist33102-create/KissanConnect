"""Measured daily temperatures of the last years, for the weather squares where cotton grows.

The archive is asked once for the first years of a square and then once a day for the newest
day. The free service counts a long period as many calls, so the first loads are spread out.
"""

import logging
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any, Protocol

import httpx
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.models import WeatherCell, WeatherDaily, WeatherHistory
from app.pest.cotton import AVERAGE_YEARS
from app.services import weather
from app.services.weather import (
    BATCH,
    FORECAST_DAYS,
    PAKISTAN,
    PAST_DAYS,
    Place,
    WeatherUnavailable,
)

logger = logging.getLogger("app.weather")
Temperatures = dict[date, tuple[float, float]]
# The archive is complete after five days. The forecast service covers the last seven.
ARCHIVE_DELAY = timedelta(days=6)
ASK_AGAIN = timedelta(hours=6)
# Four years count as up to about 105 calls. 60 squares a day stay well below the free 10,000,
# with the 1,300 of the forecasts; 10 in one run stay below the limits for a minute and an hour.
FIRST_LOADS_PER_RUN = 10
FIRST_LOADS_PER_DAY = 60


class Archive(Protocol):
    def fetch_many(
        self, places: Sequence[Place], first: date, last: date
    ) -> list[Temperatures]: ...


class OpenMeteoArchive:
    """Same source and licence as the forecast (CC BY 4.0, non-commercial use)."""

    _endpoint = "https://archive-api.open-meteo.com/v1/archive"

    def fetch_many(self, places: Sequence[Place], first: date, last: date) -> list[Temperatures]:
        params: dict[str, Any] = {
            "latitude": ",".join(str(latitude) for latitude, _ in places),
            "longitude": ",".join(str(longitude) for _, longitude in places),
            "start_date": first.isoformat(),
            "end_date": last.isoformat(),
            "daily": "temperature_2m_min,temperature_2m_max",
            "timezone": "Asia/Karachi",
        }
        for attempt in range(weather.RETRIES + 1):
            try:
                response = httpx.get(
                    self._endpoint,
                    params=params,
                    headers={"User-Agent": "farm-tools/1.0"},
                    timeout=30 + 2 * len(places),
                )
            except httpx.HTTPError as exc:
                raise WeatherUnavailable(repr(exc)) from exc
            if response.status_code in weather._RETRY_STATUS and attempt < weather.RETRIES:
                weather._sleep(weather._retry_after(response, attempt))
                continue
            try:
                response.raise_for_status()
                body = response.json()
                answers = body if isinstance(body, list) else [body]
                if len(answers) != len(places):
                    raise ValueError("wrong number of places")
                return [self.parse(answer) for answer in answers]
            except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
                raise WeatherUnavailable(repr(exc)) from exc
        raise AssertionError("unreachable")  # the loop always returns or raises

    def parse(self, body: dict) -> Temperatures:
        """Days without both values are left out: a gap stays visible as a gap."""
        daily = body["daily"]
        return {
            date.fromisoformat(day): (low, high)
            for day, low, high in zip(
                daily["time"],
                daily["temperature_2m_min"],
                daily["temperature_2m_max"],
                strict=True,
            )
            if low is not None and high is not None
        }


archive: Archive = OpenMeteoArchive()


def history_start(today: date) -> date:
    """Enough for a season that began last year and for the average of three years."""
    return date(today.year - AVERAGE_YEARS, 1, 1)


def load_history(session: Session, cells: Sequence[WeatherCell], today: date) -> dict[str, int]:
    """Fetch what is missing for these squares, the first ones first.

    Every answer is saved at once. Raises only when the archive answered nothing at all.
    """
    now = datetime.now(UTC)
    until = today - ARCHIVE_DELAY
    counts = {"first_loads": 0, "updated": 0, "failed": 0}
    ready = [
        cell
        for cell in cells
        if cell.history_checked_at is None or now - cell.history_checked_at >= ASK_AGAIN
    ]
    last_day = WeatherCell.history_loaded_at > now - timedelta(days=1)
    used = session.scalar(select(func.count()).select_from(WeatherCell).where(last_day)) or 0
    room = min(FIRST_LOADS_PER_RUN, max(0, FIRST_LOADS_PER_DAY - used))
    new = [cell for cell in ready if cell.history_until is None]
    counts["waiting"] = max(0, len(new) - room)

    groups: dict[date, list[WeatherCell]] = {}
    for cell in ready:
        if cell.history_until is not None and cell.history_until < until:
            groups.setdefault(cell.history_until + timedelta(days=1), []).append(cell)
    batches = [("first_loads", history_start(today), new[:room])] if new[:room] else []
    for first, late in sorted(groups.items()):
        batches += [
            ("updated", first, late[start : start + BATCH]) for start in range(0, len(late), BATCH)
        ]
    for kind, first, batch in batches:
        try:
            answers = archive.fetch_many(
                [(cell.lat10 / 10, cell.lon10 / 10) for cell in batch], first, until
            )
        except WeatherUnavailable as exc:
            logger.warning("weather archive failed", extra={"reason": str(exc)})
            counts["failed"] += len(batch)
            continue
        for cell, days in zip(batch, answers, strict=True):
            _store(session, cell, days, now)
        session.commit()
        counts[kind] += len(batch)
    if counts["failed"] and not counts["first_loads"] + counts["updated"]:
        raise WeatherUnavailable("the weather archive does not answer")
    return counts


def _store(session: Session, cell: WeatherCell, days: Temperatures, now: datetime) -> None:
    cell.history_checked_at = now
    if not days:  # late: asked again in some hours
        return
    session.execute(
        insert(WeatherHistory)
        .values(
            [
                {"cell_id": cell.id, "day": day, "temp_min_c": low, "temp_max_c": high}
                for day, (low, high) in days.items()
            ]
        )
        .on_conflict_do_nothing()
    )
    cell.history_loaded_at = cell.history_loaded_at or now
    cell.history_until = max(days)


def purge_history(session: Session, today: date) -> None:
    session.execute(delete(WeatherHistory).where(WeatherHistory.day < history_start(today)))


def cell_temperatures(
    session: Session, cell: WeatherCell, today: date
) -> tuple[Temperatures, Temperatures]:
    """Measured days before today, and the forecast from today on.

    A stored forecast counts as measured only if the square was fetched again after that day.
    """
    past = {
        day: (low, high)
        for day, low, high in session.execute(
            select(WeatherHistory.day, WeatherHistory.temp_min_c, WeatherHistory.temp_max_c).where(
                WeatherHistory.cell_id == cell.id, WeatherHistory.day < today
            )
        ).tuples()
    }
    forecast: Temperatures = {}
    if cell.fetched_at is None:
        return past, forecast
    fetched = cell.fetched_at.astimezone(PAKISTAN).date()
    rows = session.execute(
        select(WeatherDaily.day, WeatherDaily.temp_min_c, WeatherDaily.temp_max_c).where(
            WeatherDaily.cell_id == cell.id,
            WeatherDaily.day >= fetched - timedelta(days=PAST_DAYS),
            WeatherDaily.day < fetched + timedelta(days=FORECAST_DAYS),
        )
    ).tuples()
    for day, low, high in rows:
        if low is None or high is None:
            continue
        if day >= today:
            forecast[day] = (low, high)
        elif day < fetched:
            past.setdefault(day, (low, high))
    return past, forecast
