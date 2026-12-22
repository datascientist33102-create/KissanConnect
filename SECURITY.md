# Security policy

## Supported use

The current development branch is the supported version.

## Reporting a vulnerability

Please do not open a public issue containing an exploitable vulnerability, credentials, or personal data. Use GitHub's private vulnerability reporting for this repository when available. Otherwise, contact the repository owner privately through GitHub and include steps to reproduce, affected files or endpoints, and the impact. Do not send secrets or real user records in the report.

## Secret handling

- Store local secrets in the ignored root `.env` file.
- Keep Firebase Admin credentials and AI provider keys on the backend only.
- Never put server credentials in `VITE_` variables or commit service-account files.
- If a credential is exposed, revoke or rotate it with its provider immediately; removing it from the current commit does not remove it from Git history.
