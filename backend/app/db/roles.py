"""Give an account a role: python -m app.db.roles user@example.com admin

The roles are farmer, reviewer (the crop expert) and admin. This is the only way to make the first
administrator; after that, administrators change roles in their panel.
"""

import sys

from sqlalchemy import select

from app.db.models import User
from app.db.session import new_session
from app.errors import ApiError
from app.services.admin import refuse_losing_last_admin
from app.services.audit import record


def set_role(email: str, role: str) -> bool:
    with new_session() as session:
        user = session.scalar(select(User).where(User.email == email))
        if user is None:
            return False
        if user.role == "admin" and role != "admin":
            refuse_losing_last_admin(session, user.id)
        record(
            session, None, "role.changed", **{"user": str(user.id), "from": user.role, "to": role}
        )
        user.role = role
        session.commit()
        return True


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[2] not in ("farmer", "reviewer", "admin"):
        raise SystemExit(__doc__)
    try:
        found = set_role(sys.argv[1], sys.argv[2])
    except ApiError as refusal:
        raise SystemExit(refusal.message) from None
    if not found:
        raise SystemExit("No account has this email. They must sign in once first.")
    print("Done.")
