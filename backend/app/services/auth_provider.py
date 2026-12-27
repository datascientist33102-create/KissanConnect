"""Identity behind an interface, so Firebase can be replaced without touching routes."""

from dataclasses import dataclass
from typing import Protocol


class InvalidToken(Exception):
    pass


class AuthUnavailable(Exception):
    pass


@dataclass(frozen=True)
class Identity:
    uid: str
    email: str | None
    signed_in_at: int  # Unix time of the last real sign-in, not of the token refresh


class AuthProvider(Protocol):
    def verify(self, token: str, *, check_revoked: bool = False) -> Identity: ...
    def delete_user(self, uid: str) -> None: ...


class FirebaseAuthProvider:
    def verify(self, token: str, *, check_revoked: bool = False) -> Identity:
        from app.services.firebase import verify_id_token

        try:
            claims = verify_id_token(token, check_revoked=check_revoked)
        except RuntimeError as exc:
            raise AuthUnavailable from exc
        except Exception as exc:
            raise InvalidToken from exc
        return Identity(claims["uid"], claims.get("email"), int(claims.get("auth_time", 0)))

    def delete_user(self, uid: str) -> None:
        from firebase_admin import auth

        from app.services.firebase import get_firebase_app

        try:
            auth.delete_user(uid, app=get_firebase_app())
        except auth.UserNotFoundError:
            pass  # already gone, for example when a deletion is retried
