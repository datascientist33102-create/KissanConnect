import io
import json
import warnings
from datetime import date, timedelta
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import FileResponse
from geoalchemy2.shape import from_shape, to_shape
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import func, select

from app.db.models import District, DistrictRisk, FarmerReport
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.pest.outlook import districts_with_calendar
from app.pest.rules import load_rules, pest_json
from app.services.fields import get_own_field, lock_account
from app.services.files import delete_photos, photo_path, save_photo, stored
from app.services.rate_limit import SlidingWindowRateLimiter
from app.services.weather import provider

router = APIRouter(prefix="/api/v1/pest", tags=["pest"])
MAX_PIXELS = 50_000_000
PHOTO_SIDE = 1600
# A photo can be replaced at the same address, so a browser has to ask again each time.
PHOTO_HEADERS = {"Cache-Control": "private, no-cache"}
REPORTS_PER_DAY = 10
new_photo_limit = SlidingWindowRateLimiter(limit=20, window_ms=24 * 60 * 60 * 1000)
MAP_DETAIL = 0.01  # degrees, about one kilometre: enough for a map of the whole province


@router.get("/catalog")
def read_catalog():
    rules = load_rules()
    return {
        "ruleVersion": rules.version,
        "preview": rules.status == "preview",
        "pests": [pest_json(pest) for pest in rules.pests],
    }


@router.get("/risk-map")
def read_risk_map(db: Db, pest: str, day: date | None = None):
    """Public. District figures only: no field, farmer or report can be recognised."""
    known = load_rules().pest(pest)
    if known is None:
        raise ApiError(404, "not_found", "This pest is not covered.")
    if day is None:
        day = db.scalar(select(func.max(DistrictRisk.day)).where(DistrictRisk.pest == pest))
    outline = func.ST_AsGeoJSON(func.ST_SimplifyPreserveTopology(District.boundary, MAP_DETAIL), 4)
    rows = db.execute(
        select(DistrictRisk, District, outline)
        .join(District, District.id == DistrictRisk.district_id)
        .where(DistrictRisk.pest == pest, DistrictRisk.day == day)
        .order_by(DistrictRisk.score.desc(), District.id)
    ).all()
    return {
        "type": "FeatureCollection",
        "pest": pest_json(known),
        "day": day.isoformat() if day else None,
        "preview": load_rules().status == "preview",
        # No calendar means no answer. It must never look like a low risk.
        "withoutCalendar": sorted(
            set(db.scalars(select(District.id))) - districts_with_calendar(db, known.crop)
        ),
        "source": {"name": provider.attribution, "url": provider.url},
        "features": [
            {
                "type": "Feature",
                "id": district.id,
                "geometry": json.loads(shape) if shape else None,
                "properties": {
                    "name": {"en": district.name_en, "ur": district.name_ur},
                    "score": risk.score,
                    "level": risk.level,
                    "favourableDays": risk.components["favourableDays"],
                    "weatherDays": risk.components["weatherDays"],
                    "officialReports": risk.components["nearbyReports"],
                },
            }
            for risk, district, shape in rows
        ],
    }


def report_json(report: FarmerReport) -> dict:
    pest = load_rules().pest(report.confirmed_pest) if report.confirmed_pest else None
    place = to_shape(report.place)
    return {
        "id": str(report.id),
        "fieldId": str(report.field_id),
        "crop": report.crop,
        "symptoms": report.symptoms,
        "place": [place.x, place.y],
        "hasPhoto": report.has_photo,
        "createdAt": report.created_at.isoformat(),
        "status": report.status,
        "confirmedPest": pest_json(pest)["name"] if pest else None,
        "reviewNote": report.review_note,
    }


def clean_photo(content: bytes) -> bytes:
    """Redraw the photo. This drops hidden data such as the phone's GPS position."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(content), formats=("JPEG", "PNG", "WEBP")) as image:
                if image.width * image.height > MAX_PIXELS:
                    raise ApiError(413, "too_large", "This photo is too large.")
                upright = ImageOps.exif_transpose(image).convert("RGB")
    except (
        UnidentifiedImageError,
        OSError,
        SyntaxError,
        ValueError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as exc:
        raise ApiError(422, "bad_photo", "Please choose a JPEG, PNG or WebP photo.") from exc
    upright.thumbnail((PHOTO_SIDE, PHOTO_SIDE))
    redrawn = Image.new("RGB", upright.size)
    redrawn.paste(upright)
    output = io.BytesIO()
    redrawn.save(output, "JPEG", quality=82)
    return output.getvalue()


@router.post("/reports", status_code=201)
def send_report(
    user: CurrentUser,
    db: Db,
    fieldId: Annotated[UUID, Form()],
    symptoms: Annotated[str, Form(min_length=5, max_length=1000)],
    photo: Annotated[UploadFile | None, File()] = None,
):
    field = get_own_field(db, user, fieldId)
    lock_account(db, user)
    recent = db.scalar(
        select(func.count()).where(
            FarmerReport.user_id == user.id,
            FarmerReport.created_at > func.now() - timedelta(days=1),
        )
    )
    if (recent or 0) >= REPORTS_PER_DAY:
        raise ApiError(429, "rate_limited", "You have sent many reports today. Try tomorrow.")
    picture = clean_photo(photo.file.read()) if photo and photo.size else None
    report = FarmerReport(
        id=uuid4(),
        user_id=user.id,
        field_id=field.id,
        place=from_shape(to_shape(field.boundary).centroid, srid=4326),
        crop=field.season.crop,
        symptoms=symptoms.strip(),
        has_photo=picture is not None,
    )
    db.add(report)
    db.flush()
    if picture:
        save_photo(report.id, picture)
    db.commit()
    db.refresh(report)
    return report_json(report)


@router.get("/reports")
def list_reports(user: CurrentUser, db: Db):
    reports = db.scalars(
        select(FarmerReport)
        .where(FarmerReport.user_id == user.id)
        .order_by(FarmerReport.created_at.desc())
        .limit(100)
    )
    return {"reports": [report_json(report) for report in reports]}


def _own_report(db: Db, user: CurrentUser, report_id: UUID, lock: bool = False) -> FarmerReport:
    query = select(FarmerReport).where(
        FarmerReport.id == report_id, FarmerReport.user_id == user.id
    )
    report = db.scalar(query.with_for_update() if lock else query)
    if report is None:
        raise ApiError(404, "not_found", "This report was not found.")
    return report


@router.delete("/reports/{report_id}", status_code=204)
def delete_report(report_id: UUID, user: CurrentUser, db: Db):
    db.delete(_own_report(db, user, report_id))
    db.commit()
    delete_photos([report_id])


@router.put("/reports/{report_id}/photo")
def replace_photo(report_id: UUID, user: CurrentUser, db: Db, photo: Annotated[UploadFile, File()]):
    """The better photo that an expert asked for. The expert's note stays until the next decision.

    The row stays locked to the end, so of two requests only the first finds the report waiting.
    """
    report = _own_report(db, user, report_id, lock=True)
    if report.status != "needs_photo":
        raise ApiError(409, "photo_not_requested", "No new photo is needed for this report.")
    wait = new_photo_limit.consume(str(user.id))
    if wait is not None:
        raise ApiError(
            429,
            "rate_limited",
            "You have sent many photos today. Try tomorrow.",
            headers={"Retry-After": str(wait)},
        )
    picture = clean_photo(photo.file.read())
    report.status, report.has_photo = "pending", True
    db.flush()
    save_photo(report.id, picture)
    db.commit()
    return report_json(report)


@router.get("/reports/{report_id}/photo", response_class=FileResponse)
def read_photo(report_id: UUID, user: CurrentUser, db: Db):
    """For the farmer who sent it, and for crop experts. Administrators only see counts."""
    report = (
        db.get(FarmerReport, report_id)
        if user.role == "reviewer"
        else _own_report(db, user, report_id)
    )
    path = stored(photo_path(report_id)) if report else None
    if path is None or not path.is_file():
        raise ApiError(404, "not_found", "This photo was not found.")
    return FileResponse(path, media_type="image/jpeg", headers=PHOTO_HEADERS)
