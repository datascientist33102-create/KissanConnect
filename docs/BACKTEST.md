# Backtest of rules wheat-0.1 (preview)

Official reports used, by last day of the week: 2026-01-21, 2026-02-21.

A case is one district in one week. It counts as found when the report gives more than 0% for the measure named below.

| Pest | Measure | Cases | Found | Level | Flagged | Correct | Precision | Recall |
|---|---|---|---|---|---|---|---|---|
| Yellow rust | yellow_rust_pct | 72 | 13 | watch or higher | 3 | 2 | 0.67 | 0.15 |
| Yellow rust | yellow_rust_pct | 72 | 13 | warning or higher | 0 | 0 | – | 0.0 |
| Wheat aphid | aphid_above_etl_pct | 72 | 1 | watch or higher | 33 | 1 | 0.03 | 1.0 |
| Wheat aphid | aphid_above_etl_pct | 72 | 1 | warning or higher | 0 | 0 | – | 0.0 |

- Yellow rust: Brier score 0.154. Always answering with the average rate would score 0.148; lower is better.
- Wheat aphid: Brier score 0.077. Always answering with the average rate would score 0.014; lower is better.

## About this run

Run on 2026-12-28 with measured weather from the Open-Meteo archive.

- The sowing date comes from the crop calendar of each district. Before, it was 15 November
  everywhere.
- Only the two weekly reports stored in `backend/tests/fixtures` were used. An earlier run also had
  the week ending 2026-01-14: 108 cases, with the same 3 rust and 33 aphid cases at "watch" or
  higher. That file is not stored and was not found again on the official website, so the scores of
  the two runs cannot be compared directly.
- No case used a satellite signal, because the reports are for districts. So this run says nothing
  about how a weak field changes a score.

To repeat it, in `backend`, with a database that has all migrations:

```powershell
..\.venv\Scripts\python.exe -m app.pest.backtest tests\fixtures\wheat-2026-01-week3.pdf tests\fixtures\wheat-2026-02-week3.pdf
```

## What this means

Two weeks of one season are far too few to judge or tune the rules, and on these weeks they
do no better than always answering with the average rate. Therefore:

- The rules stay marked **preview**, in the rule file, in every score and on every page.
- Favourable weather alone can only reach "watch". A warning also needs approved official
  reports or verified farmer reports from the area.
- The weights were not changed to fit these two weeks. That would only look better.

Before real warnings are sent widely, add the 2025-26 and later reports, agree a target with
extension officers (the design suggests a precision of at least 0.6 for warnings), and let an
entomologist check the thresholds in `backend/app/data/pest-rules.json`.
