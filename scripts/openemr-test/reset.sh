#!/usr/bin/env bash
# Throw away the test OpenEMR (containers, volumes, .state/) so the next up.sh starts clean.
# Usage: scripts/openemr-test/reset.sh
set -euo pipefail
cd "$(dirname "$0")"
export COMPOSE_PROJECT_NAME=fl-openemr-test
docker compose down --volumes --remove-orphans
rm -rf .state
echo "Reset done. Run up.sh to start a fresh server."
