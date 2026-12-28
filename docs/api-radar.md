# API for radar

Every address starts with `/api/v1`. Dates are `YYYY-MM-DD`. Errors are `{"error", "code", "requestId"}`.

Radar sees through clouds. It gives one thing: the direction in which the echo of a **whole field**
changed. It is no greenness, no health and no sign of a pest, and rain, irrigation and ploughing
change it too. It never feeds a risk score, an alert, an NDVI value or the weak areas; a test
checks this.

## GET /fields/{id}/radar (the owner of the field)

```text
{
  state: "rising" | "falling" | "steady" | "unclear" | "not_enough_passes",
  reason, comparedFrom, comparedTo, checkedUntil, lastRadarDate, lastClearDate: date | null,
  noClearImage: boolean,          no clear optical image from the last 10 days
  orbits: [{
    direction: "ascending" | "descending",      evening or morning in Pakistan
    relativeOrbit, state, reason, changeDb: number | null,
    passes: [{date, vv, vh}]                    dB, oldest first
  }],
  source: {name, url}, credit
}
```

| `state` | `reason` | Meaning |
| --- | --- | --- |
| `rising`, `falling`, `steady` | `compared` | All orbits with enough passes agree |
| `unclear` | `orbits_disagree` | They do not agree |
| `not_enough_passes` | `too_few_passes` | No orbit has two new passes and an earlier one within 36 days |
| | `no_recent_pass` | The newest pass is over 18 days old |
| | `no_passes` | Nothing was found, or the field is sown over 30 days from now |
| | `not_checked_yet` | The first run for this field is still to come |
| | `field_too_small` | Under half a hectare (50 dots) |

`steady` does **not** mean that nothing grew. See "What was measured".

| Error | `code` |
| --- | --- |
| 401 | `unauthenticated` |
| 404 | `not_found`: not the own field |

## How the change is worked out

1. The echo of the dots inside the field is averaged as power, then turned into dB. A pass counts
   only with at least 50 dots and 80% of the field.
2. For each relative orbit alone: the median VH of the newest two passes, less the median of the
   passes before them, back to 36 days before the newest. The two middles are about four weeks apart.
3. From 1.5 dB on it is rising or falling. Orbits are never compared with each other: the same bare
   ground differs by about 1.5 dB between them.

All limits are named constants in `app/satellite/radar.py` and are **assumptions of this project**.

## What was measured

Near Sahiwal, 17 October to 20 December 2026, 361 squares of about 150 m, read with this code. The
groups come from clear Sentinel-2 images of 31 October and 15 December.

| Group | Squares | State on 21 December |
| --- | --- | --- |
| Stayed bare | 174 | 173 steady, 1 unclear |
| Turned green | 7 | 5 steady, 1 rising, 1 unclear |
| Cleared | 1 | Unclear; falling on 27 November |
| Stayed green | 2 | 2 steady |

So the limit gives few false changes but misses most of the growth of young wheat. Seven squares are
too few to set a better limit.

## Changed answers

- `POST /me/export`: `fields[].radar`, each `{date, direction, relativeOrbit, vv, vh, dots, scene}`.
- A new outline deletes the passes of the field, and so does deleting the field.
