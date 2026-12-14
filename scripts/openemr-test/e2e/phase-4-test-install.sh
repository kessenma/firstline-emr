#!/usr/bin/env bash
# Run phase-4.ts against a test install (Firstline at https://<name>.$TEST_DOMAIN) and the test
# OpenEMR on the same server, as phase-3-test-install.sh does. The install's database is reached
# through an SSH tunnel to its postgres container, so the database checks run too; NO_DB=1 skips
# them. phase-4.ts never resets OpenEMR; with REMOTE_UP=1 this script starts the test OpenEMR first
# (remote-up.sh, register-clients.ts, seed.ts) and always stops it at the end (remote-down.sh).
# Made-up data only.
#
# Usage: TEST_ENV_FILE=<harness .env.local> [REMOTE_UP=1] scripts/openemr-test/e2e/phase-4-test-install.sh t2
#   Needs TEST_SSH_HOST, TEST_DOMAIN and TEST_DEMO_PASSWORD (the seed's staff password) in the env
#   file (TEST_DEMO_ENV_FILE: another file holding TEST_DEMO_PASSWORD). E2E_FRESH_DATABASE_URL (a
#   local empty database) is passed through for the import check. The install's LiveKit keys are
#   not read: the call's visit is finished through the visit route (the script says so). Prints no
#   secret: the database password and the demo password stay in variables.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$DIR/../.." && pwd)"
NAME="${1:?usage: phase-4-test-install.sh <install name>}"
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
unset DATABASE_URL E2E_SERVER_LOG LIVEKIT_API_KEY LIVEKIT_API_SECRET

remote() { timeout 60 ssh -o BatchMode=yes -o ConnectTimeout=15 "$TEST_SSH_HOST" "$@"; }
SOCK=""
cleanup() {
  [ -n "$SOCK" ] && ssh -S "$SOCK" -O exit "$TEST_SSH_HOST" 2>/dev/null || true
  if [ "${REMOTE_UP:-}" = "1" ]; then "$DIR/remote-down.sh" "$ENV_FILE" || echo "remote-down.sh failed: run it by hand" >&2; fi
}
trap cleanup EXIT

if [ "${REMOTE_UP:-}" = "1" ]; then
  "$DIR/remote-up.sh" "$ENV_FILE"
  "$DIR/remote-run.sh" register-clients.ts
  "$DIR/remote-run.sh" seed.ts
fi

if [ "${NO_DB:-}" != "1" ]; then
  pg="$(remote "docker ps -q --filter label=coolify.projectName=firstline-test-$NAME --filter label=com.docker.compose.service=postgres | head -1")"
  [ -n "$pg" ] || { echo "no postgres container for $NAME" >&2; exit 1; }
  ip="$(remote "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' $pg" | awk '{print $1}')"
  # One line per value, read into variables; never echoed.
  { read -r PGU; read -r PGP; read -r PGD; } < <(remote "docker exec $pg sh -c 'printf \"%s\n%s\n%s\n\" \"\$POSTGRES_USER\" \"\$POSTGRES_PASSWORD\" \"\${POSTGRES_DB:-\$POSTGRES_USER}\"'")
  port="$(( 20000 + RANDOM % 20000 ))"
  SOCK="$(mktemp -u "${TMPDIR:-/tmp}/p4e-ssh.XXXXXX")"
  ssh -f -N -M -S "$SOCK" -o BatchMode=yes -o ExitOnForwardFailure=yes -L "127.0.0.1:$port:$ip:5432" "$TEST_SSH_HOST"
  enc="$(PW="$PGP" python3 -c 'import os,urllib.parse;print(urllib.parse.quote(os.environ["PW"],safe=""))')"
  export DATABASE_URL="postgres://$PGU:$enc@127.0.0.1:$port/$PGD"
  unset PGP enc
  echo "database: tunnel to the $NAME postgres container on 127.0.0.1:$port"
fi

"$DIR/remote-run.sh" e2e/phase-4.ts
