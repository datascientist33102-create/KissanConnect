# Contributing

Thanks for helping improve KissanConnect. Keep changes focused, explain user-visible behavior, and avoid including credentials or personal data.

## Development setup

Follow the [README setup instructions](README.md#start-locally). Keep local configuration in the ignored root `.env` file.

## Before submitting

Run these checks from the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests
.\.venv\Scripts\python.exe -m ruff check backend
.\.venv\Scripts\python.exe -m ruff format --check backend
Push-Location frontend
npm run lint
npm run build
npm audit --audit-level=high
Pop-Location
```

For changes that depend on external services, document which configuration and live behavior you verified. Do not describe an integration as verified when the required provider credentials or service are unavailable.

## Pull requests

- Describe the problem and the behavior changed.
- Include relevant checks and their results.
- Update setup or data-source documentation when behavior changes.
- Keep secrets, `.env` files, generated output, and archived code out of the change.
