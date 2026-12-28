"""where the farm is: personal data of its farmer"""

import sqlalchemy as sa
from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None

NAME = op.f("ck_farmer_profiles_farm_location")


def upgrade() -> None:
    op.add_column("farmer_profiles", sa.Column("farm_latitude", sa.Float(), nullable=True))
    op.add_column("farmer_profiles", sa.Column("farm_longitude", sa.Float(), nullable=True))
    op.create_check_constraint(
        NAME, "farmer_profiles", "(farm_latitude IS NULL) = (farm_longitude IS NULL)"
    )


def downgrade() -> None:
    op.drop_constraint(NAME, "farmer_profiles", type_="check")
    op.drop_column("farmer_profiles", "farm_longitude")
    op.drop_column("farmer_profiles", "farm_latitude")
