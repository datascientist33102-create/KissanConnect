import logging
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse

from app.ai.photo_check import PhotoModelDown, look_at
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.routes.fields import Crop
from app.routes.pest import PHOTO_HEADERS, clean_photo
from app.services.fields import get_own_field
from app.services.files import check_photo_path, delete_check_photos, stored
from app.services.photo_checks import (
    begin,
    check_json,
    finish,
    get_own_check,
    give_up,
    own_checks,
    used_today,
)
from app.services.rate_limit import SlidingWindowRateLimiter
from app.settings import settings

logger = logging.getLogger("app.ai")
router = APIRouter(prefix="/api/v1/photo-checks", tags=["photo checks"])
SHOWN = 100
# Failed checks do not count for the day, but each one still costs a model call.
try_limit = SlidingWindowRateLimiter(limit=30, window_ms=24 * 60 * 60 * 1000)


def _prepare(db: Db, user: CurrentUser, field_id: UUID | None, content: bytes) -> bytes:
    if settings.openrouter_api_key is None:
        raise ApiError(503, "photo_check_unavailable", "Photo checks are not available right now.")
    if field_id is not None:
        get_own_field(db, user, field_id)
    picture = clean_photo(content)
    wait = try_limit.consume(str(user.id))
    if wait is not None:
        raise ApiError(
            429,
            "rate_limited",
            "You have sent many photos today. Try tomorrow.",
            headers={"Retry-After": str(wait)},
        )
    return picture


@router.post("", status_code=201)
async def check_photo(
    user: CurrentUser,
    db: Db,
    photo: Annotated[UploadFile, File()],
    crop: Annotated[Crop, Form()],
    fieldId: Annotated[UUID | None, Form()] = None,
    words: Annotated[str, Form(max_length=500)] = "",
    language: Annotated[Literal["en", "ur"], Form()] = "en",
):
    """Only a hint. No risk, alert or report is touched: a crop expert confirms those."""
    said = words.strip() or None
    picture = await run_in_threadpool(_prepare, db, user, fieldId, await photo.read())
    # After its commit no database connection is held while the model looks at the photo.
    check_id = await run_in_threadpool(begin, db, user, crop, fieldId, said, language)
    try:
        answer = await look_at(picture, crop, said, language)
        check = await run_in_threadpool(finish, db, check_id, answer, picture)
    except Exception as exc:
        await run_in_threadpool(give_up, db, check_id)
        if not isinstance(exc, PhotoModelDown):
            raise
        logger.error("photo model failed", extra={"reason": str(exc)})
        raise ApiError(
            502, "photo_check_failed", "The photo could not be checked. It was not counted."
        ) from exc
    return check_json(check)


@router.get("")
def list_checks(user: CurrentUser, db: Db):
    return {
        "available": settings.openrouter_api_key is not None,
        "dailyLimit": settings.photo_daily_limit,
        "usedToday": used_today(db, user),
        "checks": [check_json(check) for check in own_checks(db, user, SHOWN)],
    }


@router.delete("/{check_id}", status_code=204)
def delete_check(check_id: UUID, user: CurrentUser, db: Db):
    db.delete(get_own_check(db, user, check_id))
    db.commit()
    delete_check_photos([check_id])


@router.get("/{check_id}/photo", response_class=FileResponse)
def read_photo(check_id: UUID, user: CurrentUser, db: Db):
    """Only for the farmer who took it. An expert sees a photo once it is sent as a report."""
    path = stored(check_photo_path(get_own_check(db, user, check_id).id))
    if not path.is_file():
        raise ApiError(404, "not_found", "This photo was not found.")
    return FileResponse(path, media_type="image/jpeg", headers=PHOTO_HEADERS)
