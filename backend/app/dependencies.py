import time
from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.db.models import FarmerProfile, User
from app.db.session import Db
from app.errors import ApiError
from app.services.auth_provider import (
    AuthProvider,
    AuthUnavailable,
    FirebaseAuthProvider,
    Identity,
    InvalidToken,
)

RECENT_SIGN_IN_SECONDS = 5 * 60


def auth_provider() -> AuthProvider:
    return FirebaseAuthProvider()


Auth = Annotated[AuthProvider, Depends(auth_provider)]
Authorization = Annotated[str | None, Header()]


def _identify(provider: AuthProvider, header: str, *, check_revoked: bool = False) -> Identity:
    if not header.startswith("Bearer "):
        raise ApiError(401, "unauthenticated", "Please sign in again.")
    try:
        return provider.verify(header[7:], check_revoked=check_revoked)
    except AuthUnavailable as exc:
        raise ApiError(503, "auth_unavailable", "Sign-in is not available right now.") from exc
    except InvalidToken as exc:
        raise ApiError(
            401, "unauthenticated", "Your sign-in has expired. Please sign in again."
        ) from exc


def optional_identity(provider: Auth, authorization: Authorization = None) -> Identity | None:
    return _identify(provider, authorization) if authorization is not None else None


def require_identity(
    identity: Annotated[Identity | None, Depends(optional_identity)],
) -> Identity:
    if identity is None:
        raise ApiError(401, "unauthenticated", "Please sign in to continue.")
    return identity


def require_recent_identity(provider: Auth, authorization: Authorization = None) -> Identity:
    """For export and deletion: a stolen or forgotten session must not be enough."""
    if authorization is None:
        raise ApiError(401, "unauthenticated", "Please sign in to continue.")
    identity = _identify(provider, authorization, check_revoked=True)
    if time.time() - identity.signed_in_at > RECENT_SIGN_IN_SECONDS:
        raise ApiError(403, "recent_sign_in_required", "Please enter your password again.")
    return identity


def load_user(db: Db, identity: Identity, *, allow_paused: bool = False) -> User:
    """Find the account row, creating it on first use. Safe under parallel first requests.

    A paused account is refused everywhere, except where it may export or delete its own data.
    """
    query = select(User).where(User.firebase_uid == identity.uid)
    user = db.scalar(query)
    if user is None:
        db.execute(
            insert(User)
            .values(firebase_uid=identity.uid, email=identity.email)
            .on_conflict_do_nothing(index_elements=[User.firebase_uid])
        )
        user = db.scalars(query).one()
        db.execute(insert(FarmerProfile).values(user_id=user.id).on_conflict_do_nothing())
        db.commit()
    elif identity.email and user.email != identity.email:
        user.email = identity.email
        db.commit()
    if user.paused_at is not None and not allow_paused:
        raise ApiError(
            403,
            "account_paused",
            "Your account is paused. You can still download or delete your data.",
        )
    return user


# Identity comes first, so anonymous requests never open a database connection.
def current_account(identity: Annotated[Identity, Depends(require_identity)], db: Db) -> User:
    return load_user(db, identity)


CurrentUser = Annotated[User, Depends(current_account)]


def require_role(role: str) -> Callable[[User], User]:
    def check(user: CurrentUser) -> User:
        if user.role != role:
            # The same answer as for a page that does not exist.
            raise ApiError(404, "not_found", "Not found.")
        return user

    return check


# Exactly this role: an administrator sees no pest reports, and an expert sees no people.
Reviewer = Annotated[User, Depends(require_role("reviewer"))]
Administrator = Annotated[User, Depends(require_role("admin"))]
OptionalIdentity = Annotated[Identity | None, Depends(optional_identity)]
RecentIdentity = Annotated[Identity, Depends(require_recent_identity)]
