#!/usr/bin/env bash
# Drops and recreates the HFA OS database inside the running postgres
# container, then re-runs migrations. Destructive — local dev only.
set -euo pipefail

DB_USER="${DB_USER:-hfa_admin}"
DB_NAME="${DB_NAME:-hfa_os}"

docker exec -i hfa-os-postgres psql -U "$DB_USER" -d postgres -c "DROP DATABASE IF EXISTS $DB_NAME;"
docker exec -i hfa-os-postgres psql -U "$DB_USER" -d postgres -c "CREATE DATABASE $DB_NAME;"

npm run db:migrate --workspace=server
npm run db:seed --workspace=server
