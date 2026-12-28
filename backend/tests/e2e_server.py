"""The real API on a throwaway database with test sign-ins, for browser tests only.

Run from the backend folder: python tests/e2e_server.py [port]
Any user name is accepted as a token, so it must never be reachable from outside: it binds
to 127.0.0.1 and refuses to start outside development.
"""

import os
import sys
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL, make_url

sys.path.insert(0, str(Path(__file__).resolve().parent))
import conftest  # noqa: E402  blanks real credentials before the app is imported


def add_satellite_route(app) -> None:
    """Lets a browser test place made-up satellite images on a field it has just drawn."""
    from datetime import UTC, datetime, timedelta
    from uuid import UUID

    import numpy as np
    from geoalchemy2.shape import to_shape
    from rasterio.crs import CRS

    from app.db.models import (
        EvidenceAsset,
        Field,
        FieldObservation,
        FieldSeason,
        RadarObservation,
        SatelliteScene,
    )
    from app.db.session import Db
    from app.satellite.chips import KINDS, draw_chip
    from app.satellite.reader import FieldPixels, view_of
    from app.services.files import save_chip

    @app.post("/api/e2e/fields/{field_id}/images", status_code=204)
    def add_images(field_id: UUID, db: Db):
        now = datetime.now(UTC)
        field = db.get(Field, field_id)
        sowing = now.date() - timedelta(days=60)
        field.season.sowing_date = sowing
        field.season.images_checked_until = now.date()
        year = timedelta(days=365)
        old = FieldSeason(field_id=field_id, crop=field.season.crop, sowing_date=sowing - year)
        old.ended_on = old.images_checked_until = sowing - timedelta(days=200)
        db.add(old)
        view = view_of(to_shape(field.boundary), CRS.from_epsg(32643))
        everywhere = np.ones((view.size, view.size), dtype=bool)
        slope = np.linspace(-0.15, 0.15, view.size)
        for i, ndvi in enumerate((0.2, 0.3, 0.42, None, 0.55, 0.38, 0.36)):
            taken = now - timedelta(days=56 - 9 * i)
            last_year = taken - year
            for at, value in (
                (taken, ndvi),
                (last_year, 0.2 + 0.08 * i),
                (last_year + timedelta(days=4), 0.23 + 0.08 * i),
            ):
                scene = SatelliteScene(
                    id=f"{field_id}-{at.date()}",
                    provider="test",
                    tile="43RCP",
                    acquired_at=at,
                    cloud_pct=12,
                )
                numbers = (
                    {}
                    if value is None
                    else {
                        "ndvi": value,
                        "ndre": value / 2,
                        "ndmi": value / 3,
                        "stats": {},
                    }
                )
                db.add(scene)
                db.flush()
                db.add(
                    FieldObservation(
                        field_id=field_id,
                        scene_id=scene.id,
                        day=at.date(),
                        valid_fraction=1 if value else 0.1,
                        **numbers,
                    )
                )
                if value is None or at is not taken:
                    continue
                image = np.tile(value + slope, (view.size, 1))
                visual = np.stack([70 - 40 * image, 50 + 40 * image, 40 - 10 * image])
                pixels = FieldPixels(
                    view, everywhere, everywhere, {"ndvi": image}, visual.astype(np.uint8)
                )
                for kind in KINDS:
                    asset = EvidenceAsset(
                        field_id=field_id, scene_id=scene.id, day=at.date(), kind=kind
                    )
                    save_chip(field_id, asset.filename, draw_chip(pixels, kind, at.date(), 12))
                    db.add(asset)
        # Radar passes of two orbits, each with a clear rise in the last weeks.
        field.season.radar_checked_until = now.date()
        for orbit, number, first, start in (
            ("ascending", 173, 63, -16.4),
            ("descending", 107, 67, -14.9),
        ):
            for i, rise in enumerate((0, -0.3, -0.4, 0.2, 1.6, 2.4)):
                db.add(
                    RadarObservation(
                        field_id=field_id,
                        scene_id=f"{field_id}-radar-{number}-{i}",
                        day=now.date() - timedelta(days=first - 12 * i),
                        orbit=orbit,
                        relative_orbit=number,
                        vv_db=start + 6,
                        vh_db=round(start + rise, 2),
                        dots=400,
                    )
                )
        db.commit()


def add_pest_routes(app) -> None:
    """Steady weather, the background work on demand, and the roles."""
    from geoalchemy2.shape import to_shape
    from sqlalchemy import select
    from test_cotton import WarmYears
    from test_pest import FIXTURES, Sky

    from app.db.models import District, Field, FieldSeason, User
    from app.db.roles import set_role
    from app.db.session import Db, new_session
    from app.jobs.cotton import COTTON_FIELDS, run_cotton_heat
    from app.jobs.outlook import run_new_fields, run_outlook
    from app.jobs.reports import store_report
    from app.jobs.risk import run_risk, today_in_pakistan
    from app.jobs.surveys import make_surveys
    from app.services import push, weather, weather_history
    from app.services.rules_review import review_rule, rule_values

    weather.provider = Sky()
    weather_history.archive = WarmYears()
    # Any valid key: the page then offers notifications.
    key = push._encode(bytes(range(1, 33)))
    push.settings = SimpleNamespace(vapid_private_key=key, vapid_subject="mailto:a@example.com")
    with new_session() as db:
        run_risk(db)
        run_outlook(db)
        name = "wheat-2026-02-week3.pdf"
        store_report(db, (FIXTURES / name).read_bytes(), "https://agripunjab.punjab.gov.pk/x.pdf")
        db.commit()

    @app.post("/api/e2e/morning-run", status_code=204)
    def morning_run(db: Db):
        run_new_fields(db)
        make_surveys(db)

    @app.post("/api/e2e/cotton-run", status_code=204)
    def cotton_run(db: Db, district: str = "multan"):
        """Past weather for one district and every cotton field, then the morning run."""
        place = db.get(District, district)
        assert place is not None
        centres = [(place.latitude, place.longitude)]
        for boundary in db.scalars(select(Field.boundary).join(FieldSeason).where(*COTTON_FIELDS)):
            centre = to_shape(boundary).centroid
            centres.append((centre.y, centre.x))
        cells = {cell.id: cell for cell in (weather.cell_for(db, *centre) for centre in centres)}
        weather.refresh_cells(db, list(cells.values()))
        weather_history.load_history(db, list(cells.values()), today_in_pakistan())
        run_cotton_heat(db)

    @app.post("/api/e2e/cotton-values/{uid}/confirm", status_code=204)
    def confirm_cotton(uid: str, db: Db):
        """The expert says yes to every cotton value, so that alerts can be tried."""
        expert = db.scalars(select(User).where(User.firebase_uid == uid)).one()
        for rule in rule_values().values():
            if rule.crop == "cotton":
                review_rule(db, expert, rule.id, rule.version, "confirmed", None)

    @app.post("/api/e2e/reviewers/{uid}", status_code=204)
    def make_reviewer(uid: str):
        set_role(f"{uid}@example.com", "reviewer")

    @app.post("/api/e2e/admins/{uid}", status_code=204)
    def make_admin(uid: str):
        set_role(f"{uid}@example.com", "admin")


def drop_leftovers(server: URL) -> None:
    """On Windows, Playwright kills this program, so the clean-up at the end never runs."""
    admin = create_engine(server.set(database="postgres"), isolation_level="AUTOCOMMIT")
    unused = text(
        "SELECT datname FROM pg_database d WHERE datname ~ '^kissanconnect_e2e_[0-9a-f]{12}$'"
        " AND NOT EXISTS (SELECT FROM pg_stat_activity a WHERE a.datname = d.datname)"
    )
    with admin.connect() as connection:
        for name in connection.execute(unused).scalars().all():
            connection.execute(text(f"DROP DATABASE IF EXISTS {name}"))
    admin.dispose()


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
    drop_leftovers(url)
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
        add_satellite_route(app)
        add_pest_routes(app)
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
