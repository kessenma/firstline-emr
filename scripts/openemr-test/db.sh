#!/usr/bin/env bash
# Run SQL against the test OpenEMR database (used by the scripts; test stack only).
# Usage: scripts/openemr-test/db.sh "SELECT 1"
# OPENEMR_TEST_PROJECT / OPENEMR_TEST_COMPOSE select the old-image stack (v8-old-image.sh).
# OPENEMR_TEST_SSH_HOST (set by remote-run.sh) runs it against the stack on the test server; the
# SQL goes over stdin and the root password is read inside the container.
set -euo pipefail
cd "$(dirname "$0")"
if [[ -n "${OPENEMR_TEST_SSH_HOST:-}" ]]; then
  printf '%s' "$1" | timeout 60 ssh -o BatchMode=yes -o ConnectTimeout=15 "$OPENEMR_TEST_SSH_HOST" \
    "cd /root/fl-openemr-test && docker compose -p fl-openemr-test exec -T mysql sh -c 'mariadb -uroot -p\"\$MYSQL_ROOT_PASSWORD\" --batch --skip-column-names openemr' 2>/dev/null"
  exit
fi
export COMPOSE_PROJECT_NAME="${OPENEMR_TEST_PROJECT:-fl-openemr-test}"
docker compose -f "${OPENEMR_TEST_COMPOSE:-docker-compose.yml}" exec -T mysql \
  mariadb -uroot -pfl-test-only-root --batch --skip-column-names openemr -e "$1" 2>/dev/null
