#!/bin/sh
# One command: ./run.sh  (or ./run.sh <phase ...> to rerun some; see run.mjs)
# Starts the psart stack, runs the checks, writes results/, and always tears the stack down.
set -eu
cd "$(dirname "$0")"
# Node >= 22.5 (node:sqlite for the check-6 client). Kyle's Mac keeps it off PATH:
export PATH="${NODE_BIN:-/Users/ke/.hermes/tools/node-26.12.1-darwin-arm64/bin}:$PATH"
[ -d client6/node_modules/@powersync/node ] || (cd client6 && npm install --no-package-lock --no-audit --no-fund)
if [ $# -eq 0 ]; then rm -rf results; fi
teardown() {
  docker compose --profile second down -v --remove-orphans >/dev/null 2>&1 || true
  echo "left over (should be empty):"
  docker ps -a --filter name=psart- --format '  container {{.Names}}'
  docker volume ls --filter name=psart- --format '  volume {{.Name}}'
  docker network ls --filter name=psart- --format '  network {{.Name}}'
}
trap teardown EXIT
node run.mjs "$@"
