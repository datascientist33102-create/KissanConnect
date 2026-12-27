import time

import pytest

from app.ai.guardrails import find_violations, safe_fallback


@pytest.mark.parametrize(
    "text",
    [
        "Use imidacloprid if you see whitefly.",
        "Spray **Confidor** early.",
        "A tebuconazole product works on rust.",
        "Lambda-cyhalothrin is common.",
        "Buy the 25 EC formulation.",
        "امیڈاکلوپرڈ کا اسپرے کریں۔",
        "کلورپائریفاس استعمال کریں۔",
    ],
)
def test_product_names_are_blocked(text):
    assert "product_name" in find_violations(text)


@pytest.mark.parametrize(
    "text",
    [
        "Mix 2 ml per litre of water.",
        "Apply 250ml/acre in the evening.",
        "Spray 200 grams in 100 litres of water.",
        "Apply 50 kg urea per acre.",
        "Use two bags of DAP per acre at sowing.",
        "Apply 1.5 kg per hectare.",
        "فی ایکڑ ۲۵۰ ملی لیٹر استعمال کریں۔",
        "ایک بوری یوریا فی ایکڑ ڈالیں۔",
        "2 ملی لیٹر فی لیٹر پانی میں ملائیں۔",
    ],
)
def test_doses_are_blocked(text):
    assert "dose" in find_violations(text)


@pytest.mark.parametrize(
    "text",
    [
        "Scout 10 plants in 5 places and look for yellow stripes.",
        "Wheat yield can reach 40 maund per acre.",
        "A seed rate of 50 kg per acre is common for wheat.",
        "Irrigate 20-25 days after sowing.",
        "Night temperatures of 8 to 13 C with humidity above 85% raise rust risk.",
        "Follow the product label and ask your extension officer about spray timing.",
        "گندم کو بوائی کے 20 سے 25 دن بعد پہلا پانی دیں۔",
        "کھیت میں پانچ جگہوں پر پودے دیکھیں۔",
        "بیج کی شرح 50 کلوگرام فی ایکڑ رکھیں۔",
    ],
)
def test_ordinary_advice_passes(text):
    assert find_violations(text) == []


@pytest.mark.parametrize("question", ["What spray for aphids?", "تیلے کا علاج کیا ہے؟"])
def test_fallback_is_safe_and_matches_the_question_language(question):
    answer = safe_fallback(question)
    assert find_violations(answer) == []
    assert ("کھیت" in answer) == ("تیلے" in question)


@pytest.mark.parametrize("text", ["a" * 20_000, "1 ml " * 4_000, "5 kg a b c d " * 1_500])
def test_long_input_does_not_hang_the_guardrail(text):
    started = time.perf_counter()
    find_violations(text)
    assert time.perf_counter() - started < 2
