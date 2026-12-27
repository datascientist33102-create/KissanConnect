# Contributing

Thanks for helping to improve Kissan Connect. Keep changes small, and explain what changes for
the farmer.

## Set up

Follow [Start locally](README.md#start-locally). To run the fast checks on every commit:

```powershell
.\.venv\Scripts\python.exe -m pre_commit install
```

## Rules that protect farmers

- Never show a pesticide name or dose, anywhere. Speak of risk, never of a diagnosis.
- Never invent data. No sample prices, testimonials or statistics; show an empty state instead.
- Outside data always shows its source and date.
- Code decides, a model only explains. Text typed by people is data for a model, never an
  instruction, and a model gets no tools.
- Fields, phone numbers and photos are personal data. Every new kind of personal data must be in
  the export and in the deletion of an account, with a test.
- Every query for a farmer's data checks the owner.

## Rules for code

- Add a test with every feature. For a bug, find the cause first, then fix it and add a test that
  fails without the fix.
- Every text a person can read goes through `frontend/src/locales`, in English **and** Urdu.
- Use CSS logical properties (`margin-inline-start`, not `margin-left`), so pages work from right
  to left.
- Body text is at least 16 px, touch targets are at least 44 px, contrast is at least 4.5:1, and
  colour is never the only signal.
- Change the database only with a new Alembic migration.
- The brand is spelled with a double "s". `scripts/check_brand.py` checks it.

## Before you open a pull request

```powershell
.\scripts\check.ps1 -E2e
```

- Describe the problem and what changes.
- Say which outside services you tried for real. If you could not try something, write "not
  verified"; do not claim that it works.
- Update [the runbook](docs/RUNBOOK.md), [data sources](docs/DATA_SOURCES.md) or
  [decisions](docs/DECISIONS.md) when they are affected.
- Leave out `.env`, secrets, generated files and personal data.
