"""crop_calendars"""

import json
from pathlib import Path

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

CALENDARS = Path(__file__).resolve().parents[2] / "app" / "data" / "crop-calendars.json"
MONTH_DAY = "'^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'"
DATES = ("sowing_start", "sowing_end", "harvest_start", "harvest_end")


def upgrade() -> None:
    table = op.create_table(
        "crop_calendars",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("province", sa.String(length=20), nullable=False),
        sa.Column("crop", sa.String(length=20), nullable=False),
        sa.Column("planting", sa.String(length=10), nullable=False),
        sa.Column("area", sa.String(length=80), nullable=False),
        sa.Column("districts", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("sowing_start", sa.String(length=5), nullable=False),
        sa.Column("sowing_end", sa.String(length=5), nullable=False),
        sa.Column("harvest_start", sa.String(length=5)),
        sa.Column("harvest_end", sa.String(length=5)),
        sa.Column("source_name", sa.String(length=160), nullable=False),
        sa.Column("source_url", sa.String(length=400), nullable=False),
        sa.Column("note", sa.String(length=300)),
        sa.Column("status", sa.String(length=10), server_default="unchecked", nullable=False),
        sa.Column("checked_by", sa.Uuid()),
        sa.Column("checked_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            " AND ".join(f"{name} ~ {MONTH_DAY}" for name in DATES),
            name=op.f("ck_crop_calendars_dates"),
        ),
        sa.CheckConstraint(
            "(harvest_start IS NULL) = (harvest_end IS NULL)",
            name=op.f("ck_crop_calendars_harvest"),
        ),
        sa.CheckConstraint(
            "source_url LIKE 'https://%'", name=op.f("ck_crop_calendars_source_url")
        ),
        sa.CheckConstraint(
            "status IN ('unchecked','checked')", name=op.f("ck_crop_calendars_status")
        ),
        sa.ForeignKeyConstraint(
            ["checked_by"],
            ["users.id"],
            name=op.f("fk_crop_calendars_checked_by"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_crop_calendars")),
        sa.UniqueConstraint("province", "crop", "planting", "area", name="uq_crop_calendars_row"),
    )
    data = json.loads(CALENDARS.read_text(encoding="utf-8"))
    rows = []
    for row in data["calendars"]:
        source = data["sources"][row.pop("source")]
        rows.append({**row, "source_name": source["name"], "source_url": source["url"]})
    op.bulk_insert(table, rows)
    # A district with a wheat calendar gets pest risk as a preview. "Full" needs an approval.
    op.execute(
        "UPDATE districts d SET support_level = 'preview' WHERE EXISTS ("
        "SELECT 1 FROM crop_calendars c WHERE c.crop = 'wheat' AND c.province = d.province "
        "AND (c.districts = '[]'::jsonb OR c.districts ? d.id))"
    )


def downgrade() -> None:
    op.drop_table("crop_calendars")
    op.execute("UPDATE districts SET support_level = 'basic'")
