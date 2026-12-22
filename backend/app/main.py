from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.routes.advisor import router as advisor_router
from app.routes.mandi import router as mandi_router
from app.routes.weather import router as weather_router
from app.settings import settings

app = FastAPI(title=settings.app_name, version="4.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.allowed_origins),
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(Exception)
async def handle_unexpected_error(_request: Request, _exc: Exception):
    return JSONResponse(status_code=500, content={"detail": "An unexpected server error occurred."})


@app.get("/api/health", tags=["system"])
def health():
    return {"ok": True, "service": settings.app_name}


@app.get("/api/ready", tags=["system"])
def ready():
    return {"ok": True, "service": settings.app_name}


app.include_router(weather_router)
app.include_router(mandi_router)
app.include_router(advisor_router)
