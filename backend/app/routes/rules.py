"""The rule values behind the warnings. A crop expert confirms them; nothing is changed here."""

from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.db.session import Db
from app.dependencies import Reviewer
from app.services.rules_review import list_rules, review_rule

router = APIRouter(prefix="/api/v1/rules", tags=["rules"])


class RuleDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["confirmed", "needs_change"]
    # The version on the expert's screen, so that nobody confirms a value they have not seen.
    version: str = Field(max_length=40)
    comment: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""

    @model_validator(mode="after")
    def change_needs_words(self) -> "RuleDecision":
        if self.decision == "needs_change" and not self.comment:
            raise ValueError("say what has to change")
        return self


@router.get("")
def read_rules(user: Reviewer, db: Db):
    return {"rules": list_rules(db, user)}


@router.post("/{rule_id}/review")
def decide_rule(rule_id: str, choice: RuleDecision, user: Reviewer, db: Db):
    return review_rule(db, user, rule_id, choice.version, choice.decision, choice.comment or None)
