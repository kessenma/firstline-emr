#!/usr/bin/env bash
# Run SQL against the test OpenEMR database (used by the scripts; test stack only).
# Usage: scripts/openemr-test/db.sh "SELECT 1"
# OPENEMR_TEST_PROJECT / OPENEMR_TEST_COMPOSE select the old-image stack (v8-old-image.sh).
set -euo pipefail
cd "$(dirname "$0")"
export COMPOSE_PROJECT_NAME="${OPENEMR_TEST_PROJECT:-fl-openemr-test}"
docker compose -f "${OPENEMR_TEST_COMPOSE:-docker-compose.yml}" exec -T mysql \
  mariadb -uroot -pfl-test-only-root --batch --skip-column-names openemr -e "$1" 2>/dev/null
