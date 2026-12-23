#!/bin/sh
# Prepares Postgres for PowerSync. entrypoint.sh runs it before PowerSync starts when
# POWERSYNC_SETUP_DATABASE_URL is set: always on the starter stack (docker-compose.yaml), and on
# a separate resource (docker-compose.powersync.yml) when that variable is set there.
#
#   setup-database.sh on    check wal_level=logical; create or update the replication role
#                           named in DATABASE_URL (LOGIN REPLICATION, read-only grants), the
#                           powersync_views schema, the publication and the storage database
#                           named in POWERSYNC_STORAGE_URL. Safe to run on every start.
#   setup-database.sh off   drop PowerSync's replication slots if nothing uses them, so Postgres
#                           doesn't keep WAL for a sync service that is switched off.
#
# Connects with POWERSYNC_SETUP_DATABASE_URL (the database owner). Prints no secrets.
set -eu

MODE="${1:-on}"
ADMIN_URL="${POWERSYNC_SETUP_DATABASE_URL:?POWERSYNC_SETUP_DATABASE_URL is not set}"
# PowerSync (1.31) reads only a publication named `powersync` (PUBLICATION_NAME in its
# WalStream); there is no setting for the name. POWERSYNC_PUBLICATION is ignored.
PUB=powersync
VIEWS_SQL="/config/custom-functions/user-functions.sql"

psql_admin() { psql -X -q -v ON_ERROR_STOP=1 "$ADMIN_URL" "$@"; }

# Postgres may still be starting (or restarting with a new wal_level) after a deploy.
tries=0
until psql_admin -Atc 'select 1' >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 60 ]; then
    echo "setup-database: Postgres doesn't answer after 2 minutes" >&2
    exit 1
  fi
  sleep 2 # poll interval while Postgres starts
done

if [ "$MODE" = off ]; then
  # PowerSync names its slots powersync_<rules id>_<hash>, whatever slot_name says.
  for s in $(psql_admin -Atc "select slot_name from pg_replication_slots where slot_name like 'powersync%' and not active"); do
    psql_admin -Atc "select pg_drop_replication_slot('$s')" >/dev/null
    echo "setup-database: dropped the unused replication slot $s"
  done
  exit 0
fi

wal="$(psql_admin -Atc 'show wal_level')"
if [ "$wal" != logical ]; then
  echo "setup-database: Postgres runs with wal_level=$wal; offline sync needs wal_level=logical." >&2
  echo "docker-compose.yaml starts Postgres with it: redeploy so Postgres restarts with the setting." >&2
  exit 1
fi

# Role and password from DATABASE_URL (postgres://role:password@host:port/db).
url="${DATABASE_URL:?DATABASE_URL is not set}"
url="${url#*://}"
creds="${url%%@*}"
ROLE="${creds%%:*}"
PW="${creds#*:}"
storage="${POWERSYNC_STORAGE_URL:?POWERSYNC_STORAGE_URL is not set}"
storage="${storage#*://}"
storage="${storage#*@}"
storage="${storage#*/}"
STORAGE_DB="${storage%%\?*}"

case "$ROLE$STORAGE_DB" in
  *[!a-z0-9_]*|"") echo "setup-database: role and storage database names may only use a-z, 0-9 and _" >&2; exit 1 ;;
esac
case "$PW" in
  ""|*[!A-Za-z0-9_-]*) echo "setup-database: the replication password must be letters and digits (Coolify's generated passwords are)" >&2; exit 1 ;;
esac

# 1. Replication role: reads the app's tables, nothing else.
psql_admin <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$ROLE') THEN
    CREATE ROLE $ROLE LOGIN REPLICATION;
  END IF;
END
\$\$;
ALTER ROLE $ROLE WITH LOGIN REPLICATION PASSWORD '$PW';
SQL
unset PW creds url

# 2. powersync_views schema used by the sync rules (CREATE OR REPLACE VIEW fails on views built
#    before a column was added, so only where it doesn't exist yet; same as the local stack).
if [ -z "$(psql_admin -Atc "select 1 from pg_namespace where nspname = 'powersync_views'")" ]; then
  psql_admin -f "$VIEWS_SQL" >/dev/null
  echo "setup-database: created the powersync_views schema"
fi

# 3. Publication, grants and storage database.
psql_admin <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = '$PUB') THEN
    CREATE PUBLICATION $PUB FOR ALL TABLES;
  END IF;
END
\$\$;
GRANT USAGE ON SCHEMA public, powersync_views TO $ROLE;
GRANT SELECT ON ALL TABLES IN SCHEMA public, powersync_views TO $ROLE;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO $ROLE;
SELECT format('CREATE DATABASE %I OWNER %I', '$STORAGE_DB', '$ROLE')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '$STORAGE_DB')\gexec
SQL

echo "setup-database: ready (wal_level=logical, role $ROLE, publication $PUB, storage database $STORAGE_DB)"
