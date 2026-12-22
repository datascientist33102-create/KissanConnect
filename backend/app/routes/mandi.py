from fastapi import APIRouter

from app.services.market import get_current_rates
from app.settings import settings

router = APIRouter(prefix="/api/mandi", tags=["market rates"])


@router.get("")
async def mandi():
    return {"source": settings.amis_url, **await get_current_rates()}
