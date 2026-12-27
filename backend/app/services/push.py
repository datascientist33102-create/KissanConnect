"""Web push: one short notification per farmer, never at night, only for warnings.

Set it up once with: python -m app.services.push setup mailto:you@example.com
"""

import base64
import json
import logging
import re
import sys
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit
from uuid import UUID
from zoneinfo import ZoneInfo

import requests
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from py_vapid import Vapid
from pywebpush import WebPushException, webpush
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, joinedload

from app.db.models import Alert, PushSubscription, SystemSwitch, User
from app.pest.texts import alert_text
from app.settings import PROJECT_ROOT, settings

logger = logging.getLogger("app.push")

PAKISTAN = ZoneInfo("Asia/Karachi")
QUIET_FROM, QUIET_UNTIL = 21, 6
SEND_WITHIN = timedelta(hours=24)
PUSH_LEVELS = ("warning", "alert")
PAUSE_SWITCH = "alerts_paused"
# The server sends requests to these addresses, so only real push services are accepted.
PUSH_HOSTS = re.compile(
    r"(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com"
    r"|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:notify\.windows\.com|push\.apple\.com))"
)
Send = Callable[[PushSubscription, str], None]


class SubscriptionGone(Exception):
    """The browser no longer wants notifications."""


def is_push_service(url: str) -> bool:
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    return (
        parts.scheme == "https"
        and port in (None, 443)
        and parts.username is None
        and bool(PUSH_HOSTS.fullmatch(parts.hostname or ""))
    )


def _encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def public_key() -> str | None:
    """The key the browser needs. None means push is not set up."""
    if not settings.vapid_private_key or not settings.vapid_subject:
        return None
    key = Vapid.from_string(settings.vapid_private_key).public_key
    return _encode(key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint))


class _NoRedirects(requests.Session):
    def request(self, *args, **kwargs):
        return super().request(*args, **{**kwargs, "allow_redirects": False})


def send_push(target: PushSubscription, message: str) -> None:
    try:
        webpush(
            {"endpoint": target.endpoint, "keys": {"p256dh": target.p256dh, "auth": target.auth}},
            data=message,
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": settings.vapid_subject or ""},
            ttl=12 * 3600,
            timeout=10,
            requests_session=_NoRedirects(),
        )
    except WebPushException as exc:
        if exc.response is not None and exc.response.status_code in (404, 410):
            raise SubscriptionGone from exc
        raise


def alerts_paused(session: Session) -> tuple[bool, datetime | None]:
    """The administrator's switch, read fresh each time, and when it was last changed."""
    row = session.execute(
        select(SystemSwitch.is_on, SystemSwitch.changed_at).where(SystemSwitch.name == PAUSE_SWITCH)
    ).one_or_none()
    return (row.is_on, row.changed_at) if row else (False, None)


def is_quiet(now: datetime) -> bool:
    hour = now.astimezone(PAKISTAN).hour
    return hour >= QUIET_FROM or hour < QUIET_UNTIL


def message_for(alerts: list[Alert], language: str) -> str:
    """Encrypted for the farmer's browser, so the push service cannot read it."""
    first = alert_text(alerts[0], language)
    more = len(alerts) - 1
    body = f"{alerts[0].field.name}: {first['body']}"
    if more:
        body += f" (+{more} مزید)" if language == "ur" else f" (+{more} more)"
    return json.dumps(
        {"title": first["title"], "body": body[:300], "language": language, "url": "/alerts"},
        ensure_ascii=False,
    )


def push_alerts(
    session: Session, now: datetime | None = None, send: Send | None = None
) -> dict[str, Any]:
    now = now or datetime.now(UTC)
    paused, switched_at = alerts_paused(session)
    if paused:
        return {"skipped_push": "paused"}
    if send is None:
        if public_key() is None:
            return {"skipped_push": "no key"}
        send = send_push
    if is_quiet(now):
        return {"skipped_push": "quiet hours"}
    oldest = now - SEND_WITHIN
    if switched_at:  # alerts from before the restart may come from the wrong data
        oldest = max(oldest, switched_at)
    waiting: dict[UUID, list[Alert]] = {}
    severity = {level: rank for rank, level in enumerate(PUSH_LEVELS)}
    for alert in session.scalars(
        select(Alert)
        .where(
            Alert.level.in_(PUSH_LEVELS),
            Alert.pushed_at.is_(None),
            Alert.read_at.is_(None),
            Alert.created_at > oldest,
            Alert.user_id.in_(
                select(PushSubscription.user_id).join(User).where(User.paused_at.is_(None))
            ),
        )
        .options(joinedload(Alert.field))
        .order_by(Alert.created_at.desc())
    ):
        waiting.setdefault(alert.user_id, []).append(alert)

    counts = {"pushed": 0, "push_failed": 0, "push_gone": 0}
    for user_id, alerts in waiting.items():
        if alerts_paused(session)[0]:  # switched on while this job was sending
            break
        alerts.sort(key=lambda item: severity[item.level], reverse=True)
        delivered = False
        for target in session.scalars(select(PushSubscription).filter_by(user_id=user_id)).all():
            try:
                send(target, message_for(alerts, target.language))
                delivered = True
                counts["pushed"] += 1
            except SubscriptionGone:
                session.execute(delete(PushSubscription).filter_by(id=target.id))
                counts["push_gone"] += 1
            except Exception as exc:  # one broken device must not stop the others
                logger.warning("push not sent", extra={"reason": type(exc).__name__})
                counts["push_failed"] += 1
        if delivered:
            for alert in alerts:
                alert.pushed_at = now
        session.commit()
    return counts


def setup(subject: str) -> int:
    """Write a new key into .env, unless there is one. The private key is never printed."""
    if not subject.startswith(("mailto:", "https://")):
        print("Give a contact address: mailto:you@example.com or https://your-site")
        return 2
    path = PROJECT_ROOT / ".env"
    lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    if any(re.match(r"VAPID_PRIVATE_KEY=\s*\S", line) for line in lines):
        print(".env already has a push key. Changing it would silence every subscribed phone.")
        return 1
    number = ec.generate_private_key(ec.SECP256R1()).private_numbers().private_value
    kept = [line for line in lines if not line.startswith(("VAPID_PRIVATE_KEY=", "VAPID_SUBJECT="))]
    kept += [f"VAPID_PRIVATE_KEY={_encode(number.to_bytes(32, 'big'))}", f"VAPID_SUBJECT={subject}"]
    path.write_text("\n".join(kept) + "\n", encoding="utf-8")
    print("Push key written to .env. Restart the API and the worker.")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] != "setup":
        print("Usage: python -m app.services.push setup mailto:you@example.com")
        sys.exit(2)
    sys.exit(setup(sys.argv[2]))
