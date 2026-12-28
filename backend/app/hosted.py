"""The whole site in one process, for a small free host: website, API and light daily work.

Run with: uvicorn app.hosted:app --proxy-headers
A real server uses `app.main` behind a web server, and the worker of `app.jobs.worker`.
"""

import json
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Event, Thread

from sqlalchemy import func, select
from starlette.applications import Starlette
from starlette.datastructures import MutableHeaders
from starlette.exceptions import HTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.responses import Response
from starlette.routing import Mount
from starlette.staticfiles import StaticFiles
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.db.models import JobRun
from app.db.session import new_session
from app.jobs.cotton import load_weather_history, run_cotton_heat
from app.jobs.maintenance import purge_guest_chats, refresh_weather
from app.jobs.outlook import run_outlook
from app.jobs.runner import Job, run_job
from app.main import app as api
from app.settings import PROJECT_ROOT

logger = logging.getLogger("app.jobs")
WEBSITE = Path(os.getenv("WEBSITE_DIR") or PROJECT_ROOT / "frontend" / "dist")
HEADERS_FILE = "security-headers.json"  # written by scripts/host/build.sh
CHECK_SECONDS = 300
# A free host sleeps when nobody visits, so work is done by age, not at a fixed hour. The order
# matters: the outlook reads the weather. Images and reports need the real worker.
JOBS: tuple[tuple[str, Job, timedelta], ...] = (
    ("purge_guest_chats", purge_guest_chats, timedelta(hours=1)),
    ("refresh_weather", refresh_weather, timedelta(hours=3)),
    ("run_outlook", run_outlook, timedelta(hours=12)),
    ("load_weather_history", load_weather_history, timedelta(minutes=15)),
    ("run_cotton_heat", run_cotton_heat, timedelta(hours=12)),
)


def run_due_jobs(stop: Event | None = None) -> list[str]:
    """Run what has not been tried for too long. A failed job waits its time too, so that a
    source with a fault is not asked again and again."""
    with new_session() as session:
        rows = session.execute(select(JobRun.job, func.max(JobRun.started_at)).group_by(JobRun.job))
        last = {name: started for name, started in rows}
    done = []
    for name, job, age in JOBS:
        if stop is not None and stop.is_set():
            break
        if name not in last or datetime.now(UTC) - last[name] >= age:
            run_job(name, job)
            done.append(name)
    return done


def _keep_working(stop: Event) -> None:
    while True:
        try:
            run_due_jobs(stop)
        except Exception:
            logger.exception("light jobs failed")
        if stop.wait(CHECK_SECONDS):
            return


@asynccontextmanager
async def _lifespan(_app: Starlette) -> AsyncIterator[None]:
    stop = Event()
    Thread(target=_keep_working, args=(stop,), daemon=True).start()
    yield
    stop.set()


class Website(StaticFiles):
    """The built website. The browser draws every page itself, so an unknown page is index.html;
    a missing file of the build is a real 404."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        try:
            response = await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404 or "." in Path(path).name:
                raise
            response = await super().get_response("index.html", scope)
        hashed = path.replace("\\", "/").startswith("assets/") and response.status_code < 400
        response.headers["Cache-Control"] = (
            "public, max-age=31536000, immutable" if hashed else "no-cache"
        )
        return response


class WebsiteHeaders:
    def __init__(self, app: ASGIApp, headers: dict[str, str]):
        self.app = app
        self.headers = headers

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).update(self.headers)
            await send(message)

        await self.app(scope, receive, send_with_headers if scope["type"] == "http" else send)


def create_site(folder: Path) -> ASGIApp:
    """Without the build or its security headers this stops at start-up, not on a visit."""
    headers = json.loads((folder / HEADERS_FILE).read_text("utf-8")) | {
        "Strict-Transport-Security": "max-age=31536000",
        # A trial version must not be what people find in a search.
        "X-Robots-Tag": "noindex",
    }
    site = Starlette(routes=[Mount("/", Website(directory=folder, html=True))], lifespan=_lifespan)
    website = GZipMiddleware(WebsiteHeaders(site, headers), minimum_size=1000, compresslevel=5)

    async def choose(scope: Scope, receive: Receive, send: Send) -> None:
        is_api = scope["type"] == "http" and (scope["path"] + "/").startswith("/api/")
        await (api if is_api else website)(scope, receive, send)

    return choose


def __getattr__(name: str) -> ASGIApp:
    """`app` is made when the server asks for it, so that tests can import this file."""
    if name == "app":
        return create_site(WEBSITE)
    raise AttributeError(name)
