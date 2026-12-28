from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from geoalchemy2 import Geometry, WKBElement
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    LargeBinary,
    MetaData,
    Numeric,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    # Fixed names let later migrations alter or drop constraints reliably.
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_name)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s",
            "pk": "pk_%(table_name)s",
        }
    )
    type_annotation_map = {datetime: DateTime(timezone=True), dict[str, Any]: JSONB}


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("language IN ('en','ur')", name="language"),
        CheckConstraint("role IN ('farmer','reviewer','admin')", name="role"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    firebase_uid: Mapped[str] = mapped_column(String(128), unique=True)
    email: Mapped[str | None] = mapped_column(String(254))
    phone: Mapped[str | None] = mapped_column(String(30))
    language: Mapped[str] = mapped_column(String(2), server_default="en")
    role: Mapped[str] = mapped_column(String(16), server_default="farmer")
    # Set while the account is paused. It may then only export or delete its own data.
    paused_at: Mapped[datetime | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())

    profile: Mapped["FarmerProfile"] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )


class FarmerProfile(Base):
    __tablename__ = "farmer_profiles"
    __table_args__ = (
        CheckConstraint("land_acres BETWEEN 0 AND 100000", name="land_acres"),
        CheckConstraint("(farm_latitude IS NULL) = (farm_longitude IS NULL)", name="farm_location"),
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    full_name: Mapped[str | None] = mapped_column(String(100))
    district: Mapped[str | None] = mapped_column(String(80))
    village: Mapped[str | None] = mapped_column(String(100))
    primary_crop: Mapped[str | None] = mapped_column(String(80))
    land_acres: Mapped[Decimal | None] = mapped_column(Numeric(9, 2))
    # Often the home of a person: only the owner ever reads these two, and nothing logs them.
    farm_latitude: Mapped[float | None]
    farm_longitude: Mapped[float | None]

    user: Mapped[User] = relationship(back_populates="profile")


class ContactMessage(Base):
    __tablename__ = "contact_messages"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(254))
    message: Mapped[str] = mapped_column(String(2000))
    language: Mapped[str] = mapped_column(String(2))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)


class JobRun(Base):
    __tablename__ = "job_runs"
    __table_args__ = (
        CheckConstraint("status IN ('running','succeeded','failed')", name="status"),
        Index("ix_job_runs_job_id", "job", "id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    job: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(16))
    started_at: Mapped[datetime] = mapped_column(server_default=func.now())
    finished_at: Mapped[datetime | None]
    counts: Mapped[dict[str, Any]] = mapped_column(server_default="{}")
    error: Mapped[str | None] = mapped_column(String(500))


class JobRequest(Base):
    """An administrator asked for a job. The worker starts it; the API never does."""

    __tablename__ = "job_requests"
    __table_args__ = (
        Index(
            "uq_job_requests_open",
            "job",
            unique=True,
            postgresql_where=text("finished_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    job: Mapped[str] = mapped_column(String(64))
    requested_at: Mapped[datetime] = mapped_column(server_default=func.now())
    started_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]


class SystemSwitch(Base):
    """Settings an administrator changes while the system runs, such as pausing all alerts."""

    __tablename__ = "system_switches"

    name: Mapped[str] = mapped_column(String(40), primary_key=True)
    is_on: Mapped[bool]
    changed_at: Mapped[datetime]


class AuditLog(Base):
    """Security-relevant actions. Holds internal IDs only, never names, emails or phones.

    A database trigger refuses every UPDATE and DELETE.
    """

    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)
    actor_id: Mapped[UUID | None]  # no foreign key: the entry outlives a deleted account
    actor_role: Mapped[str | None] = mapped_column(String(16))  # the role at that moment
    action: Mapped[str] = mapped_column(String(64))
    detail: Mapped[dict[str, Any]] = mapped_column(server_default="{}")


class District(Base):
    """Seeded by a migration. The point is the district headquarters."""

    __tablename__ = "districts"
    __table_args__ = (
        CheckConstraint(
            "province IN ('punjab','sindh','khyber-pakhtunkhwa','balochistan','islamabad',"
            "'gilgit-baltistan','azad-kashmir')",
            name="province",
        ),
        CheckConstraint("support_level IN ('basic','preview','full')", name="support_level"),
        {"info": {"reference": True}},
    )

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name_en: Mapped[str] = mapped_column(String(80))
    name_ur: Mapped[str] = mapped_column(String(80))
    latitude: Mapped[float]
    longitude: Mapped[float]
    province: Mapped[str] = mapped_column(String(20))
    # Basic: weather and crop health. Preview: also pest risk. Full: approved by an expert.
    support_level: Mapped[str] = mapped_column(String(10), server_default="basic")
    boundary: Mapped[WKBElement | None] = mapped_column(Geometry("MULTIPOLYGON", srid=4326))


class CropCalendar(Base):
    """Usual sowing and harvest dates, as "MM-DD". Filled by a migration, each with its source."""

    __tablename__ = "crop_calendars"
    __table_args__ = (
        UniqueConstraint("province", "crop", "planting", "area", name="uq_crop_calendars_row"),
        CheckConstraint("(harvest_start IS NULL) = (harvest_end IS NULL)", name="harvest"),
        CheckConstraint("source_url LIKE 'https://%'", name="source_url"),
        CheckConstraint("status IN ('unchecked','checked')", name="status"),
        {"info": {"reference": True}},
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    province: Mapped[str] = mapped_column(String(20))
    crop: Mapped[str] = mapped_column(String(20))
    planting: Mapped[str] = mapped_column(String(10))  # main, second, spring, summer or autumn
    area: Mapped[str] = mapped_column(String(80))  # the area the source describes
    districts: Mapped[list[str]] = mapped_column(JSONB)  # empty: the whole province
    sowing_start: Mapped[str] = mapped_column(String(5))
    sowing_end: Mapped[str] = mapped_column(String(5))
    harvest_start: Mapped[str | None] = mapped_column(String(5))
    harvest_end: Mapped[str | None] = mapped_column(String(5))
    source_name: Mapped[str] = mapped_column(String(160))
    source_url: Mapped[str] = mapped_column(String(400))
    note: Mapped[str | None] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(10), server_default="unchecked")
    checked_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    checked_at: Mapped[datetime | None]


class WeatherCell(Base):
    """One 0.1 degree (about 11 km) square, stored as tenths of a degree to stay exact."""

    __tablename__ = "weather_cells"
    __table_args__ = (UniqueConstraint("lat10", "lon10", name="uq_weather_cells_position"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    lat10: Mapped[int]
    lon10: Mapped[int]
    provider: Mapped[str | None] = mapped_column(String(40))
    fetched_at: Mapped[datetime | None]
    # Measured days for the cotton heat, only for squares that need them.
    history_loaded_at: Mapped[datetime | None]  # when the first years were fetched
    history_checked_at: Mapped[datetime | None]  # when the archive was last asked
    history_until: Mapped[date | None]


class WeatherDaily(Base):
    __tablename__ = "weather_grid_daily"

    cell_id: Mapped[int] = mapped_column(
        ForeignKey("weather_cells.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[date] = mapped_column(primary_key=True)
    temp_min_c: Mapped[float | None]
    temp_max_c: Mapped[float | None]
    rain_mm: Mapped[float | None]
    rain_probability: Mapped[int | None]
    wind_max_kmh: Mapped[float | None]
    et0_mm: Mapped[float | None]
    weather_code: Mapped[int | None]


class WeatherHistory(Base):
    """Measured high and low of past days, from the weather archive. Never a forecast."""

    __tablename__ = "weather_history"

    cell_id: Mapped[int] = mapped_column(
        ForeignKey("weather_cells.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[date] = mapped_column(primary_key=True)
    temp_min_c: Mapped[float]
    temp_max_c: Mapped[float]


class WeatherHourly(Base):
    __tablename__ = "weather_grid_hourly"

    cell_id: Mapped[int] = mapped_column(
        ForeignKey("weather_cells.id", ondelete="CASCADE"), primary_key=True
    )
    at: Mapped[datetime] = mapped_column(primary_key=True)
    temp_c: Mapped[float | None]
    humidity_pct: Mapped[float | None]
    rain_mm: Mapped[float | None]


class MandiRate(Base):
    __tablename__ = "mandi_rates"
    __table_args__ = (
        UniqueConstraint("market", "crop", "unit", "reported_on", name="uq_mandi_rates_row"),
        CheckConstraint("price > 0", name="price"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    market: Mapped[str] = mapped_column(String(100))
    district: Mapped[str | None] = mapped_column(String(80))
    crop: Mapped[str] = mapped_column(String(100))
    unit: Mapped[str] = mapped_column(String(60))
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    reported_on: Mapped[date] = mapped_column(index=True)
    fetched_at: Mapped[datetime]
    source_url: Mapped[str] = mapped_column(String(300))


class AppSecret(Base):
    """Random values the server makes for itself, such as the salt for guest addresses."""

    __tablename__ = "app_secrets"

    name: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[str] = mapped_column(String(128))


class AdvisorChat(Base):
    """`session_id` comes from the browser, so it only identifies a chat together with its owner."""

    __tablename__ = "advisor_chats"
    __table_args__ = (
        Index(
            "uq_advisor_chats_owner_session",
            "user_id",
            "session_id",
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    session_id: Mapped[UUID]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)

    messages: Mapped[list["AdvisorMessage"]] = relationship(
        order_by="AdvisorMessage.id", passive_deletes=True
    )


class AdvisorMessage(Base):
    __tablename__ = "advisor_messages"
    __table_args__ = (CheckConstraint("role IN ('user','assistant')", name="role"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    chat_id: Mapped[int] = mapped_column(
        ForeignKey("advisor_chats.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(10))
    content: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class AdvisorUsage(Base):
    __tablename__ = "advisor_usage"

    day: Mapped[date] = mapped_column(primary_key=True)
    client: Mapped[str] = mapped_column(String(80), primary_key=True)
    count: Mapped[int]


class Scheme(Base):
    """A government scheme. The columns that prove where it came from are required."""

    __tablename__ = "schemes"
    __table_args__ = (CheckConstraint("source_url LIKE 'https://%'", name="source_url"),)

    id: Mapped[str] = mapped_column(String(60), primary_key=True)
    title_en: Mapped[str] = mapped_column(String(160))
    title_ur: Mapped[str] = mapped_column(String(160))
    summary_en: Mapped[str] = mapped_column(String(1000))
    summary_ur: Mapped[str] = mapped_column(String(1000))
    source_name: Mapped[str] = mapped_column(String(160))
    source_url: Mapped[str] = mapped_column(String(400))
    last_verified_at: Mapped[date]
    closes_on: Mapped[date | None]
    shown: Mapped[bool] = mapped_column(server_default=text("true"))


class Field(Base):
    """A farmer's field. The boundary is personal data: only its owner may see it."""

    __tablename__ = "fields"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    notes: Mapped[str | None] = mapped_column(String(500))
    boundary: Mapped[WKBElement] = mapped_column(Geometry("POLYGON", srid=4326))
    area_ha: Mapped[float]
    district_id: Mapped[str] = mapped_column(ForeignKey("districts.id"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())

    seasons: Mapped[list["FieldSeason"]] = relationship(
        order_by="FieldSeason.ended_on.desc().nulls_first()",
        passive_deletes=True,
        back_populates="field",
    )

    @property
    def season(self) -> "FieldSeason":
        """The current season. Every field has exactly one that has not ended."""
        return next(season for season in self.seasons if season.ended_on is None)


IRRIGATION = ("canal", "tubewell", "canal_and_tubewell", "rainfed", "drip", "other")


class FieldSeason(Base):
    __tablename__ = "field_seasons"
    __table_args__ = (
        CheckConstraint(
            "irrigation IN (" + ",".join(f"'{name}'" for name in IRRIGATION) + ")",
            name="irrigation",
        ),
        Index(
            "uq_field_seasons_current",
            "field_id",
            unique=True,
            postgresql_where=text("ended_on IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"), index=True)
    crop: Mapped[str] = mapped_column(String(20))
    sowing_date: Mapped[date | None]
    ended_on: Mapped[date | None]
    variety: Mapped[str | None] = mapped_column(String(60))
    irrigation: Mapped[str | None] = mapped_column(String(20))
    # Satellite images up to this day are stored. Empty means none have been looked for yet.
    images_checked_until: Mapped[date | None]
    radar_checked_until: Mapped[date | None]
    estimate: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    field: Mapped[Field] = relationship(back_populates="seasons")


class TrapCount(Base):
    """What a farmer counted in a cotton field: moths, damaged flowers or bolls, or both."""

    __tablename__ = "trap_counts"
    __table_args__ = (
        CheckConstraint(
            "num_nulls(traps, moths, nights) IN (0, 3) AND "
            "num_nulls(part, checked, damaged) IN (0, 3) AND "
            "(traps IS NOT NULL OR checked IS NOT NULL)",
            name="complete",
        ),
        CheckConstraint("traps > 0 AND moths >= 0 AND nights > 0", name="traps"),
        CheckConstraint("checked > 0 AND damaged BETWEEN 0 AND checked", name="damage"),
        CheckConstraint("part IN ('flowers','bolls')", name="part"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"), index=True)
    season_id: Mapped[int] = mapped_column(
        ForeignKey("field_seasons.id", ondelete="CASCADE"), index=True
    )
    counted_on: Mapped[date]
    traps: Mapped[int | None]
    moths: Mapped[int | None]
    nights: Mapped[int | None]
    part: Mapped[str | None] = mapped_column(String(8))
    checked: Mapped[int | None]
    damaged: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class SatelliteScene(Base):
    __tablename__ = "satellite_scenes"

    id: Mapped[str] = mapped_column(String(120), primary_key=True)
    provider: Mapped[str] = mapped_column(String(40))
    tile: Mapped[str] = mapped_column(String(10))
    acquired_at: Mapped[datetime] = mapped_column(index=True)
    cloud_pct: Mapped[float]


class FieldObservation(Base):
    """What one satellite pass saw of one field. Too cloudy passes have no index values."""

    __tablename__ = "field_observations"
    __table_args__ = (
        UniqueConstraint("field_id", "day", name="uq_field_observations_field_day"),
        CheckConstraint("valid_fraction BETWEEN 0 AND 1", name="valid_fraction"),
        CheckConstraint("(ndvi IS NULL) = (stats IS NULL)", name="complete"),
        CheckConstraint("grid IS NULL OR stats IS NOT NULL", name="grid"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    scene_id: Mapped[str] = mapped_column(ForeignKey("satellite_scenes.id"))
    day: Mapped[date]
    valid_fraction: Mapped[float]
    ndvi: Mapped[float | None]
    ndre: Mapped[float | None]
    ndmi: Mapped[float | None]
    # Mean, spread and 10/90 percentiles of each index over the field.
    stats: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    # Greenness inside the field, as `weak_areas.Grid`. It shows the shape of the field, so it is
    # personal data. Loaded only when asked for: most readers need the averages alone.
    grid: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True), deferred=True)

    scene: Mapped[SatelliteScene] = relationship()


class WatchArea(Base):
    """A square of farmland, about 1 km wide, that shows how a district is doing.

    Seeded by a migration from app/data/watch-areas.json. It is not the field of any user.
    """

    __tablename__ = "watch_areas"
    __table_args__ = (
        CheckConstraint("cropland BETWEEN 0 AND 1", name="cropland"),
        UniqueConstraint("district_id", "part", name="uq_watch_areas_district_part"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    district_id: Mapped[str] = mapped_column(ForeignKey("districts.id"))
    part: Mapped[int]
    boundary: Mapped[WKBElement] = mapped_column(Geometry("POLYGON", srid=4326))
    cropland: Mapped[float]
    checked_until: Mapped[date | None]
    # The same weeks of earlier years have been read up to this day of the present year.
    past_until: Mapped[date | None]
    picture_day: Mapped[date | None]


class AreaObservation(Base):
    """What one satellite pass saw of one square. Too cloudy passes have no index values."""

    __tablename__ = "area_observations"
    __table_args__ = (
        UniqueConstraint("area_id", "day", name="uq_area_observations_area_day"),
        CheckConstraint("valid_fraction BETWEEN 0 AND 1", name="valid_fraction"),
        CheckConstraint("(ndvi IS NULL) = (ndmi IS NULL)", name="complete"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    area_id: Mapped[int] = mapped_column(ForeignKey("watch_areas.id", ondelete="CASCADE"))
    scene_id: Mapped[str] = mapped_column(ForeignKey("satellite_scenes.id"))
    day: Mapped[date]
    valid_fraction: Mapped[float]
    ndvi: Mapped[float | None]
    ndmi: Mapped[float | None]


class RadarObservation(Base):
    """The mean radar echo of one field in one pass. It sees through clouds, but it is no
    greenness and no health: only `app.satellite.radar` may say what it means."""

    __tablename__ = "radar_observations"
    __table_args__ = (
        UniqueConstraint(
            "field_id", "day", "relative_orbit", name="uq_radar_observations_field_day_orbit"
        ),
        CheckConstraint("orbit IN ('ascending','descending')", name="orbit"),
        CheckConstraint("dots > 0", name="dots"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    scene_id: Mapped[str] = mapped_column(String(120))
    day: Mapped[date]
    orbit: Mapped[str] = mapped_column(String(10))
    relative_orbit: Mapped[int]
    vv_db: Mapped[float]
    vh_db: Mapped[float]
    dots: Mapped[int]


class EvidenceAsset(Base):
    """A picture of a field on disk, at data/chips/<field>/<day>_<kind>.png."""

    __tablename__ = "evidence_assets"
    __table_args__ = (
        UniqueConstraint("field_id", "day", "kind", name="uq_evidence_assets_field_day_kind"),
        CheckConstraint("kind IN ('rgb','ndvi')", name="kind"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    scene_id: Mapped[str] = mapped_column(ForeignKey("satellite_scenes.id"))
    day: Mapped[date]
    kind: Mapped[str] = mapped_column(String(8))

    scene: Mapped[SatelliteScene] = relationship()

    @property
    def filename(self) -> str:
        return f"{self.day.isoformat()}_{self.kind}.png"


class RiskScore(Base):
    """One pest, one field, one day. The parts and the rule version make it explainable."""

    __tablename__ = "risk_scores"
    __table_args__ = (
        UniqueConstraint("field_id", "pest", "day", name="uq_risk_scores_field_pest_day"),
        CheckConstraint("score BETWEEN 0 AND 100", name="score"),
        CheckConstraint("level IN ('low','watch','warning','alert')", name="level"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    pest: Mapped[str] = mapped_column(String(40))
    day: Mapped[date]
    score: Mapped[int]
    level: Mapped[str] = mapped_column(String(10))
    confidence: Mapped[float]
    components: Mapped[dict[str, Any]]
    rule_version: Mapped[str] = mapped_column(String(20))


class DistrictRisk(Base):
    """The public map: weather at the district headquarters and a typical sowing date."""

    __tablename__ = "district_risks"
    __table_args__ = (CheckConstraint("level IN ('low','watch','warning','alert')", name="level"),)

    district_id: Mapped[str] = mapped_column(ForeignKey("districts.id"), primary_key=True)
    pest: Mapped[str] = mapped_column(String(40), primary_key=True)
    day: Mapped[date] = mapped_column(primary_key=True)
    score: Mapped[int]
    level: Mapped[str] = mapped_column(String(10))
    confidence: Mapped[float]
    components: Mapped[dict[str, Any]]
    rule_version: Mapped[str] = mapped_column(String(20))


class RiskOutlook(Base):
    """One pest on one coming day, for a district or for a field.

    `made_on` and `valid_on` let every forecast be compared with what was found later.
    """

    __tablename__ = "risk_outlooks"
    __table_args__ = (
        CheckConstraint("(district_id IS NULL) <> (field_id IS NULL)", name="owner"),
        CheckConstraint("valid_on >= made_on", name="days"),
        CheckConstraint("score BETWEEN 0 AND 100", name="score"),
        CheckConstraint("level IN ('low','watch','warning','alert')", name="level"),
        CheckConstraint("missing IN ('no_weather','not_sown')", name="missing"),
        CheckConstraint(
            "(score IS NULL) = (missing IS NOT NULL) AND (score IS NULL) = (level IS NULL)",
            name="complete",
        ),
        UniqueConstraint(
            "district_id", "pest", "made_on", "valid_on", name="uq_risk_outlooks_district"
        ),
        UniqueConstraint("field_id", "pest", "made_on", "valid_on", name="uq_risk_outlooks_field"),
        Index("ix_risk_outlooks_made_on", "made_on", "pest"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    district_id: Mapped[str | None] = mapped_column(ForeignKey("districts.id"))
    field_id: Mapped[UUID | None] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    pest: Mapped[str] = mapped_column(String(40))
    made_on: Mapped[date]
    valid_on: Mapped[date]
    # The farmer's date for a field, the calendar's date for a district.
    sowing_date: Mapped[date]
    score: Mapped[int | None]
    level: Mapped[str | None] = mapped_column(String(10))
    missing: Mapped[str | None] = mapped_column(String(16))  # why there is no score
    confidence: Mapped[float | None]
    components: Mapped[dict[str, Any]]
    rule_version: Mapped[str] = mapped_column(String(20))
    made_at: Mapped[datetime] = mapped_column(server_default=func.now())


class OfficialAlert(Base):
    """An alert of a public office. A person enters it: python -m app.db.official_alerts"""

    __tablename__ = "official_alerts"
    __table_args__ = (
        CheckConstraint(
            "province IN ('punjab','sindh','khyber-pakhtunkhwa','balochistan','islamabad',"
            "'gilgit-baltistan','azad-kashmir')",
            name="province",
        ),
        CheckConstraint("source_url LIKE 'https://%'", name="source_url"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    province: Mapped[str | None] = mapped_column(String(20))  # empty: the whole country
    issued_on: Mapped[date] = mapped_column(index=True)
    summary_en: Mapped[str] = mapped_column(String(500))
    summary_ur: Mapped[str] = mapped_column(String(500))
    source_name: Mapped[str] = mapped_column(String(160))
    source_url: Mapped[str] = mapped_column(String(400))
    added_at: Mapped[datetime] = mapped_column(server_default=func.now())


class SurveyRequest(Base):
    """A farmer's wish to have a field looked at. A cancelled request is deleted."""

    __tablename__ = "survey_requests"
    __table_args__ = (
        CheckConstraint("kind IN ('space','visit')", name="kind"),
        CheckConstraint("status IN ('received','planned','done','not_possible')", name="status"),
        CheckConstraint("status <> 'not_possible' OR reason IS NOT NULL", name="reason"),
        Index(
            "uq_survey_requests_open",
            "field_id",
            "kind",
            unique=True,
            postgresql_where=text("status IN ('received','planned')"),
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(8))
    worry: Mapped[str | None] = mapped_column(String(500))
    contact_allowed: Mapped[bool]
    status: Mapped[str] = mapped_column(String(16), server_default="received")
    reason: Mapped[str | None] = mapped_column(String(32))  # why it waits or is not possible
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())

    field: Mapped[Field] = relationship()
    result: Mapped["SurveyResult | None"] = relationship(passive_deletes=True)


class SurveyResult(Base):
    """The report as codes and numbers, frozen on the day it was made.

    The pictures are copies: the originals disappear when the farmer redraws the field.
    """

    __tablename__ = "survey_results"

    request_id: Mapped[UUID] = mapped_column(
        ForeignKey("survey_requests.id", ondelete="CASCADE"), primary_key=True
    )
    facts: Mapped[dict[str, Any]]
    picture_rgb: Mapped[bytes | None] = mapped_column(deferred=True)
    picture_ndvi: Mapped[bytes | None] = mapped_column(deferred=True)
    made_at: Mapped[datetime] = mapped_column(server_default=func.now())


ALERT_CATEGORIES = (
    "pest_forecast",
    "disease_forecast",
    "crop_health",
    "water_stress",
    "weather_hazard",
    "growth_stage",
    "nearby_outbreak",
    "data_quality",
)


class Alert(Base):
    __tablename__ = "alerts"
    __table_args__ = (
        CheckConstraint(
            "category IN (" + ",".join(f"'{name}'" for name in ALERT_CATEGORIES) + ")",
            name="category",
        ),
        CheckConstraint("level IN ('info','watch','warning','alert')", name="level"),
        Index("ix_alerts_user_created", "user_id", "created_at"),
        Index("ix_alerts_field_subject", "field_id", "category", "subject"),
        # The last guard: no level of a generation is ever announced twice.
        Index(
            "uq_alerts_generation",
            "season_id",
            "subject",
            "generation",
            "level",
            unique=True,
            postgresql_where=text("generation IS NOT NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    season_id: Mapped[int] = mapped_column(ForeignKey("field_seasons.id", ondelete="CASCADE"))
    category: Mapped[str] = mapped_column(String(20))
    # What exactly: a pest, a hazard or a growth stage.
    subject: Mapped[str] = mapped_column(String(40))
    level: Mapped[str] = mapped_column(String(10))
    score: Mapped[int | None]
    confidence: Mapped[float | None]
    evidence: Mapped[dict[str, Any]]
    rule_version: Mapped[str] = mapped_column(String(40))
    # Only for cotton: the insect generation, 0 before the first or while it is not known.
    generation: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    read_at: Mapped[datetime | None]
    # Wording by the model, per language. Empty: tried and refused. NULL: not tried.
    texts: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    pushed_at: Mapped[datetime | None]

    field: Mapped[Field] = relationship()
    season: Mapped["FieldSeason"] = relationship()
    feedback: Mapped["AlertFeedback | None"] = relationship(passive_deletes=True)


class AiText(Base):
    """Checked wording by packet hash, so that the same facts are paid for once."""

    __tablename__ = "ai_texts"

    packet_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    language: Mapped[str] = mapped_column(String(2))
    model: Mapped[str] = mapped_column(String(80))
    prompt_version: Mapped[str] = mapped_column(String(40))
    # NULL when every draft broke a rule. `problems` says which.
    text: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    problems: Mapped[list[str]] = mapped_column(JSONB)
    attempts: Mapped[int]
    input_tokens: Mapped[int]
    output_tokens: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class PushSubscription(Base):
    """One browser that asked for notifications."""

    __tablename__ = "push_subscriptions"
    __table_args__ = (CheckConstraint("language IN ('en','ur')", name="language"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    endpoint: Mapped[str] = mapped_column(String(1000), unique=True)
    p256dh: Mapped[str] = mapped_column(String(104))
    auth: Mapped[str] = mapped_column(String(44))
    language: Mapped[str] = mapped_column(String(2))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class AlertFeedback(Base):
    """What the farmer found. These answers are the labels for improving the rules."""

    __tablename__ = "alert_feedback"
    __table_args__ = (
        CheckConstraint("answer IN ('helpful','not_accurate','found_pest')", name="answer"),
    )

    alert_id: Mapped[UUID] = mapped_column(
        ForeignKey("alerts.id", ondelete="CASCADE"), primary_key=True
    )
    answer: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())


class FieldCheck(Base):
    """A farmer looked for one pest in one field on one day. It is no confirmed finding.

    Every "found" and "not found" is here, also one given to an alert, so each counts once.
    """

    __tablename__ = "field_checks"
    __table_args__ = (
        UniqueConstraint("field_id", "pest", "checked_on", name="uq_field_checks_field_pest_day"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    alert_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("alerts.id", ondelete="SET NULL"), index=True
    )
    pest: Mapped[str] = mapped_column(String(40))
    checked_on: Mapped[date]
    found: Mapped[bool]
    note: Mapped[str | None] = mapped_column(String(300))
    # The moment of the present answer. A second answer on the same day replaces the first.
    answered_at: Mapped[datetime] = mapped_column(server_default=func.now())


class ForecastComparison(Base):
    """What was forecast and what was found for one pest in one district and week.

    The weekly job makes these rows. They hold numbers of farmers and warnings, never who.
    """

    __tablename__ = "forecast_comparisons"
    __table_args__ = (
        CheckConstraint("(score IS NULL) = (level IS NULL)", name="forecast"),
        CheckConstraint("farmers_found BETWEEN 0 AND farmers", name="farmers"),
        CheckConstraint(
            "confirmed BETWEEN 0 AND answered AND answered <= warnings", name="warnings"
        ),
        Index("ix_forecast_comparisons_season", "pest", "season"),
    )

    pest: Mapped[str] = mapped_column(String(40), primary_key=True)
    district_id: Mapped[str] = mapped_column(ForeignKey("districts.id"), primary_key=True)
    week_start: Mapped[date] = mapped_column(primary_key=True)
    week_end: Mapped[date]
    season: Mapped[str] = mapped_column(String(7))
    # The highest value of the week, forecast before it began. Empty: there was no forecast.
    score: Mapped[int | None]
    level: Mapped[str | None] = mapped_column(String(10))
    rule_version: Mapped[str | None] = mapped_column(String(20))
    official_pct: Mapped[float | None]
    farmers: Mapped[int]  # different farmers who looked and answered
    farmers_found: Mapped[int]
    expert_confirmed: Mapped[bool]
    warned: Mapped[bool]  # by the forecast or an alert, before the first finding
    warnings: Mapped[int]
    answered: Mapped[int]
    confirmed: Mapped[int]
    lead_days: Mapped[int]  # added up over the confirmed warnings
    compared_at: Mapped[datetime] = mapped_column(server_default=func.now())


REVIEW_STATES = "status IN ('pending','approved','rejected')"


class OfficialReport(Base):
    """A weekly report of the Punjab Pest Warning wing. Only its approved rows are used.

    The report itself stays pending until every row is decided.
    """

    __tablename__ = "official_pest_reports"
    __table_args__ = (CheckConstraint(REVIEW_STATES, name="status"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    source_url: Mapped[str] = mapped_column(String(500))
    sha256: Mapped[str] = mapped_column(String(64), unique=True)
    crop: Mapped[str] = mapped_column(String(20))
    week_start: Mapped[date]
    week_end: Mapped[date] = mapped_column(index=True)
    parsed_at: Mapped[datetime] = mapped_column(server_default=func.now())
    problems: Mapped[list[str]] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(10), server_default="pending")
    reviewed_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None]

    rows: Mapped[list["OfficialReportRow"]] = relationship(
        order_by="OfficialReportRow.id", cascade="all, delete-orphan", passive_deletes=True
    )


class OfficialReportRow(Base):
    __tablename__ = "official_pest_report_rows"
    __table_args__ = (CheckConstraint(REVIEW_STATES, name="status"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int] = mapped_column(
        ForeignKey("official_pest_reports.id", ondelete="CASCADE"), index=True
    )
    district_name: Mapped[str] = mapped_column(String(60))
    district_id: Mapped[str | None] = mapped_column(ForeignKey("districts.id"))
    values: Mapped[dict[str, Any]]
    status: Mapped[str] = mapped_column(String(10), server_default="pending")
    reviewed_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None]


class RuleReview(Base):
    """An expert's decision on one rule value. It counts only for the version it was made for."""

    __tablename__ = "rule_reviews"
    __table_args__ = (
        CheckConstraint("decision IN ('confirmed','needs_change')", name="decision"),
        Index("ix_rule_reviews_rule", "rule_id", "rule_version"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    rule_id: Mapped[str] = mapped_column(String(120))
    rule_version: Mapped[str] = mapped_column(String(40))
    decision: Mapped[str] = mapped_column(String(16))
    comment: Mapped[str | None] = mapped_column(String(500))
    reviewed_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime] = mapped_column(server_default=func.now())


class FarmerReport(Base):
    """What a farmer saw in a field. The place and the photo are personal data."""

    __tablename__ = "farmer_reports"
    __table_args__ = (
        CheckConstraint("status IN ('pending','approved','rejected','needs_photo')", name="status"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    place: Mapped[WKBElement] = mapped_column(Geometry("POINT", srid=4326))
    crop: Mapped[str] = mapped_column(String(20))
    symptoms: Mapped[str] = mapped_column(String(1000))
    has_photo: Mapped[bool]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    # Set by the reviewer, never taken from the farmer's guess.
    confirmed_pest: Mapped[str | None] = mapped_column(String(40))
    # Written by the reviewer for the farmer.
    review_note: Mapped[str | None] = mapped_column(String(200))
    reviewed_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None]


class PhotoCheck(Base):
    """A photo that the AI looked at for a farmer. A hint only: nothing else reads the result."""

    __tablename__ = "photo_checks"
    __table_args__ = (CheckConstraint("language IN ('en','ur')", name="language"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    field_id: Mapped[UUID | None] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    crop: Mapped[str] = mapped_column(String(20))
    words: Mapped[str | None] = mapped_column(String(500))
    language: Mapped[str] = mapped_column(String(2))
    # Empty while the model is still looking.
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    model: Mapped[str] = mapped_column(String(80))
    prompt_version: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class StoredFile(Base):
    """A copy of a picture, for hosts that lose their files at a restart (settings.small_host)."""

    __tablename__ = "stored_files"

    path: Mapped[str] = mapped_column(String(200), primary_key=True)
    content: Mapped[bytes] = mapped_column(LargeBinary)
    saved_at: Mapped[datetime] = mapped_column(server_default=func.now())
