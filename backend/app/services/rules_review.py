"""Every value behind the warnings, in plain words, and what a crop expert decided about it.

A decision belongs to one rule version. When the version changes, the value waits again.
"""

import json
from dataclasses import dataclass
from functools import cache
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import RuleReview, User
from app.errors import ApiError
from app.pest.cotton import PEST_ID, load_cotton
from app.pest.rules import RULES_FILE, load_rules
from app.services.audit import record

LABELS_FILE = RULES_FILE.with_name("rule-labels.json")
NOT_VALUES = {"id", "crop", "kind", "name_en", "name_ur"}
Words = dict[str, str]


@dataclass(frozen=True)
class RuleValue:
    id: str
    version: str
    crop: str
    group: Words
    label: Words
    value: Words
    source: dict[str, str] | None
    to_settle: Words | None


def wheat_values() -> dict[str, Any]:
    """The rule file as one flat list, so that no value can be forgotten."""
    data = json.loads(RULES_FILE.read_text(encoding="utf-8"))
    values: dict[str, Any] = {}
    for part in ("fusion", "levels", "hazards"):
        values |= {f"{part}.{key}": value for key, value in data[part].items()}
    for crop, stages in data["stages"].items():
        values |= {f"stages.{crop}.{stage['id']}": stage["from_day"] for stage in stages}
    for pest in data["pests"]:
        prefix = f"pests.{pest['id']}."
        for key, value in pest.items():
            if key == "weather":
                values |= {f"{prefix}weather.{name}": item for name, item in value.items()}
            elif key == "signs_en":
                values[f"{prefix}signs"] = {"en": value, "ur": pest["signs_ur"]}
            elif key not in NOT_VALUES and key != "signs_ur":
                values[prefix + key] = value
    return values


def _in_words(value: Any, template: str, language: str, words: dict[str, Words]) -> str:
    if isinstance(value, dict):
        return value[language]
    if isinstance(value, str):
        return words[value][language]
    if not isinstance(value, list):
        return template.format(f"{value:g}")
    if isinstance(value[0], list):  # crop age and risk from 0 to 1
        comma = "، " if language == "ur" else ", "
        return comma.join(template.format(day, f"{100 * risk:g}") for day, risk in value)
    return template.format(*(f"{item:g}" for item in value))


def _both(entry: dict[str, Any], key: str) -> Words:
    return {"en": entry[f"{key}_en"], "ur": entry[f"{key}_ur"]}


@cache
def rule_values() -> dict[str, RuleValue]:
    rules = load_rules()
    labels = json.loads(LABELS_FILE.read_text(encoding="utf-8"))
    found = []
    for rule_id, value in wheat_values().items():
        entry = labels["rules"][rule_id]
        part, name = rule_id.split(".")[:2]
        pest = rules.pest(name)
        found.append(
            RuleValue(
                id=rule_id,
                version=rules.version,
                crop="wheat",
                group={"en": pest.name_en, "ur": pest.name_ur} if pest else labels["groups"][part],
                label=_both(entry, "label"),
                value={
                    language: _in_words(
                        value, entry[f"value_{language}"], language, labels["words"]
                    )
                    for language in ("en", "ur")
                },
                source=entry.get("source"),
                to_settle=None,
            )
        )
    cotton = load_cotton()
    for item in cotton.file.values:
        found.append(
            RuleValue(
                id=f"{PEST_ID}.{item.id}",
                version=cotton.version,
                crop="cotton",
                group={"en": cotton.file.group_en, "ur": cotton.file.group_ur},
                label={"en": item.label_en, "ur": item.label_ur},
                value={"en": item.value_en, "ur": item.value_ur},
                source=None,
                # An expert who confirms accepts the value in use, so it must be on the screen.
                to_settle={
                    "en": f"{item.settle_en}. Used now: {item.used_en}",
                    "ur": f"{item.settle_ur}۔ ابھی استعمال میں: {item.used_ur}",
                },
            )
        )
    return {rule.id: rule for rule in found}


def _latest_reviews(db: Session) -> dict[str, RuleReview]:
    """The newest decision for each value, if it was made for the present version."""
    rules = rule_values()
    newest = db.scalars(
        select(RuleReview)
        .distinct(RuleReview.rule_id, RuleReview.rule_version)
        .order_by(RuleReview.rule_id, RuleReview.rule_version, RuleReview.id.desc())
    )
    return {
        review.rule_id: review
        for review in newest
        if review.rule_id in rules and rules[review.rule_id].version == review.rule_version
    }


def confirmed_cotton_values(db: Session) -> set[str]:
    """The short names of the cotton values whose newest decision, for this version, is "yes"."""
    prefix = f"{PEST_ID}."
    return {
        rule_id.removeprefix(prefix)
        for rule_id, review in _latest_reviews(db).items()
        if rule_id.startswith(prefix) and review.decision == "confirmed"
    }


def cotton_confirmed(db: Session) -> bool:
    """The gate for every cotton alert: all values of the present version, without exception."""
    needed = {value.id for value in load_cotton().file.values}
    return confirmed_cotton_values(db) == needed


def _rule_json(rule: RuleValue, review: RuleReview | None, user: User) -> dict[str, Any]:
    return {
        "id": rule.id,
        "version": rule.version,
        "crop": rule.crop,
        "group": rule.group,
        "label": rule.label,
        "value": rule.value,
        "source": rule.source,
        "toSettle": rule.to_settle,
        "status": review.decision if review else "waiting",
        "review": {
            "comment": review.comment,
            "at": review.reviewed_at.isoformat(),
            "byYou": review.reviewed_by == user.id,
        }
        if review
        else None,
    }


def list_rules(db: Session, user: User) -> list[dict[str, Any]]:
    reviews = _latest_reviews(db)
    return [_rule_json(rule, reviews.get(rule.id), user) for rule in rule_values().values()]


def state(db: Session) -> dict[str, int]:
    decisions = [review.decision for review in _latest_reviews(db).values()]
    confirmed, change = decisions.count("confirmed"), decisions.count("needs_change")
    total = len(rule_values())
    return {
        "total": total,
        "confirmed": confirmed,
        "needsChange": change,
        "waiting": total - confirmed - change,
    }


def review_rule(
    db: Session, expert: User, rule_id: str, version: str, decision: str, comment: str | None
) -> dict[str, Any]:
    rule = rule_values().get(rule_id)
    if rule is None:
        raise ApiError(404, "not_found", "This rule value was not found.")
    if version != rule.version:
        raise ApiError(409, "rule_changed", "This rule has changed. Look at the new value first.")
    review = RuleReview(
        rule_id=rule.id,
        rule_version=rule.version,
        decision=decision,
        comment=comment,
        reviewed_by=expert.id,
    )
    db.add(review)
    record(db, expert, f"rule.{decision}", rule=rule.id, ruleVersion=rule.version)
    db.commit()
    return _rule_json(rule, review, expert)
