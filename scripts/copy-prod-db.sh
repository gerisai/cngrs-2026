#!/usr/bin/env bash
# Replaces the LOCAL database with a copy of production. Production is only read.
set -euo pipefail
cd "$(dirname "$0")/.."

# Set SOURCE_URL to skip typing it; otherwise it is prompted for with hidden input.
if [ -z "${SOURCE_URL:-}" ]; then
  printf 'URL de producción (conexión directa, sin -pooler): '
  read -rs SOURCE_URL
  echo
fi
export SOURCE_URL

# The target is always the local container
in_pg() { docker compose exec -T -e SOURCE_URL postgres "$@"; }
in_pg sh -c 'psql "$SOURCE_URL" -qtAc "select 1"' >/dev/null

{
  echo 'SET client_min_messages = warning;'
  echo 'DROP SCHEMA IF EXISTS public CASCADE;'
  # Neon adds column settings (pg_attver) that plain Postgres rejects: drop them.
  # bash + pipefail so a pg_dump failure isn't hidden by sed's exit status.
  in_pg bash -c 'set -o pipefail
    pg_dump "$SOURCE_URL" --schema=public --no-owner --no-privileges |
    sed -E "/^ALTER TABLE ONLY .* ALTER COLUMN .* SET \(pg_attver=[0-9]+\);\$/d"' ||
    echo 'SELECT 1/0;' # if the dump fails, the forced error rolls back everything
  # So local testing never notifies the real admin or touches in-progress sign-ups
  cat <<'SQL'
UPDATE public.settings SET telegram_token = NULL, telegram_chat_id = NULL;
DO $$ BEGIN
  IF to_regclass('public.pending_registrations') IS NOT NULL THEN
    DELETE FROM public.pending_registrations;
  END IF;
  IF to_regclass('public.temporary_files') IS NOT NULL THEN
    DELETE FROM public.temporary_files;
  END IF;
END $$;
SQL
} | docker compose exec -T postgres psql -U postgres -d main -v ON_ERROR_STOP=1 --single-transaction -q >/dev/null

echo "Copia lista. Crea tu admin local:"
echo "  node --env-file=.env.local scripts/create-admin.mjs"
