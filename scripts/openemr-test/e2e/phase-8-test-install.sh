#!/usr/bin/env bash
# Phase 8 on a test install (Firstline at https://<name>.$TEST_DOMAIN): the `firstline` command
# line on both sides of the server, as an admin would use it. Keys are made through the admin
# route over HTTPS with the seed admin (phase-8-keys.ts); each pairing code goes to the CLI on
# stdin, never as an option, and is deleted right after.
#
# Server side: `docker exec -i <web> firstline login` (the wrapper in the image talks to the
#   container's own port while the key names the public address), `doctor`, then
#   `firstline export all --out -` into a file on the host, checked here (a zip whose files have
#   the job's line counts) and removed from the host; `logout`.
# Laptop side: /cli/firstline.mjs downloaded without signing in (the same bytes as the image's
#   copy), `login`, `whoami`, `doctor`, `export all --out x.zip` over HTTPS (same checks),
#   `logout`.
# Afterwards both keys are revoked through the admin route as well and must list as revoked, and
#   the install's web log for the run must hold no `flc_` token. No OpenEMR needed; nothing is
#   imported or changed on the install apart from the two keys and two export jobs.
#
# Usage: TEST_ENV_FILE=<harness .env.local> scripts/openemr-test/e2e/phase-8-test-install.sh t2
#   Needs TEST_SSH_HOST, TEST_DOMAIN and TEST_DEMO_PASSWORD (the seed's staff password) in the env
#   file (TEST_DEMO_ENV_FILE: another file holding TEST_DEMO_PASSWORD), and node 20+ and unzip on
#   this machine. Prints no secret. Reseed the install afterwards (seed-test-install.sh).
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$DIR/../.." && pwd)"
NAME="${1:?usage: phase-8-test-install.sh <install name>}"
ENV_FILE="${TEST_ENV_FILE:-$REPO_ROOT/scripts/install/test/.env.local}"
[ -f "$ENV_FILE" ] || { echo "env file not found: $ENV_FILE" >&2; exit 1; }
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
if [ -n "${TEST_DEMO_ENV_FILE:-}" ]; then
  # shellcheck disable=SC1090
  TEST_DEMO_PASSWORD="$(. "$TEST_DEMO_ENV_FILE"; printf '%s' "${TEST_DEMO_PASSWORD:-}")"
fi
set +a
: "${TEST_SSH_HOST:?}" "${TEST_DOMAIN:?}" "${TEST_DEMO_PASSWORD:?TEST_DEMO_PASSWORD missing in the env file}"
export BASE_URL="https://$NAME.$TEST_DOMAIN" E2E_PASSWORD="$TEST_DEMO_PASSWORD"
KEYS="bun $REPO_ROOT/scripts/openemr-test/e2e/phase-8-keys.ts"

remote() { timeout 120 ssh -o BatchMode=yes -o ConnectTimeout=15 "$TEST_SSH_HOST" "$@"; }
RUN="$(date +%s)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/phase-8-ti.XXXXXX")"
chmod 700 "$WORK"
REMOTE_ZIP="/tmp/firstline-p8-$RUN.zip"
SERVER_KEY=""
LAPTOP_KEY=""
cleanup() {
  rm -f "$WORK"/code-* 2>/dev/null || true
  remote "rm -f $REMOTE_ZIP" 2>/dev/null || true
  # The keys are revoked even when a step failed (an extra revoke of a revoked key is harmless).
  # Unquoted on purpose: a key that was never made drops out.
  # shellcheck disable=SC2086
  [ -n "$SERVER_KEY$LAPTOP_KEY" ] && $KEYS revoke $SERVER_KEY $LAPTOP_KEY >/dev/null 2>&1 || true
}
trap cleanup EXIT

passed=0
failed=0
pass() { passed=$((passed + 1)); echo "PASS  $1"; }
fail() { failed=$((failed + 1)); echo "FAIL  $1: $2"; }

# One field of the CLI's --json answer (a dotted path), or "" when missing. Exits 1 when the
# text isn't one JSON object whose cli.exitCode is $2.
jfield() {
  python3 -c '
import json, sys
text, code, path = sys.argv[1].strip(), int(sys.argv[2]), sys.argv[3]
try:
    o = json.loads(text)
except Exception:
    sys.exit("not one JSON object")
if o.get("cli", {}).get("exitCode") != code:
    sys.exit("cli.exitCode %r, exit code %d" % (o.get("cli", {}).get("exitCode"), code))
for p in path.split(".") if path else []:
    o = o.get(p) if isinstance(o, dict) else (o[int(p)] if isinstance(o, list) and p.isdigit() and int(p) < len(o) else None)
print("" if o is None else (json.dumps(o) if isinstance(o, (dict, list, bool)) else o))
' "$1" "$2" "$3"
}

# A zip's files have the lines the export job counted: <zip> <job counts as JSON>.
zip_matches_counts() {
  python3 -c '
import json, sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
bad = z.testzip()
if bad: sys.exit("damaged member " + bad)
lines = {n.rsplit(".", 1)[0]: sum(1 for l in z.read(n).decode().splitlines() if l.strip()) for n in z.namelist()}
counts = json.loads(sys.argv[2])
wrong = {t: (lines.get(t, 0), c) for t, c in counts.items() if lines.get(t, 0) != c}
if wrong or not lines.get("Patient"): sys.exit("lines vs counts: %r" % wrong)
print("%d lines in %d files" % (sum(lines.values()), len(lines)))
' "$1" "$2"
}

web="$(remote "docker ps -q --filter label=coolify.projectName=firstline-test-$NAME --filter label=com.docker.compose.service=web | head -1")"
[ -n "$web" ] || { echo "no web container for $NAME" >&2; exit 1; }
START="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "install: $BASE_URL (web container ${web:0:12})"

# ---------- server side: docker exec <web> firstline ----------

step="server: firstline in the web image, login with a code on stdin (key made over HTTPS)"
if SERVER_KEY="$($KEYS make "Zz p8f server $RUN" export "$WORK/code-server")" &&
  out="$(remote "docker exec -i $web firstline login $BASE_URL --json" < "$WORK/code-server")"; then
  rm -f "$WORK/code-server"
  if [ "$(jfield "$out" 0 data.keyId)" = "$SERVER_KEY" ]; then pass "$step"; else fail "$step" "paired another key"; fi
else
  rm -f "$WORK/code-server"
  fail "$step" "key or login failed"
fi

step="server: firstline doctor (through the container's own port) is all green"
rc=0; out="$(remote "docker exec $web firstline doctor --json" 2>/dev/null)" || rc=$?
if [ "$rc" = 0 ] && jfield "$out" 0 "" >/dev/null; then pass "$step"; else fail "$step" "exit $rc"; fi

step="server: export all --out - into a file on the host; the zip has the job's line counts"
rc=0; err="$(remote "docker exec $web firstline export all --out - > $REMOTE_ZIP" 2>&1)" || rc=$?
job="$(printf '%s\n' "$err" | sed -n 's/^Job \([0-9a-f-]*\).*/\1/p' | head -1)"
if [ "$rc" = 0 ] && [ -n "$job" ]; then
  remote "chmod 600 $REMOTE_ZIP; cat $REMOTE_ZIP" > "$WORK/server.zip"
  counts="$(jfield "$(remote "docker exec $web firstline jobs show $job --json")" 0 job.counts)"
  if msg="$(zip_matches_counts "$WORK/server.zip" "$counts" 2>&1)"; then pass "$step ($msg)"; else fail "$step" "$msg"; fi
else
  fail "$step" "exit $rc"
fi
remote "rm -f $REMOTE_ZIP"

step="server: logout revokes the key and removes it from the volume"
rc=0; out="$(remote "docker exec $web firstline logout --json")" || rc=$?
if [ "$rc" = 0 ] && [ "$(jfield "$out" 0 data.revoked)" = "true" ]; then pass "$step"; else fail "$step" "exit $rc"; fi

# ---------- laptop side: the file the server offers ----------

step="laptop: /cli/firstline.mjs downloads without signing in, the same bytes as the image's copy"
if curl -fsS "$BASE_URL/cli/firstline.mjs" -o "$WORK/firstline.mjs"; then
  here="$(shasum -a 256 "$WORK/firstline.mjs" | cut -d' ' -f1)"
  there="$(remote "docker exec $web sha256sum /app/public/cli/firstline.mjs" | cut -d' ' -f1)"
  if [ "$here" = "$there" ]; then pass "$step"; else fail "$step" "different bytes"; fi
else
  fail "$step" "download failed"
fi
FL=(env -i "PATH=$PATH" "HOME=$WORK" "FIRSTLINE_CONFIG=$WORK/cfg" node "$WORK/firstline.mjs")

step="laptop: login over HTTPS with a code on stdin; whoami names the key"
if LAPTOP_KEY="$($KEYS make "Zz p8f laptop $RUN" export "$WORK/code-laptop")" &&
  out="$("${FL[@]}" login "$BASE_URL" --json < "$WORK/code-laptop")"; then
  rm -f "$WORK/code-laptop"
  who="$("${FL[@]}" whoami --json)" || true
  if [ "$(jfield "$out" 0 data.keyId)" = "$LAPTOP_KEY" ] && [ "$(jfield "$who" 0 data.key.id)" = "$LAPTOP_KEY" ]; then
    pass "$step"
  else
    fail "$step" "paired another key"
  fi
else
  rm -f "$WORK/code-laptop"
  fail "$step" "key or login failed"
fi

step="laptop: doctor over HTTPS is all green"
rc=0; out="$("${FL[@]}" doctor --json 2>/dev/null)" || rc=$?
if [ "$rc" = 0 ] && jfield "$out" 0 "" >/dev/null; then pass "$step"; else fail "$step" "exit $rc"; fi

step="laptop: export all --out x.zip over HTTPS (owner-only file; the zip has the job's line counts)"
rc=0; out="$("${FL[@]}" export all --out "$WORK/laptop.zip" --json 2>/dev/null)" || rc=$?
if [ "$rc" = 0 ] && [ "$(stat -f %Lp "$WORK/laptop.zip" 2>/dev/null || stat -c %a "$WORK/laptop.zip")" = 600 ]; then
  if msg="$(zip_matches_counts "$WORK/laptop.zip" "$(jfield "$out" 0 job.counts)" 2>&1)"; then pass "$step ($msg)"; else fail "$step" "$msg"; fi
else
  fail "$step" "exit $rc"
fi

step="laptop: logout; whoami afterwards exits 3"
rc=0; "${FL[@]}" logout --json >/dev/null || rc=$?
rc2=0; "${FL[@]}" whoami --json >/dev/null 2>&1 || rc2=$?
if [ "$rc" = 0 ] && [ "$rc2" = 3 ]; then pass "$step"; else fail "$step" "logout $rc, whoami $rc2"; fi

# ---------- afterwards ----------

step="both keys revoked (admin route) and listed as revoked"
if [ -n "$SERVER_KEY" ] && [ -n "$LAPTOP_KEY" ] && $KEYS revoke "$SERVER_KEY" "$LAPTOP_KEY" &&
  states="$($KEYS states "$SERVER_KEY" "$LAPTOP_KEY")" && [ "$(printf '%s\n' "$states" | grep -c ' revoked$')" = 2 ]; then
  pass "$step"
else
  fail "$step" "states: ${states:-none}"
fi

step="web log since the start: no flc_ token"
hits="$(remote "docker logs --since $START $web 2>&1 | grep -c flc_ || true")"
if [ "$hits" = 0 ]; then pass "$step"; else fail "$step" "$hits lines"; fi

rm -rf "$WORK"
echo
if [ "$failed" = 0 ]; then verdict=PASS; else verdict=FAIL; fi
echo "$verdict  phase-8-test-install: $passed passed, $failed failed, $((passed + failed)) total"
[ "$failed" = 0 ]
