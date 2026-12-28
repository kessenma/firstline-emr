#!/usr/bin/env bash
# The sync rig's pull request check: .github/workflows/sync-rig.yml runs this file after it
# has set up pnpm, Node and Bun, and it runs the same way from a clean local checkout.
#
#   scripts/sync-rig/ci.sh
#
# 1. installs what the rig needs (web, mobile, the rig; frozen lockfile),
# 2. builds a fresh stack: its own Postgres, the PowerSync container, a web dev server,
# 3. runs the fixed small set (run.sh with no arguments: every case plus three short seeds),
# 4. always takes the stack down again and removes the container.
#
# Exit code: the rig's. 0 = every case as expected and no seed failed in a new way (causes in
# findings.json count as known). Settings: RIG_STATE_DIR (default $RUNNER_TEMP or $TMPDIR),
# RIG_STACK and the RIG_*_PORT_BASE / RIG_CONTAINER_PREFIX settings of run.sh,
# RIG_CI_SKIP_INSTALL=1 when the dependencies are already installed.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
export RIG_STACK="${RIG_STACK:-1}"
export RIG_STATE_DIR="${RIG_STATE_DIR:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}/sync-rig}"
RIG_STATE_DIR="${RIG_STATE_DIR%/}"
CONTAINER="${RIG_CONTAINER_PREFIX:-fl-syncrig-}$RIG_STACK"
mkdir -p "$RIG_STATE_DIR"

# Postgres binaries: Ubuntu runners keep them under /usr/lib/postgresql/<version>/bin.
if [[ -z "${PG_BIN:-}" ]] && ! command -v initdb >/dev/null; then
  for dir in /usr/lib/postgresql/*/bin; do
    if [[ -x "$dir/initdb" ]]; then PG_BIN="$dir"; fi
  done
  export PG_BIN
fi

if [[ "$(uname -s)" == Linux ]]; then
  # Postgres and initdb need a locale that exists on the machine.
  if ! locale -a 2>/dev/null | grep -qi '^en_US\.utf-\?8$'; then export LC_ALL=C.UTF-8 LANG=C.UTF-8; fi
  # The PowerSync container reaches the host's Postgres through Docker's bridge (up.sh
  # names the host host.docker.internal = the bridge's gateway), not through loopback.
  gateway="$(docker network inspect bridge -f '{{(index .IPAM.Config 0).Gateway}}')"
  subnet="$(docker network inspect bridge -f '{{(index .IPAM.Config 0).Subnet}}')"
  export PS_PG_LISTEN="127.0.0.1,$gateway" PS_PG_HBA_NET="$subnet"
fi

if [[ "${RIG_CI_SKIP_INSTALL:-0}" != 1 ]]; then
  (cd "$ROOT" && pnpm install --frozen-lockfile --filter 'web...' --filter 'mobile...' --filter firstline-sync-rig)
fi

# shellcheck disable=SC2329 # called by the trap below
cleanup() {
  "$HERE/run.sh" down || true
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

started=$(date +%s)
code=0
RIG_FRESH=1 "$HERE/run.sh" 2>&1 | tee "$RIG_STATE_DIR/smoke.log" || code=$?
echo "The fixed set took $(($(date +%s) - started)) s (stack, web server and rig), exit code $code."

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### Sync rig, fixed small set"
    echo
    echo '```'
    grep -E '^(ok|known|FAIL) |scenario\(s\):|refuses to start' "$RIG_STATE_DIR/smoke.log" || true
    echo '```'
  } >>"$GITHUB_STEP_SUMMARY"
fi
exit "$code"
