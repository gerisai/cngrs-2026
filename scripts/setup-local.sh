#!/usr/bin/env bash
# Starts the containers and creates the tables in an empty local database.
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose up -d
psql_local() { docker compose exec -T postgres psql -U postgres -d main -v ON_ERROR_STOP=1 -qtA "$@"; }
until docker compose exec -T postgres pg_isready -q -h 127.0.0.1 -U postgres -d main; do sleep 1; done

if [ -z "$(psql_local -c "select to_regclass('public.users')")" ]; then
  # Built from schema.ts: the migrations don't include every column
  schema="$(npx drizzle-kit export)"
  printf '%s\n' "$schema" | sed -n '/^CREATE /,$p' | psql_local --single-transaction
  echo "Tablas creadas."
fi
# Local databases created before rooms existed
if [ -z "$(psql_local -c "select to_regclass('public.rooms')")" ]; then
  psql_local --single-transaction < drizzle/0006_rooms.sql
fi
psql_local < drizzle/0007_seed_rooms.sql
if [ -z "$(psql_local -c "select 1 from information_schema.columns where table_name = 'users' and column_name = 'team'")" ]; then
  psql_local --single-transaction < drizzle/0008_teams.sql
fi
if [ -z "$(psql_local -c "select 1 from information_schema.columns where table_name = 'rooms' and column_name = 'restriction'")" ]; then
  psql_local --single-transaction < drizzle/0009_room_restriction.sql
fi
if [ -z "$(psql_local -c "select 1 from information_schema.columns where table_name = 'users' and column_name = 'room_group_id'")" ]; then
  psql_local --single-transaction < drizzle/0010_room_groups.sql
fi
if [ -z "$(psql_local -c "select 1 from information_schema.columns where table_name = 'users' and column_name = 'is_team_monitor'")" ]; then
  psql_local --single-transaction < drizzle/0012_team_monitors.sql
fi
if [ -z "$(psql_local -c "select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'role' and e.enumlabel = 'superadmin'")" ]; then
  psql_local --single-transaction < drizzle/0013_superadmin_role.sql
fi
if [ -z "$(psql_local -c "select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'role' and e.enumlabel = 'seguridad'")" ]; then
  psql_local --single-transaction < drizzle/0014_seguridad_role.sql
fi
if [ -z "$(psql_local -c "select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'role' and e.enumlabel = 'ponente'")" ]; then
  psql_local --single-transaction < drizzle/0015_ponente_role.sql
fi
psql_local -c "insert into settings (id) select 1 where not exists (select 1 from settings)"
echo "Entorno local listo."
