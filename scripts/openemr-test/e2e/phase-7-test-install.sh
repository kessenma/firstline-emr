#!/usr/bin/env bash
# Run phase-7.ts (the read-only FHIR API, through the sample client) against a test install
# (Firstline at https://<name>.$TEST_DOMAIN) from this machine: a real outside caller over HTTPS.
# No OpenEMR is needed. The install's database is reached through an SSH tunnel to its postgres
# container (phase-7.ts checks scope, deletion and usage rows there, and moves the run's made-up
# records 15 minutes back instead of waiting out the export overlap). The all-patients client gets
# a pasted key (E2E_KEY_URL=0): the install can't fetch a key set served on this machine. Object
# storage isn't listed from here (the revoke step checks the jobs' marks instead). Afterwards the
# install's web log for the run is searched for the run's made-up names. Made-up data only.
#
# Usage: TEST_ENV_FILE=<harness .env.local> scripts/openemr-test/e2e/phase-7-test-install.sh t2
#   Needs TEST_SSH_HOST, TEST_DOMAIN and TEST_DEMO_PASSWORD (the seed's staff password) in the env
#   file (TEST_DEMO_ENV_FILE: another file holding TEST_DEMO_PASSWORD). The install must have no
#   active API client. Prints no secret. Reseed the install afterwards (seed-test-install.sh).
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$DIR/../.." && pwd)"
NAME="${1:?usage: phase-7-test-install.sh <install name>}"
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
export BASE_URL="https://$NAME.$TEST_DOMAIN" E2E_PASSWORD="$TEST_DEMO_PASSWORD" E2E_KEY_URL=0
unset DATABASE_URL E2E_SERVER_LOG OBJECT_STORAGE_ENDPOINT

remote() { timeout 60 ssh -o BatchMode=yes -o ConnectTimeout=15 "$TEST_SSH_HOST" "$@"; }
SOCK=""
cleanup() { [ -n "$SOCK" ] && ssh -S "$SOCK" -O exit "$TEST_SSH_HOST" 2>/dev/null || true; }
trap cleanup EXIT

container() { remote "docker ps -q --filter label=coolify.projectName=firstline-test-$NAME --filter label=com.docker.compose.service=$1 | head -1"; }
web="$(container web)"
[ -n "$web" ] || { echo "no web container for $NAME" >&2; exit 1; }
pg="$(container postgres)"
[ -n "$pg" ] || { echo "no postgres container for $NAME" >&2; exit 1; }
START="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

ip="$(remote "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' $pg" | awk '{print $1}')"
# One line per value, read into variables; never echoed.
{ read -r PGU; read -r PGP; read -r PGD; } < <(remote "docker exec $pg sh -c 'printf \"%s\n%s\n%s\n\" \"\$POSTGRES_USER\" \"\$POSTGRES_PASSWORD\" \"\${POSTGRES_DB:-\$POSTGRES_USER}\"'")
port="$(( 20000 + RANDOM % 20000 ))"
SOCK="$(mktemp -u "${TMPDIR:-/tmp}/p7e-ssh.XXXXXX")"
ssh -f -N -M -S "$SOCK" -o BatchMode=yes -o ExitOnForwardFailure=yes -L "127.0.0.1:$port:$ip:5432" "$TEST_SSH_HOST"
enc="$(PW="$PGP" python3 -c 'import os,urllib.parse;print(urllib.parse.quote(os.environ["PW"],safe=""))')"
export DATABASE_URL="postgres://$PGU:$enc@127.0.0.1:$port/$PGD"
unset PGP enc
echo "database: tunnel to the $NAME postgres container on 127.0.0.1:$port"

rc=0
(cd "$REPO_ROOT" && bun scripts/openemr-test/e2e/phase-7.ts) || rc=$?

hits="$(remote "docker logs --since $START $web 2>&1 | grep -c Zzp7e || true")"
echo "web log since $START: $hits lines with a made-up name"
[ "$hits" = "0" ] || rc=1
exit "$rc"
