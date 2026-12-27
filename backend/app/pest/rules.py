"""The versioned rule file, checked when it is loaded. Edit the file, never the code."""

from functools import cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

RULES_FILE = Path(__file__).resolve().parents[1] / "data" / "pest-rules.json"
Four = tuple[float, float, float, float]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Fusion(_Model):
    bias: float
    weather: float
    stage: float
    pressure: float
    satellite: float


class Levels(_Model):
    watch: float
    warning: float
    alert: float


class Stage(_Model):
    id: str
    from_day: int


class Hazards(_Model):
    frost_c: float
    heat_c: float
    wheat_grain_heat_c: float
    wheat_grain_days: tuple[int, int]
    heavy_rain_mm: float
    wind_kmh: float
    days_ahead: int


class CoolHumidNights(_Model):
    type: Literal["cool_humid_nights"]
    min_temp_c: Four
    humidity_pct: tuple[float, float]


class MildDryDays(_Model):
    type: Literal["mild_dry_days"]
    mean_temp_c: Four
    humidity_pct: tuple[float, float]
    washing_rain_mm: float


class Pest(_Model):
    id: str
    crop: str
    kind: Literal["pest", "disease"]
    name_en: str
    name_ur: str
    signs_en: str
    signs_ur: str
    stage_curve: list[tuple[float, float]]
    weather: Annotated[CoolHumidNights | MildDryDays, Field(discriminator="type")]
    report_measure: str
    # The official figure, in percent of spots, that counts as full regional pressure.
    report_scale: float


class Rules(_Model):
    version: str
    status: Literal["preview", "validated"]
    about: str
    fusion: Fusion
    levels: Levels
    stages: dict[str, list[Stage]]
    hazards: Hazards
    pests: list[Pest]

    def pest(self, pest_id: str) -> Pest | None:
        return next((pest for pest in self.pests if pest.id == pest_id), None)

    def for_crop(self, crop: str) -> list[Pest]:
        return [pest for pest in self.pests if pest.crop == crop]

    def stage(self, crop: str, age: int | None) -> Stage | None:
        if age is None:
            return None
        return next((s for s in reversed(self.stages.get(crop, [])) if age >= s.from_day), None)


def pest_json(pest: Pest) -> dict:
    return {
        "id": pest.id,
        "crop": pest.crop,
        "kind": pest.kind,
        "name": {"en": pest.name_en, "ur": pest.name_ur},
        "signs": {"en": pest.signs_en, "ur": pest.signs_ur},
    }


@cache
def load_rules() -> Rules:
    return Rules.model_validate_json(RULES_FILE.read_text(encoding="utf-8"))
