"""Compare what was forecast with what was found, per pest, district and week.

Three rules keep the comparison honest:
- A forecast counts only if it was made before the finding. A later one is never used.
- No answer means "not known". Only somebody who looked can say "not found".
- One farmer counts once in a week, and one answer counts for one warning.

Weeks follow the official reports: 1 to 7, 8 to 14, 15 to 21, 22 to 28 and the rest of a month.
"""

from calendar import monthrange
from collections import defaultdict
from collections.abc import Collection, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    Alert,
    District,
    FarmerReport,
    Field,
    FieldCheck,
    ForecastComparison,
    OfficialReport,
    OfficialReportRow,
    RiskOutlook,
)
from app.pest.engine import LEVELS
from app.pest.rules import Pest, Rules
from app.services.checks import ANSWER_DAYS
from app.services.weather import PAKISTAN

# Fewer cases say nothing yet, so no percentage is given.
MIN_CASES = 30
# The answers of fewer farmers in one district and week are never shown.
MIN_FARMERS = 5
# If the worker was off on the first day of a week, the outlook of these days before it is used.
FORECAST_AGE_DAYS = 2
SERIOUS = LEVELS[LEVELS.index("warning") :]
FORECASTS = ("pest_forecast", "disease_forecast")

Key = tuple[str, date]  # district and first day of the week


def week_of(day: date) -> tuple[date, date]:
    start = day.replace(day=1 + 7 * ((day.day - 1) // 7))
    last = monthrange(day.year, day.month)[1]
    return start, min(start + timedelta(days=6), day.replace(day=last))


def season_of(day: date) -> str:
    """The farming year from July to June, such as 2026-27."""
    year = day.year if day.month >= 7 else day.year - 1
    return f"{year}-{(year + 1) % 100:02d}"


@dataclass(frozen=True)
class Answer:
    """Somebody looked for the pest in one field."""

    field_id: UUID
    user_id: UUID
    district_id: str
    day: date
    at: datetime
    found: bool
    alert_id: UUID | None = None
    by_expert: bool = False


@dataclass(frozen=True)
class Warned:
    """A warning that a farmer got about this pest."""

    id: UUID
    field_id: UUID
    district_id: str
    at: datetime

    @property
    def day(self) -> date:
        return self.at.astimezone(PAKISTAN).date()


@dataclass(frozen=True)
class Forecast:
    score: int
    level: str
    made_on: date
    made_at: datetime
    rule_version: str


@dataclass
class Week:
    official: float | None = None
    answers: list[Answer] = field(default_factory=list)
    warnings: list[Warned] = field(default_factory=list)


def compare(db: Session, pest: Pest, first: date, today: date) -> list[ForecastComparison]:
    """Every finished week from `first` on in which something was found out or warned about."""
    answers, warnings = _answers(db, pest, first), _warnings(db, pest, first)
    weeks: dict[Key, Week] = defaultdict(Week)
    for (district, start), percent in _official(db, pest, first).items():
        weeks[district, start].official = percent
    for answer in answers:
        weeks[answer.district_id, week_of(answer.day)[0]].answers.append(answer)
    for warning in warnings:
        weeks[warning.district_id, week_of(warning.day)[0]].warnings.append(warning)
    weeks = {key: week for key, week in weeks.items() if week_of(key[1])[1] < today}
    forecasts = _forecasts(db, pest, weeks.keys())
    replies = match_answers(warnings, answers)
    by_district: dict[str, list[Warned]] = defaultdict(list)
    for warning in warnings:
        by_district[warning.district_id].append(warning)
    return [
        _row(pest, key, weeks[key], forecasts.get(key), replies, by_district[key[0]])
        for key in sorted(weeks)
    ]


def match_answers(
    warnings: Sequence[Warned], answers: Sequence[Answer]
) -> dict[UUID, list[Answer]]:
    """Give each answer to one warning: the one it was meant for, or else the newest before it."""
    by_field: dict[UUID, list[Warned]] = defaultdict(list)
    for warning in sorted(warnings, key=lambda item: item.at):
        by_field[warning.field_id].append(warning)
    replies: dict[UUID, list[Answer]] = defaultdict(list)
    for answer in answers:
        open_ones = [
            warning
            for warning in by_field[answer.field_id]
            if warning.at <= answer.at and (answer.day - warning.day).days <= ANSWER_DAYS
        ]
        if open_ones:
            meant = next((item for item in open_ones if item.id == answer.alert_id), open_ones[-1])
            replies[meant.id].append(answer)
    return replies


def _row(
    pest: Pest,
    key: Key,
    week: Week,
    forecast: Forecast | None,
    replies: dict[UUID, list[Answer]],
    district_warnings: Sequence[Warned],
) -> ForecastComparison:
    district, start = key
    # An answer from before the forecast was made cannot test it.
    known = [item for item in week.answers if forecast is None or item.at >= forecast.made_at]
    asked = {item.user_id for item in known if not item.by_expert}
    found = [item for item in known if item.found]
    moments = [item.at for item in found]
    if week.official:
        moments.append(datetime.combine(start, time(), PAKISTAN))
    earlier = moments and any(
        warning.at < min(moments) and (min(moments) - warning.at).days <= ANSWER_DAYS
        for warning in district_warnings
    )
    leads = []
    answered = 0
    for warning in week.warnings:
        reply = replies.get(warning.id, [])
        answered += bool(reply)
        days = [(item.day - warning.day).days for item in reply if item.found]
        if days:
            leads.append(min(days))
    return ForecastComparison(
        pest=pest.id,
        district_id=district,
        week_start=start,
        week_end=week_of(start)[1],
        season=season_of(start),
        score=forecast.score if forecast else None,
        level=forecast.level if forecast else None,
        rule_version=forecast.rule_version if forecast else None,
        official_pct=week.official,
        farmers=len(asked),
        farmers_found=len(asked & {item.user_id for item in found}),
        expert_confirmed=any(item.by_expert for item in found),
        warned=bool(earlier) or (forecast is not None and forecast.level in SERIOUS),
        warnings=len(week.warnings),
        answered=answered,
        confirmed=len(leads),
        lead_days=sum(leads),
    )


# --- Reading what is stored ------------------------------------------------------------


def _midnight(day: date) -> datetime:
    return datetime.combine(day, time(), PAKISTAN)


def _official(db: Session, pest: Pest, first: date) -> dict[Key, float]:
    rows = db.execute(
        select(OfficialReportRow.district_id, OfficialReport.week_start, OfficialReportRow.values)
        .join(OfficialReport)
        .where(
            OfficialReportRow.status == "approved",
            OfficialReportRow.district_id.is_not(None),
            OfficialReport.crop == pest.crop,
            OfficialReport.week_start >= first,
        )
    )
    found: dict[Key, float] = {}
    for district, week_start, values in rows:
        percent = values.get(pest.report_measure)
        if percent is not None:
            key = (district, week_of(week_start)[0])
            found[key] = max(percent, found.get(key, 0))
    return found


def _answers(db: Session, pest: Pest, first: date) -> list[Answer]:
    checks = db.execute(
        select(
            FieldCheck.field_id,
            Field.user_id,
            Field.district_id,
            FieldCheck.checked_on,
            FieldCheck.answered_at,
            FieldCheck.found,
            FieldCheck.alert_id,
        )
        .join(Field)
        .where(FieldCheck.pest == pest.id, FieldCheck.checked_on >= first)
        .order_by(FieldCheck.answered_at)
    )
    reports = db.execute(
        select(
            FarmerReport.field_id, FarmerReport.user_id, Field.district_id, FarmerReport.created_at
        )
        .join(Field, Field.id == FarmerReport.field_id)
        .where(
            FarmerReport.status == "approved",
            FarmerReport.confirmed_pest == pest.id,
            FarmerReport.created_at >= _midnight(first),
        )
        .order_by(FarmerReport.created_at)
    )
    return [Answer(*row) for row in checks] + [
        Answer(
            field_id, user_id, district, at.astimezone(PAKISTAN).date(), at, True, by_expert=True
        )
        for field_id, user_id, district, at in reports
    ]


def _warnings(db: Session, pest: Pest, first: date) -> list[Warned]:
    rows = db.execute(
        select(Alert.id, Alert.field_id, Field.district_id, Alert.created_at)
        .join(Field, Field.id == Alert.field_id)
        .where(
            Alert.category.in_(FORECASTS),
            Alert.subject == pest.id,
            Alert.level.in_(SERIOUS),
            Alert.created_at >= _midnight(first),
        )
        .order_by(Alert.created_at)
    )
    return [Warned(*row) for row in rows]


def _forecasts(db: Session, pest: Pest, keys: Collection[Key]) -> dict[Key, Forecast]:
    """The newest district outlook made by the first day of each week, and its highest day."""
    made_on = {start - timedelta(days=i) for _, start in keys for i in range(FORECAST_AGE_DAYS + 1)}
    rows = db.execute(
        select(
            RiskOutlook.district_id,
            RiskOutlook.valid_on,
            RiskOutlook.score,
            RiskOutlook.level,
            RiskOutlook.made_on,
            RiskOutlook.made_at,
            RiskOutlook.rule_version,
        ).where(
            RiskOutlook.district_id.in_({district for district, _ in keys}),
            RiskOutlook.pest == pest.id,
            RiskOutlook.made_on.in_(made_on),
            RiskOutlook.score.is_not(None),
        )
    )
    best: dict[Key, Forecast] = {}
    for district, valid_on, *rest in rows:
        forecast = Forecast(*rest)
        start = week_of(valid_on)[0]
        if (district, start) not in keys:
            continue
        if not 0 <= (start - forecast.made_on).days <= FORECAST_AGE_DAYS:
            continue
        last = best.get((district, start))
        if last is None or (forecast.made_on, forecast.score) > (last.made_on, last.score):
            best[district, start] = forecast
    return best


# --- The public answer -----------------------------------------------------------------


def _measured(cases: int, **values: float) -> dict[str, Any]:
    """Under the minimum only the number of cases is given."""
    enough = cases >= MIN_CASES
    return {"cases": cases, **{name: value if enough else None for name, value in values.items()}}


def _percent(part: int, whole: int) -> int:
    return round(100 * part / whole) if whole else 0


def _found(row: ForecastComparison) -> bool | None:
    """What is known about the whole district. None: nobody looked, or too few farmers."""
    if row.official_pct or row.expert_confirmed:
        return True
    if row.farmers >= MIN_FARMERS:
        return row.farmers_found > 0
    return None if row.official_pct is None else False


def measures(rows: Sequence[ForecastComparison]) -> dict[str, Any]:
    answered = sum(row.answered for row in rows)
    confirmed = sum(row.confirmed for row in rows)
    with_forecast = [row for row in rows if row.score is not None]
    outbreaks = [row for row in with_forecast if _found(row)]
    # Weeks in which "not found" was possible. Expert-confirmed reports alone are always "found".
    judged = [
        (row.score / 100, bool(_found(row)))
        for row in with_forecast
        if row.score is not None and (row.official_pct is not None or row.farmers >= MIN_FARMERS)
    ]
    cases = len(judged)
    rate = sum(found for _, found in judged) / cases if cases else 0
    brier = sum((score - found) ** 2 for score, found in judged) / cases if cases else 0
    return {
        "warnings": _measured(answered, percent=_percent(confirmed, answered)),
        "missed": _measured(
            len(outbreaks),
            percent=_percent(sum(not row.warned for row in outbreaks), len(outbreaks)),
        ),
        "leadTime": _measured(
            confirmed,
            days=round(sum(row.lead_days for row in rows) / confirmed, 1) if confirmed else 0,
        ),
        "brier": _measured(cases, score=round(brier, 3), reference=round(rate * (1 - rate), 3)),
    }


def _week_json(row: ForecastComparison, district: District) -> dict[str, Any]:
    shown = row.farmers >= MIN_FARMERS
    return {
        "district": {
            "id": district.id,
            "name": {"en": district.name_en, "ur": district.name_ur},
        },
        "from": row.week_start.isoformat(),
        "to": row.week_end.isoformat(),
        "score": row.score,
        "level": row.level,
        "officialPercent": row.official_pct,
        "farmers": row.farmers if shown else None,
        "farmersPercent": _percent(row.farmers_found, row.farmers) if shown else None,
    }


def accuracy_json(
    rules: Rules, rows: Sequence[tuple[ForecastComparison, District]], compared_at: datetime | None
) -> dict[str, Any]:
    all_rows = [row for row, _ in rows]
    weeks = [
        _week_json(row, district)
        for row, district in rows
        if row.score is not None
        and (row.official_pct is not None or row.farmers or row.expert_confirmed)
    ]
    shown = [
        week
        for week in weeks
        if week["officialPercent"] is not None or week["farmersPercent"] is not None
    ]
    return {
        "preview": rules.status == "preview",
        "ruleVersions": sorted({row.rule_version for row in all_rows if row.rule_version}),
        "comparedAt": compared_at.isoformat() if compared_at else None,
        "minCases": MIN_CASES,
        "minFarmers": MIN_FARMERS,
        **measures(all_rows),
        "weeks": shown,
        # Weeks with a finding or an answer of too few farmers. Where they are is not said.
        "hiddenWeeks": len(weeks) - len(shown),
    }
