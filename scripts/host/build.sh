#!/usr/bin/env bash
# Builds the whole site on the host and prepares the database. See docs/RUNBOOK.md.
set -euo pipefail
cd "$(dirname "$0")/../.."

pip install -r backend/requirements.txt -r backend/requirements-geo.txt nodeenv==1.12.0
[ -d .node ] || nodeenv --prebuilt --node=24.12.0 .node
export PATH="$PWD/.node/bin:$PATH"
(cd frontend && npm ci --include=dev && npm run build)
node --input-type=module -e "
  import headers from './frontend/security-headers.js';
  import { writeFileSync } from 'node:fs';
  writeFileSync('frontend/dist/security-headers.json', JSON.stringify(headers));"

cd backend
python -m app.db.bootstrap
# So that the first visitor already finds a forecast. A source with a fault must not stop this.
python -c "from app.hosted import FIRST_JOBS, run_due_jobs; print('Ran:', run_due_jobs(only=FIRST_JOBS))" ||
  echo "First forecast not made; the site tries again when it runs."
