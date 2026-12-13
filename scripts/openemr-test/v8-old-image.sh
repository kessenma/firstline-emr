#!/usr/bin/env bash
# V8: bring up the oldest 7.0.x image (openemr/openemr:7.0.0), seed it with the same made-up
# patients, run a system-level bulk export, record the result in .state/v8.json and write the
# fixture to apps/web/lib/fhir/__fixtures__/openemr-7.0.x/. Removes the stack (and its volumes)
# when done. Stop the 8.6.0 stack first if memory is short (down.sh).
# Usage: scripts/openemr-test/v8-old-image.sh
set -euo pipefail
cd "$(dirname "$0")"
export OPENEMR_TEST_PROJECT=fl-openemr-test-v7 OPENEMR_TEST_COMPOSE=docker-compose.v7.yml
export COMPOSE_PROJECT_NAME=$OPENEMR_TEST_PROJECT
export OPENEMR_TEST_HTTPS_PORT=9382 OPENEMR_TEST_HTTP_PORT=8382 OPENEMR_TEST_STATE=v7
cleanup() { docker compose -f "$OPENEMR_TEST_COMPOSE" down --volumes >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker compose -f "$OPENEMR_TEST_COMPOSE" up -d
echo "Waiting for OpenEMR 7.0.0 to finish its first boot..."
start=$(date +%s)
until curl -ks --fail -o /dev/null https://localhost:9382/interface/login/login.php?site=default; do
  if (( $(date +%s) - start > 1500 )); then echo "Timed out waiting for 7.0.0" >&2; exit 1; fi
  sleep 10 # poll interval
done
# 7.0.0's entrypoint has no OPENEMR_SETTING_* support: set the API globals in the database.
./db.sh "UPDATE globals SET gl_value='1' WHERE gl_name IN ('rest_api','rest_fhir_api','rest_system_scopes_api');
UPDATE globals SET gl_value='https://localhost:9382' WHERE gl_name='site_addr_oath';"
bun register-clients.ts
bun seed.ts
bun v8.ts
