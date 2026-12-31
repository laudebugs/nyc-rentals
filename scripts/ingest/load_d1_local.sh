#!/usr/bin/env bash
# Local-only chunked Wrangler D1 loader for development.
# Remote D1 migrations and loads run exclusively through CI (project-policy.json deploy.mode = ci-only).
set -euo pipefail

for arg in "$@"; do
  if [[ "$arg" == "--remote" ]]; then
    echo "load_d1_local.sh: refusing --remote; remote D1 loads must run through CI." >&2
    exit 1
  fi
done

SEED_DIR="${1:-.wrangler/seed}"
DB_NAME="${NYC_RENTALS_DB_NAME:-nyc-rentals}"

CI=true pnpm exec wrangler d1 migrations apply "$DB_NAME" --local

shopt -s nullglob
files=("$SEED_DIR"/*.sql)
if [[ ${#files[@]} -eq 0 ]]; then
  echo "load_d1_local.sh: no .sql files found in $SEED_DIR (run scripts/ingest/build_seed.mjs first)" >&2
  exit 1
fi

for f in "${files[@]}"; do
  echo "Loading $f into local D1 ($DB_NAME)..."
  pnpm exec wrangler d1 execute "$DB_NAME" --local --file "$f" >/dev/null
done

echo "Local D1 load complete (${#files[@]} chunk(s))."
