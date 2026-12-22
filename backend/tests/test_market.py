from pathlib import Path

from app.services.market import parse_amis_tables


def test_market_parser_keeps_numeric_prices_and_source_metadata():
    fixture = Path(__file__).resolve().parent / "fixtures" / "amis-table.html"
    rates = parse_amis_tables(fixture.read_text(encoding="utf-8"))
    assert len(rates) == 2
    assert rates[0]["priceNumeric"] == 1234
    assert rates[0]["unit"] == "Rs / maund"
    assert rates[0]["reportedDate"] == "2026-12-20"
