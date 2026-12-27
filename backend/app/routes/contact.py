from typing import Annotated, Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, StringConstraints

from app.db.models import ContactMessage
from app.db.session import Db
from app.errors import ApiError
from app.services.advisor_store import client_network
from app.services.rate_limit import SlidingWindowRateLimiter

router = APIRouter(prefix="/api/v1/contact", tags=["contact"])
contact_limiter = SlidingWindowRateLimiter(limit=5, window_ms=60 * 60 * 1000)


class ContactRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: Annotated[str, StringConstraints(min_length=1, max_length=100)]
    email: Annotated[str, StringConstraints(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
    message: Annotated[str, StringConstraints(min_length=10, max_length=2000)]
    language: Literal["en", "ur"] = "en"
    website: Annotated[str, StringConstraints(max_length=200)] = ""


@router.post("", status_code=202)
def send_message(payload: ContactRequest, request: Request, db: Db):
    host = request.client.host if request.client else "unknown"
    wait = contact_limiter.consume(client_network(host))
    if wait is not None:
        raise ApiError(
            429,
            "rate_limited",
            "You have sent several messages. Please try again later.",
            headers={"Retry-After": str(wait)},
        )
    # `website` is a honeypot: people never see it, bots fill it in. Pretend it worked.
    if not payload.website:
        db.add(ContactMessage(**payload.model_dump(exclude={"website"})))
        db.commit()
    return {"ok": True}
