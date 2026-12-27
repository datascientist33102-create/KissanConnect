"""Give or take the right to review reports: python -m app.db.roles user@example.com reviewer"""

import sys

from sqlalchemy import select

from app.db.models import AuditLog, User
from app.db.session import new_session


def set_role(email: str, role: str) -> bool:
    with new_session() as session:
        user = session.scalar(select(User).where(User.email == email))
        if user is None:
            return False
        user.role = role
        session.add(AuditLog(actor_id=None, action=f"role.{role}", detail={"user": str(user.id)}))
        session.commit()
        return True


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[2] not in ("farmer", "reviewer", "admin"):
        raise SystemExit(__doc__)
    if not set_role(sys.argv[1], sys.argv[2]):
        raise SystemExit("No account has this email. They must sign in once first.")
    print("Done.")
