from datetime import UTC, datetime

from fastapi import APIRouter
from sqlalchemy import or_, select

from app.db.models import Scheme
from app.db.session import Db

router = APIRouter(prefix="/api/v1/schemes", tags=["schemes"])


@router.get("")
def schemes(db: Db):
    today = datetime.now(UTC).date()
    rows = db.scalars(
        select(Scheme)
        .where(Scheme.shown, or_(Scheme.closes_on.is_(None), Scheme.closes_on >= today))
        .order_by(Scheme.last_verified_at.desc(), Scheme.title_en)
    )
    return {
        "schemes": [
            {
                "id": row.id,
                "title": {"en": row.title_en, "ur": row.title_ur},
                "summary": {"en": row.summary_en, "ur": row.summary_ur},
                "source": {"name": row.source_name, "url": row.source_url},
                "lastVerifiedAt": row.last_verified_at.isoformat(),
                "closesOn": row.closes_on.isoformat() if row.closes_on else None,
            }
            for row in rows
        ]
    }
