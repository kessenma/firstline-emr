#!/usr/bin/env bash
# Run one of the TypeScript scripts against the test OpenEMR on the test server (after
# remote-up.sh). Keys, tokens and results go to .state/remote/, apart from the local stack's.
#
# Usage: scripts/openemr-test/remote-run.sh <script.ts> [args]   e.g. remote-run.sh verify.ts --no-fixture
#   TEST_ENV_FILE: the harness config (default scripts/install/test/.env.local), for TEST_SSH_HOST.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$DIR/../.." && pwd)"
ENV_FILE="${TEST_ENV_FILE:-$REPO_ROOT/scripts/install/test/.env.local}"
STATE="$DIR/.state/remote.env"
[ -f "$ENV_FILE" ] || { echo "env file not found: $ENV_FILE" >&2; exit 1; }
[ -f "$STATE" ] || { echo "no $STATE: run remote-up.sh first" >&2; exit 1; }
script="${1:?usage: remote-run.sh <script.ts> [args]}"; shift
# shellcheck disable=SC1090
. "$ENV_FILE"
# shellcheck disable=SC1090
. "$STATE"
OPENEMR_TEST_SSH_HOST="$TEST_SSH_HOST" OPENEMR_TEST_BASE="$OEMR_BASE" OPENEMR_TEST_ADMIN_PASS="$OE_PASS" \
  OPENEMR_TEST_STATE=remote exec bun "$DIR/$script" "$@"
