#!/usr/bin/env bash
# Stop the local test OpenEMR. Keeps its volumes (data) unless --volumes is given.
# Usage: scripts/openemr-test/down.sh [--volumes]
set -euo pipefail
cd "$(dirname "$0")"
export COMPOSE_PROJECT_NAME=fl-openemr-test
if [[ "${1:-}" == "--volumes" ]]; then
  docker compose down --volumes
else
  docker compose down
fi
