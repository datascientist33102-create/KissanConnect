"""Create the database if needed, enable PostGIS and apply migrations.

Run with: python -m app.db.bootstrap
"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import OperationalError

from app.db.reference import load_schemes
from app.db.session import new_session
from app.settings import settings

BACKEND = Path(__file__).resolve().parents[2]


def create_database(url: URL) -> None:
    admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    try:
        with admin.connect() as connection:
            exists = connection.scalar(
                text("SELECT 1 FROM pg_database WHERE datname=:name"), {"name": url.database}
            )
            if not exists:
                name = admin.dialect.identifier_preparer.quote(url.database or "")
                connection.execute(text(f"CREATE DATABASE {name}"))
    finally:
        admin.dispose()


def exists(url: URL) -> bool:
    """A hosted database is there from the start, often without a "postgres" database beside it."""
    engine = create_engine(url)
    try:
        with engine.connect():
            return True
    except OperationalError:
        return False
    finally:
        engine.dispose()


def migrate(url: URL) -> None:
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    config.attributes["url"] = url
    command.upgrade(config, "head")


if __name__ == "__main__":
    if settings.database_url is None:
        raise SystemExit("DATABASE_URL is not set in .env")
    database_url = make_url(settings.database_url)
    if not exists(database_url):
        create_database(database_url)
    migrate(database_url)
    with new_session() as session:
        load_schemes(session)
        session.commit()
    print(f"Database '{database_url.database}' is ready.")
