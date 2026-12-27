# Local runbook

## Start the API

From the project root, install the Python dependencies once, then run the API in its own terminal:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements-dev.txt
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Check `http://127.0.0.1:8000/api/health` and `http://127.0.0.1:8000/docs`.

## Start the React app

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Stop each process with Ctrl+C in its terminal.

## Feature dependencies

- Weather calls Open-Meteo through the Python API. It has a 15-minute in-process cache and returns an older cached forecast as stale if the provider request fails.
- Mandi data comes from the configured AMIS page. Verify current HTML and reuse permission; the app shows unavailable rather than inventing rows when no source data can be read.
- Email/password account access uses the Firebase Web App configuration. The advisor also needs Firebase Admin credentials for token checks, chat history, and quota storage.
- The advisor can be used without an account. Guest chat is held in the current browser session and is rate-limited by client IP. Signed-in users can optionally save chat history in Firestore. The server uses `OPENROUTER_API_KEY` with up to three `OPENROUTER_MODELS` fallbacks, then the optional Anthropic provider backup. `openrouter/free` is first by default; it has OpenRouter free-tier request limits. Paid model fallbacks need OpenRouter credits, and Anthropic backup needs Anthropic API credits.
- Contact email links require `VITE_SUPPORT_EMAIL`.

## Checks

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests
.\.venv\Scripts\python.exe -m ruff check backend
.\.venv\Scripts\python.exe -m ruff format --check backend
cd frontend
npm run lint
npm run build
npm audit --audit-level=high
```

## Troubleshooting

- `address already in use`: stop the old process listening on the same port or use another port and update the Vite proxy.
- Advisor says Firebase is unavailable: verify the three `FIREBASE_*` Admin values and the service account's Firestore access.
- Browser sign-in is disabled: set the four `VITE_FIREBASE_*` Web App values, enable Email/Password Auth, and restart Vite.
- Advisor key missing/provider error: set `OPENROUTER_API_KEY` and an ordered comma-separated `OPENROUTER_MODELS` list in the root `.env`, then restart Uvicorn. You can also set `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` as a provider backup. Fallback models may have different prices.
- Mandi unavailable: check AMIS reachability and parser compatibility; the parser has fixture tests but no live-source guarantee.
