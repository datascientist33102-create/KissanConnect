from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from app.db.models import PushSubscription
from app.db.session import Db
from app.dependencies import CurrentUser
from app.errors import ApiError
from app.services.push import is_push_service, public_key

router = APIRouter(prefix="/api/v1/push", tags=["push"])
MAX_DEVICES = 10


def _push_address(value: str) -> str:
    if not is_push_service(value):
        raise ValueError("not a known push service")
    return value


Endpoint = Annotated[str, Field(max_length=1000), AfterValidator(_push_address)]


class Keys(BaseModel):
    model_config = ConfigDict(extra="forbid")

    p256dh: str = Field(pattern=r"^[A-Za-z0-9_-]{80,100}=*$", max_length=104)
    auth: str = Field(pattern=r"^[A-Za-z0-9_-]{16,40}=*$", max_length=44)


class Subscription(BaseModel):
    model_config = ConfigDict(extra="forbid")

    endpoint: Endpoint
    keys: Keys
    language: Literal["en", "ur"]


class Device(BaseModel):
    model_config = ConfigDict(extra="forbid")

    endpoint: Endpoint


@router.get("/key")
def read_key():
    return {"publicKey": public_key()}


@router.put("/subscription", status_code=204)
def subscribe(subscription: Subscription, user: CurrentUser, db: Db):
    """Only the browser knows its address, so whoever sends it now owns this device."""
    others = db.scalar(
        select(func.count()).where(
            PushSubscription.user_id == user.id,
            PushSubscription.endpoint != subscription.endpoint,
        )
    )
    if (others or 0) >= MAX_DEVICES:
        raise ApiError(409, "too_many_devices", "Notifications are on for too many devices.")
    values = {
        "user_id": user.id,
        "p256dh": subscription.keys.p256dh,
        "auth": subscription.keys.auth,
        "language": subscription.language,
    }
    db.execute(
        insert(PushSubscription)
        .values(endpoint=subscription.endpoint, **values)
        .on_conflict_do_update(index_elements=["endpoint"], set_=values)
    )
    db.commit()


@router.post("/unsubscribe", status_code=204)
def unsubscribe(device: Device, user: CurrentUser, db: Db):
    db.execute(delete(PushSubscription).filter_by(endpoint=device.endpoint, user_id=user.id))
    db.commit()
