"""outlooks_and_surveys"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

JSONB = postgresql.JSONB(astext_type=sa.Text())
OPEN = "status IN ('received','planned')"


def moment(name: str) -> sa.Column:
    return sa.Column(
        name, sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
    )


def upgrade() -> None:
    table = "risk_outlooks"
    op.create_table(
        table,
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("district_id", sa.String(length=40)),
        sa.Column("field_id", sa.Uuid()),
        sa.Column("pest", sa.String(length=40), nullable=False),
        sa.Column("made_on", sa.Date(), nullable=False),
        sa.Column("valid_on", sa.Date(), nullable=False),
        sa.Column("sowing_date", sa.Date(), nullable=False),
        sa.Column("score", sa.Integer()),
        sa.Column("level", sa.String(length=10)),
        sa.Column("missing", sa.String(length=16)),
        sa.Column("confidence", sa.Float()),
        sa.Column("components", JSONB, nullable=False),
        sa.Column("rule_version", sa.String(length=20), nullable=False),
        moment("made_at"),
        sa.CheckConstraint(
            "(district_id IS NULL) <> (field_id IS NULL)", name=op.f(f"ck_{table}_owner")
        ),
        sa.CheckConstraint("valid_on >= made_on", name=op.f(f"ck_{table}_days")),
        sa.CheckConstraint("score BETWEEN 0 AND 100", name=op.f(f"ck_{table}_score")),
        sa.CheckConstraint(
            "level IN ('low','watch','warning','alert')", name=op.f(f"ck_{table}_level")
        ),
        sa.CheckConstraint(
            "missing IN ('no_weather','not_sown')", name=op.f(f"ck_{table}_missing")
        ),
        sa.CheckConstraint(
            "(score IS NULL) = (missing IS NOT NULL) AND (score IS NULL) = (level IS NULL)",
            name=op.f(f"ck_{table}_complete"),
        ),
        sa.ForeignKeyConstraint(
            ["district_id"], ["districts.id"], name=op.f(f"fk_{table}_district_id")
        ),
        sa.ForeignKeyConstraint(
            ["field_id"], ["fields.id"], name=op.f(f"fk_{table}_field_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{table}")),
        sa.UniqueConstraint(
            "district_id", "pest", "made_on", "valid_on", name=f"uq_{table}_district"
        ),
        sa.UniqueConstraint("field_id", "pest", "made_on", "valid_on", name=f"uq_{table}_field"),
    )
    op.create_index(f"ix_{table}_made_on", table, ["made_on", "pest"])

    op.create_table(
        "official_alerts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("province", sa.String(length=20)),
        sa.Column("issued_on", sa.Date(), nullable=False),
        sa.Column("summary_en", sa.String(length=500), nullable=False),
        sa.Column("summary_ur", sa.String(length=500), nullable=False),
        sa.Column("source_name", sa.String(length=160), nullable=False),
        sa.Column("source_url", sa.String(length=400), nullable=False),
        moment("added_at"),
        sa.CheckConstraint(
            "province IN ('punjab','sindh','khyber-pakhtunkhwa','balochistan','islamabad',"
            "'gilgit-baltistan','azad-kashmir')",
            name=op.f("ck_official_alerts_province"),
        ),
        sa.CheckConstraint(
            "source_url LIKE 'https://%'", name=op.f("ck_official_alerts_source_url")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_official_alerts")),
    )
    op.create_index(op.f("ix_official_alerts_issued_on"), "official_alerts", ["issued_on"])

    table = "survey_requests"
    op.create_table(
        table,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("field_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("worry", sa.String(length=500)),
        sa.Column("contact_allowed", sa.Boolean(), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="received", nullable=False),
        sa.Column("reason", sa.String(length=32)),
        moment("created_at"),
        moment("updated_at"),
        sa.CheckConstraint("kind IN ('space','visit')", name=op.f(f"ck_{table}_kind")),
        sa.CheckConstraint(
            "status IN ('received','planned','done','not_possible')",
            name=op.f(f"ck_{table}_status"),
        ),
        sa.CheckConstraint(
            "status <> 'not_possible' OR reason IS NOT NULL", name=op.f(f"ck_{table}_reason")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f(f"fk_{table}_user_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["field_id"], ["fields.id"], name=op.f(f"fk_{table}_field_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{table}")),
    )
    op.create_index(op.f(f"ix_{table}_user_id"), table, ["user_id"])
    op.create_index(op.f(f"ix_{table}_field_id"), table, ["field_id"])
    op.create_index(
        f"uq_{table}_open", table, ["field_id", "kind"], unique=True, postgresql_where=sa.text(OPEN)
    )

    op.create_table(
        "survey_results",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("facts", JSONB, nullable=False),
        sa.Column("picture_rgb", sa.LargeBinary()),
        sa.Column("picture_ndvi", sa.LargeBinary()),
        moment("made_at"),
        sa.ForeignKeyConstraint(
            ["request_id"],
            ["survey_requests.id"],
            name=op.f("fk_survey_results_request_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("request_id", name=op.f("pk_survey_results")),
    )


def downgrade() -> None:
    op.drop_table("survey_results")
    op.drop_table("survey_requests")
    op.drop_table("official_alerts")
    op.drop_table("risk_outlooks")
