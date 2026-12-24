#!/usr/bin/env bash
# Local test stack with its own PowerSync, for checking what the phone app syncs:
#   - a Postgres cluster of its own (initdb, wal_level=logical, 127.0.0.1 only) with the app
#     database (baseline + migrations + made-up seed) and a storage database for PowerSync,
#   - user-functions.sql (the powersync_views schema) and the replication publication,
#   - a LOGIN REPLICATION role with a throwaway password made at run time (never printed),
#   - the journeyapps/powersync-service container with this checkout's sync-rules.yaml,
#   - <state dir>/web.env for a web dev server that advertises this PowerSync to the app.
#
# Usage: scripts/openemr-test/powersync/up.sh [--fresh]
#   --fresh   drop and rebuild the app database (default: keep it if it exists)
#
# Settings (environment, all optional):
#   PS_STATE_DIR   state dir, outside the repo     default ${TMPDIR:-/tmp}/fl-powersync-stack
#   PS_PG_PORT     Postgres port                   default 5496
#   PS_DB          app database                    default fl_ps   (storage: <PS_DB>_storage)
#   PS_PORT        PowerSync port on 127.0.0.1     default 6096
#   PS_WEB_PORT    port the web dev server will use default 3418
#   PS_CONTAINER   container name                  default fl-p5-powersync
#   PS_IMAGE       image                           default: the version pinned in
#                                                  apps/powersync-server/Dockerfile
#   PS_SEED        0 = don't run seed-demo.ts       default 1
#   PS_LOAD_CODES  1 = load the ICD-10 code lists   default 0
#   JWT_SECRET     the web's token secret. Unset: up.sh makes throwaway web secrets and
#                  writes them to web.env (mode 600), so the dev server and PowerSync agree.
#   PG_BIN         Postgres binaries               default: initdb on PATH, else Homebrew 17
#   PS_PG_LISTEN   Postgres listen_addresses       default 127.0.0.1 (Linux: add Docker's
#                  bridge address, e.g. 127.0.0.1,172.17.0.1, so the container can connect)
#   PS_PG_HBA_NET  a network allowed to log in with a password (Linux: Docker's bridge
#                  network, e.g. 172.17.0.0/16)        default: none, loopback only
#
# Needs: Postgres 15+ binaries, Docker, bun, python3, openssl. Scratch use only: never point it
# at a shared or deployed database. Stop with down.sh.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
STATE="${PS_STATE_DIR:-${TMPDIR:-/tmp}/fl-powersync-stack}"
STATE="${STATE%/}"
PG_PORT="${PS_PG_PORT:-5496}"
DB="${PS_DB:-fl_ps}"
STORAGE_DB="${DB}_storage"
PS_PORT="${PS_PORT:-6096}"
WEB_PORT="${PS_WEB_PORT:-3418}"
CONTAINER="${PS_CONTAINER:-fl-p5-powersync}"
# Same pin as the FROM line of apps/powersync-server/Dockerfile; change both together.
IMAGE="${PS_IMAGE:-journeyapps/powersync-service:1.31.1@sha256:c08305a4f413291589de54b1b0ab08dcf41cac8eeb6bb07c81713271f65db62d}"
REPL_ROLE="fl_ps_repl"
FRESH=0
if [[ "${1:-}" == "--fresh" ]]; then FRESH=1; fi

if [[ -z "${PG_BIN:-}" ]]; then
  if command -v initdb >/dev/null; then PG_BIN="$(dirname "$(command -v initdb)")"
  else PG_BIN=/opt/homebrew/opt/postgresql@17/bin; fi
fi
for tool in "$PG_BIN/initdb" "$PG_BIN/pg_ctl" "$PG_BIN/psql"; do
  [[ -x "$tool" ]] || { echo "missing $tool (set PG_BIN)" >&2; exit 1; }
done
for tool in docker bun python3 openssl curl; do
  command -v "$tool" >/dev/null || { echo "missing $tool" >&2; exit 1; }
done

# initdb/postgres die with "postmaster became multithreaded during startup" without a locale.
export LC_ALL="${LC_ALL:-en_US.UTF-8}" LANG="${LANG:-en_US.UTF-8}"
# A leftover NODE_ENV=development in the caller's shell breaks later builds; keep it out.
unset NODE_ENV

mkdir -p "$STATE/psconf"
chmod 700 "$STATE"
PGDATA="$STATE/pg"
ADMIN_URL="postgres://postgres@127.0.0.1:$PG_PORT"
psql_admin() { "$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 "$ADMIN_URL/${1:-postgres}" "${@:2}"; }

# 1. Postgres with logical replication -------------------------------------------------------
if [[ ! -f "$PGDATA/PG_VERSION" ]]; then
  echo "Creating Postgres cluster in $PGDATA"
  "$PG_BIN/initdb" -D "$PGDATA" -U postgres --auth=trust -E UTF8 >"$STATE/initdb.log"
  cat >>"$PGDATA/postgresql.conf" <<EOF

# fl local PowerSync stack
port = $PG_PORT
listen_addresses = '${PS_PG_LISTEN:-127.0.0.1}'
unix_socket_directories = '$STATE'
wal_level = logical
max_replication_slots = 10
max_wal_senders = 10
EOF
  # On Linux the container reaches the host through Docker's bridge, not loopback: the caller
  # adds the bridge's address to PS_PG_LISTEN and its network here (password logins only).
  if [[ -n "${PS_PG_HBA_NET:-}" ]]; then
    echo "host all all $PS_PG_HBA_NET scram-sha-256" >>"$PGDATA/pg_hba.conf"
  fi
fi
if ! "$PG_BIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; then
  "$PG_BIN/pg_ctl" -D "$PGDATA" -l "$STATE/pg.log" -w start >/dev/null
fi
[[ "$(psql_admin postgres -Atc 'show wal_level')" == "logical" ]] || {
  echo "Postgres on $PG_PORT is not wal_level=logical" >&2; exit 1; }
echo "Postgres: 127.0.0.1:$PG_PORT (wal_level=logical)"

# 2. Throwaway web secrets (only when the caller didn't bring JWT_SECRET) --------------------
WEB_ENV="$STATE/web.env"
SECRETS="$STATE/secrets.env"
if [[ -z "${JWT_SECRET:-}" ]]; then
  if [[ ! -f "$SECRETS" ]]; then
    umask 077
    {
      echo "export JWT_SECRET=$(openssl rand -hex 32)"
      echo "export JWT_REFRESH_SECRET=$(openssl rand -hex 32)"
      echo "export NEXTAUTH_SECRET=$(openssl rand -hex 32)"
      echo "export TOTP_ENCRYPTION_KEY=$(openssl rand -hex 32)"
      echo "export FIRSTLINE_SERVICE_KEY=$(openssl rand -hex 32)"
    } >"$SECRETS"
    umask 022
  fi
  # shellcheck disable=SC1090
  source "$SECRETS"
  OWN_SECRETS=1
else
  OWN_SECRETS=0
fi

{
  echo "# Written by scripts/openemr-test/powersync/up.sh. Source it before next dev."
  echo "export DATABASE_URL=$ADMIN_URL/$DB"
  echo "export PUBLIC_POWERSYNC_URL=http://localhost:$PS_PORT"
  echo "export NEXTAUTH_URL=http://localhost:$WEB_PORT"
  echo "export PUBLIC_URL=http://localhost:$WEB_PORT"
  echo "export NEXT_PUBLIC_API_URL=http://localhost:$WEB_PORT"
  echo "export PORT=$WEB_PORT"
  if [[ $OWN_SECRETS == 1 ]]; then echo "source $SECRETS"; fi
} >"$WEB_ENV"
chmod 600 "$WEB_ENV"

# 3. App database: baseline + migrations + seed ----------------------------------------------
db_exists() { [[ "$(psql_admin postgres -Atc "select 1 from pg_database where datname = '$1'")" == 1 ]]; }
if [[ $FRESH == 1 ]] && db_exists "$DB"; then
  echo "Dropping $DB (--fresh)"
  # A running PowerSync holds the slot: end its connection, then drop the slot (dropdb refuses
  # while a logical slot exists). NOLOGIN keeps it from reconnecting; step 5 turns LOGIN back on.
  psql_admin postgres -c "do \$\$ begin if exists (select 1 from pg_roles where rolname = '$REPL_ROLE') then alter role $REPL_ROLE nologin; end if; end \$\$" >/dev/null
  psql_admin postgres -c "select pg_terminate_backend(active_pid) from pg_replication_slots where database = '$DB' and active_pid is not null" >/dev/null
  psql_admin postgres <<SQL >/dev/null
DO \$\$
DECLARE s record; tries int := 0;
BEGIN
  WHILE EXISTS (SELECT 1 FROM pg_replication_slots WHERE database = '$DB' AND active) AND tries < 50 LOOP
    PERFORM pg_sleep(0.1);
    tries := tries + 1;
  END LOOP;
  FOR s IN SELECT slot_name FROM pg_replication_slots WHERE database = '$DB' LOOP
    PERFORM pg_drop_replication_slot(s.slot_name);
  END LOOP;
END
\$\$;
SQL
  "$PG_BIN/dropdb" -h 127.0.0.1 -p "$PG_PORT" -U postgres --force "$DB"
  # PowerSync's storage describes the old database: start it over too.
  if db_exists "$STORAGE_DB"; then
    "$PG_BIN/dropdb" -h 127.0.0.1 -p "$PG_PORT" -U postgres --force "$STORAGE_DB"
  fi
fi
if ! db_exists "$DB"; then
  echo "Creating $DB: baseline, migrations$( [[ ${PS_LOAD_CODES:-0} == 1 ]] && echo ", code lists" )$( [[ ${PS_SEED:-1} == 1 ]] && echo ", made-up seed" )"
  "$PG_BIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U postgres "$DB"
  (
    # shellcheck disable=SC1090
    source "$WEB_ENV"
    cd "$ROOT/apps/web"
    bun scripts/check-migrations.ts --apply >"$STATE/migrate.log" 2>&1 || { tail -20 "$STATE/migrate.log" >&2; exit 1; }
    if [[ "${PS_LOAD_CODES:-0}" == 1 ]]; then
      bun scripts/load-codes.ts --startup >"$STATE/codes.log" 2>&1 || { tail -20 "$STATE/codes.log" >&2; exit 1; }
    fi
    if [[ "${PS_SEED:-1}" == 1 ]]; then
      bun scripts/seed-demo.ts >"$STATE/seed.log" 2>&1 || { tail -20 "$STATE/seed.log" >&2; exit 1; }
    fi
  )
fi

# 4. PowerSync views and publication ---------------------------------------------------------
# user-functions.sql uses CREATE OR REPLACE VIEW ... p.*, which fails on a database whose views
# were built before a column was added; run it only where the schema doesn't exist yet.
if [[ -z "$(psql_admin "$DB" -Atc "select 1 from pg_namespace where nspname = 'powersync_views'")" ]]; then
  psql_admin "$DB" -f "$ROOT/apps/powersync-server/custom-functions/user-functions.sql" >"$STATE/user-functions.log" 2>&1 \
    || { tail -20 "$STATE/user-functions.log" >&2; exit 1; }
  echo "Ran user-functions.sql"
fi
psql_admin "$DB" <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'powersync') THEN
    CREATE PUBLICATION powersync FOR ALL TABLES;
  END IF;
END
$$;
SQL

# 5. Replication role with a new throwaway password ------------------------------------------
PW="$(openssl rand -hex 24)"
# The password goes over stdin, never on a command line or into output.
psql_admin "$DB" <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$REPL_ROLE') THEN
    CREATE ROLE $REPL_ROLE LOGIN REPLICATION;
  END IF;
END
\$\$;
ALTER ROLE $REPL_ROLE WITH LOGIN REPLICATION PASSWORD '$PW';
GRANT USAGE ON SCHEMA public, powersync_views TO $REPL_ROLE;
GRANT SELECT ON ALL TABLES IN SCHEMA public, powersync_views TO $REPL_ROLE;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO $REPL_ROLE;
SQL
db_exists "$STORAGE_DB" || "$PG_BIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U postgres -O "$REPL_ROLE" "$STORAGE_DB"

# 6. PowerSync config (password and JWT key filled in here, file stays in the state dir) -----
cp "$ROOT/apps/powersync-server/config/sync-rules.yaml" "$STATE/psconf/sync-rules.yaml"
PS_PW="$PW" PS_JWT="$JWT_SECRET" PS_DB_NAME="$DB" PS_STORAGE="$STORAGE_DB" PS_PGPORT="$PG_PORT" PS_ROLE="$REPL_ROLE" \
  python3 - "$HERE/config.yaml.tmpl" "$STATE/psconf/config.yaml" <<'PY'
import base64, os, sys
src, dst = sys.argv[1], sys.argv[2]
values = {
    "PG_USER": os.environ["PS_ROLE"],
    "PG_PASSWORD": os.environ["PS_PW"],
    # Docker Desktop reaches a host Postgres listening on 127.0.0.1 through this name.
    "PG_HOST": "host.docker.internal",
    "PG_PORT": os.environ["PS_PGPORT"],
    "DB": os.environ["PS_DB_NAME"],
    "STORAGE_DB": os.environ["PS_STORAGE"],
    "JWT_K": base64.urlsafe_b64encode(os.environ["PS_JWT"].encode()).decode().rstrip("="),
}
text = open(src).read()
for key, value in values.items():
    text = text.replace("{{" + key + "}}", value)
with open(dst, "w") as f:
    f.write(text)
os.chmod(dst, 0o644)  # read inside the container; the state dir itself is mode 700
PY
unset PW

# 7. The container ----------------------------------------------------------------------------
state="$(docker inspect -f '{{.State.Status}}' "$CONTAINER" 2>/dev/null || true)"
if [[ -z "$state" ]]; then
  docker run -d --name "$CONTAINER" \
    -p "127.0.0.1:$PS_PORT:6061" \
    -v "$STATE/psconf:/config:ro" \
    -e POWERSYNC_CONFIG_PATH=/config/config.yaml \
    --add-host host.docker.internal:host-gateway \
    --entrypoint node "$IMAGE" /app/service/lib/entry.js start -r unified >/dev/null
  echo "Started container $CONTAINER"
else
  mounted="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/config"}}{{.Source}}{{end}}{{end}}' "$CONTAINER")"
  if [[ "$mounted" != "$STATE/psconf" ]] || ! docker inspect -f '{{json .Config.Env}}' "$CONTAINER" | grep -q 'POWERSYNC_CONFIG_PATH=/config/config.yaml'; then
    echo "Container $CONTAINER exists but wasn't made by this script for $STATE." >&2
    echo "Remove it (docker rm -f $CONTAINER) or set PS_CONTAINER to another name." >&2
    exit 1
  fi
  # The password changed above, so a running container has to pick up the new config.
  if [[ "$state" == "running" ]]; then docker restart "$CONTAINER" >/dev/null; else docker start "$CONTAINER" >/dev/null; fi
  echo "Restarted container $CONTAINER with the new config"
fi

# 8. Wait until PowerSync answers and has loaded the sync rules ------------------------------
echo "Waiting for PowerSync on 127.0.0.1:$PS_PORT ..."
ok=0
for _ in $(seq 1 60); do
  if curl -fs "http://127.0.0.1:$PS_PORT/probes/liveness" >/dev/null 2>&1; then ok=1; break; fi
  if [[ "$(docker inspect -f '{{.State.Status}}' "$CONTAINER")" == "exited" ]]; then break; fi
  sleep 2 # poll interval for the liveness probe above
done
if [[ $ok != 1 ]]; then
  echo "PowerSync did not come up. Last log lines:" >&2
  docker logs --tail 40 "$CONTAINER" >&2 || true
  exit 1
fi
if docker logs "$CONTAINER" 2>&1 | grep -iE "sync rules?.*(error|invalid)|PSYNC_[A-Z][0-9]+" | grep -v "PSYNC_S1103" | tail -5 | grep .; then
  echo "PowerSync reported the lines above; check them (docker logs $CONTAINER)." >&2
fi

cat <<EOF

PowerSync: http://localhost:$PS_PORT (container $CONTAINER, sync rules from this checkout)
App database: $DB on 127.0.0.1:$PG_PORT (storage: $STORAGE_DB)

Web dev server (advertises this PowerSync through /api/org/profile):
  cd $ROOT/apps/web
  bash -c 'source $WEB_ENV && exec node ./node_modules/next/dist/bin/next dev --webpack -p $WEB_PORT'

Stop: scripts/openemr-test/powersync/down.sh
EOF
