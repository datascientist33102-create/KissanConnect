"""checks and comparisons"""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

CHECKS, COMPARISONS = "field_checks", "forecast_comparisons"
# Answers that farmers have already given to an alert, in its first two weeks.
OLD_ANSWERS = """
INSERT INTO field_checks (field_id, alert_id, pest, checked_on, found, answered_at)
SELECT DISTINCT ON (a.field_id, a.subject, (f.updated_at AT TIME ZONE 'Asia/Karachi')::date)
    a.field_id, a.id, a.subject, (f.updated_at AT TIME ZONE 'Asia/Karachi')::date,
    f.answer = 'found_pest', f.updated_at
FROM alert_feedback f JOIN alerts a ON a.id = f.alert_id
WHERE f.answer IN ('found_pest', 'not_accurate')
    AND a.category IN ('pest_forecast', 'disease_forecast', 'nearby_outbreak')
    AND f.updated_at < a.created_at + interval '14 days'
ORDER BY a.field_id, a.subject, (f.updated_at AT TIME ZONE 'Asia/Karachi')::date, f.updated_at DESC
"""


def upgrade() -> None:
    op.create_table(
        CHECKS,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("field_id", sa.Uuid(), nullable=False),
        sa.Column("alert_id", sa.Uuid()),
        sa.Column("pest", sa.String(length=40), nullable=False),
        sa.Column("checked_on", sa.Date(), nullable=False),
        sa.Column("found", sa.Boolean(), nullable=False),
        sa.Column("note", sa.String(length=300)),
        sa.Column(
            "answered_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["field_id"], ["fields.id"], name=op.f(f"fk_{CHECKS}_field_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["alert_id"], ["alerts.id"], name=op.f(f"fk_{CHECKS}_alert_id"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{CHECKS}")),
        sa.UniqueConstraint(
            "field_id", "pest", "checked_on", name=op.f("uq_field_checks_field_pest_day")
        ),
    )
    op.create_index(op.f(f"ix_{CHECKS}_alert_id"), CHECKS, ["alert_id"])
    op.execute(OLD_ANSWERS)

    op.create_table(
        COMPARISONS,
        sa.Column("pest", sa.String(length=40), nullable=False),
        sa.Column("district_id", sa.String(length=40), nullable=False),
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.Column("week_end", sa.Date(), nullable=False),
        sa.Column("season", sa.String(length=7), nullable=False),
        sa.Column("score", sa.Integer()),
        sa.Column("level", sa.String(length=10)),
        sa.Column("rule_version", sa.String(length=20)),
        sa.Column("official_pct", sa.Float()),
        sa.Column("farmers", sa.Integer(), nullable=False),
        sa.Column("farmers_found", sa.Integer(), nullable=False),
        sa.Column("expert_confirmed", sa.Boolean(), nullable=False),
        sa.Column("warned", sa.Boolean(), nullable=False),
        sa.Column("warnings", sa.Integer(), nullable=False),
        sa.Column("answered", sa.Integer(), nullable=False),
        sa.Column("confirmed", sa.Integer(), nullable=False),
        sa.Column("lead_days", sa.Integer(), nullable=False),
        sa.Column(
            "compared_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "(score IS NULL) = (level IS NULL)", name=op.f(f"ck_{COMPARISONS}_forecast")
        ),
        sa.CheckConstraint(
            "farmers_found BETWEEN 0 AND farmers", name=op.f(f"ck_{COMPARISONS}_farmers")
        ),
        sa.CheckConstraint(
            "confirmed BETWEEN 0 AND answered AND answered <= warnings",
            name=op.f(f"ck_{COMPARISONS}_warnings"),
        ),
        sa.ForeignKeyConstraint(
            ["district_id"], ["districts.id"], name=op.f(f"fk_{COMPARISONS}_district_id")
        ),
        sa.PrimaryKeyConstraint(
            "pest", "district_id", "week_start", name=op.f(f"pk_{COMPARISONS}")
        ),
    )
    op.create_index(f"ix_{COMPARISONS}_season", COMPARISONS, ["pest", "season"])


def downgrade() -> None:
    op.drop_table(COMPARISONS)
    op.drop_table(CHECKS)
