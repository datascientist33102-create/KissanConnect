"""Fixed wording for every alert, in both languages. Always available, with or without an LLM.

It speaks of risk and never of a diagnosis, and never names a pesticide.
"""

from datetime import date
from typing import Any

from app.pest.cotton import PEST_ID, load_cotton
from app.pest.rules import load_rules

Text = dict[str, Any]
MONTHS_UR = ("جنوری فروری مارچ اپریل مئی جون جولائی اگست ستمبر اکتوبر نومبر دسمبر").split()

STEPS = {
    "scout_field": {
        "en": "Walk through the field and look closely at plants in several places.",
        "ur": "کھیت میں چل کر کئی جگہ پودوں کو قریب سے دیکھیں۔",
    },
    "contact_extension_officer": {
        "en": "If you find it, show a sample to an agriculture extension officer before treating.",
        "ur": "نظر آئے تو کوئی علاج کرنے سے پہلے نمونہ محکمہ زراعت کے افسر کو دکھائیں۔",
    },
    "report_symptoms": {
        "en": "Report what you see here, so that nearby farmers can be warned.",
        "ur": "جو نظر آئے یہاں بتائیں تاکہ قریبی کسانوں کو خبردار کیا جا سکے۔",
    },
    "check_water": {
        "en": "Check the soil moisture before you decide on irrigation.",
        "ur": "پانی لگانے کا فیصلہ کرنے سے پہلے زمین کی نمی دیکھیں۔",
    },
    "follow_forecast": {
        "en": "Follow the forecast and plan field work around it.",
        "ur": "موسم کی خبر دیکھتے رہیں اور کھیت کا کام اس کے مطابق کریں۔",
    },
}
ACTIONS = {
    "pest_forecast": ("scout_field", "contact_extension_officer", "report_symptoms"),
    "disease_forecast": ("scout_field", "contact_extension_officer", "report_symptoms"),
    "nearby_outbreak": ("scout_field", "contact_extension_officer", "report_symptoms"),
    "crop_health": ("scout_field", "check_water", "contact_extension_officer"),
    "water_stress": ("check_water", "scout_field"),
    "weather_hazard": ("follow_forecast",),
    "growth_stage": ("scout_field",),
    "data_quality": ("scout_field",),
}
DISCLAIMER = {
    "en": "This is a risk estimate, not a diagnosis. Decide after checking the field.",
    "ur": "یہ خطرے کا اندازہ ہے، تشخیص نہیں۔ فیصلہ کھیت دیکھ کر کریں۔",
}
LEVEL_TEXT = {
    "watch": {"en": "Watch", "ur": "نظر رکھیں"},
    "warning": {"en": "Warning", "ur": "خبردار"},
    "alert": {"en": "High risk", "ur": "زیادہ خطرہ"},
}
WHEN = {
    "watch": {"en": "Look at your field this week.", "ur": "اس ہفتے اپنا کھیت دیکھیں۔"},
    "warning": {
        "en": "Look at your field within 48 hours.",
        "ur": "48 گھنٹے کے اندر اپنا کھیت دیکھیں۔",
    },
    "alert": {"en": "Look at your field today.", "ur": "آج ہی اپنا کھیت دیکھیں۔"},
}
STAGES = {
    "crown_root": {"en": "crown root", "ur": "جڑیں بننے"},
    "tillering": {"en": "tillering", "ur": "جھاڑ بننے"},
    "jointing": {"en": "stem growth", "ur": "نالی بننے"},
    "booting": {"en": "booting", "ur": "گوبھ"},
    "heading": {"en": "heading", "ur": "سٹے نکلنے"},
    "grain_filling": {"en": "grain filling", "ur": "دانہ بھرنے"},
    "ripening": {"en": "ripening", "ur": "پکنے"},
    "harvest": {"en": "harvest", "ur": "کٹائی"},
}
HAZARDS = {
    "frost": {
        "en": ("Frost is possible", "About {value} °C is forecast at night on {date}."),
        "ur": ("کورے کا امکان", "{date} کی رات تقریباً {value} °C کی پیش گوئی ہے۔"),
    },
    "heat": {
        "en": ("Heat is expected", "About {value} °C is forecast on {date}."),
        "ur": ("گرمی کا امکان", "{date} کو تقریباً {value} °C کی پیش گوئی ہے۔"),
    },
    "heavy_rain": {
        "en": ("Heavy rain is expected", "About {value} mm of rain is forecast on {date}."),
        "ur": ("تیز بارش کا امکان", "{date} کو تقریباً {value} ملی میٹر بارش کی پیش گوئی ہے۔"),
    },
    "wind": {
        "en": ("Strong wind is expected", "Wind of about {value} km/h is forecast on {date}."),
        "ur": ("تیز ہوا کا امکان", "{date} کو تقریباً {value} کلومیٹر فی گھنٹہ ہوا کی پیش گوئی ہے۔"),
    },
    "hail": {
        "en": ("Hail is possible", "Thunderstorms with hail are forecast on {date}."),
        "ur": ("اولے پڑنے کا امکان", "{date} کو گرج چمک کے ساتھ اولوں کی پیش گوئی ہے۔"),
    },
}


def format_date(value: str, language: str) -> str:
    day = date.fromisoformat(value)
    if language == "ur":
        return f"{day.day} {MONTHS_UR[day.month - 1]}"
    return f"{day.day} {day:%B}"


def confidence_words(confidence: float | None, language: str) -> str:
    if confidence is None:
        return ""
    if confidence < 0.4:
        level = {"en": "low", "ur": "کم"}
    elif confidence < 0.7:
        level = {"en": "medium", "ur": "درمیانہ"}
    else:
        level = {"en": "high", "ur": "زیادہ"}
    if language == "ur":
        return f"اس اندازے پر اعتماد: {level['ur']}۔"
    return f"Confidence in this estimate: {level['en']}."


def _last_image(evidence: dict, language: str) -> str:
    last = evidence.get("lastClearDate")
    if not last:
        return (
            "No clear satellite image yet."
            if language == "en"
            else "ابھی کوئی صاف سیٹلائٹ تصویر نہیں۔"
        )
    day = format_date(last, language)
    return (
        f"Last clear satellite image: {day}."
        if language == "en"
        else f"آخری صاف سیٹلائٹ تصویر: {day}۔"
    )


def _forecast(subject: str, level: str, evidence: dict, language: str) -> tuple[str, str]:
    pest = load_rules().pest(subject)
    name = (pest.name_ur if language == "ur" else pest.name_en) if pest else subject
    signs = (pest.signs_ur if language == "ur" else pest.signs_en) if pest else ""
    days, total = evidence.get("favourableDays", 0), evidence.get("weatherDays", 0)
    districts = len(evidence.get("districts") or [])
    if language == "ur":
        title = f"{name}: {LEVEL_TEXT[level]['ur']}"
        body = f"گزشتہ اور آئندہ ہفتے کے {total} میں سے {days} دن موسم اس کے لیے سازگار ہے۔"
        if districts:
            body += " قریبی اضلاع کی سرکاری رپورٹیں بھی شامل کی گئی ہیں۔"
    else:
        title = f"{name}: {LEVEL_TEXT[level]['en'].lower()}"
        body = f"The weather suits it on {days} of {total} days in the past and coming week."
        if districts:
            body += " Official reports from nearby districts are included."
    return title, f"{body} {WHEN[level][language]} {signs}"


PARTS = {"flowers": {"en": "flowers", "ur": "پھول"}, "bolls": {"en": "bolls", "ur": "ٹینڈے"}}


def _cotton(level: str, found: dict, language: str) -> tuple[str, str]:
    """Either heat, which proves nothing, or what the farmer counted."""
    file, english = load_cotton().file, language == "en"
    name, signs = (file.group_en, file.signs_en) if english else (file.group_ur, file.signs_ur)
    day = format_date(found["date"], language)
    if found["kind"] == "heat":
        number = found["generation"]
        if english:
            title = f"{name}: generation {number} is possible"
            body = f"By the heat so far, generation {number} is expected around {day}. "
            body += "This is a calculation; it does not show that the insect is in your field."
        else:
            title = f"{name}: نسل {number} کا امکان"
            body = f"اب تک کی گرمی کے حساب سے نسل {number} تقریباً {day} کو متوقع ہے۔ "
            body += "یہ صرف حساب ہے؛ اس سے ثابت نہیں ہوتا کہ کیڑا آپ کے کھیت میں ہے۔"
        return title, f"{body} {WHEN[level][language]} {signs}"
    lines = []
    if "moths" in found["limitsReached"]:
        amount, limit = found["mothsPerTrap"], found["mothLimit"]
        lines.append(
            f"On {day} you counted {amount:g} moths per trap. The warning limit is {limit:g}."
            if english
            else f"{day} کو آپ نے فی پھندا {amount:g} پروانے گنے۔ خبردار کرنے کی حد {limit:g} ہے۔"
        )
    if "damage" in found["limitsReached"]:
        amount, limit = found["damagePercent"], found["damageLimit"]
        part = PARTS[found["part"]][language]
        lines.append(
            f"On {day} {amount:g}% of the {part} you checked were damaged. "
            f"The warning limit is {limit:g}%."
            if english
            else f"{day} کو دیکھے گئے {part} میں سے {amount:g}% خراب تھے۔ "
            f"خبردار کرنے کی حد {limit:g}% ہے۔"
        )
    title = f"{name}: {LEVEL_TEXT[level][language].lower()}"
    return title, " ".join([*lines, WHEN[level][language], signs])


def _body(alert: Any, language: str) -> tuple[str, str]:
    evidence, english = alert.evidence, language == "en"
    category, subject = alert.category, alert.subject
    if subject == PEST_ID:
        return _cotton(alert.level, evidence, language)
    if category in ("pest_forecast", "disease_forecast"):
        return _forecast(subject, alert.level, evidence, language)
    if category == "crop_health":
        percent = evidence.get("percentVsNormal")
        falling = "falling" in evidence.get("reasons", [])
        if english:
            title = (
                "Crop is less green than normal"
                if percent and percent < 0
                else "Greenness is falling"
            )
            body = f"Greenness is {-percent}% below normal. " if percent and percent < 0 else ""
            body += "It has fallen quickly in ten days. " if falling else ""
        else:
            title = "فصل معمول سے کم سبز ہے" if percent and percent < 0 else "ہریالی کم ہو رہی ہے"
            body = f"ہریالی معمول سے {-percent}% کم ہے۔ " if percent and percent < 0 else ""
            body += "دس دن میں یہ تیزی سے کم ہوئی ہے۔ " if falling else ""
        return title, body + _last_image(evidence, language)
    if category == "water_stress":
        rain, days = evidence["rainMm"], evidence["rainDays"]
        if english:
            return "Possible water stress", (
                f"Leaf water is falling and only {rain:g} mm of rain is forecast for {days} days. "
                + _last_image(evidence, language)
            )
        return "پانی کی ممکنہ کمی", (
            f"پتوں میں پانی کم ہو رہا ہے اور اگلے {days} دن میں "
            f"صرف {rain:g} ملی میٹر بارش کی پیش گوئی ہے۔ " + _last_image(evidence, language)
        )
    if category == "weather_hazard":
        title, body = HAZARDS[subject][language]
        day = format_date(evidence["date"], language)
        return title, body.format(value=evidence["value"], date=day)
    if category == "growth_stage":
        stage, day = STAGES[subject][language], evidence["day"]
        if english:
            return f"Your wheat is near the {stage} stage", (
                f"It is day {day} after sowing. Stages shift with the weather and the variety."
            )
        return f"گندم {stage} کے مرحلے کے قریب ہے", (
            f"بوائی کے بعد {day} واں دن ہے۔ موسم اور قسم کے حساب سے مرحلہ آگے پیچھے ہو سکتا ہے۔"
        )
    if category == "nearby_outbreak":
        pest = load_rules().pest(subject)
        count, km = evidence["reports"], evidence["km"]
        signs = (pest.signs_en if english else pest.signs_ur) if pest else ""
        if english:
            name = pest.name_en if pest else subject
            return f"{name} found nearby", (
                f"{count} verified reports within {km} km this week. {signs}"
            )
        name = pest.name_ur if pest else subject
        return f"قریب میں {name} ملی ہے", (
            f"اس ہفتے {km} کلومیٹر کے اندر {count} تصدیق شدہ رپورٹیں۔ {signs}"
        )
    if english:
        return "No clear satellite image", (
            "Clouds or fog have hidden this field for more than two weeks, so its condition is "
            f"not known. {_last_image(evidence, language)}"
        )
    return "کوئی صاف سیٹلائٹ تصویر نہیں", (
        "دو ہفتے سے زیادہ عرصے سے بادل یا دھند کی وجہ سے کھیت نظر نہیں آیا، اس لیے اس کی حالت "
        f"معلوم نہیں۔ {_last_image(evidence, language)}"
    )


def alert_text(alert: Any, language: str) -> Text:
    """The model's checked wording if there is one, otherwise ours. The rest is always ours."""
    written = (alert.texts or {}).get(language)
    if written:
        title, body, actions = written["title"], written["body"], written["next_steps"]
    else:
        title, body = _body(alert, language)
        actions = ACTIONS[alert.category]
    return {
        "title": title,
        "body": body.strip(),
        "steps": [STEPS[step][language] for step in actions],
        "confidence": confidence_words(alert.confidence, language),
        "disclaimer": DISCLAIMER[language],
        "byModel": bool(written),
    }
