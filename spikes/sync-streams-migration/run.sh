#!/bin/sh
# One command for the whole spike (about 20 minutes on a busy Mac):
#   ./run.sh            converter, database, every phase, then tears the stack down
#   KEEP=1 ./run.sh     the same, but leaves the stack up (then: node run.mjs <phase>)
#   ./run.sh down       tear down only
# Needs Docker, Node 22.5+, bun, psql, and `corepack pnpm install --filter web...` done in this
# checkout (setup.sh runs apps/web's own migration and seed scripts).
set -eu
cd "$(dirname "$0")"
export PATH="${NODE_BIN:-/Users/ke/.hermes/tools/node-26.12.1-darwin-arm64/bin}:$HOME/.bun/bin:/opt/homebrew/bin:$PATH"

teardown() {
  docker compose --profile svc --profile mongo --profile prod down -v --remove-orphans >/dev/null 2>&1 || true
  docker image rm pss-prod:rules pss-prod:streams >/dev/null 2>&1 || true
  echo "left over (should be empty):"
  docker ps -a --filter name=pss- --format '  container {{.Names}}'
  docker volume ls --filter name=pss- --format '  volume {{.Name}}'
  docker network ls --filter name=pss- --format '  network {{.Name}}'
  docker image ls 'pss-prod' --format '  image {{.Repository}}:{{.Tag}}'
}
if [ "${1:-}" = down ]; then teardown; exit 0; fi
[ "${KEEP:-0}" = 1 ] || trap teardown EXIT

mkdir -p .run results
rm -f results/results.json results/run.log
./cli/migrate.sh
[ -d client/node_modules/@powersync/node ] || (cd client && npm install --no-package-lock --no-audit --no-fund >/dev/null)
./setup.sh
node run.mjs candidate validate equiv quoted named values shapes limits storage
node run.mjs switch
PSS_BULK="${PSS_BULK:-150000}" node run.mjs switch
