from fastapi import APIRouter, Response
from sqlalchemy import select
from sqlalchemy.orm import defer

from app.db.models import District
from app.db.session import Db
from app.services.districts import district_json, outlines

router = APIRouter(prefix="/api/v1/districts", tags=["districts"])
CACHE = {"Cache-Control": "public, max-age=600"}


@router.get("")
def list_districts(db: Db, response: Response):
    response.headers.update(CACHE)
    rows = db.scalars(select(District).options(defer(District.boundary)).order_by(District.name_en))
    return {"districts": [district_json(row) for row in rows]}


@router.get("/outlines")
def read_outlines():
    """GeoJSON features with the ids of the list above."""
    return Response(outlines(), media_type="application/geo+json", headers=CACHE)
