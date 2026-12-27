"""Every 15 minutes: word new alerts, then notify the farmers who asked for it."""

from typing import Any

from sqlalchemy.orm import Session

from app.ai.explainer import explain_alerts
from app.services.push import alerts_paused, push_alerts


def deliver_alerts(session: Session) -> dict[str, Any]:
    if alerts_paused(session)[0]:
        return {"skipped": "paused"}
    return {**explain_alerts(session), **push_alerts(session)}
