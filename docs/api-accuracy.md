# API for checks, accuracy and crop growth by district

Every address starts with `/api/v1`. Dates are `YYYY-MM-DD` in Pakistan time, moments are ISO 8601
in UTC. `Words` means `{"en": "…", "ur": "…"}`. Errors are `{"error", "code", "requestId"}`.

## Found or not found (the owner of the field)

A check says what a farmer saw in the own field today. It is **not** a confirmed finding: it never
raises the risk of anybody. Only reports confirmed by an expert and approved official rows do that.

### POST /fields/{id}/checks

```text
{ pest, found: boolean, alertId?: uuid, note?: up to 300 letters }
```

Answer 201: `Check = {id, pest, date, found, alertId | null, note | null, answeredAt}`.

- `pest` is a pest of the crop in the field now: those of `/pest/catalog`, and `pink_bollworm`.
- One answer per field, pest and day. A second one that day replaces the first, note included.
- With `alertId`, the alert shows the same answer (`found_pest` or `not_accurate`).

| Error | `code` |
| --- | --- |
| 401 | `unauthenticated` |
| 404 | `not_found`: not the own field, or no own alert about this pest in this field |
| 422 | `invalid_request` |
| 429 | `rate_limited`: 60 answers per day |

### GET /fields/{id}/checks, DELETE /fields/{id}/checks/{checkId}

`{checks: [Check]}`, newest first, up to 400. Deleting (204) also clears the same answer of its alert.

### Changed answers

- `POST /alerts/{id}/feedback`: "found_pest" and "not_accurate" on a pest alert of the last 14 days
  are saved as today's check. "helpful" removes a check made the same day for this alert, unless
  it has a note.
- `POST /me/export`: `fieldChecks`, each `{fieldId, ...Check}`.

## GET /accuracy?pest=&season=

Open to everyone, kept for 10 minutes. Without `season` (such as `2026-27`, July to June) the
newest one with a comparison is given. 404 `not_found` for a pest without a daily outlook.

```text
{ pest: Pest, season, seasons: [newest first], preview, ruleVersions: [text],
  comparedAt: moment | null,               // null: nothing has been compared yet
  minCases: 30, minFarmers: 5,
  warnings: {cases, percent | null},       // confirmed, of the answered warnings
  missed:   {cases, percent | null},       // outbreaks without an earlier warning, of all outbreaks
  leadTime: {cases, days | null},          // average days from a warning to the finding
  brier:    {cases, score | null, reference | null},   // reference: always the average rate
  weeks: [{ district: {id, name: Words}, from, to, score: 0-100, level,
            officialPercent | null, farmers | null, farmersPercent | null }],
  hiddenWeeks }
```

Under `minCases` only `cases` is given and the rest is null: say "too few cases".

### How the comparison is made

The job `compare_forecasts` runs on Thursdays at 11:00 and makes every finished week of the last
year anew, because reports are approved, and accounts deleted, later.

- **Weeks** are those of the official reports: day 1-7, 8-14, 15-21, 22-28 and the rest.
- **Forecast:** the highest day of the district outlook made on the first day of the week, or up to
  two days before it. An outlook made later is never used, and neither is an answer that was given
  before the outlook was made.
- **No answer** is never "not found". It only lowers the number of cases.
- **One farmer** counts once in a week, however many fields, checks and reports there are.
- **Right warnings:** pest and disease forecasts at Warning or higher. An answer counts for the alert
  it was given to, or else for the newest one of that field and pest, within 14 days. A report
  confirmed by an expert counts as "found". "Watch" is not a warning, and an alert about findings
  nearby is not a forecast.
- **Outbreak:** an approved official figure above 0%, a report confirmed by an expert, or at least
  one "found" among 5 or more farmers. It was missed if neither the forecast nor an alert in the
  district was at Warning before it.
- **Brier score:** only weeks in which "not found" was possible: an official figure or 5 farmers.

### Privacy

Farmers' answers of a district and week with fewer than 5 different farmers are not shown. If there
is an official figure, that figure alone is shown. `hiddenWeeks` counts the others without
saying where they are. Fields, names, notes and single answers are never in the answer.

### Limits

- Farmers answer because they want to, so their answers are not a fair sample of all fields.
- Pink bollworm has no daily outlook yet. Its checks are kept but not compared.

## GET /growth?district=&crop=

Open to everyone, kept for 10 minutes. `crop` is `wheat` if left out.

```text
{ district: {id, name: Words, province}, crop,
  reason: null | "not_enough_fields", minFields: 10,
  weeks: [{from, to, greenness: number | null}],     // 26 finished weeks from Monday, or []
  source: {name, url} }
```

`greenness` is the mean NDVI of all fields of this crop, each field counted once. A week needs at
least 10 fields and at least 10 different owners. Otherwise its value is null, and the answer never
says how many there were. 404 `unknown_location`, 422 `invalid_request`.
