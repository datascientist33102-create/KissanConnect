"""Load curated reference data from app/data into the database. Safe to run again."""

import json
from datetime import date
from pathlib import Path

from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.models import Scheme

DATA = Path(__file__).resolve().parents[1] / "data"
# The day somebody last compared every entry with its official page.
# Change it only after doing that again.
SCHEMES_VERIFIED_ON = date(2026, 12, 27)
SCHEMES_SOURCE = "Agriculture Department, Government of the Punjab"


def load_schemes(db: Session) -> int:
    rows = [
        {
            "closes_on": None,
            **entry,
            "source_name": SCHEMES_SOURCE,
            "last_verified_at": SCHEMES_VERIFIED_ON,
        }
        for entry in json.loads((DATA / "schemes.json").read_text(encoding="utf-8"))
    ]
    statement = insert(Scheme).values(rows)
    db.execute(
        statement.on_conflict_do_update(
            index_elements=["id"],
            set_={name: statement.excluded[name] for name in rows[0] if name != "id"},
        )
    )
    db.execute(delete(Scheme).where(Scheme.id.not_in([row["id"] for row in rows])))
    return len(rows)
