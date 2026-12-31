# Runbook

Run commands in PowerShell from the project folder, unless a step says otherwise.
[README](../README.md#start-locally) explains the first installation.

## Start and stop

`.\scripts\dev.ps1` starts the database, the API (port 8000), the worker and the website (port
5173). Ctrl+C stops all but the database. It refuses to start if a port is taken.

| Part | On its own |
| --- | --- |
| Database | `.\scripts\db.ps1 start`, `stop` or `status` |
| API | in `backend`: `..\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000 --reload` |
| Worker | in `backend`: `..\.venv\Scripts\python.exe -m app.jobs.worker` |
| Website | in `frontend`: `npm run dev` |

The database files are in `%LOCALAPPDATA%\KissanConnect\pgdata`, outside the project and OneDrive.
PostgreSQL listens on 127.0.0.1 only.

After an update, `dev.ps1` applies new migrations. To do it by hand, in `backend`:

```powershell
..\.venv\Scripts\python.exe -m app.db.bootstrap
```

## Is it healthy?

- `/api/health` answers when the API runs.
- `/api/ready` answers 503 when the database is down. It also lists which optional parts are set up.
- Every error answer has a `requestId`. Search the API's output for it to find the cause; details
  are never sent to the browser.

## Background jobs

Without the worker there are no new images, risks, alerts or notifications. Times are Pakistan time.

| Job | When | What it does |
| --- | --- | --- |
| `purge_guest_chats` | every hour | Deletes guest chats older than 24 hours |
| `purge_orphan_pictures` | 03:00 | Deletes satellite pictures of deleted fields |
| `run_risk` | 05:00 | Risk and alerts for every field, and the district map |
| `run_outlook` | 05:30 | The seven-day outlook for every district and field |
| `run_cotton_heat` | 06:00 | Fresh weather for the cotton fields and pink bollworm alerts, once an expert has confirmed every value |
| `load_weather_history` | every 15 minutes | Measured temperatures since 1 January three years ago for cotton fields and cotton districts: at most 10 new squares in a run and 60 in a day, then one request a day for the newest days |
| `make_surveys` | every 5 minutes | Turns survey requests into reports |
| `run_new_risk` | every 5 minutes | First risk score and outlook of new or changed fields |
| `ingest_official_reports` | Mon–Wed 10:00 | Reads the PDFs in `PEST_REPORT_URLS` into the review list |
| `ingest_satellite` | 15:00 and 21:00 | New satellite images of every field |
| `watch_districts` | 12:00, 16:00 and 20:00 | New satellite images of the farmland squares of 122 districts, for the public pages. Stops after 15 minutes and goes on the next time |
| `load_past_years` | Every hour | The same weeks of three earlier years for those squares, a part at a time |
| `ingest_new_fields` | every 5 minutes | Images of fields that were just added |
| `ingest_radar` | 22:00 | New radar passes of every field from half a hectare up |
| `ingest_new_radar` | every 5 minutes | Radar passes of fields that were just added |
| `ingest_mandi` | 00:00, 06:00, 12:00, 18:00 | Mandi rates: one AMIS page per crop, about a minute |
| `refresh_weather` | every 3 hours | Weather of the 163 districts |
| `deliver_alerts` | every 15 minutes | Words new alerts, then sends notifications |

Run one job now, in `backend`:

```powershell
..\.venv\Scripts\python.exe -m app.jobs.worker run_risk
```

An administrator can also ask for a job in the panel. The worker starts it within about 20 seconds;
while the worker is off, the request waits. A new job needs a line in `app/jobs/schedule.py` and its
function in `app/jobs/worker.py`.

### See how the jobs went

The administrator panel shows the last success and failure of every job. A job is "late" half an
hour after its next run was due, and "failing" after two failures in a row. The full error message
is only in the database.

Every run is a row in the table `job_runs`. First open a database connection in this window (used
by the backup commands too). It reads the password from `.env` without showing it:

```powershell
$bin = "$env:LOCALAPPDATA\KissanConnect\pgsql\bin"
$url = (Select-String -Path .env -Pattern '^DATABASE_URL=(.+)$').Matches[0].Groups[1].Value.Trim('"')
$env:PGPASSWORD = [Uri]::UnescapeDataString(([Uri]($url -replace '\+psycopg', '')).UserInfo.Split(':')[1])
$env:PGHOST = "127.0.0.1"; $env:PGUSER = "kissanconnect"
```

The last run of each job:

```powershell
& "$bin\psql.exe" -d kissanconnect -c "SELECT DISTINCT ON (job) job, status, started_at AT TIME ZONE 'Asia/Karachi' AS started, finished_at - started_at AS took, counts, error FROM job_runs ORDER BY job, started_at DESC"
```

- `failed`: read `error`, then the worker's output. The next run tries again.
- `failed` with "Worker stopped": the worker was closed during the job. This is noted at the next
  start.
- No recent row: the worker is not running.
- Check once a day that `run_risk` and `ingest_satellite` succeeded.

## Backup and restore

Back up two things: the **database**, and the **data folder** (`data`, or `DATA_DIR`), which holds
farmers' photos. Satellite pictures can be fetched again; photos cannot. Backups contain personal
data, so store them encrypted, and delete old ones: a deleted account lives on in them.

### Back up

Set up the window as [above](#see-how-the-jobs-went), then:

```powershell
$folder = "$env:LOCALAPPDATA\KissanConnect\backups"
New-Item -ItemType Directory -Force $folder | Out-Null
$file = "$folder\kissanconnect-$(Get-Date -Format yyyyMMdd-HHmm).dump"
& "$bin\pg_dump.exe" --format=custom --file=$file kissanconnect
```

```powershell
Compress-Archive -Path data\* -DestinationPath ($file -replace '\.dump$', '-files.zip')
```

This folder is on the same disk. Copy the files to another place as well.

### Restore

Restore into a **new** database, so that a bad backup never destroys the current one:

```powershell
& "$bin\createdb.exe" kissanconnect_restored
```

```powershell
& "$bin\pg_restore.exe" --dbname=kissanconnect_restored --no-owner --exit-on-error $file
```

No message means success. Look at it, for example:

```powershell
& "$bin\psql.exe" -d kissanconnect_restored -c "SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM fields) AS fields, (SELECT version_num FROM alembic_version) AS version"
```

Then stop the API and the worker, and swap the two:

```powershell
& "$bin\psql.exe" -d postgres -c "ALTER DATABASE kissanconnect RENAME TO kissanconnect_old"
```

```powershell
& "$bin\psql.exe" -d postgres -c "ALTER DATABASE kissanconnect_restored RENAME TO kissanconnect"
```

Unpack the photos into the data folder and start everything again; `dev.ps1` brings an older backup
up to date. When all is well, remove the old one with `& "$bin\dropdb.exe" kissanconnect_old`.

Tested on 2026-12-27: a backup of the development database was restored into a new one, and all 22
tables had the same number of rows. That database held no farmers yet. Practise again with real
data, and then once a season.

## Roles

The roles are `farmer`, `reviewer` (the crop expert) and `admin`. The first administrator is made on
the command line only. The person must have signed in once. In `backend`:

```powershell
..\.venv\Scripts\python.exe -m app.db.roles person@example.com admin
```

After that, administrators change roles in their panel. Nobody can change their own role there, and
the last administrator cannot be removed or delete the account: make another one first. A paused
person can only export or delete their own data.

Every change is in `audit_log`. The database refuses to change or delete its entries.

## Pause all alerts

Use this when the data behind the alerts is wrong: panel "Alerts sent", "Pause all alerts". It stops
the wording of alerts and all notifications, also in the middle of a run and after a restart. Risk is
still calculated, and new alerts still appear on the farmer's alerts page. After the restart of the
alerts, only alerts made from then on are sent to phones, so nothing wrong arrives late.

## Official pest reports

1. Find the week's PDF on `agripunjab.punjab.gov.pk` and put its address in `PEST_REPORT_URLS`.
   Several addresses are separated by commas; only this website is accepted.
2. Restart the worker, or read one file now. In `backend`:

   ```powershell
   ..\.venv\Scripts\python.exe -m app.jobs.reports C:\path\to\report.pdf
   ```

3. A crop expert compares each row with the PDF, chooses a district for unknown names, and approves
   or rejects the row. Only approved rows are used.

"No report could be read" usually means that the layout of the PDF changed:
`app/pest/official_reports.py` then needs an update, with the new file as a test.

## Pest rules

The rules are in `backend/app/data/pest-rules.json`. Every score stores the rule version, so raise
`version` with each change. Keep `status` at `preview` until an expert has signed the rules off;
until then weather alone can never raise more than "watch". What farmers answered to alerts is
counted in the administrator panel. Go through the false alarms once a month.

Crop experts confirm each value in their panel. The words they read are in `rule-labels.json`; a new
value needs its words there. The cotton values that still need an expert are in
`pink-bollworm-values.json`. A decision counts for one `version` only, so raising it asks the experts
again. Their comments are in the table `rule_reviews`.

In the cotton file, `value` is what the guide says and `used` is what the program counts with. An
expert who confirms accepts `used`. If they ask for another number, change `used`, `used_en`,
`used_ur` and the reason, then raise `version` and restart the API and the worker. Any change of a
value stops all cotton alerts until every value is confirmed again, even if `version` was forgotten.

## Satellite images

- The first run for a new field takes a few minutes: it reads the season so far. On the slow
  development connection, 37 scenes took 142 seconds.
- "No clear image" is normal in the foggy weeks of December and January.
- If Earth Search is down, the job uses the Copernicus Data Space, but only with the free keys in
  `CDSE_S3_ACCESS_KEY` and `CDSE_S3_SECRET_KEY`.

## Notifications on phones

Create the keys once. The private key goes straight into `.env` and is not shown. In `backend`:

```powershell
..\.venv\Scripts\python.exe -m app.services.push setup mailto:you@example.com
```

Restart the API and the worker. Never change this key later: every subscribed phone would go
silent. Only "warning" and "high risk" alerts are sent, never between 21:00 and 06:00, and at most
one notification per farmer in a run. A phone that no longer accepts messages is forgotten.

## Alert wording

Every alert has a fixed text in both languages, so this part is optional. With a model set up, the
job words new alerts and stores the result in `ai_texts`. A draft that breaks a rule is refused
twice and then the fixed text stays. To see use and refusals, in the database window:

```powershell
& "$bin\psql.exe" -d kissanconnect -c "SELECT created_at::date AS day, model, count(*) AS texts, count(*) FILTER (WHERE text IS NULL) AS refused, sum(input_tokens) AS input, sum(output_tokens) AS output FROM ai_texts GROUP BY 1, 2 ORDER BY 1 DESC"
```

Multiply the tokens by the provider's prices to get the cost.

## The advisor

- `OPENROUTER_MODELS` holds up to three models from the allow-list in `backend/app/settings.py`.
- An OpenRouter account that never bought credit gets error 402 for a paid model.
  Free models work for development and are refused in production. They are often busy (HTTP 429),
  share one small daily allowance between chat and alerts, and their hosts may keep what is sent, so
  use no real farmer data with them. `.env.example` names the ones we tried.
- In production, guests can chat only when both Turnstile keys are set.
- Behind a proxy, start Uvicorn with `--forwarded-allow-ips` and the proxy's address. Otherwise all
  guests share one limit.
- Rate limits are kept in memory. Run one API process, or move them to a shared store first.

## Checks

`.\scripts\check.ps1` starts the database if needed and runs everything. `-E2e` adds the browser
tests, which use the installed Edge, port 8001 for a test API and port 4174 for a test website.

## Problems

| What you see | What to do |
| --- | --- |
| "Port 8000 is needed…" | Another copy is running. Close it, or end the process whose number is shown. |
| `/api/ready` answers 503 | `.\scripts\db.ps1 start`; then read `%LOCALAPPDATA%\KissanConnect\postgres.log` |
| "column … does not exist" | A migration is missing: `python -m app.db.bootstrap` in `backend` |
| Sign-in is switched off | See [Firebase setup](FIREBASE_SETUP.md#problems) |
| The advisor is not available | A provider key is missing or has no credit; the API's output gives the reason |
| Mandi rates are unavailable | AMIS cannot be reached, or its page changed. Old rates stay, with their date. |
| A field has no risk after 10 minutes | The worker is off, the crop is not wheat, there is no sowing date, or weather is missing |
| Databases called `kissanconnect_e2e_…` or `kissanconnect_test_…` | Left over when a test run was killed. With no tests running, remove each with `& "$bin\dropdb.exe" NAME`. |

## If a key was exposed

Assume it was copied. Replace it first and look for damage second.

| Key | Where to replace it |
| --- | --- |
| Firebase service account | Firebase Console → Project settings → Service accounts → Generate new private key. Put it in `.env`, restart the API, then delete the old key in Google Cloud → IAM → Service accounts → Keys. |
| OpenRouter, Anthropic | Create a new key in the provider's console, change `.env`, restart the API and the worker, then delete the old key. Check the usage page. |
| `VAPID_PRIVATE_KEY` | Empty the line in `.env`, run `python -m app.services.push setup mailto:…` in `backend`, then run `DELETE FROM push_subscriptions;`. Farmers must turn notifications on again. |
| Database password | `ALTER ROLE … PASSWORD …` in PostgreSQL, then change `DATABASE_URL`. |

## Putting the website on a server

- Build with `npm run build` in `frontend` and serve `frontend/dist`. Unknown paths must return
  `index.html`; `/api` must go to the API on the same address.
- Send every header in `frontend/security-headers.js`. `vite preview` sends the same ones, so the
  browser tests already run under them. If an address of a map or sign-in service changes, change
  that file.
- Serve only over HTTPS and add `Strict-Transport-Security: max-age=31536000` there. Without HTTPS
  the browser allows neither location, microphone, notifications nor offline use.
- `sw.js`, `index.html` and `manifest.webmanifest` need `Cache-Control: no-cache`. Files in
  `/assets` have a hash in their name and may be cached for a year.
- Behind a proxy, start uvicorn with `--proxy-headers --forwarded-allow-ips=<proxy address>`.
  Otherwise all visitors look like one network and share one request limit.
- Run one API process. The request limits live in its memory; several processes would each allow
  the full amount.

## Free trial version online

`render.yaml` describes one free service on [Render](https://render.com) that runs the website and
the API together (`backend/app/hosted.py`). The database is a free one on [Neon](https://neon.com).
The build makes the website, prepares the database and calculates the first forecast.

1. Neon: make a project with PostgreSQL 17 in Frankfurt and copy its connection address. It holds a
   password: paste it only into Render.
2. Render: New, Blueprint, choose this repository and the branch `rebuild/step-1`, and paste the
   address as `DATABASE_URL`.
3. After a new push, start the update by hand in Render: Manual Deploy.

All jobs of the worker run here too, one after the other, by age and not at a fixed hour. The
database keeps a copy of every picture, because the disk is emptied at each restart. The first
satellite images of all districts need several hours of running time.

What this version leaves out:

- **Sign-in is off** until the Firebase values are set, after the private key was replaced. The
  build needs the four `VITE_FIREBASE_` values, the server the three `FIREBASE_` values, and the
  address of the site must be an authorised domain in Firebase. After a new key was downloaded,
  `.venv\Scripts\python.exe scripts\host\signin_settings.py` puts it into `.env` and copies the
  seven lines for Render (Environment, Add from .env). It shows no value.
- **The photo check and the advisor need credit.** They use a paid model on OpenRouter. Put
  `OPENROUTER_API_KEY` into Render and add credit at OpenRouter; without credit it answers 402.
- **Phone notifications and the advisor need keys** (see Settings). Without them these parts say
  that they are off.
- **It sleeps after 15 minutes without a visitor.** The next visit waits about a minute, and the
  forecast is made again if it is more than 12 hours old.
- It asks search engines to stay away. The limits of the free services and of the free weather
  service are not made for a public launch.

## Load test

`scripts/load_test.py` imitates many people reading public pages. Start the API with
`API_RATE_LIMIT=1000000` for the test, because all requests come from one computer. It fails if an
answer is not 200 or if the slowest 5 % of a page take longer than 800 ms.
