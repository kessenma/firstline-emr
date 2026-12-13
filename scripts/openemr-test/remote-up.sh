#!/usr/bin/env bash
# Start the test OpenEMR 8.6.0 on the shared test server, behind Coolify's proxy, and wait
# until https://oemr-<name>.<TEST_DOMAIN>/apis/default/fhir/metadata answers with a valid
# certificate from this machine. Made-up patients only. Stop it with remote-down.sh.
#
# Usage: scripts/openemr-test/remote-up.sh [env-file]
#   env-file (or TEST_ENV_FILE): the install test harness config, scripts/install/test/.env.local
#   by default. Uses TEST_SSH_HOST and TEST_DOMAIN from it.
#   OPENEMR_REMOTE_NAME   host name part after "oemr-" (default: test)
#   OPENEMR_REMOTE_MIN_FREE_MB  refuse to start below this much available memory (default 2000)
#
# Writes .state/remote.env (gitignored, mode 600): OEMR_HOST, OEMR_BASE and the generated admin
# and database passwords. Never print that file.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$DIR/../.." && pwd)"
ENV_FILE="${1:-${TEST_ENV_FILE:-$REPO_ROOT/scripts/install/test/.env.local}}"
[ -f "$ENV_FILE" ] || { echo "env file not found: $ENV_FILE" >&2; exit 1; }
# shellcheck disable=SC1090
. "$ENV_FILE"
: "${TEST_SSH_HOST:?TEST_SSH_HOST missing in $ENV_FILE}" "${TEST_DOMAIN:?TEST_DOMAIN missing in $ENV_FILE}"

PROJECT=fl-openemr-test
RDIR=/root/fl-openemr-test
HOST="oemr-${OPENEMR_REMOTE_NAME:-test}.$TEST_DOMAIN"
MIN_FREE="${OPENEMR_REMOTE_MIN_FREE_MB:-2000}"
STATE="$DIR/.state/remote.env"

log() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*" >&2; }
remote() { timeout "${RT:-120}" ssh -o BatchMode=yes -o ConnectTimeout=15 "$TEST_SSH_HOST" "$@"; }
memory() { remote "free -m | sed -n 1,2p"; }

log "memory before:"; memory
avail="$(remote "free -m | awk '/^Mem:/{print \$7}'")"
if [ "$avail" -lt "$MIN_FREE" ]; then
  log "only ${avail} MiB available on the server (need $MIN_FREE); not starting"; exit 1
fi

# Generate the passwords once per state file; the volumes are new on every start anyway.
mkdir -p "$DIR/.state"
if [ ! -f "$STATE" ] || ! grep -q "^OEMR_HOST=$HOST\$" "$STATE"; then
  umask 077
  {
    echo "OEMR_HOST=$HOST"
    echo "OEMR_BASE=https://$HOST"
    echo "OE_PASS=$(openssl rand -hex 20)"
    echo "MYSQL_PASS=$(openssl rand -hex 20)"
    echo "MYSQL_ROOT_PASS=$(openssl rand -hex 20)"
  } > "$STATE"
fi
chmod 600 "$STATE"

# The compose file and the env file go over stdin; the env file is root-only on the server.
remote "umask 077; mkdir -p $RDIR; cat > $RDIR/docker-compose.yml" < "$DIR/docker-compose.remote.yml"
grep -E '^(OEMR_HOST|OE_PASS|MYSQL_PASS|MYSQL_ROOT_PASS)=' "$STATE" | remote "umask 077; cat > $RDIR/.env"

log "starting $PROJECT (first start pulls the 3.7 GB image)"
RT=900 remote "cd $RDIR && docker compose -p $PROJECT up -d --quiet-pull 2>&1 | tail -5"

log "waiting for the OpenEMR health check (up to 15 minutes)"
deadline=$(( $(date +%s) + ${OPENEMR_TEST_UP_TIMEOUT:-900} ))
while :; do
  status="$(remote "docker inspect -f '{{.State.Status}} {{.State.Health.Status}}' \$(cd $RDIR && docker compose -p $PROJECT ps -aq openemr)" 2>/dev/null || echo "unknown")"
  case "$status" in
    "running healthy") break ;;
    exited*) log "OpenEMR exited"; remote "cd $RDIR && docker compose -p $PROJECT logs --tail 30 openemr" | grep -viE 'pass' >&2; exit 1 ;;
  esac
  if [ "$(date +%s)" -ge "$deadline" ]; then log "timed out (status: $status)"; exit 1; fi
  sleep 10 # poll interval for the health state, not a fixed wait
done
log "OpenEMR is healthy; waiting for HTTPS through the proxy"

# No --insecure: the certificate must be valid (Let's Encrypt can take a minute on a new name).
deadline=$(( $(date +%s) + 300 ))
until body="$(curl -sS --fail --max-time 20 "https://$HOST/apis/default/fhir/metadata" 2>/dev/null)" \
  && printf '%s' "$body" | grep -q '"resourceType":"CapabilityStatement"'; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    log "no CapabilityStatement over HTTPS yet:"; curl -sS -o /dev/null -w '%{http_code}\n' "https://$HOST/apis/default/fhir/metadata" >&2 || true
    exit 1
  fi
  sleep 10
done
log "CapabilityStatement over HTTPS: fhirVersion $(printf '%s' "$body" | sed -nE 's/.*"fhirVersion":"([^"]+)".*/\1/p'), software $(printf '%s' "$body" | sed -nE 's/.*"software":\{"name":"([^"]+)".*/\1/p')"

log "memory with OpenEMR running:"; memory
remote "docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' \$(cd $RDIR && docker compose -p $PROJECT ps -q)"
log "OpenEMR is up: https://$HOST/ (FHIR: /apis/default/fhir). Stop it with remote-down.sh."
