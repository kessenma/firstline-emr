#!/usr/bin/env bash
# Stops the local PowerSync test stack that up.sh started.
#   - drops the app and storage databases (unless --keep-data) and stops the Postgres cluster,
#   - stops a web dev server it finds on PS_WEB_PORT that runs from this checkout,
#   - PRINTS the commands for what it doesn't remove itself: the PowerSync container and the
#     state dir. Run those by hand. (Unattended agents may not run `docker stop` / `docker rm`
#     or `rm -rf`; they report the printed lines instead.)
#
# Usage: scripts/openemr-test/powersync/down.sh [--keep-data]
# Same settings as up.sh (PS_STATE_DIR, PS_PG_PORT, PS_DB, PS_WEB_PORT, PS_CONTAINER, PG_BIN).
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
STATE="${PS_STATE_DIR:-${TMPDIR:-/tmp}/fl-powersync-stack}"
STATE="${STATE%/}"
PG_PORT="${PS_PG_PORT:-5496}"
DB="${PS_DB:-fl_ps}"
STORAGE_DB="${DB}_storage"
WEB_PORT="${PS_WEB_PORT:-3418}"
CONTAINER="${PS_CONTAINER:-fl-p5-powersync}"
KEEP=0
if [[ "${1:-}" == "--keep-data" ]]; then KEEP=1; fi
if [[ -z "${PG_BIN:-}" ]]; then
  if command -v initdb >/dev/null; then PG_BIN="$(dirname "$(command -v initdb)")"
  else PG_BIN=/opt/homebrew/opt/postgresql@17/bin; fi
fi
export LC_ALL="${LC_ALL:-en_US.UTF-8}" LANG="${LANG:-en_US.UTF-8}"
PGDATA="$STATE/pg"

# Web dev server started from this checkout on the stack's port (SIGTERM, ours only).
for pid in $(pgrep -f "next dev --webpack -p $WEB_PORT" 2>/dev/null); do
  cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')"
  if [[ "$cwd" == "$ROOT/apps/web" ]]; then
    kill "$pid" && echo "Stopped web dev server (pid $pid)"
  fi
done

if [[ -f "$PGDATA/PG_VERSION" ]] && "$PG_BIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; then
  if [[ $KEEP == 0 ]]; then
    PSQL=("$PG_BIN/psql" -X -q "postgres://postgres@127.0.0.1:$PG_PORT/postgres")
    # End PowerSync's replication connection and drop its slot, or dropdb refuses.
    "${PSQL[@]}" -c "do \$\$ begin if exists (select 1 from pg_roles where rolname = 'fl_ps_repl') then alter role fl_ps_repl nologin; end if; end \$\$" >/dev/null
    "${PSQL[@]}" -c "select pg_terminate_backend(active_pid) from pg_replication_slots where active_pid is not null" >/dev/null
    "${PSQL[@]}" >/dev/null <<'SQL'
DO $$
DECLARE s record; tries int := 0;
BEGIN
  WHILE EXISTS (SELECT 1 FROM pg_replication_slots WHERE active) AND tries < 50 LOOP
    PERFORM pg_sleep(0.1);
    tries := tries + 1;
  END LOOP;
  FOR s IN SELECT slot_name FROM pg_replication_slots LOOP
    PERFORM pg_drop_replication_slot(s.slot_name);
  END LOOP;
END
$$;
SQL
    for db in "$DB" "$STORAGE_DB"; do
      "$PG_BIN/dropdb" -h 127.0.0.1 -p "$PG_PORT" -U postgres --if-exists --force "$db" && echo "Dropped database $db"
    done
  fi
  "$PG_BIN/pg_ctl" -D "$PGDATA" -m fast -w stop >/dev/null && echo "Stopped Postgres on $PG_PORT"
else
  echo "Postgres for the stack is not running"
fi

echo
echo "Not removed by this script; run by hand when done:"
if docker inspect "$CONTAINER" >/dev/null 2>&1; then
  echo "  docker rm -f $CONTAINER"
else
  echo "  (no container named $CONTAINER)"
fi
if [[ -d "$STATE" ]]; then
  echo "  rm -rf '$STATE'     # Postgres data, PowerSync config with the throwaway password, logs"
fi
