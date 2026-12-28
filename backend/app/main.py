from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.db.session import database_ok
from app.errors import install_error_handlers
from app.logging_config import configure_logging
from app.middleware import (
    BodyLimitMiddleware,
    RequestContextMiddleware,
    RequestLimitMiddleware,
)
from app.routes.accuracy import router as accuracy_router
from app.routes.admin import router as admin_router
from app.routes.advisor import router as advisor_router
from app.routes.alerts import router as alerts_router
from app.routes.checks import router as checks_router
from app.routes.contact import router as contact_router
from app.routes.cotton import router as cotton_router
from app.routes.districts import router as districts_router
from app.routes.fields import router as fields_router
from app.routes.mandi import router as mandi_router
from app.routes.me import router as me_router
from app.routes.outlook import router as outlook_router
from app.routes.pest import router as pest_router
from app.routes.photo_checks import router as photo_checks_router
from app.routes.push import router as push_router
from app.routes.review import old_router as old_review_router
from app.routes.review import router as review_router
from app.routes.rules import router as rules_router
from app.routes.satellite import router as satellite_router
from app.routes.schemes import router as schemes_router
from app.routes.surveys import router as surveys_router
from app.routes.weather import router as weather_router
from app.settings import Settings, settings


def create_app(config: Settings = settings) -> FastAPI:
    configure_logging()
    docs = not config.is_production
    app = FastAPI(
        title=config.app_name,
        version="4.1.0",
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )
    # Middleware added last runs first, so CORS wraps everything, including 500s.
    app.add_middleware(BodyLimitMiddleware)
    app.add_middleware(RequestLimitMiddleware, limit=config.api_rate_limit)
    app.add_middleware(RequestContextMiddleware)
    # The outlines of the districts are 160 KB of text, too much for a slow phone.
    app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.allowed_origins),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Request-ID", "Retry-After"],
    )
    install_error_handlers(app)

    @app.get("/api/health", tags=["system"])
    def health():
        """Liveness: the process is running."""
        return {"ok": True, "service": config.app_name}

    @app.get("/api/ready", tags=["system"])
    async def ready():
        """Readiness: required storage works. Optional features are reported, not required."""
        ok = await run_in_threadpool(database_ok)
        checks = {
            "database": ok,
            "advisorProvider": bool(config.openrouter_api_key or config.anthropic_api_key),
            "firebase": bool(config.firebase_project_id),
            "push": bool(config.vapid_private_key and config.vapid_subject),
        }
        return JSONResponse(
            status_code=200 if ok else 503,
            content={"ok": ok, "service": config.app_name, "checks": checks},
        )

    app.include_router(weather_router)
    app.include_router(districts_router)
    app.include_router(mandi_router)
    app.include_router(advisor_router)
    app.include_router(me_router)
    app.include_router(contact_router)
    app.include_router(schemes_router)
    app.include_router(fields_router)
    app.include_router(alerts_router)
    app.include_router(pest_router)
    app.include_router(photo_checks_router)
    app.include_router(outlook_router)
    app.include_router(satellite_router)
    app.include_router(cotton_router)
    app.include_router(checks_router)
    app.include_router(accuracy_router)
    app.include_router(surveys_router)
    app.include_router(review_router)
    app.include_router(old_review_router)
    app.include_router(rules_router)
    app.include_router(admin_router)
    app.include_router(push_router)
    return app


app = create_app()
