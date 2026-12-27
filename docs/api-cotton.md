# API for the pink bollworm page

Every address starts with `/api/v1`. Dates are `YYYY-MM-DD` in Pakistan time, moments are ISO 8601.
`Words` means `{"en": "…", "ur": "…"}`. `x | null` means the value can be missing: show it as
missing, never as 0. Every error is `{"error", "code", "requestId"}`.

Three rules for the page:

- Heat gives a date, never a level. Do not colour a field, a district or a generation green or red
  because of heat.
- `preview: true` means that a cotton expert has not confirmed every value. Show the mark, and offer
  the list `values`.
- Until then nobody gets a cotton alert. The page may still say that a count reaches the guide's
  limit.

## Parts that both heat answers have

```text
Heat = {
  preview: boolean, status: "unconfirmed" | "confirmed", ruleVersion,
  source: {name, url}, updatedAt: moment | null, old: boolean,     // age of the forecast
  countedFrom: "sowing" | "january",
  values: [Value],
  now: null | { date, total, generation: 0-7, next: {number, date} | null, seasonOver },
  generations: [Generation],
  days: [{date, heat, total, part: Part}],
  weather: null | { pastDays, forecastDays, averageDays, averageYears: [year],
                    filledDays: [date], stoppedOn: date | null } }

Part = "past" | "forecast" | "average"
Value = {id, label: Words, guide: Words, used: Words, why: Words, toSettle: Words, confirmed}
Generation = {number: 1-7, heatLimit, state: "reached" | "expected" | "not_reached" | "unknown",
              date | null, part: Part | null, cropAge: days | null}
```

- `heat` and `total` are degree days. The days run from the start of counting to 30 November.
- `part`: measured weather, the 7-day forecast, or the average heat of the same day in the last
  three years. Draw them differently. A date with `part: "average"` is a rough guide only.
- `now` is the state at the end of yesterday. `generation: 0` is before the first one. It is null
  before the counting starts. After the season (`seasonOver`) it is the last day of the curve.
- `weather.filledDays`: past days without a measured value; the average stands in. If there are any,
  say that some weather is missing.
- `weather.stoppedOn`: nothing at all is known from this day on, so the curve ends the day before.
  Later generations are then `unknown`. `not_reached` means that the season is too short.
- `values` has eight entries: `base_temperature`, `upper_limit`, `first_generation`,
  `later_generation`, `start_of_counting`, `warning_limits`, `count_basis`, `crop_age`. `guide` is
  what the guide says, `used` what this answer was counted with, `why` the reason, and `toSettle`
  the question for the expert.

If there is no curve, `now` and `weather` are null and `generations` and `days` are empty.

## GET /cotton/heat?district=multan&sowing=2027-05-01&start=sowing

Open to everyone, kept for 10 minutes. Without `sowing`: the usual date of the crop calendar.
Without `start`: the rule in the values file, today `sowing`. `january` counts from 1 January of the
sowing year, to compare.

```text
{ district: {id, name: Words, province},
  sowingBounds: {from, to},              // 1 January of last year to one year ahead
  limits: Limits,                        // the same as in trap-counts, so a visitor can compare too
  reason: null | "no_calendar" | "not_ready",
  sowingDate | null,
  usualSowing: null | {date, source: {name, url}, status: "unchecked" | "checked"},
  ...Heat }
```

`no_calendar`: no source gives a cotton sowing time for this district. `not_ready`: the past weather
is not loaded yet; on a new server the districts take some hours, at most about a day.

Errors: 404 `unknown_location`, 422 `invalid_request`.

## For the owner, after sign-in

A field or count of somebody else answers 404 `not_found`.

### GET /fields/{id}/generations?start=sowing

```text
{ reason: null | "crop_not_covered" | "no_sowing_date" | "season_over" | "not_ready",
  sowingDate | null, ...Heat, risk: Risk }

Risk = { level: "alert" | null, basedOn: [Count] }        // "alert" is shown as "High risk"
```

- `not_ready`: a new field has its curve after about 15 minutes. While many new places wait, it can
  take longer; fields go before districts.
- `season_over`: sown before last year. The farmer should start a new season.
- `risk.level` comes only from counts in this field: the newest moth count and the newest check of
  flowers or bolls since the present generation began, or of the last 7 days while the generation is
  not known. `null` does not mean "low". Say "no count yet" or "below the guide's limit".
- `risk` is there even when `reason` is set.

### GET /fields/{id}/trap-counts

```text
{ reason: null | "crop_not_covered", limits: Limits, risk: Risk, counts: [Count] }

Limits = {mothsPerTrap: 8, damagePercent: 10, confirmed: boolean, ruleVersion}
Count = { id, date, traps | null, moths | null, nights | null,
          part: "flowers" | "bolls" | null, checked | null, damaged | null,
          mothsPerTrap | null, damagePercent | null,
          limitsReached: ["moths" | "damage"], createdAt }
```

Counts of the present season, newest first. The guide does not say for how many nights a trap hangs:
nights are saved and shown, but change nothing yet.

### POST /fields/{id}/trap-counts

```text
{ date, traps: 1-100, moths: 0-9999, nights: 1-31,
  part: "flowers" | "bolls", checked: 1-9999, damaged: 0-9999 }
```

`date` and at least one whole row are needed: the traps, the plants, or both. Answer 201:
`{count: Count, limits: Limits, risk: Risk}`.

| Error | `code` |
| --- | --- |
| 409 | `not_cotton`, `too_many_counts` (400 in a season) |
| 422 | `count_date` (before the sowing date, in the future or over a year ago), `invalid_request` |
| 429 | `rate_limited`: 40 counts per day |

### DELETE /fields/{id}/trap-counts/{countId}

204. Also works for a count of an earlier season. An alert that was already sent stays.

## Alerts

They are in `GET /alerts` with `category: "pest_forecast"` and `subject: "pink_bollworm"`. `evidence`
is one of:

```text
{kind: "heat", generation, date, heatLimit, cropAge}                              // level "watch"
{kind: "count", countId, date, limitsReached, mothsPerTrap, nights, part, damagePercent,
 mothLimit, damageLimit}                                                          // level "alert"
```

- None is made until an expert has confirmed every cotton value of the present version. One
  "needs change" or one changed value stops them again, and so does the administrator's pause.
- One for each generation of a field, and a second one only if a count raises the level.
- A heat alert needs fresh weather without gaps, and a date that is past or within the 7-day
  forecast. It is a "watch", so it is not sent to phones.

## Changed answers

- `seasons[]` of a field has `variety: text | null` and `irrigation: "canal" | "tubewell" |
  "canal_and_tubewell" | "rainfed" | "drip" | "other" | null`. Both are optional in `POST /fields`,
  `PATCH /fields/{id}` and `POST /fields/{id}/seasons`. A variety has up to 60 letters, digits,
  spaces and `. ( ) / - _`. Changing the crop empties it.
- `GET /rules`: two more cotton values. `toSettle` ends with the value in use, because confirming
  accepts it.
- `POST /me/export`: `trapCounts`, each `{fieldId, seasonId, ...Count}`.

## For browser tests

The test server has `POST /api/e2e/cotton-run?district=multan` (weather for this district and all
cotton fields, then the morning run) and `POST /api/e2e/cotton-values/{uid}/confirm` (this user
confirms every cotton value; the user must have signed in once).
