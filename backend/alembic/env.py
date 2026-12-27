from alembic import context
from sqlalchemy import create_engine

from app.db.models import Base
from app.settings import settings

url = context.config.attributes.get("url") or settings.database_url
if url is None:
    raise SystemExit("DATABASE_URL is not set in .env")

own_tables = set(Base.metadata.tables)


def include_name(name, kind, _parents):
    # PostGIS adds tables of its own, such as spatial_ref_sys. Leave them alone.
    return kind != "table" or name in own_tables


engine = create_engine(url)
with engine.connect() as connection:
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        include_name=include_name,
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
