# Plan status

## Current architecture

- React 19 and Vite provide separate home, mandi, weather, calculator, advisor, account, and contact pages in `frontend/src/pages/`.
- FastAPI provides `/api/health`, `/api/weather`, `/api/mandi`, and authenticated `/api/advisor` routes in `backend/app/routes/`.
- Local development uses two processes on ports 5173 and 8000. Docker configuration has been removed.
- Provider secrets are read from an ignored project-root `.env`; `.env.example` contains only placeholders.

## Verification

- `backend` pytest suite: 10 passed.
- React production build and ESLint: passed after the advisor UI update.
- `npm audit --audit-level=high` in `frontend`: zero vulnerabilities.
- Python `pip check`: no broken requirements.
- OpenRouter, Anthropic, Firebase Admin, and Firebase Web App values are configured in the ignored local `.env`.
- Firebase Admin credentials parse and initialize locally. Firebase Email/Password sign-in is enabled in the project; a real browser sign-in and advisor request have not yet been exercised.
- Guest chat is available without sign-in, with a per-IP rate limit and browser-session-only history. Sign-in is optional for Firestore-saved history.
- The home page has a floating chat widget, and the full advisor page uses the same session-aware chat flow.

## Remaining owner/service checks

- Verify a live guest advisor request. Verify account sign-in and saved history as optional features. Review Firestore rules before using real user data.
- Model availability, provider rate limits, and prices depend on OpenRouter and Anthropic.
- Verify the AMIS page and reuse terms from the machine/project that will run the app.
- Confirm the support email for the Contact page.
- Google Maps, Twilio, and legacy rate-limit settings from the supplied env file are stored locally but have no active feature integration yet.
- The current React account page provides sign-in and registration for advisor access. The previous crop dashboard, account export/deletion, and offline PWA have not yet been migrated.
- Community and government schemes remain absent until verified entries and moderation ownership are available.
- The current React pages are English-only; full English/Urdu localization and native RTL review remain open.
- Review English/Urdu content and legal text with a native Urdu speaker and local counsel before public use.
- End-to-end account, saved data, advisor provider, browser/device accessibility, and performance checks still require those integrations and a browser review.
