from typing import Annotated

from fastapi import APIRouter, Query

from app.db.session import Db
from app.services.market import latest_rates, rate_history

router = APIRouter(prefix="/api/v1/mandi", tags=["market rates"])
Name = Annotated[str, Query(min_length=1, max_length=100)]


@router.get("")
def mandi(db: Db):
    return latest_rates(db)


@router.get("/history")
def history(
    db: Db, market: Name, crop: Name, unit: Name, days: Annotated[int, Query(ge=7, le=365)] = 90
):
    return {"points": rate_history(db, market, crop, unit, days)}
