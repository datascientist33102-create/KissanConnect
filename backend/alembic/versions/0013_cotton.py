"""cotton"""

import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

IRRIGATION = "irrigation IN ('canal','tubewell','canal_and_tubewell','rainfed','drip','other')"
MOMENTS = ("history_loaded_at", "history_checked_at")


def upgrade() -> None:
    for name in MOMENTS:
        op.add_column("weather_cells", sa.Column(name, sa.DateTime(timezone=True)))
    op.add_column("weather_cells", sa.Column("history_until", sa.Date()))
    op.create_table(
        "weather_history",
        sa.Column("cell_id", sa.Integer(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("temp_min_c", sa.Float(), nullable=False),
        sa.Column("temp_max_c", sa.Float(), nullable=False),
        sa.ForeignKeyConstraint(
            ["cell_id"],
            ["weather_cells.id"],
            name=op.f("fk_weather_history_cell_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("cell_id", "day", name=op.f("pk_weather_history")),
    )

    op.add_column("field_seasons", sa.Column("variety", sa.String(length=60)))
    op.add_column("field_seasons", sa.Column("irrigation", sa.String(length=20)))
    op.create_check_constraint(op.f("ck_field_seasons_irrigation"), "field_seasons", IRRIGATION)

    table = "trap_counts"
    op.create_table(
        table,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("field_id", sa.Uuid(), nullable=False),
        sa.Column("season_id", sa.Integer(), nullable=False),
        sa.Column("counted_on", sa.Date(), nullable=False),
        sa.Column("traps", sa.Integer()),
        sa.Column("moths", sa.Integer()),
        sa.Column("nights", sa.Integer()),
        sa.Column("part", sa.String(length=8)),
        sa.Column("checked", sa.Integer()),
        sa.Column("damaged", sa.Integer()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "num_nulls(traps, moths, nights) IN (0, 3) AND "
            "num_nulls(part, checked, damaged) IN (0, 3) AND "
            "(traps IS NOT NULL OR checked IS NOT NULL)",
            name=op.f(f"ck_{table}_complete"),
        ),
        sa.CheckConstraint(
            "traps > 0 AND moths >= 0 AND nights > 0", name=op.f(f"ck_{table}_traps")
        ),
        sa.CheckConstraint(
            "checked > 0 AND damaged BETWEEN 0 AND checked", name=op.f(f"ck_{table}_damage")
        ),
        sa.CheckConstraint("part IN ('flowers','bolls')", name=op.f(f"ck_{table}_part")),
        sa.ForeignKeyConstraint(
            ["field_id"], ["fields.id"], name=op.f(f"fk_{table}_field_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["season_id"],
            ["field_seasons.id"],
            name=op.f(f"fk_{table}_season_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{table}")),
    )
    op.create_index(op.f(f"ix_{table}_field_id"), table, ["field_id"])
    op.create_index(op.f(f"ix_{table}_season_id"), table, ["season_id"])

    op.add_column("alerts", sa.Column("generation", sa.Integer()))
    op.alter_column("alerts", "rule_version", type_=sa.String(length=40), nullable=False)
    op.create_index(
        "uq_alerts_generation",
        "alerts",
        ["season_id", "subject", "generation", "level"],
        unique=True,
        postgresql_where=sa.text("generation IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_alerts_generation", "alerts")
    # The older program has no words for cotton alerts.
    op.execute("DELETE FROM alerts WHERE generation IS NOT NULL")
    op.alter_column("alerts", "rule_version", type_=sa.String(length=20), nullable=False)
    op.drop_column("alerts", "generation")
    op.drop_table("trap_counts")
    op.drop_constraint(op.f("ck_field_seasons_irrigation"), "field_seasons", type_="check")
    op.drop_column("field_seasons", "irrigation")
    op.drop_column("field_seasons", "variety")
    op.drop_table("weather_history")
    for name in ("history_until", *MOMENTS):
        op.drop_column("weather_cells", name)
