"""What the administrator panel shows and changes. Never field shapes, reports or chats."""

import re
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, defer

from app.db.models import (
    Alert,
    AlertFeedback,
    AuditLog,
    District,
    FarmerProfile,
    FarmerReport,
    Field,
    JobRequest,
    JobRun,
    OfficialReportRow,
    Scheme,
    SystemSwitch,
    User,
)
from app.errors import ApiError
from app.jobs.schedule import SCHEDULE
from app.pest.cotton import PEST_ID, load_cotton
from app.pest.rules import load_rules
from app.pest.texts import HAZARDS, STAGES
from app.services import rules_review
from app.services.audit import record
from app.services.push import PAUSE_SWITCH, alerts_paused

PAGE_SIZE = 25
LOG_PAGE_SIZE = 50
WEEK = timedelta(days=7)
LATE_AFTER = timedelta(minutes=30)
# A run this old was cut off; no job takes so long.
STILL_RUNNING = timedelta(hours=12)
ADMIN_LOCK = 730_001
# The parts of a log entry that the panel may show.
LOG_DETAIL = ("from", "to", "pest", "district", "crop", "scheme", "job", "rule", "ruleVersion")


# The outline is large, and no panel needs it.
NO_OUTLINE = defer(District.boundary)


def names(district: District | None) -> dict[str, str] | None:
    return {"en": district.name_en, "ur": district.name_ur} if district else None


def iso(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment else None


# --- People ----------------------------------------------------------------------------


def short_phone(phone: str | None) -> str | None:
    """0300 1234567 becomes 0300 ••• ••67. The whole number never leaves the server."""
    if not phone:
        return None
    digits = re.sub(r"^(?:0092|92)", "0", re.sub(r"\D", "", phone))
    return f"{digits[:4]} ••• ••{digits[-2:]}" if len(digits) >= 10 else "•••"


def user_json(user: User, district: District | None, admin: User) -> dict[str, Any]:
    return {
        "id": str(user.id),
        "name": user.profile.full_name,
        "phone": short_phone(user.phone),
        "district": names(district),
        "role": user.role,
        "paused": user.paused_at is not None,
        "pausedAt": iso(user.paused_at),
        "createdAt": user.created_at.isoformat(),
        "isYou": user.id == admin.id,
    }


def find_users(db: Session, admin: User, search: str, page: int) -> dict[str, Any]:
    query = (
        select(User, District)
        .join(FarmerProfile, FarmerProfile.user_id == User.id)
        .outerjoin(District, District.id == FarmerProfile.district)
        .options(NO_OUTLINE)
    )
    if search:
        query = query.where(
            or_(
                *(
                    column.icontains(search, autoescape=True)
                    for column in (
                        FarmerProfile.full_name,
                        FarmerProfile.district,
                        District.name_en,
                        District.name_ur,
                    )
                )
            )
        )
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.execute(
        query.order_by(func.lower(FarmerProfile.full_name).nulls_last(), User.id)
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE)
    )
    return {
        "users": [user_json(user, district, admin) for user, district in rows],
        "page": page,
        "pageSize": PAGE_SIZE,
        "total": total,
    }


def lock_admins(db: Session) -> list[UUID]:
    """Changes to administrators take turns. Returns those who can really use the panel now."""
    db.execute(select(func.pg_advisory_xact_lock(ADMIN_LOCK)))
    return list(db.scalars(select(User.id).where(User.role == "admin", User.paused_at.is_(None))))


def refuse_losing_last_admin(db: Session, user_id: UUID) -> None:
    if lock_admins(db) == [user_id]:
        raise ApiError(
            409, "last_admin", "This is the last administrator. Choose another administrator first."
        )


def change_user(
    db: Session, admin: User, user_id: UUID, role: str | None, paused: bool | None
) -> dict[str, Any]:
    if user_id == admin.id:
        raise ApiError(403, "own_account", "You cannot change your own role or pause yourself.")
    # Another administrator may have changed this one a moment ago. Whoever is still an
    # administrator after this check stays one, so the last one can never be lost here.
    if admin.id not in lock_admins(db):
        raise ApiError(404, "not_found", "Not found.")
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if user is None:
        raise ApiError(404, "not_found", "This account was not found.")
    if role is not None and role != user.role:
        record(db, admin, "role.changed", **{"user": str(user.id), "from": user.role, "to": role})
        user.role = role
    if paused is not None and paused != (user.paused_at is not None):
        user.paused_at = datetime.now(UTC) if paused else None
        action = "account.paused" if paused else "account.allowed"
        record(db, admin, action, user=str(user.id))
    district = db.scalar(
        select(District).where(District.id == user.profile.district).options(NO_OUTLINE)
    )
    answer = user_json(user, district, admin)
    db.commit()
    return answer


# --- Alerts ----------------------------------------------------------------------------


def subject_name(category: str, subject: str) -> dict[str, str] | None:
    """A name for what the alert is about. None: the category says it all."""
    if subject == PEST_ID:
        return {"en": load_cotton().file.group_en, "ur": load_cotton().file.group_ur}
    if pest := load_rules().pest(subject):
        return {"en": pest.name_en, "ur": pest.name_ur}
    if category == "weather_hazard" and subject in HAZARDS:
        return {language: HAZARDS[subject][language][0] for language in ("en", "ur")}
    if category == "growth_stage":
        return STAGES.get(subject)
    return None


def pause_json(db: Session) -> dict[str, Any]:
    paused, changed_at = alerts_paused(db)
    return {"paused": paused, "changedAt": iso(changed_at)}


def alerts_sent(db: Session, days: int) -> dict[str, Any]:
    def answered(value: str):
        return func.count().filter(AlertFeedback.answer == value)

    rows = db.execute(
        select(
            Alert.category,
            Alert.subject,
            Alert.level,
            func.count(),
            func.count(Alert.pushed_at),
            func.count(Alert.field_id.distinct()),
            func.count(Field.district_id.distinct()),
            func.max(Alert.created_at),
            answered("helpful"),
            answered("not_accurate"),
            answered("found_pest"),
        )
        .join(Field, Field.id == Alert.field_id)
        .outerjoin(AlertFeedback)
        .where(Alert.created_at > datetime.now(UTC) - timedelta(days=days))
        .group_by(Alert.category, Alert.subject, Alert.level)
        .order_by(func.max(Alert.created_at).desc(), Alert.category, Alert.subject, Alert.level)
    )
    return {
        "days": days,
        "pause": pause_json(db),
        "groups": [
            {
                "category": category,
                "subject": subject,
                "name": subject_name(category, subject),
                "level": level,
                "alerts": alerts,
                "notified": notified,
                "fields": fields,
                "districts": districts,
                "lastSentAt": last.isoformat(),
                "answers": {"helpful": helpful, "notAccurate": wrong, "foundPest": found},
            }
            for (
                category,
                subject,
                level,
                alerts,
                notified,
                fields,
                districts,
                last,
                helpful,
                wrong,
                found,
            ) in rows
        ],
    }


def pause_alerts(db: Session, admin: User, paused: bool) -> dict[str, Any]:
    now = datetime.now(UTC)
    db.execute(
        insert(SystemSwitch)
        .values(name=PAUSE_SWITCH, is_on=False, changed_at=now)
        .on_conflict_do_nothing()
    )
    switch = db.scalars(select(SystemSwitch).filter_by(name=PAUSE_SWITCH).with_for_update()).one()
    if switch.is_on != paused:
        switch.is_on, switch.changed_at = paused, now
        record(db, admin, "alerts.paused" if paused else "alerts.resumed")
        db.commit()
    return pause_json(db)


# --- Schemes ---------------------------------------------------------------------------


def scheme_json(scheme: Scheme) -> dict[str, Any]:
    return {
        "id": scheme.id,
        "title": {"en": scheme.title_en, "ur": scheme.title_ur},
        "source": {"name": scheme.source_name, "url": scheme.source_url},
        "lastVerifiedAt": scheme.last_verified_at.isoformat(),
        "closesOn": scheme.closes_on.isoformat() if scheme.closes_on else None,
        "closed": scheme.closes_on is not None and scheme.closes_on < datetime.now(UTC).date(),
        "shown": scheme.shown,
    }


def show_scheme(db: Session, admin: User, scheme_id: str, shown: bool) -> dict[str, Any]:
    scheme = db.scalar(select(Scheme).where(Scheme.id == scheme_id).with_for_update())
    if scheme is None:
        raise ApiError(404, "not_found", "This scheme was not found.")
    if scheme.shown != shown:
        scheme.shown = shown
        record(db, admin, "scheme.shown" if shown else "scheme.hidden", scheme=scheme.id)
        db.commit()
    return scheme_json(scheme)


# --- Background jobs -------------------------------------------------------------------


def job_state(db: Session, name: str) -> dict[str, Any]:
    now = datetime.now(UTC)

    def last(status: str) -> JobRun | None:
        runs = select(JobRun).where(JobRun.job == name, JobRun.status == status)
        return db.scalar(runs.order_by(JobRun.id.desc()).limit(1))

    success, failure, active = last("succeeded"), last("failed"), last("running")
    recent = db.scalars(
        select(JobRun.status)
        .where(JobRun.job == name, JobRun.status != "running")
        .order_by(JobRun.id.desc())
        .limit(2)
    ).all()
    failing = list(recent) == ["failed", "failed"]
    running = active is not None and now - active.started_at < STILL_RUNNING
    due = None
    if success:
        due = SCHEDULE[name].get_next_fire_time(success.started_at, success.started_at)
    overdue = due is not None and now > due + LATE_AFTER
    late = not running and (overdue or (success is None and failure is not None))
    if failing:
        state = "failing"
    elif late:
        state = "late"
    else:
        state = "working" if success else "never_run"
    return {
        "name": name,
        "state": state,
        "late": late,
        "failedTwice": failing,
        "running": running,
        "lastSuccessAt": iso(success.finished_at) if success else None,
        "lastFailureAt": iso(failure.finished_at) if failure else None,
        # Only the kind: the full message may hold addresses or data and stays in the database.
        "lastFailure": (failure.error or "").split(":")[0][:80] if failure else None,
        "dueAt": iso(due.astimezone(UTC)) if due else None,
        "requestedAt": iso(
            db.scalar(select(JobRequest.requested_at).filter_by(job=name, started_at=None).limit(1))
        ),
    }


def all_jobs(db: Session) -> list[dict[str, Any]]:
    return [job_state(db, name) for name in SCHEDULE]


def request_job(db: Session, admin: User, name: str) -> dict[str, Any]:
    """Only write the wish down. The worker starts the job within half a minute."""
    if name not in SCHEDULE:
        raise ApiError(404, "not_found", "This job does not exist.")
    if job_state(db, name)["running"]:
        raise ApiError(409, "job_running", "This job is running now.")
    # The database allows one open request for each job, also under two clicks at once.
    added = db.scalar(
        insert(JobRequest)
        .values(job=name)
        .on_conflict_do_nothing(index_elements=["job"], index_where=text("finished_at IS NULL"))
        .returning(JobRequest.id)
    )
    if added is None:
        raise ApiError(409, "job_requested", "This job has already been asked for.")
    record(db, admin, "job.requested", job=name)
    db.commit()
    return job_state(db, name)


# --- Overview and log ------------------------------------------------------------------


def overview(db: Session) -> dict[str, Any]:
    def count(model: type, *conditions) -> int:
        return db.scalar(select(func.count()).select_from(model).where(*conditions)) or 0

    this_week = datetime.now(UTC) - WEEK
    amount = func.count().label("amount")
    districts = db.execute(
        select(District, amount)
        .join(Field, Field.district_id == District.id)
        .join(Alert, Alert.field_id == Field.id)
        .where(Alert.created_at > this_week)
        .group_by(District.id)
        .order_by(amount.desc(), District.name_en)
        .options(NO_OUTLINE)
    ).all()
    provinces: Counter[str] = Counter()
    for district, alerts in districts:
        provinces[district.province] += alerts
    jobs = all_jobs(db)
    return {
        "farmers": count(User, User.role == "farmer"),
        "fields": count(Field),
        "alertsThisWeek": count(Alert, Alert.created_at > this_week),
        "alertsByProvince": [
            {"province": province, "alerts": alerts} for province, alerts in provinces.most_common()
        ],
        "alertsByDistrict": [
            {"districtId": district.id, "name": names(district), "alerts": alerts}
            for district, alerts in districts
        ],
        "waiting": {
            "farmerReports": count(FarmerReport, FarmerReport.status == "pending"),
            "weeklyRows": count(OfficialReportRow, OfficialReportRow.status == "pending"),
        },
        "rules": rules_review.state(db),
        "alertsPause": pause_json(db),
        "jobs": jobs,
        "attention": [job["name"] for job in jobs if job["state"] in ("late", "failing")],
    }


def read_log(db: Session, page: int) -> dict[str, Any]:
    entries = db.scalars(
        select(AuditLog)
        .order_by(AuditLog.id.desc())
        .limit(LOG_PAGE_SIZE)
        .offset((page - 1) * LOG_PAGE_SIZE)
    ).all()
    # Names are looked up now and never stored, so they vanish with a deleted account.
    ids = {UUID(entry.detail["user"]) for entry in entries if "user" in entry.detail}
    people = dict(
        db.execute(
            select(FarmerProfile.user_id, FarmerProfile.full_name).where(
                FarmerProfile.user_id.in_(ids)
            )
        )
        .tuples()
        .all()
    )
    return {
        "entries": [
            {
                "id": entry.id,
                "at": entry.at.isoformat(),
                "action": entry.action,
                "role": entry.actor_role,
                "personName": people.get(UUID(entry.detail["user"]))
                if "user" in entry.detail
                else None,
                "detail": {key: entry.detail[key] for key in LOG_DETAIL if key in entry.detail},
            }
            for entry in entries
        ],
        "page": page,
        "pageSize": LOG_PAGE_SIZE,
        "total": db.scalar(select(func.count()).select_from(AuditLog)) or 0,
    }
