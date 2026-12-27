"""The administrator panel. Every address asks for the administrator role."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, model_validator
from sqlalchemy import select

from app.db.models import Scheme
from app.db.session import Db
from app.dependencies import Administrator
from app.services import admin as service

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
Page = Annotated[int, Query(ge=1, le=10_000)]


class _Change(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class UserChange(_Change):
    role: Literal["farmer", "reviewer", "admin"] | None = None
    paused: bool | None = None

    @model_validator(mode="after")
    def says_something(self) -> "UserChange":
        if self.role is None and self.paused is None:
            raise ValueError("nothing to change")
        return self


class Pause(_Change):
    paused: bool


class SchemeChange(_Change):
    shown: bool


@router.get("/overview")
def read_overview(_: Administrator, db: Db):
    return service.overview(db)


@router.get("/users")
def list_users(
    user: Administrator, db: Db, q: Annotated[str, Query(max_length=80)] = "", page: Page = 1
):
    return service.find_users(db, user, q.strip(), page)


@router.patch("/users/{user_id}")
def change_user(user_id: UUID, change: UserChange, user: Administrator, db: Db):
    return service.change_user(db, user, user_id, change.role, change.paused)


@router.get("/alerts")
def list_alerts(_: Administrator, db: Db, days: Annotated[int, Query(ge=1, le=365)] = 7):
    return service.alerts_sent(db, days)


@router.put("/alerts/pause")
def pause_alerts(choice: Pause, user: Administrator, db: Db):
    return service.pause_alerts(db, user, choice.paused)


@router.get("/schemes")
def list_schemes(_: Administrator, db: Db):
    rows = db.scalars(select(Scheme).order_by(Scheme.title_en, Scheme.id))
    return {"schemes": [service.scheme_json(row) for row in rows]}


@router.patch("/schemes/{scheme_id}")
def show_scheme(scheme_id: str, change: SchemeChange, user: Administrator, db: Db):
    return service.show_scheme(db, user, scheme_id, change.shown)


@router.get("/jobs")
def list_jobs(_: Administrator, db: Db):
    return {"jobs": service.all_jobs(db)}


@router.post("/jobs/{name}/run", status_code=202)
def run_job(name: str, user: Administrator, db: Db):
    return service.request_job(db, user, name)


@router.get("/log")
def read_log(_: Administrator, db: Db, page: Page = 1):
    return service.read_log(db, page)
