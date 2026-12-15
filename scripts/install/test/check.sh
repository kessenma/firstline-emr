#!/usr/bin/env bash
# Check a test hostname from outside: DNS, HTTPS, certificate.
#
#   check.sh <host> [--wait SECONDS] [--expect-body TEXT] [--app | --sync]
#
# --app also checks Firstline's /api/health and /setup.
# --sync checks PowerSync's /probes/liveness instead of / (the sync address).
# --wait retries until the checks pass or the time runs out (certificates take
# a minute or two to be issued).

# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

host="${1:?usage: check.sh <host> [--wait s] [--expect-body text] [--app]}"; shift
wait_s=0; expect=""; app=0; sync=0
while [ $# -gt 0 ]; do
  case "$1" in
    --wait) wait_s="$2"; shift 2 ;;
    --expect-body) expect="$2"; shift 2 ;;
    --app) app=1; shift ;;
    --sync) sync=1; shift ;;
    *) die "unknown option $1" ;;
  esac
done

want_ip="$(server_ip)"

attempt() {
  local ip code body issuer
  ip="$(dig +short "$host" @1.1.1.1 | tail -1)"
  if [ "$ip" != "$want_ip" ]; then log "dns: $host -> '${ip:-nothing}', want $want_ip"; return 1; fi

  code="$(curl -s -o /dev/null -w '%{http_code}' -m 15 "https://$host/" || true)"
  issuer="$(echo | openssl s_client -connect "$host:443" -servername "$host" 2>/dev/null \
    | openssl x509 -noout -issuer 2>/dev/null | sed 's/^issuer=//')"
  case "$issuer" in
    *"Let's Encrypt"*) ;;
    *) log "tls: issuer '${issuer:-none}' (not Let's Encrypt yet)"; return 1 ;;
  esac
  if [ "$app" -eq 1 ]; then
    local health setup
    health="$(curl -s -o /dev/null -w '%{http_code}' -m 15 "https://$host/api/health" || true)"
    setup="$(curl -s -o /dev/null -w '%{http_code}' -m 15 "https://$host/setup" || true)"
    [ "$health" = 200 ] || { log "app: /api/health $health"; return 1; }
    [ "$setup" = 200 ] || { log "app: /setup $setup"; return 1; }
  elif [ "$sync" -eq 1 ]; then
    code="$(curl -s -o /dev/null -w '%{http_code}' -m 15 "https://$host/probes/liveness" || true)"
    [ "$code" = 200 ] || { log "sync: /probes/liveness $code"; return 1; }
  else
    case "$code" in 2??|3??) ;; *) log "https: / returned $code"; return 1 ;; esac
  fi
  if [ -n "$expect" ]; then
    body="$(curl -s -m 15 "https://$host/" || true)"
    case "$body" in *"$expect"*) ;; *) log "body: missing '$expect'"; return 1 ;; esac
  fi
  log "ok: $host -> $ip, https $code, cert: $issuer"
  # http should redirect to https
  code="$(curl -s -o /dev/null -w '%{http_code}' -m 15 "http://$host/" || true)"
  case "$code" in 30?) log "ok: http redirects ($code)" ;; *) log "note: http returned $code, not a redirect" ;; esac
  return 0
}

deadline=$(( $(date +%s) + wait_s ))
until attempt; do
  [ "$(date +%s)" -lt "$deadline" ] || die "checks failed for $host"
  sleep 10
done
