"""radar"""

import sqlalchemy as sa
from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

RADAR = "radar_observations"


def upgrade() -> None:
    op.add_column("field_seasons", sa.Column("radar_checked_until", sa.Date()))
    op.create_table(
        RADAR,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("field_id", sa.Uuid(), nullable=False),
        sa.Column("scene_id", sa.String(length=120), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("orbit", sa.String(length=10), nullable=False),
        sa.Column("relative_orbit", sa.Integer(), nullable=False),
        sa.Column("vv_db", sa.Float(), nullable=False),
        sa.Column("vh_db", sa.Float(), nullable=False),
        sa.Column("dots", sa.Integer(), nullable=False),
        sa.CheckConstraint("orbit IN ('ascending','descending')", name=op.f(f"ck_{RADAR}_orbit")),
        sa.CheckConstraint("dots > 0", name=op.f(f"ck_{RADAR}_dots")),
        sa.ForeignKeyConstraint(
            ["field_id"], ["fields.id"], name=op.f(f"fk_{RADAR}_field_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{RADAR}")),
        sa.UniqueConstraint(
            "field_id", "day", "relative_orbit", name=op.f(f"uq_{RADAR}_field_day_orbit")
        ),
    )


def downgrade() -> None:
    op.drop_table(RADAR)
    op.drop_column("field_seasons", "radar_checked_until")
