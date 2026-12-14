#!/usr/bin/env bash
# Run phase-6.ts (automatic sending) against a test install (Firstline at https://<name>.$TEST_DOMAIN)
# and the test OpenEMR on the same server, as phase-4-test-install.sh does. The ticks come from
# the install's own notifications server: this script checks its container runs and that its
# /health lists openemr_auto_send, before and after; phase-6.ts then runs with no notifications
# server of its own (the steps that stop it, and OpenEMR unreachable, are local-only and skipped).
# The install's database is reached through an SSH tunnel to its postgres container (phase-6.ts
# needs it: the settings row's quiet time and cap are shortened there for the run and put back).
# With REMOTE_UP=1 the test OpenEMR is started first (remote-up.sh, register-clients.ts, seed.ts)
# and always stopped at the end (remote-down.sh). Afterwards the install's web and notifications
# logs for the run are searched for the run's made-up names. Made-up data only.
#
# Usage: TEST_ENV_FILE=<harness .env.local> [REMOTE_UP=1] scripts/openemr-test/e2e/phase-6-test-install.sh t2
#   Needs TEST_SSH_HOST, TEST_DOMAIN and TEST_DEMO_PASSWORD (the seed's staff password) in the env
#   file (TEST_DEMO_ENV_FILE: another file holding TEST_DEMO_PASSWORD). Prints no secret: the
#   database password and the demo password stay in variables. Reseed the install afterwards
#   (seed-test-install.sh), which also leaves automatic sending off (no connection).
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$DIR/../.." && pwd)"
NAME="${1:?usage: phase-6-test-install.sh <install name>}"
ENV_FILE="${TEST_ENV_FILE:-$REPO_ROOT/scripts/install/test/.env.local}"
[ -f "$ENV_FILE" ] || { echo "env file not found: $ENV_FILE" >&2; exit 1; }
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
if [ -n "${TEST_DEMO_ENV_FILE:-}" ]; then
  # shellcheck disable=SC1090
  TEST_DEMO_PASSWORD="$(. "$TEST_DEMO_ENV_FILE"; printf '%s' "${TEST_DEMO_PASSWORD:-}")"
fi
set +a
: "${TEST_SSH_HOST:?}" "${TEST_DOMAIN:?}" "${TEST_DEMO_PASSWORD:?TEST_DEMO_PASSWORD missing in the env file}"
export TEST_ENV_FILE="$ENV_FILE"
export BASE_URL="https://$NAME.$TEST_DOMAIN" E2E_PASSWORD="$TEST_DEMO_PASSWORD"
unset DATABASE_URL E2E_SERVER_LOG E2E_TICKER_BIN E2E_TICKER_LOG E2E_DOWN_FLAG FIRSTLINE_SERVICE_KEY

remote() { timeout 60 ssh -o BatchMode=yes -o ConnectTimeout=15 "$TEST_SSH_HOST" "$@"; }
SOCK=""
cleanup() {
  [ -n "$SOCK" ] && ssh -S "$SOCK" -O exit "$TEST_SSH_HOST" 2>/dev/null || true
  if [ "${REMOTE_UP:-}" = "1" ]; then "$DIR/remote-down.sh" "$ENV_FILE" || echo "remote-down.sh failed: run it by hand" >&2; fi
}
trap cleanup EXIT

container() { remote "docker ps -q --filter label=coolify.projectName=firstline-test-$NAME --filter label=com.docker.compose.service=$1 | head -1"; }
# The notifications server's /health: overall status and the automatic-sending component only.
notif_health() {
  remote "docker exec $1 wget -qO- http://localhost:8080/health" |
    python3 -c 'import json,sys; h=json.load(sys.stdin); print(h.get("status"), (h.get("components") or {}).get("openemr_auto_send", "missing"))'
}

nc="$(container notifications-server)"
[ -n "$nc" ] || { echo "no notifications-server container for $NAME" >&2; exit 1; }
web="$(container web)"
[ -n "$web" ] || { echo "no web container for $NAME" >&2; exit 1; }
read -r st comp < <(notif_health "$nc")
echo "notifications server: running; /health $st, openemr_auto_send $comp"
[ "$comp" != "missing" ] || { echo "the install's notifications server has no openemr_auto_send component (older image?)" >&2; exit 1; }
START="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

if [ "${REMOTE_UP:-}" = "1" ]; then
  "$DIR/remote-up.sh" "$ENV_FILE"
  "$DIR/remote-run.sh" register-clients.ts
  "$DIR/remote-run.sh" seed.ts
fi

pg="$(container postgres)"
[ -n "$pg" ] || { echo "no postgres container for $NAME" >&2; exit 1; }
ip="$(remote "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' $pg" | awk '{print $1}')"
# One line per value, read into variables; never echoed.
{ read -r PGU; read -r PGP; read -r PGD; } < <(remote "docker exec $pg sh -c 'printf \"%s\n%s\n%s\n\" \"\$POSTGRES_USER\" \"\$POSTGRES_PASSWORD\" \"\${POSTGRES_DB:-\$POSTGRES_USER}\"'")
port="$(( 20000 + RANDOM % 20000 ))"
SOCK="$(mktemp -u "${TMPDIR:-/tmp}/p6e-ssh.XXXXXX")"
ssh -f -N -M -S "$SOCK" -o BatchMode=yes -o ExitOnForwardFailure=yes -L "127.0.0.1:$port:$ip:5432" "$TEST_SSH_HOST"
enc="$(PW="$PGP" python3 -c 'import os,urllib.parse;print(urllib.parse.quote(os.environ["PW"],safe=""))')"
export DATABASE_URL="postgres://$PGU:$enc@127.0.0.1:$port/$PGD"
unset PGP enc
echo "database: tunnel to the $NAME postgres container on 127.0.0.1:$port"

rc=0
"$DIR/remote-run.sh" e2e/phase-6.ts || rc=$?

read -r st comp < <(notif_health "$nc")
echo "notifications server after the run: /health $st, openemr_auto_send $comp"
ticks="$(remote "docker logs --since $START $nc 2>&1 | grep -c 'Automatic sending' || true")"
hits="$(remote "{ docker logs --since $START $nc; docker logs --since $START $web; } 2>&1 | grep -c Zzp6d || true")"
echo "logs since $START: $ticks automatic-sending lines from the notifications server; $hits lines with a made-up name (web + notifications)"
[ "$hits" = "0" ] || rc=1
exit "$rc"
