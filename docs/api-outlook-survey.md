# API for the risk forecast and the field survey

Every address starts with `/api/v1`. Dates are `YYYY-MM-DD` in Pakistan time, moments are ISO 8601
in UTC. `Words` means `{"en": "…", "ur": "…"}`. `x | null` means the value can be missing: show it
as missing, never as 0 or "low". Every error is `{"error", "code", "requestId"}`.

These parts appear in most answers and are written `...About` below:

```text
About = { preview: boolean,             // true: show the "preview" mark
          source: {name, url},          // where the weather comes from
          updatedAt: moment | null,     // the oldest value in the answer
          old: boolean }                // true: say that the data is old
```

Level is `low`, `watch`, `warning` or `alert`. Pest is `{id, crop, kind, name: Words, signs: Words}`.

## Open to everyone, kept for 10 minutes

### GET /outlook?district=lahore&crop=wheat

`crop` is `wheat` if left out.

```text
{ district: {id, name: Words, province},
  crop, reason: null | "no_calendar" | "crop_not_covered" | "not_ready",
  sowing: {date, source: {name, url}, status: "unchecked" | "checked"} | null,
  ...About, madeOn: date | null, ruleVersion,
  levels: {watch: 25, warning: 50, alert: 75},     // the lines to draw in the chart
  pests: [{ pest: Pest, days: [Day] }] }

Day = { date, score: 0-100 | null, level: Level | null,
        missing: null | "no_weather" | "not_sown",
        cropAge: days,
        components: null | { weather: 0-1, stage: 0-1, pressure: 0-1, satellite: 0-1 | null,
                             favourableDays, weatherDays, nearbyReports, heldAtWatch?: true } }
```

- `reason` is set when `pests` is empty: no wheat calendar for this district, no rules for this
  crop, or the worker has not made an outlook yet.
- There are 7 days after the morning run at 05:30, and 6 between midnight and that run.
- `favourableDays` of `weatherDays`: how many of the days looked at suit the pest.
- `heldAtWatch`: weather and a weak field alone would reach "warning". No finding in the area
  supports it, so the value stops at 49. The same rule holds for alerts and for the scores of
  fields and districts; `heldAtWatch` is then also in the `evidence` of the alert.

Errors: 404 `unknown_location`, 422 `invalid_request`.

### GET /outlook/map?pest=wheat_yellow_rust&day=2027-01-02

`day` is the first day if left out. Shapes and names come from `/districts/outlines` and
`/districts`; the ids are the same.

```text
{ pest: Pest, day, days: [date], ...About, madeOn | null, ruleVersion,
  districts: [{ id, score | null, level | null,
                reason: null | "no_calendar" | "not_ready" | "no_weather" }] }   // always 163
```

`days` are the stops of the day slider. Give a district with a `reason` its own colour, not that of
"low". Errors: 404 `not_found` (pest), 404 `no_outlook` (day), 422 `invalid_request`.

### GET /outlook/weather?district=lahore

```text
{ district: {id, name: Words, province}, ...About,
  days: [{ date, forecast: boolean, minC | null, maxC | null, humidity | null,
           nightHumidity | null, rainMm | null }] }
```

Seven days back and seven ahead, from stored weather. `days` is empty when nothing is stored.
`nightHumidity` belongs to the night that ends on that day (20:00 to 08:00).

### GET /outlook/nights

```text
{ from, to, ...About,
  places: [{ id, name: Words, province, main: boolean, nights: 0-7,
             nightC | null, nightHumidity | null }] }   // always 163
```

Average night of the coming week at the main town of each district. `main` marks 23 places (capitals
and main farming districts): draw these in the scatter plot and offer all in the table. Values are
null with fewer than 5 known nights. The names are those of districts, such as "Karachi South".

### GET /official-alerts?province=punjab

Without `province`: all. With it: also the alerts for the whole country.

```text
{ province | null, preview: false, updatedAt | null,
  alerts: [{ id, province | null, issuedOn, summary: Words, source: {name, url} }] }
```

An empty list is the normal answer today: say that no official alert is stored, not that there is no
danger. A person enters alerts with `python -m app.db.official_alerts --help`.

### GET /pest/risk-map (old)

New: `withoutCalendar: [district id]`. These districts are not in `features`.

## For the owner, after sign-in

A field or survey of somebody else answers 404 `not_found`.

### GET /fields/{id}/outlook

```text
{ reason: null | "crop_not_covered" | "no_sowing_date" | "not_ready",
  sowingDate | null, crop, ...About, madeOn | null, ruleVersion, levels, pests }
```

`pests` as for a district. `not_ready` also follows a corrected sowing date; new values are there
within about 5 minutes.

### POST /fields/{id}/surveys

Body: `{kind: "space" | "visit", worry?: text up to 500, contactConsent?: boolean}`.
Answer 201: `Survey`.

```text
Survey = { id, fieldId, fieldName, kind, status, reason | null, worry | null, contactConsent,
           createdAt, updatedAt }
```

| Status | `reason` | Meaning |
| --- | --- | --- |
| `received` | null | The worker looks at it within 5 minutes |
| `planned` | `images_not_loaded` | The first satellite images are being fetched |
| `planned` | `waiting_clear_image` | No clear image in the last 14 days |
| `done` | null | The report is ready |
| `not_possible` | `no_clear_image` | No clear image within 30 days of the request |
| `not_possible` | `not_sown` | The sowing date is in the future |

| Error | `code` |
| --- | --- |
| 409 | `no_visit_partner`: nobody visits fields in this district. Today always, for `visit` |
| 409 | `survey_open`: one of this kind is already waiting for this field |
| 422 | `consent_required` (visit without consent), `invalid_request` |
| 429 | `rate_limited`: 10 requests per day |

### GET /surveys

`{ surveys: [Survey] }`, newest first, at most 100.

### GET /surveys/{id}

`Survey` with `report: Report | null`. A report never changes once it is made.

```text
Report = {
  madeAt, version: 1, madeOn,
  field: {name, acres, districtId, crop, sowingDate | null, cropAge | null},
  image: {date, ageDays, sceneCloudPercent, clearPercent, pictures: ["rgb", "ndvi"], credit},
  growth: {badge: "good" | "watch" | "stress" | "unknown", reasons: [code], ndvi,
           change10d | null, trend: "rising" | "steady" | "falling" | "unknown",
           percentVsNormal | null, observations: [{date, ndvi}]},
  weakAreas: WeakAreas,
  pestRisk: {reason, ...About, madeOn | null, pests: [{pest, days: [Day]}]},
  nextSteps: [{code, pest?, date?, level?}] }

WeakAreas =
    {available: true, reason: null, spread, middle: ndvi, areas: [Area]}      // at most 3, largest first
  | {available: false, reason: "no_pixel_map" | "too_few_dots", spread}
spread = {p10 | null, p90 | null}
Area = {direction, sharePercent: 1-100, ndvi, belowMiddle}
direction = "north" | "north_east" | "east" | "south_east" | "south" | "south_west" | "west"
          | "north_west" | "centre" | "several_sides"
```

- `image.pictures` can be empty. `badge` and `reasons` are those of `/fields/{id}/health`.
- `weakAreas` with `available: true`: an empty `areas` means that no part is clearly weaker. Say
  this; it does not mean that the crop is healthy. Otherwise each area has its place in the field,
  its share of the visible field, its mean greenness and how far that is below `middle`, the middle
  value of the field. `several_sides` is a weak rim or a similar shape around the centre. An image
  never shows the cause: say "look here", not what is wrong.
- `available: false`: `no_pixel_map` is an image from before the dots were stored, `too_few_dots`
  a field too small or too hidden. Show the spread then: the weakest tenth of the field is at or
  below `p10` and the best tenth is at or above `p90`.
- Reports made earlier keep `no_pixel_map` for ever.
- `old` in `pestRisk` describes the day the report was made.
- `nextSteps`, the most urgent first: `check_pest` and `look_next_visit` (with pest, date and
  level), `call_extension_officer`, `walk_field` (also for a weak area), `add_sowing_date`,
  `keep_watching`.

### GET /surveys/{id}/pictures/rgb and /ndvi

A PNG of 512 by 512 with date and credit in it. It needs the token, so load it as the field pictures
are loaded. 404 `not_found` if it is not in `image.pictures`.

### DELETE /surveys/{id}

204. Removes the request and the farmer's words. 409 `survey_finished` after `done` or
`not_possible`.

### POST /me/export

New keys: `surveys` (each with its report) and `riskOutlooks`
(`{fieldId, pest, madeOn, date, score, level}`). In `fields[].satellite` each image has
`growthGrid: {metres, values: [[ndvi | null]]} | null`: rows from north to south, one value for each
cell of `metres` by `metres`, null under cloud, at the edge and outside the field.
