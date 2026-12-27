from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    MetaData,
    Numeric,
    String,
    UniqueConstraint,
    func,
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
