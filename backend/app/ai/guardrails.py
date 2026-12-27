"""Output guardrail for farmer-facing AI text.

Rule: never show a pesticide product/active-ingredient name or an application dose.
The prompt asks the model for this; this module enforces it, because prompt
compliance differs between providers. It prefers false alarms over misses.
"""

import re

_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩٫", "01234567890123456789.")
_ARABIC_VARIANTS = str.maketrans({"ي": "ی", "ك": "ک", "ى": "ی", "\u200c": " ", "ـ": None})

# Chemical-class suffixes catch most active ingredients without listing every one.
_INGREDIENT_SUFFIX = re.compile(
    r"\b[a-z-]{2,}(?:thrin|cloprid|conazole|strobin|fenapyr|chloraz|iprole|diamide"
    r"|fenozide|sulfuron|pyrifos|phosate|benzuron|methoxam|amiprid|bendazim|nicamid"
    r"|mectin|clopyr|butachlor|metolachlor)\b"
)
_NAMES = re.compile(
    r"\b(?:abamectin|acephate|alachlor|atrazine|butachlor|buprofezin|carbaryl|carbofuran|cartap"
    r"|chlorothalonil|ddt|diafenthiuron|diazinon|dimethoate|emamectin|endosulfan|fipronil"
    r"|glyphosate|glufosinate|imidacloprid|indoxacarb|malathion|mancozeb|metalaxyl|methomyl"
    r"|metribuzin|monocrotophos|paraquat|pendimethalin|phorate|profenofos|propanil|pymetrozine"
    r"|pyriproxyfen|quinalphos|spinosad|spinetoram|sulfoxaflor|thiram|triazophos|2,4-d"
    r"|confidor|coragen|polytrin|karate zeon|lorsban|roundup|movento|actara|radiant|proclaim"
    r"|nativo|topsin|ridomil|dithane|tilt 250|bifenthrin|lambda[- ]?cyhalothrin)\b"
)
_NAMES_URDU = re.compile(
    r"امیڈاکلوپرڈ|امیڈا کلوپرڈ|کلورپائریفاس|کلورپائری فاس|کلورو پائری فاس|بائی فینتھرین"
    r"|بائفینتھرین|لیمبڈا|سائپرمیتھرین|سائپر میتھرین|ڈیلٹا میتھرین|پروفینوفاس|ایمامیکٹن"
    r"|گلائفوسیٹ|گلائیفوسیٹ|پیراکواٹ|مینکوزیب|مینکوزب|کاربنڈازم|کاربینڈازم|ٹیبوکونازول"
    r"|پروپیکونازول|ایسیٹامیپرڈ|تھایامیتھوکسم|فپرونل|فیپرونل|کاربوفیوران|میلاتھیان"
    r"|ایٹرازین|ایٹرازن|کنفیڈور|کوراجن|راؤنڈ اپ"
)
_FORMULATION = re.compile(r"\b\d+(?:\.\d+)?\s*%?\s*(?:ec|sc|wp|wg|wdg|sl|od|zc)\b")

_NUMBER = r"(?:\d[\d,]*(?:\.\d+)?|half|one|two|three|four|five|ایک|دو|تین|چار|پانچ|آدھا|آدھی)"
_FINE_UNIT = (
    r"(?:ml|millilit(?:er|re)s?|cc|g|gm|gms|grams?|mg"
    r"|ملی لیٹر|ملی لٹر|ایم ایل|گرام|سی سی)"
)
_BULK_UNIT = (
    r"(?:kgs?|kilograms?|kilos?|l|lit(?:er|re)s?|bags?|bori"
    r"|کلو گرام|کلوگرام|کلو|لیٹر|لٹر|بوری|بوریاں)"
)
_PER = r"(?:\s+[\w'-]+){0,4}?\s*(?:per|/|an?|each|in|فی|میں)\s*"
_BASIS = (
    r"(?:\d[\d,]*\s*)?(?:acres?|hectares?|ha|lit(?:er|re)s?|l|tank|pump|kanal"
    r"|ایکڑ|ہیکٹر|لیٹر|لٹر|کنال|ٹینکی|پمپ)"
)
_END = r"(?![\w])"

_FINE_DOSE = re.compile(rf"{_NUMBER}\s*-?\s*{_FINE_UNIT}{_END}{_PER}{_BASIS}{_END}")
_BULK_DOSE = re.compile(rf"{_NUMBER}\s*-?\s*{_BULK_UNIT}{_END}{_PER}{_BASIS}{_END}")
# Urdu usually puts the basis first: "فی ایکڑ 250 ملی لیٹر".
_BASIS_FIRST = re.compile(
    rf"(?:per|فی)\s*{_BASIS}{_END}[^.۔\n]{{0,25}}?{_NUMBER}\s*(?P<unit>{_FINE_UNIT}|{_BULK_UNIT}){_END}"
)
_AMOUNT = re.compile(rf"{_NUMBER}\s*-?\s*(?:{_FINE_UNIT}|{_BULK_UNIT}){_END}")

_CHEMICAL_CONTEXT = re.compile(
    r"spray|pesticid|insecticid|fungicid|herbicid|weedicid|fertili[sz]er|urea|\bdap\b|\bnpk\b"
    r"|\bsop\b|\bmop\b|potash|زہر|اسپرے|سپرے|کھاد|یوریا|ڈی اے پی|پوٹاش|کیڑے مار|دوا"
)
_BENIGN_CONTEXT = re.compile(
    r"\bseeds?\b|seed rate|yield|harvest|production|water|irrigat|بیج|پیداوار|پانی|آبپاشی"
)
_SENTENCES = re.compile(r"(?<=[.!?؟۔])\s+|\n+")


def _normalise(text: str) -> str:
    text = text.translate(_DIGITS).translate(_ARABIC_VARIANTS).lower()
    return re.sub(r"[*_`]+", "", text)


def _has_dose(sentence: str) -> bool:
    chemical = bool(_CHEMICAL_CONTEXT.search(sentence))
    if _FINE_DOSE.search(sentence):
        return True
    if chemical and _AMOUNT.search(sentence):
        return True
    if _BULK_DOSE.search(sentence) or _BASIS_FIRST.search(sentence):
        return not _BENIGN_CONTEXT.search(sentence)
    return False


def plain_digits(text: str) -> str:
    """Urdu and Arabic digits as 0-9."""
    return text.translate(_DIGITS)


def mentions_chemicals(text: str) -> bool:
    return bool(_CHEMICAL_CONTEXT.search(_normalise(text)))


def find_violations(text: str) -> list[str]:
    """Return the rule codes the text breaks; an empty list means it is safe to show."""
    clean = _normalise(text)
    violations = []
    if (
        _NAMES.search(clean)
        or _INGREDIENT_SUFFIX.search(clean)
        or _NAMES_URDU.search(clean)
        or _FORMULATION.search(clean)
    ):
        violations.append("product_name")
    if any(_has_dose(sentence) for sentence in _SENTENCES.split(clean)):
        violations.append("dose")
    return violations


RETRY_RULE = (
    " Your previous draft was rejected by a safety check. Rewrite the answer without naming "
    "any pesticide, active ingredient or brand, and without any quantity, rate or dose of a "
    "pesticide or fertilizer. Recommend field scouting, integrated pest management and the "
    "local agriculture extension officer instead."
)

_FALLBACK_EN = (
    "I can't share pesticide names or application doses. Please check several spots in your "
    "field, note what you see and how much of the crop is affected, and show it to your local "
    "agriculture extension officer before treating anything. I can help you plan what to look for."
)
_FALLBACK_UR = (
    "میں زرعی ادویات کے نام یا مقدار نہیں بتا سکتا۔ براہِ کرم کھیت میں کئی جگہوں کا معائنہ کریں، "
    "جو علامات نظر آئیں انہیں نوٹ کریں، اور کوئی بھی علاج کرنے سے پہلے اپنے مقامی محکمہ زراعت کے "
    "توسیعی افسر سے مشورہ کریں۔ معائنے میں کیا دیکھنا ہے، اس میں میں مدد کر سکتا ہوں۔"
)


def safe_fallback(question: str) -> str:
    return _FALLBACK_UR if re.search(r"[\u0600-\u06ff]", question) else _FALLBACK_EN
