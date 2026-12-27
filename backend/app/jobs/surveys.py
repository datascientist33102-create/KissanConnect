"""Make the waiting survey reports from data that is already stored."""

import logging
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import SurveyRequest
from app.jobs.risk import today_in_pakistan
from app.services.surveys import OPEN, process

logger = logging.getLogger("app.surveys")


def make_surveys(session: Session) -> dict[str, Any]:
    waiting = SurveyRequest.kind == "space", SurveyRequest.status.in_(OPEN)
    counts = {"done": 0, "planned": 0, "not_possible": 0, "failed": 0}
    ids = session.scalars(
        select(SurveyRequest.id).where(*waiting).order_by(SurveyRequest.created_at)
    ).all()
    for survey_id in ids:
        try:
            # Holding the row means that a request is either cancelled or finished, never both.
            survey = session.scalar(
                select(SurveyRequest)
                .where(SurveyRequest.id == survey_id, *waiting)
                .with_for_update(skip_locked=True)
                .execution_options(populate_existing=True)
            )
            if survey is None:
                continue
            state = process(session, survey, datetime.now(UTC), today_in_pakistan())
            session.commit()
            counts[state] += 1
        except Exception:
            session.rollback()
            logger.exception("survey not made", extra={"survey_id": str(survey_id)})
            counts["failed"] += 1
    if counts["failed"] == len(ids) > 0:
        raise RuntimeError("No survey could be made")
    return counts
