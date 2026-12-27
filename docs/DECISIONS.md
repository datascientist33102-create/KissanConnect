# Decisions

Newest milestone last. The specification is in [spec/](spec).

## M0 (2026-12-27)

| # | Decision | Why |
| --- | --- | --- |
| 1 | The specification is kept as the original PDFs in `docs/spec/`. | Exact copies; converting them could lose detail. |
| 2 | Guest quotas and history use a small SQLite file until M5. | Caps must survive restarts now, and PostgreSQL arrives in M1. SQLite needs no installation. |
| 3 | Quota is reserved before the model call and returned if no answer is delivered. | Same result as "charge after success", but parallel requests cannot pass the cap. |
| 4 | Guests: 10 questions per client and 300 in total per day, both configurable. | The total cap limits spending when someone rotates addresses. Mobile users can share one address, so the message suggests signing in. |
| 5 | Without Turnstile keys, guests may chat in development but must sign in in production. | Local work needs no Cloudflare account, and production cannot be left open by accident. |
| 6 | `openrouter/free` works only with `APP_ENV=development`. | The plan bans it from production. It is currently the only provider that works locally without credit. |
| 7 | The model allow-list is in code (`settings.py`); `.env` picks from it. | Adding a model should be a reviewed change. |
| 8 | A request containing `history` is rejected with 422. | Silently ignoring it would hide outdated or hostile clients. |
| 9 | The guardrail blocks any pesticide name or dose, and fertilizer doses, even in harmless sentences. | A false alarm costs one retry; a miss could hurt someone. Seed, yield and water figures are allowed. |
| 10 | Token revocation is checked only on sensitive actions (none exist until M1). | It is a network call on every request; tokens expire within an hour. |
| 11 | Node stays at `>=24.12`. | R-15 suggested relaxing it, but the installed Firebase packages declare this minimum. |
| 12 | Logs use the standard library with a JSON formatter, not structlog. | Same output, one dependency fewer. |

Defaults taken from the implementation prompt, section 6, until the owner says otherwise: the
product may become commercial; the advisor keeps the allow-listed OpenRouter chain; guests keep
access with a CAPTCHA and a low cap.
