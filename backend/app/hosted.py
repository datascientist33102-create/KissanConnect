"""The whole site in one process, for a small free host: website, API and background work.

Run with: uvicorn app.hosted:app --proxy-headers
A real server uses `app.main` behind a web server, and the worker of `app.jobs.worker`.
"""

import ctypes
import json
import logging
import os
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Event, Thread

from sqlalchemy import select
from starlette.applications import Starlette
from starlette.datastructures import MutableHeaders
from starlette.exceptions import HTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.responses import Response
from starlette.routing import Mount
from starlette.staticfiles import StaticFiles
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.db.models import JobRequest, JobRun
from app.db.session import new_session
from app.jobs.runner import Job, close_interrupted_runs, run_job
from app.jobs.worker import FUNCTIONS
from app.main import app as api
from app.settings import PROJECT_ROOT

logger = logging.getLogger("app.jobs")
WEBSITE = Path(os.getenv("WEBSITE_DIR") or PROJECT_ROOT / "frontend" / "dist")
HEADERS_FILE = "security-headers.json"  # written by scripts/host/build.sh
CHECK_SECONDS = 60
M_ARENA_MAX = -8  # from malloc.h
# A free host sleeps when nobody visits, so work is done by age, not at a fixed hour. The order
# matters: the outlook reads the weather, risks and surveys read the images, alerts the risks.
AGES = {
    "purge_guest_chats": timedelta(hours=1),
    "refresh_weather": timedelta(hours=3),
    "run_outlook": timedelta(hours=12),
    "run_new_risk": timedelta(minutes=5),
    "ingest_new_fields": timedelta(minutes=5),
    "ingest_new_radar": timedelta(minutes=5),
    "make_surveys": timedelta(minutes=5),
    "ingest_satellite": timedelta(hours=12),
    "watch_districts": timedelta(hours=1),
    "load_past_years": timedelta(hours=1),
    "ingest_radar": timedelta(hours=24),
    "run_risk": timedelta(hours=24),
    "run_cotton_heat": timedelta(hours=12),
    "deliver_alerts": timedelta(minutes=15),
    "load_weather_history": timedelta(minutes=15),
    "ingest_mandi": timedelta(hours=6),
    "ingest_official_reports": timedelta(days=2),
    "compare_forecasts": timedelta(days=7),
    "purge_orphan_pictures": timedelta(hours=24),
}
JOBS: tuple[tuple[str, Job, timedelta], ...] = tuple(
    (name, FUNCTIONS[name], age) for name, age in AGES.items()
)
# A failed job waits its whole time too, except where the source is often away for a short while and
# a failed attempt costs it almost nothing.
RETRY_FAILED = {"ingest_mandi": timedelta(minutes=30)}
# What the build does, so that the first visitor already finds a forecast.
FIRST_JOBS = ("refresh_weather", "run_outlook", "load_weather_history", "run_cotton_heat")


def _may_retry(name: str, started: datetime, status: str) -> bool:
    wait = RETRY_FAILED.get(name)
    return wait is not None and status == "failed" and datetime.now(UTC) - started >= wait


def run_due_jobs(stop: Event | None = None, only: tuple[str, ...] | None = None) -> list[str]:
    """Run what an administrator asked for and what has not been tried for too long. A failed job
    waits too, so that a source with a fault is not asked again and again."""
    with new_session() as session:
        rows = session.execute(
            select(JobRun.job, JobRun.started_at, JobRun.status)
            .distinct(JobRun.job)
            .order_by(JobRun.job, JobRun.started_at.desc())
        )
        last = {
            name: started for name, started, status in rows if not _may_retry(name, started, status)
        }
        open_requests = select(JobRequest.job).where(JobRequest.started_at.is_(None))
        asked = set(session.scalars(open_requests))
    done = []
    for name, job, age in JOBS:
        if stop is not None and stop.is_set():
            break
        if only is not None and name not in only:
            continue
        if name in asked or name not in last or datetime.now(UTC) - last[name] >= age:
            run_job(name, job)
            done.append(name)
            _give_memory_back()
    return done


def _c_library() -> ctypes.CDLL | None:
    """The memory functions of Linux, where the host runs."""
    return ctypes.CDLL(None) if sys.platform == "linux" else None


def _use_little_memory() -> None:
    """Linux keeps separate memory for many threads, which reading images fills quickly."""
    library = _c_library()
    if library and hasattr(library, "mallopt"):
        library.mallopt(M_ARENA_MAX, 2)


def _give_memory_back() -> None:
    library = _c_library()
    if library and hasattr(library, "malloc_trim"):
        library.malloc_trim(0)


def _keep_working(stop: Event) -> None:
    started = False
    while True:
        try:
            if not started:
                close_interrupted_runs()  # a restart can stop a job halfway
                started = True
            run_due_jobs(stop)
        except Exception:
            logger.exception("background work failed")
        if stop.wait(CHECK_SECONDS):
            return


@asynccontextmanager
async def _lifespan(_app: Starlette) -> AsyncIterator[None]:
    _use_little_memory()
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
