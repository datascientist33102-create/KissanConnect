from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from geoalchemy2 import Geometry, WKBElement
from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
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
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())

    profile: Mapped["FarmerProfile"] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )


class FarmerProfile(Base):
    __tablename__ = "farmer_profiles"
    __table_args__ = (CheckConstraint("land_acres BETWEEN 0 AND 100000", name="land_acres"),)

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    full_name: Mapped[str | None] = mapped_column(String(100))
    district: Mapped[str | None] = mapped_column(String(80))
    village: Mapped[str | None] = mapped_column(String(100))
    primary_crop: Mapped[str | None] = mapped_column(String(80))
    land_acres: Mapped[Decimal | None] = mapped_column(Numeric(9, 2))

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
    __table_args__ = (CheckConstraint("status IN ('running','succeeded','failed')", name="status"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    job: Mapped[str] = mapped_column(String(64), index=True)
    status: Mapped[str] = mapped_column(String(16))
    started_at: Mapped[datetime] = mapped_column(server_default=func.now())
    finished_at: Mapped[datetime | None]
    counts: Mapped[dict[str, Any]] = mapped_column(server_default="{}")
    error: Mapped[str | None] = mapped_column(String(500))


class AuditLog(Base):
    """Security-relevant actions. Holds internal IDs only, never names, emails or phones."""

    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)
    actor_id: Mapped[UUID | None]  # no foreign key: the entry outlives a deleted account
    action: Mapped[str] = mapped_column(String(64))
    detail: Mapped[dict[str, Any]] = mapped_column(server_default="{}")


class District(Base):
    """Seeded by a migration. The point is the district headquarters."""

    __tablename__ = "districts"
    __table_args__ = {"info": {"reference": True}}

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name_en: Mapped[str] = mapped_column(String(80))
    name_ur: Mapped[str] = mapped_column(String(80))
    latitude: Mapped[float]
    longitude: Mapped[float]
    # Empty for districts created after the 2019 source map.
    boundary: Mapped[WKBElement | None] = mapped_column(Geometry("MULTIPOLYGON", srid=4326))


class WeatherCell(Base):
    """One 0.1 degree (about 11 km) square, stored as tenths of a degree to stay exact."""

    __tablename__ = "weather_cells"
    __table_args__ = (UniqueConstraint("lat10", "lon10", name="uq_weather_cells_position"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    lat10: Mapped[int]
    lon10: Mapped[int]
    provider: Mapped[str | None] = mapped_column(String(40))
    fetched_at: Mapped[datetime | None]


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


class FieldSeason(Base):
    __tablename__ = "field_seasons"
    __table_args__ = (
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
    # Satellite images up to this day are stored. Empty means none have been looked for yet.
    images_checked_until: Mapped[date | None]
    estimate: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    field: Mapped[Field] = relationship(back_populates="seasons")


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

    scene: Mapped[SatelliteScene] = relationship()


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
    rule_version: Mapped[str] = mapped_column(String(20))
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


REVIEW_STATES = "status IN ('pending','approved','rejected')"


class OfficialReport(Base):
    """A weekly report of the Punjab Pest Warning wing. Unused until a person approves it."""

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

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int] = mapped_column(
        ForeignKey("official_pest_reports.id", ondelete="CASCADE"), index=True
    )
    district_name: Mapped[str] = mapped_column(String(60))
    district_id: Mapped[str | None] = mapped_column(ForeignKey("districts.id"))
    values: Mapped[dict[str, Any]]


class FarmerReport(Base):
    """What a farmer saw in a field. The place and the photo are personal data."""

    __tablename__ = "farmer_reports"
    __table_args__ = (CheckConstraint(REVIEW_STATES, name="status"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    field_id: Mapped[UUID] = mapped_column(ForeignKey("fields.id", ondelete="CASCADE"))
    place: Mapped[WKBElement] = mapped_column(Geometry("POINT", srid=4326))
    crop: Mapped[str] = mapped_column(String(20))
    symptoms: Mapped[str] = mapped_column(String(1000))
    has_photo: Mapped[bool]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)
    status: Mapped[str] = mapped_column(String(10), server_default="pending")
    # Set by the reviewer, never taken from the farmer's guess.
    confirmed_pest: Mapped[str | None] = mapped_column(String(40))
    reviewed_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None]
