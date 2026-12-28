"""Load what the satellite saw of a field and describe its condition."""

from datetime import UTC, date, datetime, timedelta

from geoalchemy2 import Geography
from sqlalchemy import cast, delete, func, select
from sqlalchemy.orm import Session, aliased, joinedload, undefer

from app.db.models import EvidenceAsset, Field, FieldObservation, FieldSeason, RadarObservation
from app.satellite import CREDIT
from app.satellite.health import Health, Observation, Season, assess
from app.services.fields import days_since_sowing

PEER_DISTANCE_M = 5000
PEER_SOWING_DAYS = 10
MAX_PEERS = 200
# How far back to look when the farmer has not given a sowing date.
DEFAULT_SEASON_DAYS = 120


def season_start(season: FieldSeason, today: date) -> date:
    return season.sowing_date or (season.ended_on or today) - timedelta(days=DEFAULT_SEASON_DAYS)


def _season(season: FieldSeason, rows: list[FieldObservation], today: date) -> Season:
    start, end = season_start(season, today), season.ended_on or today
    return Season(
        crop=season.crop,
        sowing=season.sowing_date,
        observations=[
            Observation(row.day, row.ndvi, row.ndre, row.ndmi)
            for row in rows
            if start <= row.day <= end
            and row.ndvi is not None
            and row.ndre is not None
            and row.ndmi is not None
        ],
    )


def _peers(db: Session, field: Field, today: date) -> list[Season]:
    """Fields of the same crop, sown at about the same time, within five kilometres."""
    sowing = field.season.sowing_date
    if sowing is None or field.season.crop == "other":
        return []
    own = aliased(Field)
    margin = timedelta(days=PEER_SOWING_DAYS)
    seasons = db.scalars(
        select(FieldSeason)
        .join(Field)
        .join(own, own.id == field.id)
        .where(
            Field.id != field.id,
            FieldSeason.ended_on.is_(None),
            FieldSeason.crop == field.season.crop,
            FieldSeason.sowing_date.between(sowing - margin, sowing + margin),
            func.ST_DWithin(
                cast(Field.boundary, Geography), cast(own.boundary, Geography), PEER_DISTANCE_M
            ),
        )
        .limit(MAX_PEERS)
    ).all()
    if not seasons:
        return []
    rows: dict = {season.field_id: [] for season in seasons}
    recent = today - timedelta(days=60)
    for row in db.scalars(
        select(FieldObservation)
        .where(FieldObservation.field_id.in_(rows), FieldObservation.day >= recent)
        .order_by(FieldObservation.day)
    ):
        rows[row.field_id].append(row)
    return [_season(season, rows[season.field_id], today) for season in seasons]


def _observations(db: Session, field: Field, grids: bool = False) -> list[FieldObservation]:
    query = (
        select(FieldObservation)
        .where(FieldObservation.field_id == field.id)
        .options(joinedload(FieldObservation.scene))
        .order_by(FieldObservation.day)
    )
    return list(db.scalars(query.options(undefer(FieldObservation.grid)) if grids else query))


def field_health(
    db: Session, field: Field, today: date | None = None
) -> tuple[Health, list[FieldObservation]]:
    today = today or datetime.now(UTC).date()
    rows = _observations(db, field)
    health = assess(
        _season(field.season, rows, today),
        [_season(old, rows, today) for old in field.seasons if old.ended_on],
        _peers(db, field, today),
        today,
    )
    start = season_start(field.season, today)
    return health, [row for row in rows if row.day >= start]


def _observation_json(row: FieldObservation) -> dict:
    return {
        "date": row.day.isoformat(),
        "clearPercent": round(row.valid_fraction * 100),
        "sceneCloudPercent": round(row.scene.cloud_pct),
        "ndvi": row.ndvi,
        "ndre": row.ndre,
        "ndmi": row.ndmi,
    }


def exported_observations(db: Session, field: Field) -> list[dict]:
    return [
        {**_observation_json(row), "growthGrid": row.grid}
        for row in _observations(db, field, grids=True)
    ]


def health_json(db: Session, field: Field) -> dict:
    health, rows = field_health(db, field)
    checked = field.season.images_checked_until
    return {
        "badge": health.badge,
        "reasons": health.reasons,
        "checkedUntil": checked.isoformat() if checked else None,
        "lastClearDate": health.last_clear.isoformat() if health.last_clear else None,
        "daysSinceSowing": days_since_sowing(field.season.sowing_date),
        "change10d": health.change_10d,
        "zHistory": health.z_history,
        "zPeers": health.z_peers,
        "percentVsNormal": health.percent_vs_normal,
        "observations": [_observation_json(row) for row in rows],
        "curve": [{"date": day.isoformat(), "ndvi": value} for day, value in health.curve],
        "normalBand": [
            {
                "date": point.day.isoformat(),
                "low": point.low,
                "middle": point.middle,
                "high": point.high,
            }
            for point in health.band
        ],
        "credit": CREDIT,
    }


def evidence_json(db: Session, field: Field, start: date | None, end: date | None) -> dict:
    query = (
        select(EvidenceAsset)
        .where(EvidenceAsset.field_id == field.id)
        .options(joinedload(EvidenceAsset.scene))
        .order_by(EvidenceAsset.day.desc(), EvidenceAsset.kind)
    )
    if start:
        query = query.where(EvidenceAsset.day >= start)
    if end:
        query = query.where(EvidenceAsset.day <= end)
    return {
        "pictures": [
            {
                "id": str(asset.id),
                "date": asset.day.isoformat(),
                "kind": asset.kind,
                "sceneCloudPercent": round(asset.scene.cloud_pct),
                "url": f"/api/v1/fields/{field.id}/evidence/{asset.id}",
            }
            for asset in db.scalars(query)
        ],
        "credit": CREDIT,
    }


def forget_images(db: Session, field: Field) -> None:
    """A moved boundary makes everything measured so far wrong."""
    for model in (EvidenceAsset, FieldObservation, RadarObservation):
        db.execute(delete(model).where(model.field_id == field.id))
    for season in field.seasons:
        season.images_checked_until = season.radar_checked_until = None
