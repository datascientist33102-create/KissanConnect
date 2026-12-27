import logging

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.db.session import database_ok
from app.errors import install_error_handlers
from app.logging_config import configure_logging
from app.middleware import RequestContextMiddleware
from app.routes.advisor import router as advisor_router
from app.routes.contact import router as contact_router
from app.routes.mandi import router as mandi_router
from app.routes.me import router as me_router
from app.routes.weather import router as weather_router
from app.services.advisor_store import guest_database
from app.settings import Settings, settings

logger = logging.getLogger("app.main")


def _guest_storage_ok() -> bool:
    try:
        return guest_database().ping()
    except Exception:
        logger.exception("guest storage check failed")
        return False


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
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.allowed_origins),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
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
        storage = await run_in_threadpool(_guest_storage_ok)
        database = await run_in_threadpool(database_ok)
        ok = storage and database
        checks = {
            "database": database,
            "guestStorage": storage,
            "advisorProvider": bool(config.openrouter_api_key or config.anthropic_api_key),
            "firebase": bool(config.firebase_project_id),
        }
        return JSONResponse(
            status_code=200 if ok else 503,
            content={"ok": ok, "service": config.app_name, "checks": checks},
        )

    app.include_router(weather_router)
    app.include_router(mandi_router)
    app.include_router(advisor_router)
    app.include_router(me_router)
    app.include_router(contact_router)
    return app


app = create_app()
