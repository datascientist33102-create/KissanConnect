"""The real API on a throwaway database with test sign-ins, for browser tests only.

Run from the backend folder: python tests/e2e_server.py [port]
Any user name is accepted as a token, so it must never be reachable from outside: it binds
to 127.0.0.1 and refuses to start outside development.
"""

import os
import sys
from pathlib import Path
from uuid import uuid4

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

sys.path.insert(0, str(Path(__file__).resolve().parent))
import conftest  # noqa: E402  blanks real credentials before the app is imported


def main() -> None:
    if not conftest.DATABASE_SERVER:
        raise SystemExit("Start PostgreSQL first: .\\scripts\\db.ps1 start")
    name = f"kissanconnect_e2e_{uuid4().hex[:12]}"
    url = make_url(conftest.DATABASE_SERVER).set(database=name)
    os.environ["DATABASE_URL"] = url.render_as_string(hide_password=False)
    os.environ["OPENROUTER_API_KEY"] = "e2e"

    import uvicorn

    from app.db.bootstrap import create_database, migrate
    from app.db.reference import load_schemes
    from app.db.session import get_engine, new_session
    from app.dependencies import auth_provider
    from app.main import app
    from app.routes import advisor, me
    from app.settings import settings

    assert not settings.is_production
    create_database(url)
    try:
        migrate(url)
        with new_session() as db:
            load_schemes(db)
            db.commit()

        async def canned_answer(_system: str, messages: list[dict]) -> str:
            return f"**Test answer** to: {messages[-1]['content']}"

        auth = conftest.FakeAuth()
        app.dependency_overrides[auth_provider] = lambda: auth
        advisor.complete_chat = canned_answer  # type: ignore[assignment]
        me.delete_legacy_chats = lambda _uid: None
        port = int(sys.argv[1]) if len(sys.argv) > 1 else 8001
        uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")
    finally:
        get_engine().dispose()
        admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
        with admin.connect() as connection:
            connection.execute(text(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)"))
        admin.dispose()


if __name__ == "__main__":
    main()
