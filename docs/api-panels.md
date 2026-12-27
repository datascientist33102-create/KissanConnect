# API for the crop expert and administrator panels

Every address starts with `/api/v1` and needs `Authorization: Bearer <token>`. Times are ISO 8601 in
UTC. `Words` means `{"en": "…", "ur": "…"}`. `x | null` means the value can be missing.

## Refusals

Every error is `{"error", "code", "requestId"}`.

| Who asks | Status | `code` |
| --- | --- | --- |
| Not signed in | 401 | `unauthenticated` |
| Signed in with another role | 404 | `not_found` |
| Paused account, on every private address | 403 | `account_paused` |
| Wrong or unknown content | 422 | `invalid_request` |

A paused account can still use `POST /me/export` and `DELETE /me`. Everything else, `GET /me`
included, answers `account_paused`: show a page with these two choices. The roles in the data are
`farmer`, `reviewer` (the crop expert) and `admin`. An administrator cannot use the expert's
addresses, and an expert cannot use the administrator's.

## Administrator

### GET /admin/overview

```text
{ farmers, fields, alertsThisWeek,
  alertsByProvince: [{province, alerts}],
  alertsByDistrict: [{districtId, name: Words, alerts}],
  waiting: {farmerReports, weeklyRows},
  rules: {total, confirmed, needsChange, waiting},
  alertsPause: {paused, changedAt | null},
  jobs: [Job], attention: [job name] }
```

`province` is the code that `GET /districts` uses. Lists start with the largest number and leave
out places with none. "This week" is the last 7 days. `attention` names the jobs that are late or
failed twice in a row.

### GET /admin/users?q=&page=

`q` searches the name and the district, in both languages. A page has 25 people.

```text
{ users: [User], page, pageSize, total }
User = {id, name | null, phone | null, district: Words | null, role, paused, pausedAt | null,
        createdAt, isYou}
```

`phone` is already shortened: `0300 ••• ••12`. Show no controls where `isYou` is true.

### PATCH /admin/users/{id}

Body: `{role?: "farmer" | "reviewer" | "admin", paused?: boolean}`, at least one. Answer: `User`.
Errors: 403 `own_account`, 404 `not_found`.

### GET /admin/alerts?days=7

`days` is 1 to 365.

```text
{ days, pause: {paused, changedAt | null},
  groups: [{category, subject, name: Words | null, level, alerts, notified, fields, districts,
            lastSentAt, answers: {helpful, notAccurate, foundPest}}] }
```

`name` is null when the category says everything: `crop_health`, `water_stress`, `data_quality`.
`notified` counts the alerts that also reached a phone.

### PUT /admin/alerts/pause

Body: `{paused: boolean}`. Answer: `{paused, changedAt | null}`.

### GET /admin/schemes

```text
{ schemes: [Scheme] }
Scheme = {id, title: Words, source: {name, url}, lastVerifiedAt, closesOn | null, closed, shown}
```

A closed scheme is not on the public page, even when `shown` is true.

### PATCH /admin/schemes/{id}

Body: `{shown: boolean}`. Answer: `Scheme`.

### GET /admin/jobs

```text
{ jobs: [Job] }
Job = {name, state: "working" | "late" | "failing" | "never_run", late, failedTwice, running,
       lastSuccessAt | null, lastFailureAt | null, lastFailure | null, dueAt | null,
       requestedAt | null}
```

`requestedAt` is set while a request waits for the worker. `lastFailure` is only the kind of error,
such as `WeatherUnavailable`. The names are in `backend/app/jobs/schedule.py`.

### POST /admin/jobs/{name}/run

No body. Answers 202 with `Job`. The worker starts the job within about 20 seconds; read
`GET /admin/jobs` again to see the result. Errors: 404 unknown job, 409 `job_requested`, 409
`job_running`.

### GET /admin/log?page=

A page has 50 entries, the newest first.

```text
{ entries: [{id, at, action, role | null, personName | null, detail}], page, pageSize, total }
```

`role` is what the person was at that moment; null means the command line or an entry from before
this change. `personName` is whose account was changed, looked up now, and null once that account
is gone.

| `action` | `detail` |
| --- | --- |
| `role.changed` | `from`, `to` |
| `account.paused`, `account.allowed` | – |
| `account.export`, `account.delete` | – |
| `alerts.paused`, `alerts.resumed` | – |
| `scheme.shown`, `scheme.hidden` | `scheme` |
| `job.requested` | `job` |
| `report.approved`, `report.rejected`, `report.photo_requested` | `crop`, `pest`, `district` |
| `figures.approved`, `figures.rejected` | `crop`, `district` |
| `rule.confirmed`, `rule.needs_change` | `rule`, `ruleVersion` |

Older entries can also have `role.farmer`, `role.reviewer` or `role.admin`. `report.approved` and
`report.rejected` without details mean a whole official report on the first review page.

## Crop expert

### GET /review

```text
{ waiting: {farmerReports, weeklyRows, ruleValues},
  reportsByDistrict: [{districtId, name: Words, reports}] }
```

### GET /farmer-reports?status=all&page=

`status` is `all` or `waiting`. Waiting reports come first, the oldest on top. A page has 25.

```text
{ reports: [Report], pests: [{id, crop, kind, name: Words, signs: Words}], page, pageSize, total }
Report = {id, status: "waiting" | "confirmed" | "not_confirmed" | "photo_requested", crop,
          cropDay | null, symptoms, hasPhoto, createdAt, district: {id, name: Words},
          confirmedPest | null, note | null, reviewedAt | null}
```

The photo is at `GET /pest/reports/{id}/photo`. Phone numbers and emails inside `symptoms` are
replaced by `•••`.

### POST /farmer-reports/{id}/review

Body: `{decision: "confirmed" | "not_confirmed" | "better_photo", pest?, note?}`. Answer: `Report`.
`confirmed` needs a `pest` of the same crop. `note` is for the farmer, at most 200 characters.
Errors: 422 `unsafe_note` when the note names a pesticide or an amount, 404 when it is already
decided. A report with a requested photo can still be confirmed or not confirmed.

The farmer reads the note as `reviewNote` in `GET /pest/reports`, where `status` is `pending`,
`approved`, `rejected` or `needs_photo` (new).

After a new photo the report is `waiting` again, with the old `note` and `reviewedAt` until the next
decision. So a waiting report with `reviewedAt` is one with a replaced photo: show "new photo". The
photo keeps its address.

### PUT /pest/reports/{id}/photo

For the farmer who sent the report, while its status is `needs_photo`. Form data with one part,
`photo` (JPEG, PNG or WebP, at most 10 MB). Answer 200: the report as in `GET /pest/reports`, with
`status: "pending"` and the expert's `reviewNote` still there. The old photo is replaced.

| Error | `code` |
| --- | --- |
| 404 | `not_found`: also for the report of somebody else |
| 409 | `photo_not_requested`: no new photo was asked for, or it has arrived already |
| 413 | `too_large` |
| 422 | `bad_photo` (not a photo), `invalid_request` (no photo) |
| 429 | `rate_limited`: 20 tries per day |

### GET /weekly-figures

```text
{ reports: [{id, sourceUrl, crop, weekStart, weekEnd, problems: [string], rows: [Row]}] }
Row = {id, districtName, districtId | null, values: {spots?, yellow_rust_pct?,
       aphid_above_etl_pct?, …}, status: "pending" | "approved" | "rejected"}
```

The 20 newest reports, those with waiting rows first. `sourceUrl` can be the word `file`: make a
link only when it starts with `https://`. A missing value could not be read; show it as missing.

### POST /weekly-figures/{row id}/review

Body: `{decision: "approved" | "rejected", districtId?}`. Answer: `Row`. Only approved rows count
for the risk. Errors: 422 `district_needed` when the district was not recognised and none is sent,
404 when the row is already decided.

### GET /rules

```text
{ rules: [Rule] }
Rule = {id, version, crop, group: Words, label: Words, value: Words, source: {name, url} | null,
        toSettle: Words | null, status: "waiting" | "confirmed" | "needs_change",
        review: {comment | null, at, byYou} | null}
```

`source: null` means "no source": say so. The pink bollworm values have `crop: "cotton"` and a
`toSettle` text. Rules of one `group` follow each other.

### POST /rules/{id}/review

Body: `{decision: "confirmed" | "needs_change", version, comment?}`. Answer: `Rule`. Send the
`version` that is on the screen; 409 `rule_changed` means it is no longer the present one.
`needs_change` needs a comment, at most 500 characters. The newest decision counts. No number is
changed here.

## Old addresses

`GET /admin/review`, `POST /admin/official-reports/{id}/review` and
`POST /admin/farmer-reports/{id}/review` serve the first review page, for experts only. Remove them
together with that page.
