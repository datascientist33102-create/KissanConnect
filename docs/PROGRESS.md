# Progress

## M0 Baseline hardening and tooling: done (2026-12-27)

### Done

| Finding | Fix | Regression tests |
| --- | --- | --- |
| R-02 guest cost abuse | Persistent daily caps per client and in total; Turnstile; production needs one or sign-in | `test_advisor.py`, `useAdvisorChat.test.tsx` |
| R-03 forged history | Client history rejected; the server stores guest turns for 24 hours | `test_advisor.py`, `useAdvisorChat.test.tsx` |
| R-04 blocking calls | Storage runs in a thread pool; revocation check only on request | `test_advisor.py` |
| R-05 quota on failure | Reservation returned when no answer is delivered | `test_advisor.py` |
| R-06 model sprawl | Allow-list, free router refused in production, output guardrail with one retry | `test_settings.py`, `test_guardrails.py`, `test_advisor.py` |
| R-10 API hygiene | One error shape, request IDs, JSON logs, hidden docs in production, real `/api/ready` | `test_errors.py`, `test_market.py` |
| R-13 docs drift | README, RUNBOOK, DATA_SOURCES, CONTRIBUTING and Privacy text synced | none |
| R-15 `.gitignore` BOM | Removed; `.gitattributes` added | none |

Tooling: `scripts/check.ps1`, mypy, TypeScript (`allowJs`), Vitest, pre-commit config, brand check, CI steps.

Checked in a real browser at 375 px: no horizontal scroll on eight routes, and the CAPTCHA flow
with Cloudflare's public test keys.

### Bugs found and root causes

- **Mandi page went blank on reload.** The 30-minute cache returned the raw snapshot without `status`, so the page showed neither prices nor "unavailable". Status is now computed on every read.
- **Advisor returned empty answers from the free router.** Reasoning models spent the 700-token cap on hidden reasoning. The cap is now 2000, with one retry.
- **A failed question stayed in the chat** and appeared twice after a retry. It now stays only in the input box.

### NOT VERIFIED

- Signed-in chat, history and quota against real Firestore (tests use a fake store).
- The Anthropic backup and paid OpenRouter models: neither account has credit.
- AMIS prices: on 2026-12-27 `amis.pk` failed TLS and timed out on plain HTTP from the development PC.
- Real Turnstile keys. GitHub Actions: nothing has been pushed.
- The Urdu guardrail word list needs review by a native speaker with farm knowledge.

### Known issues left for later milestones

- Serious colour-contrast failures on every checked route (M1/M2).
- English only (M1). Privacy and Terms are drafts.

### Blocked: needs Osama

1. **Replace the Firebase Admin private key.** It was printed in an assistant session on 2026-12-27.
2. Advisor provider: add credit, or set `OPENROUTER_MODELS=openrouter/free` in `.env` for local testing.
3. PostgreSQL 16+ with PostGIS, for the M1 database work.
4. A saved real AMIS page (HTML) and permission to reuse the data, for M3.
5. Node 24 LTS (this PC has 22.15; Firebase declares 24.12 as its minimum).

### Next

M1 Foundation. Not started. TypeScript, Urdu/RTL and the shared UI kit do not need PostgreSQL.
