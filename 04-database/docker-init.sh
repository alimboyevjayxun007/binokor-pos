#!/usr/bin/env bash
# Runs once on the first start of the compose database (docker-entrypoint-initdb.d):
# creates the schema, indexes and views. APP_DB_PASSWORD is the password of the
# restricted `binokor_app` role that the application connects with.
set -euo pipefail

: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"

for file in 01-schema.sql 02-indexes.sql 03-views.sql; do
  psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -v app_password="$APP_DB_PASSWORD" -f "/sql/$file"
done
