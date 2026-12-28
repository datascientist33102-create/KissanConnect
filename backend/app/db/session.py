from collections.abc import Iterator
from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.errors import ApiError
from app.settings import settings


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    if settings.database_url is None:
        raise ApiError(503, "database_unavailable", "This feature is not available right now.")
    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        hide_parameters=True,  # an error text must not carry phone numbers or places into the log
        # FastAPI answers up to 40 requests at once. With fewer kept connections, busy moments
        # open and close extra ones all the time, and opening one is slow.
        pool_size=20,
        max_overflow=20,
        connect_args={
            "connect_timeout": 5,
            "options": "-c statement_timeout=30000",
            # The network of a hosted database cuts a connection that is silent for some minutes.
            "keepalives_idle": 60,
            "keepalives_interval": 15,
            "keepalives_count": 4,
        },
    )


def new_session() -> Session:
    return sessionmaker(get_engine(), expire_on_commit=False)()


def db_session() -> Iterator[Session]:
    """One transaction per request. Routes commit; anything else rolls back.

    Use it from plain `def` routes, which FastAPI runs in a thread pool.
    """
    with new_session() as session:
        yield session


Db = Annotated[Session, Depends(db_session)]


def database_ok() -> bool:
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT postgis_lib_version()"))
        return True
    except Exception:
        return False
