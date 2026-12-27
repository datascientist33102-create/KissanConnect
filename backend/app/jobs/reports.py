"""Fetch official pest reports into the review list.

To add one file by hand: python -m app.jobs.reports path-or-address
"""

import hashlib
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import District, OfficialReport, OfficialReportRow
from app.db.session import new_session
from app.pest.official_reports import UnreadableReport, parse_report
from app.settings import settings

ALLOWED_HOST = "agripunjab.punjab.gov.pk"
MAX_BYTES = 10 * 1024 * 1024


def download(url: str) -> bytes:
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.hostname != ALLOWED_HOST:
        raise ValueError(f"Only https://{ALLOWED_HOST} is accepted")
    content = bytearray()
    headers = {"User-Agent": "farm-pest-report-reader"}
    # Redirects are not followed, because they could lead to another host.
    with httpx.stream("GET", url, headers=headers, timeout=60) as response:
        response.raise_for_status()
        for chunk in response.iter_bytes():
            content += chunk
            if len(content) > MAX_BYTES:
                raise ValueError("The file is too large to be a weekly report")
    return bytes(content)


def store_report(session: Session, content: bytes, source_url: str) -> OfficialReport | None:
    """Parse and save for review. None if this exact file is already stored."""
    digest = hashlib.sha256(content).hexdigest()
    if session.scalar(select(OfficialReport.id).where(OfficialReport.sha256 == digest)):
        return None
    names = {row.name_en: row.id for row in session.scalars(select(District))}
    parsed = parse_report(content, names)
    report = OfficialReport(
        source_url=source_url[:500],
        sha256=digest,
        crop=parsed.crop[:20],
        week_start=parsed.week_start,
        week_end=parsed.week_end,
        problems=parsed.problems,
        rows=[
            OfficialReportRow(
                district_name=row.name, district_id=row.district_id, values=row.values
            )
            for row in parsed.rows
        ],
    )
    session.add(report)
    session.flush()
    return report


def ingest_official_reports(session: Session) -> dict[str, Any]:
    counts = {"new": 0, "known": 0, "failed": 0}
    for url in settings.pest_report_urls:
        try:
            stored = store_report(session, download(url), url)
            session.commit()
            counts["new" if stored else "known"] += 1
        except (httpx.HTTPError, UnreadableReport, ValueError):
            session.rollback()
            counts["failed"] += 1
    if counts["failed"] and counts["failed"] == len(settings.pest_report_urls):
        raise RuntimeError("No report could be read")
    return counts


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    source = sys.argv[1]
    data = download(source) if source.startswith("https://") else Path(source).read_bytes()
    with new_session() as db:
        saved = store_report(db, data, source if source.startswith("https://") else "file")
        db.commit()
        if saved is None:
            print("This file is already stored.")
        else:
            print(f"Waiting for review: {saved.crop}, week ending {saved.week_end}.")
            print("\n".join(saved.problems) or "No problems found.")
