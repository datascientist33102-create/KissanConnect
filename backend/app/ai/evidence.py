"""The facts of one alert, prepared for the model that words it.

The packet is built from rule results only. A field name, a note or a report typed by a
person never goes in: it is not needed, and it could try to give the model instructions.
"""

from datetime import timedelta
from typing import Any

from app.db.models import Alert
from app.pest.cotton import PEST_ID, load_cotton
from app.pest.rules import load_rules
from app.pest.texts import (
    ACTIONS,
    HAZARDS,
    LEVEL_TEXT,
    STAGES,
    WHEN,
    confidence_words,
    format_date,
)

SCHEMA = "kc.evidence.v1"
IMAGE_CATEGORIES = ("crop_health", "water_stress", "data_quality")
REASONS = {
    "falling": "greenness has fallen quickly in ten days",
    "far_below_normal": "greenness is far below normal for this crop and age",
    "below_normal": "greenness is below normal for this crop and age",
}


def _span(values: list | None) -> list | None:
    known = [value for value in values or [] if value is not None]
    return [round(min(known)), round(max(known))] if known else None


def _subject(alert: Alert, language: str) -> tuple[str, str | None]:
    """What the alert is about, and which signs to look for, in the farmer's language."""
    if alert.subject == PEST_ID:
        cotton = load_cotton().file
        if language == "ur":
            return cotton.group_ur, cotton.signs_ur
        return cotton.group_en, cotton.signs_en
    pest = load_rules().pest(alert.subject)
    if pest:
        if language == "ur":
            return pest.name_ur, pest.signs_ur
        return pest.name_en, pest.signs_en
    if alert.subject in HAZARDS:
        return HAZARDS[alert.subject][language][0], None
    if alert.subject in STAGES:
        return STAGES[alert.subject][language], None
    return alert.subject.replace("_", " "), None


def _cotton_facts(found: dict[str, Any], language: str) -> dict[str, Any]:
    day = format_date(found["date"], language)
    if found["kind"] == "heat":
        return {
            "generation_number": found["generation"],
            "generation_expected_around": day,
            "days_since_sowing_then": found["cropAge"],
            "note": "calculated from heat only; nobody has seen the insect in this field",
        }
    moths, damage = "moths" in found["limitsReached"], "damage" in found["limitsReached"]
    return {
        "counted_by_the_farmer_on": day,
        "moths_per_trap": found["mothsPerTrap"] if moths else None,
        "warning_limit_moths_per_trap": found["mothLimit"] if moths else None,
        "damaged_part": found["part"] if damage else None,
        "damaged_percent": found["damagePercent"] if damage else None,
        "warning_limit_percent": found["damageLimit"] if damage else None,
    }


def _facts(alert: Alert, language: str) -> dict[str, Any]:
    found = alert.evidence
    if alert.subject == PEST_ID:
        return _cotton_facts(found, language)
    match alert.category:
        case "pest_forecast" | "disease_forecast":
            return {
                "suitable_days": found.get("favourableDays"),
                "days_checked_past_and_coming_week": found.get("weatherDays"),
                "night_temperature_c_lowest_and_highest": _span(found.get("minC")),
                "night_humidity_pct_lowest_and_highest": _span(found.get("nightHumidity")),
                "official_reports_from_nearby_districts": len(found.get("districts") or []),
            }
        case "crop_health":
            percent = found.get("percentVsNormal")
            return {
                "greenness_below_normal_pct": -percent if percent and percent < 0 else None,
                "observations": [REASONS[r] for r in found.get("reasons", []) if r in REASONS],
            }
        case "water_stress":
            return {
                "observation": "the water in the leaves is falling",
                "rain_forecast_mm": found["rainMm"],
                "rain_forecast_days": found["rainDays"],
            }
        case "weather_hazard":
            facts: dict[str, Any] = {"date": format_date(found["date"], language)}
            units = {"frost": "c", "heat": "c", "heavy_rain": "mm", "wind": "km_per_hour"}
            if alert.subject in units:  # hail has a weather code, which means nothing here
                facts[f"forecast_{units[alert.subject]}"] = found["value"]
            return facts
        case "growth_stage":
            return {
                "days_since_sowing": found["day"],
                "note": "stages shift with the weather and the variety",
            }
        case "nearby_outbreak":
            return {
                "verified_reports_this_week": found["reports"],
                "within_km": found["km"],
            }
        case _:
            return {"observation": "clouds or fog have hidden the field for over two weeks"}


def build_packet(alert: Alert, language: str) -> dict[str, Any]:
    subject, signs = _subject(alert, language)
    last = alert.evidence.get("lastClearDate")
    known = {name: value for name, value in _facts(alert, language).items() if value is not None}
    packet: dict[str, Any] = {
        "schema": SCHEMA,
        "language": language,
        "crop": alert.season.crop,
        "alert": {
            "category": alert.category,
            "subject": subject,
            "level": LEVEL_TEXT.get(alert.level, {}).get(language),
            "when_to_look": WHEN.get(alert.level, {}).get(language),
            "confidence": confidence_words(alert.confidence, language) or None,
            "signs_to_look_for": signs,
        },
        "facts": known,
        "allowed_actions": list(ACTIONS[alert.category]),
    }
    if alert.category in IMAGE_CATEGORIES:
        packet["satellite"] = {
            "last_clear_image": format_date(last, language) if last else None,
        }
    packet["data_gaps"] = [] if last else ["no clear satellite image yet"]
    return packet


# Older alerts keep the fixed wording: nobody is waiting for them any more.
EXPLAIN_WITHIN = timedelta(hours=24)
