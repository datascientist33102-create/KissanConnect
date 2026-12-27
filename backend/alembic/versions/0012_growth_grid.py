"""growth_grid"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

TABLE = "field_observations"
CHECK = f"ck_{TABLE}_grid"


def upgrade() -> None:
    # Images from before this change keep an empty grid: their dots were never stored.
    op.add_column(TABLE, sa.Column("grid", postgresql.JSONB(astext_type=sa.Text())))
    op.create_check_constraint(op.f(CHECK), TABLE, "grid IS NULL OR stats IS NOT NULL")


def downgrade() -> None:
    op.drop_constraint(op.f(CHECK), TABLE, type_="check")
    op.drop_column(TABLE, "grid")
