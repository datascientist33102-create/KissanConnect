# Plan status

## Current architecture

- React 19 and Vite provide separate home, mandi, weather, calculator, advisor, account, and contact pages in `frontend/src/pages/`.
- FastAPI provides `/api/health`, `/api/weather`, `/api/mandi`, and authenticated `/api/advisor` routes in `backend/app/routes/`.
- Local development uses two processes on ports 5173 and 8000. Docker configuration has been removed.
- Provider secrets are read from an ignored project-root `.env`; `.env.example` contains only placeholders.

## Verification

- `backend` pytest suite: 7 passed.
- React production build: passed.
- React ESLint: passed.
- `npm audit --audit-level=high` in `frontend`: zero vulnerabilities.
- Python `pip check`: no broken requirements.
- The OpenRouter key is configured locally. Firebase service-account private key and Firebase Web App settings are still missing, so authenticated chat and live advisor calls cannot be fully verified yet.

## Remaining owner/service checks

- Provide Firebase Web App configuration and server-only Firebase Admin credentials; enable Email/Password Auth and review Firestore rules.
- Verify the OpenRouter fallback chain with a signed-in account after Firebase is configured. Model availability, rate limits, and prices depend on OpenRouter and its providers.
- Verify the AMIS page and reuse terms from the machine/project that will run the app.
- Confirm the support email for the Contact page.
- The current React account page provides sign-in and registration for advisor access. The previous crop dashboard, account export/deletion, and offline PWA have not yet been migrated.
- Community and government schemes remain absent until verified entries and moderation ownership are available.
- The current React pages are English-only; full English/Urdu localization and native RTL review remain open.
- Review English/Urdu content and legal text with a native Urdu speaker and local counsel before public use.
- End-to-end account, saved data, advisor provider, browser/device accessibility, and performance checks still require those integrations and a browser review.
