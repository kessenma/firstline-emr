#!/usr/bin/env bash
# Stop the test OpenEMR on the shared test server and delete its containers and volumes.
# Touches only compose project "fl-openemr-test". Phase 3 starts it again with remote-up.sh.
#
# Usage: scripts/openemr-test/remote-down.sh [env-file]
#   env-file (or TEST_ENV_FILE): scripts/install/test/.env.local by default (TEST_SSH_HOST).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$DIR/../.." && pwd)"
ENV_FILE="${1:-${TEST_ENV_FILE:-$REPO_ROOT/scripts/install/test/.env.local}}"
[ -f "$ENV_FILE" ] || { echo "env file not found: $ENV_FILE" >&2; exit 1; }
# shellcheck disable=SC1090
. "$ENV_FILE"
: "${TEST_SSH_HOST:?TEST_SSH_HOST missing in $ENV_FILE}"

PROJECT=fl-openemr-test
RDIR=/root/fl-openemr-test

log() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*" >&2; }
remote() { timeout "${RT:-180}" ssh -o BatchMode=yes -o ConnectTimeout=15 "$TEST_SSH_HOST" "$@"; }

log "memory before:"; remote "free -m | sed -n 1,2p"
# down -v needs the compose file for the volume names; fall back to the project label.
remote "if [ -f $RDIR/docker-compose.yml ]; then
    cd $RDIR && docker compose -p $PROJECT down -v --remove-orphans 2>&1 | tail -15
  else
    ids=\$(docker ps -aq --filter label=com.docker.compose.project=$PROJECT)
    [ -z \"\$ids\" ] || docker rm -f \$ids
    vols=\$(docker volume ls -q --filter label=com.docker.compose.project=$PROJECT)
    [ -z \"\$vols\" ] || docker volume rm \$vols
  fi
  rm -rf $RDIR"
left="$(remote "docker ps -aq --filter label=com.docker.compose.project=$PROJECT; docker volume ls -q --filter label=com.docker.compose.project=$PROJECT")"
[ -z "$left" ] || { log "still present: $left"; exit 1; }
log "removed $PROJECT (containers, volumes, server files)"
log "memory after:"; remote "free -m | sed -n 1,2p"
log "running containers:"; remote "docker ps --format '{{.Names}}\t{{.Status}}' | sort"
