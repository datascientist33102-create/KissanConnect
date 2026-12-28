"""live district watch"""

import json
from pathlib import Path

import sqlalchemy as sa
from alembic import op
from geoalchemy2 import Geometry

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None

AREAS = Path(__file__).resolve().parents[2] / "app" / "data" / "watch-areas.json"


def upgrade() -> None:
    op.create_table(
        "watch_areas",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("district_id", sa.String(length=40), nullable=False),
        sa.Column("part", sa.Integer(), nullable=False),
        sa.Column("boundary", Geometry("POLYGON", srid=4326, spatial_index=False), nullable=False),
        sa.Column("cropland", sa.Float(), nullable=False),
        sa.Column("checked_until", sa.Date(), nullable=True),
        sa.Column("past_until", sa.Date(), nullable=True),
        sa.Column("picture_day", sa.Date(), nullable=True),
        sa.CheckConstraint("cropland BETWEEN 0 AND 1", name=op.f("ck_watch_areas_cropland")),
        sa.ForeignKeyConstraint(
            ["district_id"], ["districts.id"], name=op.f("fk_watch_areas_district_id_districts")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_watch_areas")),
        sa.UniqueConstraint("district_id", "part", name="uq_watch_areas_district_part"),
    )
    op.create_index(
        "idx_watch_areas_boundary", "watch_areas", ["boundary"], postgresql_using="gist"
    )
    op.create_table(
        "area_observations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("area_id", sa.Integer(), nullable=False),
        sa.Column("scene_id", sa.String(length=120), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("valid_fraction", sa.Float(), nullable=False),
        sa.Column("ndvi", sa.Float(), nullable=True),
        sa.Column("ndmi", sa.Float(), nullable=True),
        sa.CheckConstraint(
            "valid_fraction BETWEEN 0 AND 1", name=op.f("ck_area_observations_valid_fraction")
        ),
        sa.CheckConstraint(
            "(ndvi IS NULL) = (ndmi IS NULL)", name=op.f("ck_area_observations_complete")
        ),
        sa.ForeignKeyConstraint(
            ["area_id"],
            ["watch_areas.id"],
            name=op.f("fk_area_observations_area_id_watch_areas"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["scene_id"],
            ["satellite_scenes.id"],
            name=op.f("fk_area_observations_scene_id_satellite_scenes"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_area_observations")),
        sa.UniqueConstraint("area_id", "day", name="uq_area_observations_area_day"),
    )
    data = json.loads(AREAS.read_text("utf-8"))
    size = data["squareDegrees"]
    op.get_bind().execute(
        sa.text(
            "INSERT INTO watch_areas (district_id, part, boundary, cropland) VALUES "
            "(:district, :part, ST_MakeEnvelope(:west, :south, :east, :north, 4326), :cropland)"
        ),
        [
            {
                "district": row["district"],
                "part": part,
                "west": area["west"],
                "south": round(area["north"] - size, 2),
                "east": round(area["west"] + size, 2),
                "north": area["north"],
                "cropland": area["cropland"],
            }
            for row in data["districts"]
            for part, area in enumerate(row["areas"], start=1)
        ],
    )


def downgrade() -> None:
    op.drop_table("area_observations")
    op.drop_table("watch_areas")
