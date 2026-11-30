#!/usr/bin/env bash
# Recreates the test database from the base SQL files (schema, indexes, views).
#
# E2E specs leave rows behind, so the test database grows with every run and
# full-table tests get slower until they exceed their timeout. Starting from an
# empty schema keeps timings stable.
#
# The target name is hard-coded on purpose: this script drops a database and
# must never be pointed at real data.
set -euo pipefail

readonly TEST_DB="binokor_test"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly ROOT
readonly ENV_FILE="${ENV_FILE:-$ROOT/03-backend/.env}"
readonly SQL_DIR="$ROOT/04-database/sql"
# Same order as the install steps in README.md; later migrations are already
# consolidated into 01-schema.sql.
readonly SQL_FILES=(01-schema.sql 02-indexes.sql 03-views.sql)

# Reads one key from the backend env file without printing it.
env_value() {
  if [[ -f "$ENV_FILE" ]]; then
    grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d'=' -f2- || true
  fi
}

DB_HOST="$(env_value DB_HOST)"
DB_PORT="$(env_value DB_PORT)"
DB_USER="$(env_value DB_USER)"
PGPASSWORD="$(env_value DB_PASSWORD)"
export PGPASSWORD
export PGOPTIONS="-c client_min_messages=warning"

run_psql() {
  psql -h "${DB_HOST:-127.0.0.1}" -p "${DB_PORT:-5432}" -U "${DB_USER:-postgres}" \
    -v ON_ERROR_STOP=1 -q "$@"
}

run_psql -d postgres -c "DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE);"
run_psql -d postgres -c "CREATE DATABASE ${TEST_DB};"
for file in "${SQL_FILES[@]}"; do
  run_psql -d "$TEST_DB" -f "$SQL_DIR/$file" >/dev/null
done

echo "${TEST_DB} recreated from ${SQL_FILES[*]}"
