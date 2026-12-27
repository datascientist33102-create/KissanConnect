"""Every 15 minutes: word new alerts, then notify the farmers who asked for it."""

from typing import Any

from sqlalchemy.orm import Session

from app.ai.explainer import explain_alerts
from app.services.push import push_alerts


def deliver_alerts(session: Session) -> dict[str, Any]:
    return {**explain_alerts(session), **push_alerts(session)}
