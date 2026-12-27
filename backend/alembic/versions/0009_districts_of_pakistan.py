"""districts_of_pakistan"""

import json
from pathlib import Path

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

DATA = Path(__file__).resolve().parents[2] / "app" / "data"
PROVINCES = (
    "punjab",
    "sindh",
    "khyber-pakhtunkhwa",
    "balochistan",
    "islamabad",
    "gilgit-baltistan",
    "azad-kashmir",
)

# Fields near a new border may belong to another district than before.
PLACE_FIELDS = """
    UPDATE fields SET district_id = (
        SELECT d.id FROM districts d WHERE d.boundary IS NOT NULL
        ORDER BY d.boundary <-> ST_Centroid(fields.boundary) LIMIT 1
    )
"""


def upgrade() -> None:
    districts = json.loads((DATA / "pakistan-districts.json").read_text(encoding="utf-8"))
    op.add_column("districts", sa.Column("province", sa.String(length=20)))
    op.add_column(
        "districts",
        sa.Column("support_level", sa.String(length=10), server_default="basic", nullable=False),
    )
    # The 36 districts known before keep their id, which fields and reports refer to.
    op.get_bind().execute(
        sa.text(
            "INSERT INTO districts "
            "(id, name_en, name_ur, latitude, longitude, province, boundary) VALUES "
            "(:id, :name_en, :name_ur, :latitude, :longitude, :province, "
            "ST_SetSRID(ST_GeomFromGeoJSON(:shape), 4326)) "
            "ON CONFLICT (id) DO UPDATE SET "
            "province = excluded.province, boundary = excluded.boundary"
        ),
        [{**row, "shape": json.dumps(row["boundary"])} for row in districts["districts"]],
    )
    op.alter_column("districts", "province", nullable=False)
    allowed = ",".join(f"'{name}'" for name in PROVINCES)
    op.create_check_constraint(
        op.f("ck_districts_province"), "districts", f"province IN ({allowed})"
    )
    op.create_check_constraint(
        op.f("ck_districts_support_level"),
        "districts",
        "support_level IN ('basic','preview','full')",
    )
    op.execute("ANALYZE districts")
    op.execute(PLACE_FIELDS)


def downgrade() -> None:
    """Back to 36 districts. Fields elsewhere are kept under the nearest one."""
    old = json.loads((DATA / "punjab-districts.json").read_text(encoding="utf-8"))["districts"]
    # Two of the 36 had no outline.
    known = [*old, "chiniot", "nankana-sahib"]
    names = sa.bindparam("known", expanding=True)
    bind = op.get_bind()
    op.execute("UPDATE districts SET boundary = NULL")
    bind.execute(
        sa.text(
            "UPDATE districts SET boundary = ST_SetSRID(ST_GeomFromGeoJSON(:shape), 4326) "
            "WHERE id = :id"
        ),
        [{"id": name, "shape": json.dumps(shape)} for name, shape in old.items()],
    )
    op.execute(PLACE_FIELDS)
    for statement in (
        "DELETE FROM district_risks WHERE district_id NOT IN :known",
        "UPDATE official_pest_report_rows SET district_id = NULL WHERE district_id NOT IN :known",
        "DELETE FROM districts WHERE id NOT IN :known",
    ):
        bind.execute(sa.text(statement).bindparams(names), {"known": known})
    op.drop_constraint(op.f("ck_districts_support_level"), "districts", type_="check")
    op.drop_constraint(op.f("ck_districts_province"), "districts", type_="check")
    op.drop_column("districts", "support_level")
    op.drop_column("districts", "province")
