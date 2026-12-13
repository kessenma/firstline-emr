#!/usr/bin/env bash
# Run phase-3.ts against a test install (Firstline at https://<name>.$TEST_DOMAIN) and the test
# OpenEMR on the same server (remote-up.sh first). The install's database is reached through an
# SSH tunnel to its postgres container, so the database checks run too; NO_DB=1 skips them (the
# script then runs the API-level checks only). Made-up data only.
#
# Usage: TEST_ENV_FILE=<harness .env.local> scripts/openemr-test/e2e/phase-3-test-install.sh t2 [E2E_RESET=remote|skip]
#   Needs TEST_SSH_HOST, TEST_DOMAIN and TEST_DEMO_PASSWORD (the seed's staff password) in the
#   env file. Prints no secret: the database password and the demo password stay in variables.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$DIR/../.." && pwd)"
NAME="${1:?usage: phase-3-test-install.sh <install name>}"
ENV_FILE="${TEST_ENV_FILE:-$REPO_ROOT/scripts/install/test/.env.local}"
[ -f "$ENV_FILE" ] || { echo "env file not found: $ENV_FILE" >&2; exit 1; }
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
: "${TEST_SSH_HOST:?}" "${TEST_DOMAIN:?}" "${TEST_DEMO_PASSWORD:?TEST_DEMO_PASSWORD missing in the env file}"
export TEST_ENV_FILE="$ENV_FILE"
export BASE_URL="https://$NAME.$TEST_DOMAIN" E2E_PASSWORD="$TEST_DEMO_PASSWORD" E2E_RESET="${E2E_RESET:-remote}"
unset DATABASE_URL E2E_SERVER_LOG

remote() { timeout 60 ssh -o BatchMode=yes -o ConnectTimeout=15 "$TEST_SSH_HOST" "$@"; }
SOCK=""
cleanup() { [ -n "$SOCK" ] && ssh -S "$SOCK" -O exit "$TEST_SSH_HOST" 2>/dev/null || true; }
trap cleanup EXIT

if [ "${NO_DB:-}" != "1" ]; then
  pg="$(remote "docker ps -q --filter label=coolify.projectName=firstline-test-$NAME --filter label=com.docker.compose.service=postgres | head -1")"
  [ -n "$pg" ] || { echo "no postgres container for $NAME" >&2; exit 1; }
  ip="$(remote "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' $pg" | awk '{print $1}')"
  # One line per value, read into variables; never echoed.
  { read -r PGU; read -r PGP; read -r PGD; } < <(remote "docker exec $pg sh -c 'printf \"%s\n%s\n%s\n\" \"\$POSTGRES_USER\" \"\$POSTGRES_PASSWORD\" \"\${POSTGRES_DB:-\$POSTGRES_USER}\"'")
  port="$(( 20000 + RANDOM % 20000 ))"
  SOCK="$(mktemp -u "${TMPDIR:-/tmp}/p3e-ssh.XXXXXX")"
  ssh -f -N -M -S "$SOCK" -o BatchMode=yes -o ExitOnForwardFailure=yes -L "127.0.0.1:$port:$ip:5432" "$TEST_SSH_HOST"
  enc="$(PW="$PGP" python3 -c 'import os,urllib.parse;print(urllib.parse.quote(os.environ["PW"],safe=""))')"
  export DATABASE_URL="postgres://$PGU:$enc@127.0.0.1:$port/$PGD"
  unset PGP enc
  echo "database: tunnel to the $NAME postgres container on 127.0.0.1:$port"
fi

"$DIR/remote-run.sh" e2e/phase-3.ts
