import os
from functools import lru_cache

import firebase_admin
from firebase_admin import auth, credentials

from app.settings import settings

# A token made this second looks like one from the future if the server's clock is a little slow.
CLOCK_SKEW_SECONDS = 30


@lru_cache(maxsize=1)
def get_firebase_app():
    try:
        return firebase_admin.get_app()
    except ValueError:
        pass
    if not settings.firebase_project_id:
        if not any(
            os.getenv(name)
            for name in ("GOOGLE_APPLICATION_CREDENTIALS", "GOOGLE_CLOUD_PROJECT", "K_SERVICE")
        ):
            return None
        return firebase_admin.initialize_app(credentials.ApplicationDefault())
    if not settings.firebase_client_email or not settings.firebase_private_key:
        if any(
            os.getenv(name)
            for name in ("GOOGLE_APPLICATION_CREDENTIALS", "GOOGLE_CLOUD_PROJECT", "K_SERVICE")
        ):
            return firebase_admin.initialize_app(
                credentials.ApplicationDefault(),
                options={"projectId": settings.firebase_project_id},
            )
        return None
    credential = credentials.Certificate(
        {
            "type": "service_account",
            "project_id": settings.firebase_project_id,
            "client_email": settings.firebase_client_email,
            "private_key": settings.firebase_private_key.replace("\\n", "\n"),
            "token_uri": "https://oauth2.googleapis.com/token",
        }
    )
    return firebase_admin.initialize_app(credential)


def verify_id_token(token: str, *, check_revoked: bool = False) -> dict:
    """Verify a token locally with Google's cached public keys.

    `check_revoked=True` adds a network call, so use it only for sensitive actions
    such as account export or deletion. Tokens expire after an hour regardless.
    """
    app = get_firebase_app()
    if not app:
        raise RuntimeError("Firebase Admin is not configured on the server.")
    return auth.verify_id_token(
        token, app=app, check_revoked=check_revoked, clock_skew_seconds=CLOCK_SKEW_SECONDS
    )
