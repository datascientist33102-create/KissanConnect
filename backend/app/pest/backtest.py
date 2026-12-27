"""Compare the risk rules with what official scouts found, using past weather.

    python -m app.pest.backtest report1.pdf report2.pdf ... [--output file.md]

For each report the score is worked out for the first day of its week. The coming days use
measured weather in place of a forecast, so real results would be a little worse. Reports of
earlier weeks in the same run count as regional pressure, as they would have at the time.
"""

import argparse
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import select

from app.db.models import CropCalendar, District
from app.db.session import new_session
from app.pest.engine import LEVELS, DayWeather, assess_risk
from app.pest.features import DAYS_AHEAD, DAYS_BACK, REPORT_DAYS, Hour, combine_weather
from app.pest.official_reports import ParsedReport, parse_report
from app.pest.rules import Pest, Rules, load_rules
from app.services.districts import crop_calendars, last_sowing
from app.services.weather import PAKISTAN

ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"


@dataclass(frozen=True)
class Case:
    pest: str
    district: str
    day: date
    score: int
    level: str
    found: bool


@dataclass(frozen=True)
class PastDay:
    """The columns of a stored day that `combine_weather` reads."""

    day: date
    temp_min_c: float | None
    temp_max_c: float | None
    rain_mm: float | None


def parse_archive(body: dict) -> list[DayWeather]:
    daily, hourly = body["daily"], body["hourly"]
    columns = ("temperature_2m_min", "temperature_2m_max", "precipitation_sum")
    days: list[Any] = [
        PastDay(date.fromisoformat(day), *(daily[name][i] for name in columns))
        for i, day in enumerate(daily["time"])
    ]
    hours = [
        Hour(datetime.fromisoformat(at).replace(tzinfo=PAKISTAN), humidity)
        for at, humidity in zip(hourly["time"], hourly["relative_humidity_2m"], strict=True)
    ]
    return combine_weather(days, hours)


def past_weather(
    places: Sequence[tuple[str, float, float]], start: date, end: date
) -> dict[str, list[DayWeather]]:
    response = httpx.get(
        ARCHIVE,
        params={
            "latitude": ",".join(str(latitude) for _, latitude, _ in places),
            "longitude": ",".join(str(longitude) for _, _, longitude in places),
            "start_date": start.isoformat(),
            "end_date": end.isoformat(),
            "daily": "temperature_2m_min,temperature_2m_max,precipitation_sum",
            "hourly": "relative_humidity_2m",
            "timezone": "Asia/Karachi",
        },
        timeout=60,
    )
    response.raise_for_status()
    body = response.json()
    results = body if isinstance(body, list) else [body]
    return {name: parse_archive(item) for (name, _, _), item in zip(places, results, strict=True)}


def replay(
    rules: Rules,
    reports: Sequence[ParsedReport],
    weather: dict[str, list[DayWeather]],
    calendars: Mapping[tuple[str, str], CropCalendar],
) -> list[Case]:
    """`calendars` holds the crop calendar of each (district, crop), as on the public map."""
    cases = []
    ordered = sorted(reports, key=lambda report: report.week_start)
    for report in ordered:
        day = report.week_start
        earlier = [
            old
            for old in ordered
            if old.week_end < day and (day - old.week_end).days <= REPORT_DAYS
        ]
        for pest in rules.for_crop(report.crop):
            for row in report.rows:
                measure = row.values.get(pest.report_measure)
                if row.district_id is None or measure is None:
                    continue
                calendar = calendars.get((row.district_id, report.crop))
                if calendar is None:
                    continue
                window = [
                    item
                    for item in weather[row.district_id]
                    if -DAYS_BACK <= (item.day - day).days < DAYS_AHEAD
                ]
                pressure, known = _pressure(pest, row.district_id, day, earlier)
                age = (day - last_sowing(calendar, day)).days
                risk = assess_risk(pest, rules, age, window, pressure, None, known)
                if risk is not None:
                    cases.append(
                        Case(pest.id, row.district_id, day, risk.score, risk.level, measure > 0)
                    )
    return cases


def _pressure(
    pest: Pest, district: str, day: date, earlier: Sequence[ParsedReport]
) -> tuple[float, int]:
    for report in reversed(earlier):
        for row in report.rows:
            if row.district_id == district and pest.report_measure in row.values:
                age = (day - report.week_end).days
                value = min(1.0, row.values[pest.report_measure] / pest.report_scale)
                return value * (1 - age / (2 * REPORT_DAYS)), 1
    return 0.0, 0


def measure_cases(cases: Sequence[Case], level: str) -> dict[str, float | int | None]:
    """How the days at or above `level` compare with what was found."""
    limit = LEVELS.index(level)
    flagged = [case for case in cases if LEVELS.index(case.level) >= limit]
    hits = sum(case.found for case in flagged)
    found = sum(case.found for case in cases)
    return {
        "flagged": len(flagged),
        "hits": hits,
        "precision": round(hits / len(flagged), 2) if flagged else None,
        "recall": round(hits / found, 2) if found else None,
    }


def brier(cases: Sequence[Case]) -> float:
    return round(sum((case.score / 100 - case.found) ** 2 for case in cases) / len(cases), 3)


def describe(rules: Rules, reports: Sequence[ParsedReport], cases: Sequence[Case]) -> str:
    lines = [
        f"# Backtest of rules {rules.version} ({rules.status})",
        "",
        "Official reports used, by last day of the week: "
        + ", ".join(sorted(report.week_end.isoformat() for report in reports))
        + ".",
        "",
        "A case is one district in one week. It counts as found when the report gives more than "
        "0% for the measure named below.",
        "",
        "| Pest | Measure | Cases | Found | Level | Flagged | Correct | Precision | Recall |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for pest in rules.pests:
        own = [case for case in cases if case.pest == pest.id]
        for level in ("watch", "warning"):
            result = measure_cases(own, level)
            show = {key: "–" if value is None else value for key, value in result.items()}
            lines.append(
                f"| {pest.name_en} | {pest.report_measure} | {len(own)} "
                f"| {sum(case.found for case in own)} | {level} or higher | {show['flagged']} "
                f"| {show['hits']} | {show['precision']} | {show['recall']} |"
            )
    lines.append("")
    for pest in rules.pests:
        own = [case for case in cases if case.pest == pest.id]
        if own:
            rate = sum(case.found for case in own) / len(own)
            lines.append(
                f"- {pest.name_en}: Brier score {brier(own)}. Always answering with the average "
                f"rate would score {round(rate * (1 - rate), 3)}; lower is better."
            )
    return "\n".join(lines) + "\n"


def main(arguments: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Compare the risk rules with official reports.")
    parser.add_argument("reports", nargs="+", type=Path)
    parser.add_argument("--output", type=Path)
    options = parser.parse_args(arguments)
    with new_session() as session:
        districts = list(session.scalars(select(District)))
        names = {district.name_en: district.id for district in districts}
        reports = [parse_report(path.read_bytes(), names) for path in options.reports]
        found = {
            (district, crop): crop_calendars(session, district, crop)
            for district in {row.district_id for report in reports for row in report.rows}
            for crop in {report.crop for report in reports}
            if district
        }
    calendars = {key: rows[0] for key, rows in found.items() if rows}
    start = min(report.week_start for report in reports) - timedelta(days=DAYS_BACK + 1)
    end = max(report.week_start for report in reports) + timedelta(days=DAYS_AHEAD)
    used = {district for district, _ in found}
    places = [(d.id, d.latitude, d.longitude) for d in districts if d.id in used]
    rules = load_rules()
    cases = replay(rules, reports, past_weather(places, start, end), calendars)
    text = describe(rules, reports, cases)
    if options.output:
        options.output.write_text(text, encoding="utf-8", newline="\n")
    print(text)


if __name__ == "__main__":
    main()
