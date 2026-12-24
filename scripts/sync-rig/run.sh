#!/usr/bin/env bash
# The sync rig in one command: a local stack of its own (Postgres + PowerSync + the web app),
# then the rig. Scratch use only, made-up data. See README.md.
#
#   scripts/sync-rig/run.sh                    the fixed small set (smoke)
#   scripts/sync-rig/run.sh run --seeds 1-50   random scenarios
#   scripts/sync-rig/run.sh replay 17          one seed again
#   scripts/sync-rig/run.sh cases              the named regression scenarios
#   scripts/sync-rig/run.sh down               stop the stack (prints what is left to remove)
#
# Settings (environment, all optional):
#   RIG_STACK      stack number 1..9: Postgres 5610+n, PowerSync 6610+n, web 3610+n,
#                  container fl-syncrig-<n>, database syncrig_<n>          default 1
#   RIG_PG_PORT_BASE, RIG_SYNC_PORT_BASE, RIG_WEB_PORT_BASE, RIG_CONTAINER_PREFIX
#                  other port bases / container prefix (src/stack.ts reads the same)
#   RIG_STATE_DIR  where the stack and the runs live                       default ${TMPDIR:-/tmp}/fl-sync-rig
#   RIG_FRESH=1    rebuild the stack's database first
#
# Needs: bun, pnpm deps of apps/web and apps/mobile installed, Docker, Postgres 15+ binaries
# (see scripts/openemr-test/powersync/README.md), and on macOS Homebrew's sqlite.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
N="${RIG_STACK:-1}"
export RIG_STACK="$N"
export RIG_STATE_DIR="${RIG_STATE_DIR:-${TMPDIR:-/tmp}/fl-sync-rig}"
RIG_STATE_DIR="${RIG_STATE_DIR%/}"
STATE="$RIG_STATE_DIR/stack$N"
WEB_PORT=$((${RIG_WEB_PORT_BASE:-3610} + N))

export PS_STATE_DIR="$STATE"
export PS_PG_PORT=$((${RIG_PG_PORT_BASE:-5610} + N))
export PS_DB="syncrig_$N"
export PS_PORT=$((${RIG_SYNC_PORT_BASE:-6610} + N))
export PS_WEB_PORT="$WEB_PORT"
export PS_CONTAINER="${RIG_CONTAINER_PREFIX:-fl-syncrig-}$N"
unset NODE_ENV

web_pid() {
  local pid
  for pid in $(pgrep -f "next dev --webpack -p $WEB_PORT" 2>/dev/null || true); do
    echo "$pid"
  done
}

if [[ "${1:-}" == "down" ]]; then
  for pid in $(web_pid); do
    cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')"
    if [[ "$cwd" == "$ROOT/apps/web" ]]; then kill "$pid" && echo "Stopped the web dev server (pid $pid)"; fi
  done
  bash "$ROOT/scripts/openemr-test/powersync/down.sh"
  exit 0
fi

mkdir -p "$RIG_STATE_DIR"
# The rig is a pnpm workspace package (its @powersync/node is in pnpm-lock.yaml).
INSTALL="pnpm install --frozen-lockfile --filter web... --filter mobile... --filter firstline-sync-rig"
if [[ ! -d "$ROOT/apps/web/node_modules" || ! -d "$ROOT/apps/mobile/node_modules" ]]; then
  echo "Install the app dependencies first: $INSTALL" >&2
  exit 1
fi
if [[ ! -d "$HERE/node_modules/@powersync/node" ]]; then
  echo "Install the rig's dependency first: $INSTALL" >&2
  exit 1
fi

# 1. The stack: Postgres, the database, the PowerSync container.
if [[ "${RIG_FRESH:-0}" == 1 ]]; then
  bash "$ROOT/scripts/openemr-test/powersync/up.sh" --fresh
elif ! curl -fs "http://127.0.0.1:$PS_PORT/probes/liveness" >/dev/null 2>&1 || [[ ! -f "$STATE/web.env" ]]; then
  bash "$ROOT/scripts/openemr-test/powersync/up.sh"
fi

# 2. The web app (a dev server from this checkout, with the stack's settings).
if ! curl -fs "http://127.0.0.1:$WEB_PORT/api/health" >/dev/null 2>&1; then
  if [[ -z "$(web_pid)" ]]; then
    (
      cd "$ROOT/apps/web"
      # shellcheck disable=SC1091
      source "$STATE/web.env"
      # The rig creates many accounts and sessions from one address.
      nohup node ./node_modules/next/dist/bin/next dev --webpack -p "$WEB_PORT" >"$STATE/web.log" 2>&1 &
    )
    echo "Started the web dev server on $WEB_PORT (log: $STATE/web.log)"
  fi
  echo "Waiting for the web app ..."
  ok=0
  for _ in $(seq 1 90); do
    if curl -fs "http://127.0.0.1:$WEB_PORT/api/health" >/dev/null 2>&1; then ok=1; break; fi
    sleep 2 # poll interval for the health check above
  done
  if [[ $ok != 1 ]]; then echo "The web app did not answer; see $STATE/web.log" >&2; exit 1; fi
fi

# 3. The rig.
cd "$HERE"
if [[ $# -eq 0 ]]; then set -- smoke; fi
exec bun rig.ts "$@"
