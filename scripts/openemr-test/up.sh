#!/usr/bin/env bash
# Start the local test OpenEMR and wait until it answers its readiness check.
# Usage: scripts/openemr-test/up.sh            (first boot takes several minutes)
set -euo pipefail
cd "$(dirname "$0")"

export COMPOSE_PROJECT_NAME=fl-openemr-test
HTTPS_PORT="${OPENEMR_TEST_HTTPS_PORT:-9380}"
TIMEOUT_S="${OPENEMR_TEST_UP_TIMEOUT:-900}"

docker compose up -d

echo "Waiting for OpenEMR to be healthy (up to ${TIMEOUT_S}s)..."
start=$(date +%s)
while true; do
  cid=$(docker compose ps -q openemr)
  status=$(docker inspect -f '{{.State.Health.Status}}' "$cid" 2>/dev/null || echo starting)
  if [[ "$status" == "healthy" ]]; then
    break
  fi
  if [[ "$(docker inspect -f '{{.State.Status}}' "$cid")" == "exited" ]]; then
    echo "OpenEMR container exited. Last log lines:" >&2
    docker compose logs --tail 40 openemr >&2
    exit 1
  fi
  if (( $(date +%s) - start > TIMEOUT_S )); then
    echo "Timed out waiting for OpenEMR (status: $status)." >&2
    docker compose logs --tail 40 openemr >&2
    exit 1
  fi
  sleep 5 # poll interval for the health state above, not a fixed wait
done

# The API answers only after the entrypoint has applied the OPENEMR_SETTING_* globals.
curl -ks --fail "https://localhost:${HTTPS_PORT}/apis/default/fhir/metadata" -o /dev/null
echo "OpenEMR is up: https://localhost:${HTTPS_PORT}/ (FHIR: /apis/default/fhir)"
