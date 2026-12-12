#!/usr/bin/env bash
# Pause and resume the shared test server's other apps around an install test.
#
#   session.sh start    docker-stop running containers whose name contains a
#                       TEST_PAUSE_MATCH entry; remember exactly which ones
#   session.sh end      docker-start those same containers; wait until running
#   session.sh status   show the open session, memory and test containers
#
# Plain docker stop/start on purpose: Coolify's "start" is a redeploy, which can
# build a newer commit of that app. Databases should not be in TEST_PAUSE_MATCH.

# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

start() {
  remote "test -f $STATE_DIR/session" && die "a session is already open (session.sh end first)"
  [ -n "$TEST_PAUSE_MATCH" ] || log "TEST_PAUSE_MATCH is empty: nothing to pause"
  remote "mkdir -p $STATE_DIR && : > $STATE_DIR/session.tmp"
  for m in $TEST_PAUSE_MATCH; do
    # Read the matching container IDs and names, then stop them one by one.
    while read -r id name; do
      [ -n "$id" ] || continue
      log "stopping $name"
      remote "docker stop $id >/dev/null && echo '$id $name' >> $STATE_DIR/session.tmp"
    done < <(remote "docker ps --filter name=$m --format '{{.ID}} {{.Names}}'")
  done
  remote "mv $STATE_DIR/session.tmp $STATE_DIR/session; date -u +%FT%TZ > $STATE_DIR/started"
  log "session open; paused: $(remote "wc -l < $STATE_DIR/session" | tr -d ' ') container(s)"
  remote "free -h | sed -n 1,3p"
}

end() {
  remote "test -f $STATE_DIR/session" || { log "no open session"; return 0; }
  local failed=0
  while read -r id name; do
    [ -n "$id" ] || continue
    log "starting $name"
    remote "docker start $id >/dev/null" || { log "could not start $name"; failed=1; }
  done < <(remote "cat $STATE_DIR/session")

  # Wait up to 2 minutes for each to be running (and healthy, if it has a check).
  local deadline=$(( $(date +%s) + 120 ))
  while read -r id name; do
    [ -n "$id" ] || continue
    while :; do
      state="$(remote "docker inspect $id --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}'")"
      case "$state" in
        "running healthy"|"running none") log "$name: $state"; break ;;
      esac
      if [ "$(date +%s)" -ge "$deadline" ]; then
        log "$name not ready: $state"; failed=1; break
      fi
      sleep 5
    done
  done < <(remote "cat $STATE_DIR/session")

  if [ "$failed" -eq 0 ]; then
    remote "rm -f $STATE_DIR/session $STATE_DIR/started"
    log "session closed; all paused containers are running again"
  else
    die "some containers didn't come back; session file kept at $STATE_DIR/session on the server"
  fi
}

status() {
  if remote "test -f $STATE_DIR/session"; then
    log "open session since $(remote "cat $STATE_DIR/started"); paused:"
    remote "cat $STATE_DIR/session"
  else
    log "no open session"
  fi
  remote "free -h | sed -n 1,3p; echo; docker ps -a --filter label=$TEST_LABEL --format '{{.Names}}\t{{.Status}}'"
}

case "${1:-}" in
  start) start ;;
  end) end ;;
  status) status ;;
  *) echo "usage: $0 start|end|status" >&2; exit 2 ;;
esac
