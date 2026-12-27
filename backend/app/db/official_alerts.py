"""Enter an alert that a public office has published. Read the official page first.

    python -m app.db.official_alerts --issued 2027-01-15 --province punjab --source "Office"
        --url https://... --en "Summary" --ur "..."

Leave out --province if the alert is for the whole country. Never add a pesticide name or a dose.
To take one back: python -m app.db.official_alerts --remove 12
"""

import argparse
from collections.abc import Sequence
from datetime import date

from sqlalchemy import delete
from sqlalchemy.exc import DBAPIError

from app.ai.guardrails import find_violations
from app.db.models import OfficialAlert
from app.db.session import new_session


def main(arguments: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--remove", type=int)
    parser.add_argument("--issued", type=date.fromisoformat)
    parser.add_argument("--province")
    for name in ("source", "url", "en", "ur"):
        parser.add_argument(f"--{name}")
    given = parser.parse_args(arguments)
    with new_session() as session:
        if given.remove is not None:
            session.execute(delete(OfficialAlert).where(OfficialAlert.id == given.remove))
            session.commit()
            print("Removed.")
            return
        if not all((given.issued, given.source, given.url, given.en, given.ur)):
            parser.error("--issued, --source, --url, --en and --ur are needed")
        if find_violations(f"{given.en} {given.ur}"):
            parser.error("the summary names a pesticide or a dose")
        alert = OfficialAlert(
            issued_on=given.issued,
            province=given.province,
            summary_en=given.en,
            summary_ur=given.ur,
            source_name=given.source,
            source_url=given.url,
        )
        session.add(alert)
        try:
            session.commit()
        except DBAPIError:
            parser.error("refused: check the province, the https:// address and the lengths")
        print(f"Saved as number {alert.id}.")


if __name__ == "__main__":
    main()
