#!/usr/bin/env bash
# Run one install test scenario on the shared test server.
#
#   run.sh smoke   [--name t1] [--keep]   hello-world container behind Coolify's proxy
#                                         at https://<name>.<TEST_DOMAIN>; proves DNS + TLS
#   run.sh install [--name t1] [--no-sync] [-- <install.sh args>]
#                                         copy the working tree's scripts/install/install.sh
#                                         to the server and run it (Phase 2), with offline
#                                         sync (PowerSync) at https://<name>-sync.<TEST_DOMAIN>
#                                         unless --no-sync
#
# If no session is open, run.sh opens one (pauses the other apps) and always
# closes it on exit, after cleanup. --keep leaves the test resources running and
# the session open, for poking around; finish with cleanup.sh and session.sh end.
# The default name is t<MMDDHHMM>, so each run asks Let's Encrypt for new names.

# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

scenario="${1:-}"; shift || true
name="t$(date +%m%d%H%M)"
keep=0
sync=1
extra=()
while [ $# -gt 0 ]; do
  case "$1" in
    --name) name="$2"; shift 2 ;;
    --keep) keep=1; shift ;;
    --no-sync) sync=0; shift ;;
    --) shift; extra=("$@"); break ;;
    *) die "unknown option $1" ;;
  esac
done
case "$scenario" in smoke|install) ;; *) echo "usage: $0 smoke|install [--name n] [--keep] [--no-sync]" >&2; exit 2 ;; esac

host="$name.$TEST_DOMAIN"
run_dir="$(new_run_dir "$scenario-$name")"
log "run $scenario as $host; logs in ${run_dir#"$REPO_ROOT"/}"

opened_session=0
finish() {
  local rc=$?
  if [ "$keep" -eq 0 ]; then
    "$TEST_DIR/cleanup.sh" 2>&1 | tee -a "$run_dir/cleanup.log" >&2 || rc=1
    if [ "$opened_session" -eq 1 ]; then
      "$TEST_DIR/session.sh" end 2>&1 | tee -a "$run_dir/session.log" >&2 || rc=1
    fi
  else
    log "--keep: test resources and session left as they are"
  fi
  log "result: $([ "$rc" -eq 0 ] && echo PASS || echo "FAIL ($rc)")"
  exit "$rc"
}
trap finish EXIT

if ! remote "test -f $STATE_DIR/session"; then
  "$TEST_DIR/session.sh" start 2>&1 | tee "$run_dir/session.log" >&2
  opened_session=1
fi

smoke() {
  local kind labels
  kind="$(proxy_kind)"
  log "proxy: $kind"
  if [ "$kind" = traefik ]; then
    # Same entrypoint and resolver names Coolify uses for its own apps.
    labels="-l traefik.enable=true \
      -l 'traefik.http.routers.$name.rule=Host(\`$host\`)' \
      -l traefik.http.routers.$name.entrypoints=https \
      -l traefik.http.routers.$name.tls=true \
      -l traefik.http.routers.$name.tls.certresolver=letsencrypt \
      -l traefik.http.services.$name.loadbalancer.server.port=80 \
      -l 'traefik.http.routers.$name-http.rule=Host(\`$host\`)' \
      -l traefik.http.routers.$name-http.entrypoints=http \
      -l traefik.http.routers.$name-http.middlewares=$name-redirect \
      -l traefik.http.middlewares.$name-redirect.redirectscheme.scheme=https"
  else
    labels="-l caddy=https://$host -l 'caddy.reverse_proxy={{upstreams 80}}'"
  fi
  remote "docker run -d --name fltest-$name --network coolify --restart no \
    -l $TEST_LABEL $labels traefik/whoami:latest" > "$run_dir/run.log"
  log "container fltest-$name started; waiting for HTTPS"
  "$TEST_DIR/check.sh" "$host" --expect-body "Hostname:" --wait 180 2>&1 | tee "$run_dir/check.log" >&2
  return "${PIPESTATUS[0]}"
}

install() {
  local script="$REPO_ROOT/scripts/install/install.sh"
  [ -f "$script" ] || die "scripts/install/install.sh doesn't exist yet (Phase 2 of the plan)"
  remote_in "mkdir -p $STATE_DIR && cat > $STATE_DIR/install.sh && chmod 700 $STATE_DIR/install.sh" < "$script"
  local sync_host="$name-sync.$TEST_DOMAIN" sync_arg=""
  [ "$sync" -eq 0 ] || sync_arg="--sync-domain $sync_host"
  log "running install.sh $sync_arg ${extra[*]:-}"
  set +e
  remote "FIRSTLINE_TEST_LABEL=1 $STATE_DIR/install.sh --domain $host --storage-domain $name-storage.$TEST_DOMAIN $sync_arg --project firstline-test-$name --non-interactive ${extra[*]:-}" 2>&1 \
    | redact | tee "$run_dir/install.log" >&2
  local rc=${PIPESTATUS[0]}
  set -e
  [ "$rc" -eq 0 ] || return "$rc"
  "$TEST_DIR/check.sh" "$host" --app --wait 300 2>&1 | tee "$run_dir/check.log" >&2
  rc=${PIPESTATUS[0]}
  [ "$rc" -eq 0 ] || return "$rc"
  [ "$sync" -eq 1 ] || return 0
  "$TEST_DIR/check.sh" "$sync_host" --sync --wait 300 2>&1 | tee -a "$run_dir/check.log" >&2
  return "${PIPESTATUS[0]}"
}

"$scenario"
