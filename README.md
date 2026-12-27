# KissanConnect

KissanConnect is a local-first farming workspace with a React website and a Python API. Each tool is a separate page: home, mandi rates, weather, profit calculator, advisor, account, and contact.

[![CI](https://github.com/datascientist33102-create/KissanConnect/actions/workflows/ci.yml/badge.svg)](https://github.com/datascientist33102-create/KissanConnect/actions/workflows/ci.yml)

## Project status

The React and Python development stack, weather page, calculator, Firebase client configuration, and advisor provider configuration are in place locally. The advisor includes OpenRouter model fallbacks and an Anthropic backup. Mandi results depend on AMIS availability and parser/source permission review. See [progress](docs/PROGRESS.md) for what is done, not verified and next, and [the specification](docs/spec) for the plan.

## Requirements

- Python 3.13 (the version used in CI)
- Node.js 24.12 or newer for the current Firebase web SDK

## Start locally

Create the Python environment and install its dependencies from the project root:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
```

Copy `.env.example` to `.env` in the project root with `Copy-Item .env.example .env`. Keep provider and Firebase Admin secrets in `.env`; it is ignored by Git.

Start the Python API in terminal 1:

```powershell
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Start React in terminal 2:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Vite forwards `/api/*` requests to the Python service at port 8000. The API health check is `http://127.0.0.1:8000/api/health`; interactive API docs are at `http://127.0.0.1:8000/docs`.

Stop each server with Ctrl+C in its terminal.

## Local checks

```powershell
.\scripts\check.ps1
```

This runs pytest, ruff, mypy, ESLint, TypeScript, Vitest, the production build and the brand-spelling check. If PowerShell blocks the script, use `powershell -ExecutionPolicy Bypass -File scripts\check.ps1`.

## Local configuration

- Weather uses Open-Meteo and needs no API key. The current supported locations are listed in `backend/app/data/weather-locations.json`.
- Mandi data is read from AMIS when the source is reachable. The parser and AMIS reuse permission still need verification.
- The advisor is available without an account, within daily guest limits (`ADVISOR_GUEST_*`). Outside development, guests also need the Turnstile keys to be set. Signed-in users' history is saved in Firestore. The server tries the allow-listed `OPENROUTER_MODELS` in order, then the optional `ANTHROPIC_API_KEY` backup.
- Email/password account sign-in needs the Firebase Web App values with `VITE_` prefixes. These web config values are public browser configuration, not service-account credentials.
- Contact email links need `VITE_SUPPORT_EMAIL`.

Never send or commit Firebase service-account private keys or `OPENROUTER_API_KEY`. Put them in the ignored local `.env` file or configure Google Application Default Credentials locally. Do not put provider keys in any `VITE_` variable.

## Structure

```text
backend/app/          Python API, routes, integrations, settings
backend/tests/        Python unit and API tests
frontend/src/         React routes, pages, components, styles
docs/                 Setup, data sources, and implementation status
.github/workflows/    Continuous integration
```

The app is for local development. Live Firebase, OpenRouter, and AMIS behavior depends on project configuration and provider access.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a change. Run the Python checks and frontend lint/build commands in [Local checks](#local-checks) before submitting a pull request.

## Security

Read [SECURITY.md](SECURITY.md). Never commit `.env`, Firebase service-account files, provider keys, or user data.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
