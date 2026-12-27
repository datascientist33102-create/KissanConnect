"""Read the Punjab Pest Warning wing's weekly wheat reports, which are published as PDFs.

The layout changes between weeks, so columns are found by their headings and never by position.
Anything doubtful becomes a "problem", and a person approves every report before it is used.
"""

import calendar
import io
import re
from dataclasses import dataclass, field
from datetime import date, timedelta

import pdfplumber

MAX_PAGES = 12
WEEK = re.compile(
    r"REPORT OF (?P<crop>[A-Z]+) CROP FOR THE (?P<week>[1-5])(?:ST|ND|RD|TH) WEEK OF "
    r"(?P<month>[A-Z]+),? (?P<year>20\d\d)"
)
# Our names for the columns, and the words that must appear in their headings.
COLUMNS = {
    "spots": ("spots visited",),
    "area_acres": ("area surveyed",),
    "aphid_above_etl_pct": ("above etl", "aphid"),
    "aphid_below_etl_pct": ("below etl", "aphid"),
    "armyworm_above_etl_pct": ("above etl", " aw"),
    "brown_rust_pct": ("disease incidence", "brown rust"),
    "yellow_rust_pct": ("disease incidence", "yellow rust"),
    "powdery_mildew_pct": ("disease incidence", "powdery mildew"),
    "smut_pct": ("disease incidence", "smut"),
}
REQUIRED = ("spots", "aphid_above_etl_pct", "yellow_rust_pct")
# Spellings used in the reports, to the identifiers in our districts table.
DISTRICTS = {
    "bhakhar": "bhakkar",
    "dgkhan": "dera-ghazi-khan",
    "mbdin": "mandi-bahauddin",
    "mgarh": "muzaffargarh",
    "nankana": "nankana-sahib",
    "rykhan": "rahim-yar-khan",
    "spura": "sheikhupura",
    "ttsing": "toba-tek-singh",
    "ttsingh": "toba-tek-singh",
}


class UnreadableReport(Exception):
    pass


@dataclass
class DistrictRow:
    name: str
    district_id: str | None
    values: dict[str, float]


@dataclass
class ParsedReport:
    crop: str
    week_start: date
    week_end: date
    rows: list[DistrictRow]
    problems: list[str] = field(default_factory=list)


def _clean(cell: str | None) -> str:
    return " ".join((cell or "").split())


def _number(cell: str | None) -> float | None:
    try:
        return float(_clean(cell).replace(",", ""))
    except ValueError:
        return None


def _headings(rows: list[list[str | None]]) -> list[str]:
    """Join the stacked heading rows. A merged cell also names the empty cells after it."""
    names = [""] * len(rows[0])
    for row in rows:
        current = previous_above = ""
        for i, cell in enumerate(row):
            above = names[i]
            if _clean(cell):
                current = _clean(cell)
            elif i and above != previous_above:  # a merged heading ends where its parent ends
                current = ""
            previous_above = above
            names[i] = f"{above} | {current}" if current else above
    return [f" {name.lower()}" for name in names]


def _columns(headings: list[str]) -> dict[str, int]:
    found = {}
    for name, words in COLUMNS.items():
        for i, heading in enumerate(headings):
            if all(word in heading for word in words):
                found[name] = i
                break
    return found


def district_id(name: str, known: dict[str, str]) -> str | None:
    key = re.sub(r"[^a-z]", "", name.lower())
    return known.get(key) or DISTRICTS.get(key)


def _week(text: str) -> tuple[str, date, date]:
    match = WEEK.search(" ".join(text.upper().split()))
    if match is None:
        raise UnreadableReport("The title with the crop and week was not found.")
    months = {name.upper(): i for i, name in enumerate(calendar.month_name) if name}
    month = months.get(match["month"])
    if month is None:
        raise UnreadableReport(f"Unknown month: {match['month'][:20]}")
    year, week = int(match["year"]), int(match["week"])
    last = calendar.monthrange(year, month)[1]
    start = date(year, month, min(1 + 7 * (week - 1), last))
    end = min(start + timedelta(days=6), date(year, month, last))
    return match["crop"].lower(), start, date(year, month, last) if week == 5 else end


def parse_report(content: bytes, district_names: dict[str, str]) -> ParsedReport:
    """`district_names` maps English names from our table to their identifiers."""
    known = {re.sub(r"[^a-z]", "", name.lower()): key for name, key in district_names.items()}
    try:
        with pdfplumber.open(io.BytesIO(content)) as document:
            if len(document.pages) > MAX_PAGES:
                raise UnreadableReport("The file has too many pages to be a weekly report.")
            pages = [(page.extract_text() or "", page.extract_tables()) for page in document.pages]
    except UnreadableReport:
        raise
    except Exception as exc:  # pdf libraries fail in many ways on damaged files
        raise UnreadableReport(f"Not a readable PDF ({type(exc).__name__}).") from exc
    crop, start, end = _week(pages[0][0] if pages else "")
    report = ParsedReport(crop, start, end, [])
    for number, (text, tables) in enumerate(pages, start=1):
        for table in tables:
            _read_table(table, text.splitlines(), number, known, report)
    if not report.rows:
        raise UnreadableReport("No district table was found.")
    _check(report, " ".join(text for text, _ in pages))
    return report


def _read_table(
    table: list[list[str | None]],
    lines: list[str],
    page: int,
    known: dict[str, str],
    report: ParsedReport,
) -> None:
    head = next((i for i, row in enumerate(table) if _clean(row[0]).lower() == "district"), None)
    if head is None:
        return
    body = next(
        (i for i, row in enumerate(table) if i > head and _number(row[1]) is not None), len(table)
    )
    # Zone titles between the headings and the first district have one filled cell.
    heading_rows = [row for row in table[head:body] if sum(bool(_clean(c)) for c in row) > 1]
    columns = _columns(_headings(heading_rows))
    missing = [name for name in REQUIRED if name not in columns]
    if missing:
        report.problems.append(f"Page {page}: columns not found: {', '.join(missing)}")
        return
    for row in table[body:]:
        name = _clean(row[0])
        if _number(row[1]) is None or "TOTAL" in name.upper():
            continue
        if not name:
            name = _name_beside(row, lines)
        if "TOTAL" in name.upper():
            continue
        values = {}
        for column, i in columns.items():
            value = _number(row[i])
            if value is None or value < 0 or (column.endswith("_pct") and value > 100):
                report.problems.append(f"{name or 'Unnamed row'}: {column} is not usable")
            else:
                values[column] = value
        found = district_id(name, known)
        if found is None:
            report.problems.append(f"Page {page}: district not recognised: {name or '(blank)'}")
        report.rows.append(DistrictRow(name[:60], found, values))


def _name_beside(row: list[str | None], lines: list[str]) -> str:
    """Some names are printed on top of the table instead of in it. Match the line's numbers."""
    numbers = " ".join(_clean(cell) for cell in row[1:])
    for line in lines:
        if " ".join(line.split()).endswith(numbers):
            return " ".join(line.split())[: -len(numbers)].strip()
    return ""


def _check(report: ParsedReport, text: str) -> None:
    """Compare what was read with the totals the report itself states."""
    seen = [row.district_id for row in report.rows if row.district_id]
    for name in sorted({name for name in seen if seen.count(name) > 1}):
        report.problems.append(f"{name} appears more than once")
    stated = re.search(r"Total ([\d,]+) spots", text)
    counted = sum(row.values.get("spots", 0) for row in report.rows)
    if stated is None:
        report.problems.append("The stated number of spots was not found")
    elif float(stated[1].replace(",", "")) != counted:
        report.problems.append(f"The report states {stated[1]} spots but {counted:.0f} were read")
