# Kissan Connect

A free website for farmers in Punjab, Pakistan, in Urdu and English: weather, mandi rates, a
profit calculator, a farming advisor, fields on a map with crop condition from satellite images,
and early pest and disease alerts. A React website talks to a Python API with a PostgreSQL
database.

[![CI](https://github.com/datascientist33102-create/KissanConnect/actions/workflows/ci.yml/badge.svg)](https://github.com/datascientist33102-create/KissanConnect/actions/workflows/ci.yml)

## Project status

Under development and not ready for real farmers yet. The pest rules are a **preview** that no
plant expert has checked, and mandi prices have never been read from the live source.
[docs/PROGRESS.md](docs/PROGRESS.md) lists what is done, what is not verified and what is blocked.

## Requirements

- Windows with PowerShell for the helper scripts. The code itself also runs on Linux.
- Python 3.13
- Node.js 24.12 or newer

PostgreSQL and PostGIS are installed by a script, without admin rights or Docker.

## Start locally

Run these once, one at a time, from the project folder:

```powershell
py -3.13 -m venv .venv
```

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
```

```powershell
npm ci --prefix frontend
```

```powershell
Copy-Item .env.example .env
```

```powershell
.\scripts\db.ps1 setup
```

The last command downloads PostgreSQL (about 300 MB) to `%LOCALAPPDATA%\KissanConnect`, creates
the database and writes `DATABASE_URL` into `.env`.

After that, one command starts the database, the API, the background worker and the website:

```powershell
.\scripts\dev.ps1
```

Open `http://127.0.0.1:5173`. The API documentation is at `http://127.0.0.1:8000/docs`. Ctrl+C
stops everything except the database. If PowerShell refuses to run a script, put
`powershell -ExecutionPolicy Bypass -File` in front of its path.

## Settings

All settings are in `.env`, and `.env.example` explains each one. The site starts with
`DATABASE_URL` alone; each of the others switches on one more part.

| Setting | Needed for |
| --- | --- |
| `VITE_FIREBASE_*`, `FIREBASE_*` | Accounts, fields and alerts. See [Firebase setup](docs/FIREBASE_SETUP.md). |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODELS` | The advisor |
| `ANTHROPIC_API_KEY` | A backup for the advisor, and alerts in friendlier words |
| `VAPID_*` | Notifications on phones |
| `TURNSTILE_*` | Guests using the advisor in production |
| `CDSE_S3_*` | A second source of satellite images |
| `PEST_REPORT_URLS` | Official weekly pest reports |

Never commit `.env`, and never put a secret in a setting whose name starts with `VITE_`: those
are built into the public website.

## Checks

```powershell
.\scripts\check.ps1
```

This runs the Python and frontend tests, linters, type checks, the production build and the brand
check. Add `-E2e` for the browser tests and `-Audit` for known vulnerabilities in npm packages.

## Structure

```text
backend/app/routes/     API addresses
backend/app/services/   Weather, market, advisor, fields, push, accounts
backend/app/satellite/  Sentinel-2 images to crop condition
backend/app/pest/       Pest rules, risk score, alerts, official reports, backtest
backend/app/ai/         Guardrails, evidence packets, alert wording
backend/app/jobs/       Background worker and its jobs
backend/app/db/         Tables, roles, setup; migrations are in backend/alembic/
backend/tests/          Python tests and the server for the browser tests
frontend/src/           Pages, features, shared components, texts in en/ and ur/
frontend/e2e/           Browser tests
docs/                   Progress, decisions, runbook, data sources, build document, design
scripts/                Database, development and check scripts
```

## Documentation

- [Build document](docs/BUILD_DOCUMENT.md): product, approved design, architecture and build order
- [Progress](docs/PROGRESS.md) and [decisions](docs/DECISIONS.md)
- [Runbook](docs/RUNBOOK.md): jobs, backup and restore, reviewers, notifications, problems
- [Data sources and licences](docs/DATA_SOURCES.md)
- [Backtest of the pest rules](docs/BACKTEST.md)
- [Contributing](CONTRIBUTING.md) and [security](SECURITY.md)

## License

The code is under the MIT License, see [LICENSE](LICENSE). The data has its own terms, listed in
[Data sources](docs/DATA_SOURCES.md).
