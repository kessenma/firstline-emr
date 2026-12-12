# shellcheck shell=bash disable=SC2034  # variables are used by the scripts that source this
# Shared helpers for the install test scripts. Sourced, not run.
# Runs on the maintainer's Mac/laptop and drives the test server over SSH.

set -euo pipefail

TEST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$TEST_DIR/../../.." && pwd)"

if [ -f "$TEST_DIR/.env.local" ]; then
  # shellcheck disable=SC1091
  . "$TEST_DIR/.env.local"
fi

: "${TEST_SSH_HOST:?Set TEST_SSH_HOST in scripts/install/test/.env.local (see .env.example)}"
TEST_DOMAIN="${TEST_DOMAIN:-testing.firstline.care}"
TEST_PAUSE_MATCH="${TEST_PAUSE_MATCH:-}"
# Everything a test run creates on the server carries this label, and cleanup
# only ever removes things that have it.
TEST_LABEL="firstline-install-test=1"
STATE_DIR="/root/firstline-install-test"

log() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*" >&2; }
die() { log "error: $*"; exit 1; }

# remote: no stdin (-n), so it's safe inside `while read` loops.
# remote_in: passes stdin through, for copying files to the server.
remote() {
  ssh -n -o BatchMode=yes -o ConnectTimeout=15 "$TEST_SSH_HOST" "$@"
}
remote_in() {
  ssh -o BatchMode=yes -o ConnectTimeout=15 "$TEST_SSH_HOST" "$@"
}

# The server's public IPv4, for checking DNS points at it.
server_ip() {
  if [ -n "${TEST_EXPECT_IP:-}" ]; then
    echo "$TEST_EXPECT_IP"
  else
    ssh -G "$TEST_SSH_HOST" | awk '/^hostname /{print $2}'
  fi
}

# "traefik" or "caddy", from the image of Coolify's proxy container.
proxy_kind() {
  local image
  image="$(remote "docker inspect coolify-proxy --format '{{.Config.Image}}'" 2>/dev/null || true)"
  case "$image" in
    *traefik*) echo traefik ;;
    *caddy*) echo caddy ;;
    *) die "no coolify-proxy container found (image: '${image:-none}')" ;;
  esac
}

new_run_dir() {
  local name="$1" dir
  dir="$TEST_DIR/runs/$(date +%Y%m%d-%H%M%S)-$name"
  mkdir -p "$dir"
  echo "$dir"
}

# Hide values that look like secrets before logs are saved.
redact() {
  sed -E \
    -e 's/((PASSWORD|SECRET|TOKEN|KEY|CODE)[A-Z_]*[=:][[:space:]]*)[^[:space:]"]+/\1***/g' \
    -e 's#(postgres(ql)?://[^:]+:)[^@]+@#\1***@#g' \
    -e 's/(Setup code[[:space:]]+)[^[:space:]]+/\1***/'
}
