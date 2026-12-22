#!/bin/sh
# Compact PowerSync's bucket storage, inside the running sync container. Optional.
#
# PowerSync keeps every change it has sent as an operation, so what a NEW phone downloads grows
# as rows are rewritten or deleted (on the public demo: each nightly reset and each visitor's own
# copy of the patients). Compacting folds the old operations of each bucket together; phones
# that are already in sync notice nothing. Running it again right away does no harm and finds
# little to do.
#
# Run it in the sync container, for example nightly after the demo's 03:00 UTC reset:
#   Coolify: a scheduled task on the sync application, container `powersync`, `20 3 * * *`,
#            command `sh /compact.sh`
#   compose: docker compose exec -T powersync sh /compact.sh   (from cron on the host)
#
# Logs one line before and one after (UTC time, operations stored, storage size) around
# PowerSync's own log. Exits with PowerSync's exit status; 0 when another run still holds the lock.
set -u

LOCK=${COMPACT_LOCK:-/tmp/powersync-compact.lock}
if ! mkdir "$LOCK" 2>/dev/null; then
  other=$(cat "$LOCK/pid" 2>/dev/null || true)
  if [ -n "$other" ] && kill -0 "$other" 2>/dev/null; then
    echo "compact: another run (pid $other) is still going; nothing to do"
    exit 0
  fi
  # Left behind by a run that was stopped (container restart, timeout): take it over.
  rm -rf "$LOCK"
  mkdir "$LOCK" || { echo "compact: can't take the lock $LOCK"; exit 1; }
fi
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT
trap 'exit 143' INT TERM

# What is stored, read from PowerSync's storage database when it has its own
# (POWERSYNC_STORAGE_URL). Never prints the address; "unknown" when it can't be read.
stored() {
  if [ -z "${POWERSYNC_STORAGE_URL:-}" ] || ! command -v psql >/dev/null 2>&1; then
    echo "unknown"
    return
  fi
  psql "$POWERSYNC_STORAGE_URL" -Atc "select count(*) || ' operations, ' ||
      pg_size_pretty(pg_total_relation_size('powersync.bucket_data')) || ' in bucket_data, ' ||
      pg_size_pretty(pg_database_size(current_database())) || ' storage database'
    from powersync.bucket_data" 2>/dev/null || echo "unknown"
}

started=$(date +%s)
echo "compact: start $(date -u +%Y-%m-%dT%H:%M:%SZ); before: $(stored)"
node /app/service/lib/entry.js compact
status=$?
echo "compact: end $(date -u +%Y-%m-%dT%H:%M:%SZ) after $(( $(date +%s) - started )) s, exit $status; after: $(stored)"
exit $status
