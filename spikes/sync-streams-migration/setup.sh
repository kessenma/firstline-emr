#!/bin/sh
# Builds the spike's database from this checkout's own scripts, the way the sync rig's stack
# (scripts/openemr-test/powersync/up.sh) does: baseline + migrations (check-migrations.ts
# --apply), the made-up seed with case lists (seed-demo.ts --my-cases), then the accounts the
# spike needs on top (accounts.ts: two demo visitors, a clinician with many charts, someone who
# left), user-functions.sql, the `powersync` publication and a replication role.
# Made-up secrets only. Safe to rerun: it starts from an empty database each time.
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
export PATH="$HOME/.bun/bin:${NODE_BIN:-/Users/ke/.hermes/tools/node-26.12.1-darwin-arm64/bin}:/opt/homebrew/bin:$PATH"
export PGPASSWORD=pss-made-up-pw
PSQL="psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 56532 -U postgres"
unset NODE_ENV || true

cd "$HERE"
# Our own sync services hold replication slots on fl_app: stop them first (pss- containers only).
docker compose --profile svc --profile prod rm -s -f old new alt rust prod >/dev/null 2>&1 || true
docker compose up -d pg >/dev/null 2>&1
for _ in $(seq 1 60); do docker exec pss-pg pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done

# Slots first: a database with a logical slot can't be dropped.
$PSQL -d postgres -Atc "select pg_drop_replication_slot(slot_name) from pg_replication_slots where not active" >/dev/null
for db in fl_app pss_st_old pss_st_new pss_st_alt pss_st_rust pss_st_prod; do
  $PSQL -d postgres -c "drop database if exists $db with (force)" >/dev/null
done
$PSQL -d postgres -c "create database fl_app" >/dev/null

export DATABASE_URL="postgres://postgres:pss-made-up-pw@127.0.0.1:56532/fl_app"
cd "$ROOT/apps/web"
echo "migrations ..."
bun scripts/check-migrations.ts --apply > "$HERE/.run/migrate.log" 2>&1 || { tail -20 "$HERE/.run/migrate.log"; exit 1; }
echo "seed ..."
bun scripts/seed-demo.ts --my-cases > "$HERE/.run/seed.log" 2>&1 || { tail -20 "$HERE/.run/seed.log"; exit 1; }
# accounts.ts imports the app's modules (@/...): it runs from apps/web as a throwaway copy.
cp "$HERE/accounts.ts" ./.tmp-pss-accounts.ts
DEMO_MODE=true bun ./.tmp-pss-accounts.ts > "$HERE/.run/accounts.log" 2>&1 || { rm -f ./.tmp-pss-accounts.ts; tail -30 "$HERE/.run/accounts.log"; exit 1; }
rm -f ./.tmp-pss-accounts.ts
tail -3 "$HERE/.run/accounts.log"

cd "$HERE"
$PSQL -d fl_app -f "$ROOT/apps/powersync-server/custom-functions/user-functions.sql" > .run/user-functions.log 2>&1
$PSQL -d fl_app <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'powersync') THEN
    CREATE PUBLICATION powersync FOR ALL TABLES;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pss_repl') THEN
    CREATE ROLE pss_repl LOGIN REPLICATION PASSWORD 'pss-made-up-repl';
  END IF;
END $$;
GRANT USAGE ON SCHEMA public, powersync_views TO pss_repl;
GRANT SELECT ON ALL TABLES IN SCHEMA public, powersync_views TO pss_repl;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO pss_repl;
SQL
for db in pss_st_old pss_st_new pss_st_alt pss_st_rust pss_st_prod; do
  $PSQL -d postgres -c "create database $db owner pss_repl" >/dev/null
done
$PSQL -d fl_app -Atc "select 'rows: users ' || (select count(*) from users) || ', patients ' || (select count(*) from patients) || ', patient_access ' || (select count(*) from patient_access)"
