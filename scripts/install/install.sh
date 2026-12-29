#!/usr/bin/env bash
# Docs: https://docs.firstline.care/self-hosting/install-docker/ https://docs.firstline.care/self-hosting/quick-install/
# Firstline installer.
#
#   curl -fsSL https://firstline.care/install.sh | sudo bash
#
# Run it on the server, as root. It uses the Coolify already on the server, or
# installs Coolify first if there isn't one. Then it deploys Firstline (web app,
# database, file storage, notifications server) as one Coolify resource and
# prints the address and setup code for the first admin.
#
# On a server that already runs Coolify it only adds a "Firstline" project: it
# doesn't change Coolify's settings, proxy or other resources.
#
# Options (all optional; it asks for what it needs):
#   --domain HOST            address for Firstline, e.g. emr.example.org
#   --storage-domain HOST    address for file storage (default: storage.<domain>)
#   --sync-domain HOST       address for offline sync (PowerSync), which the iPhone app needs;
#                            turns sync on (default: off)
#   --email EMAIL            admin email for a new Coolify (fresh servers only)
#   --coolify-version VER    Coolify for a fresh server (default: the tested one; or "latest")
#   --docker-version VER     install exactly this Docker Engine and hold it (e.g. 29.10.0)
#   --patient-bot-token TOKEN  patient Telegram bot token (needed for patients to reach you)
#   --staff-bot-token TOKEN  staff Telegram bot token (recommended)
#   --resend-key KEY --email-from ADDRESS               email through Resend
#   --project NAME           Coolify project name (default: Firstline)
#   --repo URL --branch NAME source to deploy (default: the public repo, main)
#   --token TOKEN            use your own Coolify API token
#   --keep-token             keep the installer's Coolify API token for the CLI
#   --agent                  leave Coolify's API on for the Coolify CLI or an AI agent
#                            (asked at the end otherwise; the answer defaults to no)
#   --skip-dns               don't wait for DNS to point at this server
#   --check-only             run the checks, show this server's IP address and stop
#   --no-login-wait          new Coolify: don't wait for you to log in to it
#   --doctor                 check a running install and say how to fix problems; changes nothing
#   --support-bundle         --doctor, and save the result to a root-only file to share
#   --with-logs              with --support-bundle: add recent logs (read them first)
#   --non-interactive        never ask; fail when something required is missing
#   -h, --help
#
# Every option can also be set as an environment variable: FIRSTLINE_DOMAIN,
# FIRSTLINE_STORAGE_DOMAIN, FIRSTLINE_STAFF_BOT_TOKEN, and so on.

set -Eeuo pipefail

VERSION="0.2.0"
MIN_COOLIFY="4.0.0"
# The Coolify version a new server gets: the one Firstline is tested with.
# Change it here after testing a newer one (scripts/install/test/).
COOLIFY_TESTED="4.7.10"
MIN_DOCKER_MAJOR=24
COOLIFY_API="http://127.0.0.1:8000/api/v1"
INSTALL_TXT="/root/firstline-install.txt"

DOMAIN="${FIRSTLINE_DOMAIN:-}"
STORAGE_DOMAIN="${FIRSTLINE_STORAGE_DOMAIN:-}"
SYNC_DOMAIN="${FIRSTLINE_SYNC_DOMAIN:-}"
ADMIN_EMAIL="${FIRSTLINE_EMAIL:-}"
STAFF_BOT_TOKEN="${FIRSTLINE_STAFF_BOT_TOKEN:-}"
PATIENT_BOT_TOKEN="${FIRSTLINE_PATIENT_BOT_TOKEN:-}"
PATIENT_BOT_NAME="${FIRSTLINE_PATIENT_BOT_NAME:-}"
RESEND_KEY="${FIRSTLINE_RESEND_KEY:-}"
EMAIL_FROM="${FIRSTLINE_EMAIL_FROM:-}"
PROJECT="${FIRSTLINE_PROJECT:-Firstline}"
REPO="${FIRSTLINE_REPO:-https://github.com/kessenma/firstline-emr}"
BRANCH="${FIRSTLINE_BRANCH:-main}"
TOKEN="${FIRSTLINE_COOLIFY_TOKEN:-}"
KEEP_TOKEN="${FIRSTLINE_KEEP_TOKEN:-0}"
AGENT="${FIRSTLINE_AGENT:-0}"
SKIP_DNS="${FIRSTLINE_SKIP_DNS:-0}"
LOGIN_WAIT="${FIRSTLINE_LOGIN_WAIT:-1}"
COOLIFY_INSTALL_VERSION="${FIRSTLINE_COOLIFY_VERSION:-$COOLIFY_TESTED}"
DOCKER_PIN="${FIRSTLINE_DOCKER_VERSION:-}"
CHECK_ONLY=0
DOCTOR=0
BUNDLE=0
WITH_LOGS=0
INTERACTIVE=1
[ "${FIRSTLINE_NON_INTERACTIVE:-0}" = 1 ] && INTERACTIVE=0

usage() {
  cat <<'USAGE'
Firstline installer. Run on the server as root:
  curl -fsSL https://firstline.care/install.sh | sudo bash
  curl -fsSL https://firstline.care/install.sh | sudo bash -s -- [options]

  --domain HOST            address for Firstline, e.g. emr.example.org
  --storage-domain HOST    address for file storage (default: storage.<domain>)
  --sync-domain HOST       address for offline sync (PowerSync), which the iPhone app needs;
                           turns sync on (default: off)
  --email EMAIL            admin email for a new Coolify (fresh servers only)
  --coolify-version VER    Coolify for a fresh server (default: the tested one; or "latest")
  --docker-version VER     install exactly this Docker Engine and hold it (e.g. 29.10.0)
  --patient-bot-token TOKEN  patient Telegram bot token (needed for patients to reach you)
  --staff-bot-token TOKEN  staff Telegram bot token (recommended)
  --resend-key KEY --email-from ADDRESS               email through Resend
  --project NAME           Coolify project name (default: Firstline)
  --repo URL --branch NAME source to deploy (default: the public repo, main)
  --token TOKEN            use your own Coolify API token
  --keep-token             keep the installer's Coolify API token for the CLI
  --agent                  leave Coolify's API on for the Coolify CLI or an AI agent
                           (asked at the end otherwise; the answer defaults to no)
  --skip-dns               don't wait for DNS to point at this server
  --check-only             run the checks, show this server's IP address and stop
  --no-login-wait          new Coolify: don't wait for you to log in to it
  --doctor                 check a running install and say how to fix problems; changes nothing
  --support-bundle         --doctor, and save the result to a root-only file to share
  --with-logs              with --support-bundle: add recent logs (read them first)
  --non-interactive        never ask; fail when something required is missing
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    --storage-domain) STORAGE_DOMAIN="$2"; shift 2 ;;
    --sync-domain) SYNC_DOMAIN="$2"; shift 2 ;;
    --email) ADMIN_EMAIL="$2"; shift 2 ;;
    --staff-bot-token) STAFF_BOT_TOKEN="$2"; shift 2 ;;
    --patient-bot-token) PATIENT_BOT_TOKEN="$2"; shift 2 ;;
    --patient-bot-name) PATIENT_BOT_NAME="$2"; shift 2 ;;
    --resend-key) RESEND_KEY="$2"; shift 2 ;;
    --email-from) EMAIL_FROM="$2"; shift 2 ;;
    --project) PROJECT="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --branch) BRANCH="$2"; shift 2 ;;
    --token) TOKEN="$2"; shift 2 ;;
    --keep-token) KEEP_TOKEN=1; shift ;;
    --agent) AGENT=1; shift ;;
    --skip-dns) SKIP_DNS=1; shift ;;
    --check-only) CHECK_ONLY=1; shift ;;
    --no-login-wait) LOGIN_WAIT=0; shift ;;
    --doctor) DOCTOR=1; shift ;;
    --support-bundle) DOCTOR=1; BUNDLE=1; shift ;;
    --with-logs) WITH_LOGS=1; shift ;;
    --coolify-version) COOLIFY_INSTALL_VERSION="${2#v}"; shift 2 ;;
    --docker-version) DOCKER_PIN="$2"; shift 2 ;;
    --non-interactive) INTERACTIVE=0; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
done

# When piped from curl, stdin is the script: read answers from the terminal.
if [ "$INTERACTIVE" = 1 ]; then
  # -r can pass with no terminal attached (cloud-init, cron), so try to open it.
  if { exec 3</dev/tty; } 2>/dev/null; then :; else INTERACTIVE=0; fi
fi

# ---------------------------------------------------------------- output

if [ -t 1 ]; then
  B=$'\033[1m'; D=$'\033[2m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; C=$'\033[36m'; N=$'\033[0m'
else
  B=""; D=""; G=""; Y=""; R=""; C=""; N=""
fi
step() { printf '\n%s%s%s\n' "$B" "$*" "$N"; }
ok() { printf '  %s✓%s %s\n' "$G" "$N" "$*"; }
info() { printf '  %s·%s %s\n' "$D" "$N" "$*"; }
warn() { printf '  %s!%s %s\n' "$Y" "$N" "$*"; }
fail() { printf '\n  %s✗ %s%s\n' "$R" "$*" "$N" >&2; exit 1; }

ask() { # ask VAR "Question" [default]
  local __var="$1" __q="$2" __def="${3:-}" __ans=""
  if [ "$INTERACTIVE" = 0 ]; then printf -v "$__var" '%s' "$__def"; return; fi
  if [ -n "$__def" ]; then printf '  %s?%s %s %s[%s]%s ' "$C" "$N" "$__q" "$D" "$__def" "$N"
  else printf '  %s?%s %s ' "$C" "$N" "$__q"; fi
  read -r __ans <&3 || true
  printf -v "$__var" '%s' "${__ans:-$__def}"
}
ask_secret() { # like ask, without echo
  local __var="$1" __q="$2" __ans=""
  if [ "$INTERACTIVE" = 0 ]; then return; fi
  printf '  %s?%s %s ' "$C" "$N" "$__q"
  read -rs __ans <&3 || true; echo
  printf -v "$__var" '%s' "$__ans"
}
confirm() { # confirm "Question" Y|N
  local q="$1" def="${2:-Y}" a=""
  if [ "$INTERACTIVE" = 0 ]; then [ "$def" = Y ]; return; fi
  local hint="[Y/n]"; [ "$def" = N ] && hint="[y/N]"
  printf '  %s?%s %s %s%s%s ' "$C" "$N" "$q" "$D" "$hint" "$N"
  read -r a <&3 || true
  a="${a:-$def}"
  case "$a" in [Yy]*) return 0 ;; *) return 1 ;; esac
}

valid_host() { printf '%s' "$1" | grep -Eq '^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$'; }

# bot_check TOKEN: prints the bot's username. Exit 1 if Telegram rejects the
# token, 2 if Telegram can't be reached (then the token is kept as it is).
bot_check() {
  local out
  out="$(curl -s --max-time 10 "https://api.telegram.org/bot$1/getMe" 2>/dev/null)" || return 2
  [ -n "$out" ] || return 2
  printf '%s' "$out" | jq -e '.ok == true' >/dev/null 2>&1 || return 1
  printf '%s' "$out" | jq -r '.result.username // empty'
}
# ask_bot VAR NAME_VAR "label": ask for a token until Telegram accepts it or it's skipped.
ask_bot() {
  local __tok="$1" __name="$2" __label="$3" __t __n __rc
  while :; do
    ask_secret "$__tok" "$__label token (Enter to add it later):"
    __t="${!__tok}"
    [ -n "$__t" ] || return 0
    __rc=0; __n="$(bot_check "$__t")" || __rc=$?
    case "$__rc" in
      0) printf -v "$__name" '%s' "$__n"; ok "$__label: @$__n"; return 0 ;;
      2) warn "Couldn't reach Telegram to check the token; keeping it."; return 0 ;;
      *) warn "Telegram doesn't accept that token. Copy it again from @BotFather." ;;
    esac
  done
}

# ---------------------------------------------------------------- Coolify API

api() { # api METHOD PATH [JSON]
  local method="$1" path="$2" body="${3:-}" out code
  out="$(mktemp)"
  if [ -n "$body" ]; then
    code="$(curl -sS -o "$out" -w '%{http_code}' -X "$method" "$COOLIFY_API$path" \
      -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -H 'Accept: application/json' \
      --data "$body")" || code=000
  else
    code="$(curl -sS -o "$out" -w '%{http_code}' -X "$method" "$COOLIFY_API$path" \
      -H "Authorization: Bearer $TOKEN" -H 'Accept: application/json')" || code=000
  fi
  API_STATUS="$code"
  cat "$out"; rm -f "$out"
  case "$code" in 2??) return 0 ;; *) return 1 ;; esac
}

tinker() { # run PHP inside the Coolify container
  # shellcheck disable=SC2016  # $FIRSTLINE_PHP expands inside the container
  docker exec -e FIRSTLINE_PHP="$1" coolify sh -c 'php artisan tinker --execute="$FIRSTLINE_PHP"'
}

TOKEN_ID=""
API_WAS_ENABLED=""
KEEP_API=0 # set at the end when the admin wants the Coolify CLI (section 7)
cleanup_token() {
  if [ -n "$TOKEN_ID" ] && [ "$KEEP_TOKEN" != 1 ]; then
    tinker "Laravel\\Sanctum\\PersonalAccessToken::where('id', $TOKEN_ID)->delete();" >/dev/null 2>&1 || true
    if [ "$API_WAS_ENABLED" = "0" ] && [ "$KEEP_API" != 1 ]; then
      tinker "\$s = App\\Models\\InstanceSettings::get(); \$s->is_api_enabled = false; \$s->save();" >/dev/null 2>&1 || true
    fi
  fi
}
trap cleanup_token EXIT
# set -e stops on any failed command; say so instead of ending silently.
trap 'printf "\n  %s✗ The installer stopped unexpectedly (line %s). Running it again is safe.%s\n" "$R" "$LINENO" "$N" >&2' ERR

# ---------------------------------------------------------------- Docker

# What's installed: sets DOCKER_SOURCE (none | official | snap | distro),
# DOCKER_ENGINE (e.g. 29.10.0) and DOCKER_COMPOSE (e.g. 5.7.1, empty if missing).
docker_state() {
  DOCKER_SOURCE=none; DOCKER_ENGINE=""; DOCKER_COMPOSE=""
  if command -v snap >/dev/null 2>&1 && snap list docker >/dev/null 2>&1; then DOCKER_SOURCE=snap; return; fi
  if dpkg-query -W -f='${Status}' docker.io 2>/dev/null | grep -q "install ok installed" ||
     dpkg-query -W -f='${Status}' podman-docker 2>/dev/null | grep -q "install ok installed"; then
    DOCKER_SOURCE=distro
  elif command -v docker >/dev/null 2>&1; then
    DOCKER_SOURCE=official
  fi
  if command -v docker >/dev/null 2>&1; then
    DOCKER_ENGINE="$(docker version --format '{{.Server.Version}}' 2>/dev/null || true)"
    DOCKER_COMPOSE="$(docker compose version --short 2>/dev/null | sed 's/^v//' || true)"
  fi
}

# Docker Engine and the Compose plugin from Docker's own apt repository, the
# same steps as the Install Docker docs page. DOCKER_PIN installs exactly that
# version and holds it so apt upgrades don't move it.
install_docker() {
  local repo_os="$OS_ID" codename arch pkg_ver=""
  codename="$(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")"
  arch="$(dpkg --print-architecture)"
  {
    apt-get update -qq
    apt-get install -y -qq ca-certificates curl
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL "https://download.docker.com/linux/$repo_os/gpg" -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    printf 'Types: deb\nURIs: https://download.docker.com/linux/%s\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' \
      "$repo_os" "$codename" "$arch" > /etc/apt/sources.list.d/docker.sources
    apt-get update -qq
  } > /root/docker-install.log 2>&1 || fail "Couldn't add Docker's package repository (see /root/docker-install.log)."
  if [ -n "$DOCKER_PIN" ]; then
    # No early exit in awk: with pipefail, apt-cache would die of SIGPIPE.
    pkg_ver="$(apt-cache madison docker-ce 2>/dev/null |
      awk -v v="$DOCKER_PIN" '!found && $3 ~ "^([0-9]+:)?" v "-" { print $3; found = 1 }' || true)"
    [ -n "$pkg_ver" ] || fail "Docker $DOCKER_PIN isn't available for $OS_ID $codename. Versions: apt-cache madison docker-ce"
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --allow-downgrades \
      "docker-ce=$pkg_ver" "docker-ce-cli=$pkg_ver" containerd.io docker-buildx-plugin docker-compose-plugin \
      >> /root/docker-install.log 2>&1 || fail "Installing Docker $DOCKER_PIN failed (see /root/docker-install.log)."
    apt-mark hold docker-ce docker-ce-cli >/dev/null
  else
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
      docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin \
      >> /root/docker-install.log 2>&1 || fail "Installing Docker failed (see /root/docker-install.log)."
  fi
  systemctl enable --now docker >/dev/null 2>&1 || true
}

# ---------------------------------------------------------------- doctor

# --doctor: look at a running install and say what's wrong and how to fix it.
# It only reads: no setting, container or file is changed (D5 in
# docs/features/admin-first-class-plan.md).
DOC_FAIL=0
DOC_WARN=0
doc_ok() { ok "$1"; }
doc_warn() { warn "$1"; [ -z "${2:-}" ] || printf '      %sfix:%s %s\n' "$D" "$N" "$2"; DOC_WARN=$((DOC_WARN + 1)); }
doc_fail() { printf '  %s✗%s %s\n' "$R" "$N" "$1"; [ -z "${2:-}" ] || printf '      %sfix:%s %s\n' "$D" "$N" "$2"; DOC_FAIL=$((DOC_FAIL + 1)); }
cq() { docker exec coolify-db psql -U coolify -d coolify -At -F '|' -c "$1" 2>/dev/null; }

doctor() {
  printf '\n%sFirstline doctor%s %s%s%s\n' "$B" "$N" "$D" "$VERSION" "$N"
  info "Only reads; nothing on this server is changed."

  step "Server"
  local mem_avail swap_mb disk_gb load ncpu
  mem_avail="$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)"
  swap_mb="$(awk '/SwapTotal/ {print int($2/1024)}' /proc/meminfo)"
  disk_gb="$(df -BG --output=avail / | tail -1 | tr -dc 0-9)"
  ncpu="$(nproc)"
  load="$(awk '{print $1}' /proc/loadavg)"
  if [ "$disk_gb" -lt 2 ]; then doc_fail "Only $disk_gb GB of disk left." "docker system prune (removes unused images), or a bigger disk"
  elif [ "$disk_gb" -lt 5 ]; then doc_warn "Only $disk_gb GB of disk left; builds need room." "docker system prune -a removes old images"
  else doc_ok "$disk_gb GB of disk free"; fi
  if [ "$mem_avail" -lt 300 ]; then doc_warn "Only $mem_avail MB of memory available." "check docker stats for a container using too much"
  else doc_ok "$mem_avail MB of memory available, $(( (swap_mb + 512) / 1024 )) GB swap"; fi
  if awk -v l="$load" -v c="$ncpu" 'BEGIN { exit !(l > c * 2) }'; then doc_warn "Load is $load on $ncpu CPUs." "a build may be running; check again in a few minutes"; fi

  step "Coolify"
  if ! docker info >/dev/null 2>&1; then doc_fail "Docker isn't running." "systemctl start docker"; doctor_end; return; fi
  if ! docker ps --format '{{.Names}}' | grep -qx coolify; then
    doc_fail "Coolify isn't running." "cd /data/coolify/source && docker compose up -d   (or run the install command again)"
    doctor_end; return
  fi
  local cv proxy_img
  cv="$(docker exec coolify php artisan tinker --execute="echo config('constants.coolify.version');" 2>/dev/null | tr -d '[:space:]')"
  doc_ok "Coolify ${cv:-(version unknown)} is running"
  proxy_img="$(docker inspect coolify-proxy --format '{{.Config.Image}} {{.State.Status}}' 2>/dev/null || echo "none missing")"
  case "$proxy_img" in
    *running) doc_ok "proxy running (${proxy_img%% *})" ;;
    *) doc_fail "Coolify's proxy isn't running, so no site answers." "Coolify → Servers → localhost → Proxy → Start" ;;
  esac
  if [ "$(cq "select force_password_reset from users where id = 0")" = "t" ]; then
    doc_fail "Nobody has logged in to Coolify yet: its only password is the one-time password from the install." "log in at http://$(curl -s4 --max-time 5 https://api.ipify.org || echo SERVER-IP):8000 now and choose your own"
  fi
  local fqdn reg
  IFS='|' read -r fqdn reg <<<"$(cq "select coalesce(fqdn, ''), is_registration_enabled from instance_settings limit 1")"
  if [ -z "$fqdn" ]; then
    doc_warn "Coolify has no domain: its dashboard is only on http://<server IP>:8000, without HTTPS." "Coolify → Settings → Instance domain, then close port 8000 in your firewall"
  else doc_ok "Coolify has its own address ($fqdn)"; fi
  [ "$reg" != "t" ] || doc_warn "Anyone who opens Coolify can register an account." "Coolify → Settings → turn off Registration"

  step "Firstline"
  local apps
  apps="$(cq "select id, uuid, coalesce(docker_compose_domains::text, '') from applications where name = 'firstline'")"
  if [ -z "$apps" ]; then
    doc_warn "No Coolify resource named 'firstline' on this server." "if you deployed by hand, check each resource in Coolify; otherwise run the install command"
    doctor_end; return
  fi
  local id uuid domains
  while IFS='|' read -r id uuid domains; do
    [ -n "$uuid" ] || continue
    info "resource $uuid"
    local svc st health exit_code restarts name found=0
    while read -r name; do
      [ -n "$name" ] || continue
      found=1
      svc="${name%%-"$uuid"*}"
      read -r st health exit_code restarts <<<"$(docker inspect "$name" --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}-{{end}} {{.State.ExitCode}} {{.RestartCount}}')"
      case "$svc:$st" in
        migrate:exited|storage-init:exited)
          if [ "$exit_code" = 0 ]; then doc_ok "$svc finished"
          else doc_fail "$svc failed (exit $exit_code)." "docker logs $name | tail -40, then redeploy in Coolify"; fi ;;
        *:running)
          if [ "$health" = unhealthy ]; then doc_fail "$svc is running but unhealthy." "docker logs $name | tail -40"
          elif [ "$restarts" -gt 0 ]; then doc_warn "$svc has restarted $restarts times." "docker logs $name | tail -40"
          elif [ "$health" = "-" ]; then doc_ok "$svc running"
          else doc_ok "$svc running ($health)"; fi ;;
        *) doc_fail "$svc is $st (exit $exit_code)." "docker logs $name | tail -40, then Redeploy in Coolify" ;;
      esac
    done <<<"$(docker ps -a --format '{{.Names}}' | grep -- "-$uuid-" | sort)"
    [ "$found" = 1 ] || doc_fail "No containers for this resource." "Coolify → firstline → Deploy"
    local dep_status dep_commit dep_at
    IFS='|' read -r dep_status dep_commit dep_at <<<"$(cq "select status, left(coalesce(commit, ''), 7), to_char(created_at, 'YYYY-MM-DD HH24:MI') from application_deployment_queues where application_id = '$id' order by created_at desc limit 1")"
    case "$dep_status" in
      finished) doc_ok "last deploy finished ($dep_commit, $dep_at UTC)" ;;
      failed|cancelled*) doc_fail "The last deploy $dep_status ($dep_at UTC)." "Coolify → firstline → Deployments shows the log" ;;
      "") ;;
      *) info "a deploy is $dep_status ($dep_at UTC)" ;;
    esac

    local ip host url days end
    ip="$(curl -s4 --max-time 10 https://api.ipify.org || true)"
    for url in $(printf '%s' "$domains" | jq -r '.[]?.domain // empty' 2>/dev/null | tr ',' ' '); do
      host="$(printf '%s' "$url" | sed -E 's#^[a-z]+://##; s#[:/].*$##')"
      [ -n "$host" ] || continue
      local resolved
      resolved="$(getent ahostsv4 "$host" 2>/dev/null | awk '{print $1; exit}')"
      if [ -z "$resolved" ]; then doc_fail "$host doesn't resolve." "add an A record for $host pointing at $ip"; continue
      elif [ -n "$ip" ] && [ "$resolved" != "$ip" ]; then doc_warn "$host points at $resolved, not this server ($ip)." "fix the A record at your registrar"; fi
      end="$(echo | timeout 10 openssl s_client -connect "$host:443" -servername "$host" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
      if [ -z "$end" ]; then doc_fail "$host has no working HTTPS certificate." "check DNS, that ports 80 and 443 are open, then Coolify → firstline → Redeploy"; continue; fi
      days=$(( ($(date -d "$end" +%s) - $(date +%s)) / 86400 ))
      if [ "$days" -lt 7 ]; then doc_fail "$host's certificate runs out in $days days." "Coolify renews it automatically; check the proxy logs: docker logs coolify-proxy | tail"
      elif [ "$days" -lt 20 ]; then doc_warn "$host's certificate runs out in $days days (renewal usually happens at 30)." "docker logs coolify-proxy | grep -i acme | tail"
      else doc_ok "$host: HTTPS certificate good for $days days"; fi
    done
    local web_host
    web_host="$(printf '%s' "$domains" | jq -r '.web.domain // empty' 2>/dev/null | sed -E 's#^[a-z]+://##; s#[:/].*$##')"
    if [ -n "$web_host" ]; then
      local code
      code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "https://$web_host/api/health" || true)"
      if [ "$code" = 200 ]; then doc_ok "https://$web_host/api/health answers"
      else doc_fail "https://$web_host/api/health answered ${code:-nothing}." "docker logs \$(docker ps -q -f name=web-$uuid) | tail -40"; fi
    fi
  done <<<"$apps"
  doctor_end
}

doctor_end() {
  echo
  if [ "$DOC_FAIL" -gt 0 ]; then printf '  %s%s problem(s), %s warning(s).%s\n' "$R$B" "$DOC_FAIL" "$DOC_WARN" "$N"
  elif [ "$DOC_WARN" -gt 0 ]; then printf '  %sNo problems, %s warning(s).%s\n' "$Y$B" "$DOC_WARN" "$N"
  else printf '  %sEverything looks fine.%s\n' "$G$B" "$N"; fi
  echo
}

# Removes things that look like secrets from text bound for a support bundle.
scrub() {
  sed -E \
    -e 's/([A-Za-z0-9_]*(SECRET|TOKEN|PASSWORD|PASS|KEY)[A-Za-z0-9_]*)[=:][^ ]+/\1=[removed]/g' \
    -e 's#(postgres(ql)?://[^:/ ]+):[^@ ]+@#\1:[removed]@#g' \
    -e 's/[0-9]{6,12}:[A-Za-z0-9_-]{30,}/[bot token removed]/g' \
    -e 's/(Bearer|bearer) [A-Za-z0-9._|-]+/\1 [removed]/g'
}

run_doctor() {
  if [ "$BUNDLE" = 0 ]; then doctor; [ "$DOC_FAIL" = 0 ]; return; fi
  local out
  out="/root/firstline-support-$(date -u +%Y%m%d-%H%M%S).txt"
  umask 077
  (
    B="" D="" G="" Y="" R="" C="" N=""
    doctor
    echo "---- containers"
    docker ps -a --format '{{.Names}}\t{{.Image}}\t{{.Status}}' | grep -E -- '-[a-z0-9]{24}-|coolify' || true
    echo "---- memory"; free -m
    echo "---- disk"; df -h /
    echo "---- os"; . /etc/os-release && echo "$PRETTY_NAME, $(uname -m), kernel $(uname -r)"
    if [ "$WITH_LOGS" = 1 ]; then
      for n in $(docker ps -a --format '{{.Names}}' | grep -E '^(web|migrate|notifications-server)-[a-z0-9]{24}-'); do
        echo "---- last 100 log lines: $n"
        docker logs --tail 100 "$n" 2>&1 | scrub
      done
    fi
  ) > "$out" 2>&1
  sed '/^---- containers/,$d' "$out"
  info "Saved to $out (only root can read it)."
  if [ "$WITH_LOGS" = 1 ]; then
    warn "It includes recent logs. Logs can hold patient names or message text, and the"
    warn "secret filter can miss things. Read the whole file before you share it."
  else
    info "No logs are in it. Add --with-logs if you're asked for them."
  fi
  ! grep -q 'problem(s)' "$out"
}

# ---------------------------------------------------------------- 1. checks

[ "$DOCTOR" = 1 ] || printf '\n%sFirstline installer%s %s%s%s\n' "$B" "$N" "$D" "$VERSION" "$N"

[ "$(id -u)" = 0 ] || fail "Run as root: curl -fsSL https://firstline.care/install.sh | sudo bash"
if [ "$DOCTOR" = 1 ]; then
  command -v jq >/dev/null || fail "--doctor needs jq: apt-get install -y jq"
  # Problems found is a normal result, not an error (keeps the ERR trap quiet).
  if run_doctor; then exit 0; else exit 1; fi
fi

step "Checking this server"
OS_ID="$(. /etc/os-release 2>/dev/null && echo "${ID:-unknown}")"
OS_VER="$(. /etc/os-release 2>/dev/null && echo "${VERSION_ID:-}")"
case "$OS_ID" in
  ubuntu|debian) ok "$OS_ID $OS_VER, $(uname -m)" ;;
  *) warn "$OS_ID $OS_VER isn't tested (Ubuntu LTS is). Continuing." ;;
esac
CPUS="$(nproc)"
MEM_MB="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
SWAP_MB="$(awk '/SwapTotal/ {print int($2/1024)}' /proc/meminfo)"
DISK_GB="$(df -BG --output=avail / | tail -1 | tr -dc 0-9)"
info "$CPUS CPU, $(( (MEM_MB + 512) / 1024 )) GB memory, $(( (SWAP_MB + 512) / 1024 )) GB swap, $DISK_GB GB free disk"
[ "$MEM_MB" -ge 3500 ] || fail "Firstline needs at least 4 GB of memory."
[ "$DISK_GB" -ge 15 ] || fail "Firstline needs at least 15 GB of free disk."
if [ "$MEM_MB" -lt 7000 ] && [ "$SWAP_MB" -lt 1024 ]; then
  warn "Under 8 GB of memory and no swap: building the web app can run out of memory."
  if [ "$CHECK_ONLY" = 1 ]; then
    info "The installer offers to add a 4 GB swap file."
  elif confirm "Add a 4 GB swap file?" Y; then
    fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
    grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
    ok "4 GB swap added"
  fi
fi
for c in curl openssl; do command -v "$c" >/dev/null || fail "$c is missing"; done
PUBLIC_IP="$(curl -s4 --max-time 10 https://api.ipify.org || curl -s4 --max-time 10 https://ifconfig.me || true)"
[ -n "$PUBLIC_IP" ] || fail "Couldn't find this server's public IPv4 address. Is it online?"
ok "public IP address: $PUBLIC_IP"
LOCAL_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')"
case "$LOCAL_IP" in
  192.168.*)
    warn "This server's own address is $LOCAL_IP, which usually means a home or office network."
    warn "Firstline needs a server the internet can reach on ports 80 and 443: a cloud server"
    warn "(Hetzner, AWS, DigitalOcean...) works; a home internet connection usually doesn't." ;;
esac
if ! command -v jq >/dev/null && [ "$CHECK_ONLY" = 0 ]; then
  info "installing jq"
  (apt-get update -qq && apt-get install -y -qq jq) >/dev/null 2>&1 || fail "Couldn't install jq"
fi

docker_state
HAS_COOLIFY=0
docker ps --format '{{.Names}}' 2>/dev/null | grep -qx coolify && HAS_COOLIFY=1
if [ "$HAS_COOLIFY" = 1 ] && { [ "$DOCKER_SOURCE" = snap ] || [ "$DOCKER_SOURCE" = distro ]; }; then
  # An existing Coolify is left as it is, whatever Docker it runs on.
  warn "Docker here isn't from Docker's official packages ($DOCKER_SOURCE). Coolify supports only those; it's left as it is."
  DOCKER_SOURCE=official
fi
case "$DOCKER_SOURCE" in
  snap)
    fail "Docker is installed as a snap, which Coolify doesn't support.
    Remove it (snap remove docker), then run this again: Docker's official packages are installed for you." ;;
  distro)
    fail "Docker here comes from the distribution's docker.io (or podman-docker) package, not Docker's
    official packages. Remove it, then run this again and the official ones are installed:
      apt remove docker.io docker-compose docker-compose-v2 docker-doc podman-docker" ;;
  official)
    if [ "${DOCKER_ENGINE%%.*}" -lt "$MIN_DOCKER_MAJOR" ] 2>/dev/null; then
      fail "Docker $DOCKER_ENGINE is too old: Coolify and Firstline need Docker Engine $MIN_DOCKER_MAJOR or newer.
    Upgrade it from Docker's packages: apt-get update && apt-get install docker-ce docker-ce-cli docker-compose-plugin"
    fi
    [ -n "$DOCKER_COMPOSE" ] || fail "Docker's Compose plugin is missing: apt-get install docker-compose-plugin"
    ok "Docker Engine ${DOCKER_ENGINE:-?}, Compose ${DOCKER_COMPOSE}"
    if [ -n "$DOCKER_PIN" ] && [ "$DOCKER_ENGINE" != "$DOCKER_PIN" ]; then
      warn "Docker $DOCKER_ENGINE is already installed; --docker-version $DOCKER_PIN is ignored (a running Docker isn't changed)."
    fi ;;
  none)
    case "$OS_ID" in
      ubuntu|debian)
        if [ -n "$DOCKER_PIN" ]; then ok "No Docker yet: Docker Engine $DOCKER_PIN from Docker's official packages will be installed, and held"
        else ok "No Docker yet: the current Docker Engine from Docker's official packages will be installed"; fi ;;
      *) info "No Docker yet: Coolify's installer will install it" ;;
    esac ;;
esac

COOLIFY_VERSION=""
if [ "$HAS_COOLIFY" = 1 ]; then
  # Laravel config, so it works across Coolify versions (constants.php changed shape).
  COOLIFY_VERSION="$(docker exec coolify php artisan tinker --execute="echo config('constants.coolify.version');" 2>/dev/null | tr -d '[:space:]')"
  [ -n "$COOLIFY_VERSION" ] || COOLIFY_VERSION="$(docker inspect coolify --format '{{.Config.Image}}' | sed 's/.*://')"
  PROXY_IMAGE="$(docker inspect coolify-proxy --format '{{.Config.Image}}' 2>/dev/null || echo none)"
  case "$PROXY_IMAGE" in *traefik*) PROXY=Traefik ;; *caddy*) PROXY=Caddy ;; *) PROXY="no proxy" ;; esac
  info "found Coolify $COOLIFY_VERSION ($PROXY)"
  newest="$(printf '%s\n%s\n' "$MIN_COOLIFY" "${COOLIFY_VERSION%%-*}" | sort -V | tail -1)"
  if [ "$newest" != "${COOLIFY_VERSION%%-*}" ] || printf '%s' "$COOLIFY_VERSION" | grep -q -- '-beta'; then
    fail "Coolify $COOLIFY_VERSION is too old; Firstline needs $MIN_COOLIFY or newer.
    Update Coolify first (Settings → Update in Coolify, or: curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash),
    then run this installer again."
  fi
  [ "$PROXY" != "no proxy" ] || fail "Coolify's proxy isn't running. Start it in Coolify (Servers → Proxy), then run this again."
  ok "Using the Coolify already here. Only a '$PROJECT' project is added; nothing else changes."
  NEW_COOLIFY=0
else
  COOLIFY_LATEST="$(curl -fsSL --max-time 10 https://cdn.coollabs.io/coolify/versions.json 2>/dev/null |
    tr -d '\n ' | sed -n 's/.*"v4":{"version":"\([^"]*\)".*/\1/p' || true)"
  if [ "$COOLIFY_INSTALL_VERSION" = latest ]; then
    COOLIFY_INSTALL_VERSION="${COOLIFY_LATEST:-latest}"
    ok "No Coolify yet: Coolify $COOLIFY_INSTALL_VERSION (the newest) will be installed"
  else
    printf '%s' "$COOLIFY_INSTALL_VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' ||
      fail "--coolify-version wants a version like $COOLIFY_TESTED, or latest"
    if [ "$COOLIFY_INSTALL_VERSION" = "$COOLIFY_TESTED" ]; then
      ok "No Coolify yet: Coolify $COOLIFY_INSTALL_VERSION will be installed (the version Firstline is tested with)"
    else
      ok "No Coolify yet: Coolify $COOLIFY_INSTALL_VERSION will be installed"
      warn "Firstline is tested with Coolify $COOLIFY_TESTED."
    fi
    if [ -n "$COOLIFY_LATEST" ] && [ "$COOLIFY_LATEST" != "$COOLIFY_INSTALL_VERSION" ]; then
      info "Coolify $COOLIFY_LATEST is the newest; install it with --coolify-version latest"
    fi
  fi
  for p in 80 443 8000; do
    if ss -ltn "( sport = :$p )" 2>/dev/null | grep -q LISTEN; then
      fail "Port $p is already in use by $(ss -ltnp "( sport = :$p )" | awk 'NR==2 {print $6}'). Coolify needs ports 80, 443 and 8000."
    fi
  done
  NEW_COOLIFY=1
fi

if [ "$CHECK_ONLY" = 1 ]; then
  step "Checks passed"
  info "Point your two addresses at this server with A records at your domain registrar:"
  printf '\n      %-6s %-40s %s\n' "A" "${DOMAIN:-emr.example.org}" "$PUBLIC_IP"
  printf '      %-6s %-40s %s\n' "A" "${STORAGE_DOMAIN:-storage.${DOMAIN:-emr.example.org}}" "$PUBLIC_IP"
  [ -z "$SYNC_DOMAIN" ] || printf '      %-6s %-40s %s\n' "A" "$SYNC_DOMAIN" "$PUBLIC_IP"
  echo
  exit 0
fi

# ---------------------------------------------------------------- 2. questions

step "A few questions"
info "You need two addresses (domain names) with A records pointing at $PUBLIC_IP."
while ! valid_host "$DOMAIN"; do
  [ -z "$DOMAIN" ] || warn "'$DOMAIN' isn't a domain name"
  [ "$INTERACTIVE" = 1 ] || fail "--domain is required"
  ask DOMAIN "Address for Firstline (e.g. emr.example.org):"
done
[ -n "$STORAGE_DOMAIN" ] || ask STORAGE_DOMAIN "Address for file storage:" "storage.$DOMAIN"
valid_host "$STORAGE_DOMAIN" || fail "'$STORAGE_DOMAIN' isn't a domain name"
[ -z "$SYNC_DOMAIN" ] || valid_host "$SYNC_DOMAIN" || fail "'$SYNC_DOMAIN' isn't a domain name"
if [ "$NEW_COOLIFY" = 1 ]; then
  [ -n "$ADMIN_EMAIL" ] || ask ADMIN_EMAIL "Your email (for the Coolify admin account):"
  printf '%s' "$ADMIN_EMAIL" | grep -Eq '^[^@ ]+@[^@ ]+\.[^@ ]+$' || fail "A valid email is needed for the Coolify admin account (--email)"
fi

STAFF_BOT_NAME=""
if [ "$INTERACTIVE" = 1 ]; then
  echo
  info "Patient Telegram bot. Patients and families message your care team through it,"
  info "so Firstline needs one. In Telegram, message @BotFather, send /newbot, and paste"
  info "the token here. Its name is read from Telegram."
  [ -n "$PATIENT_BOT_TOKEN" ] || ask_bot PATIENT_BOT_TOKEN PATIENT_BOT_NAME "Patient bot"
  [ -n "$PATIENT_BOT_TOKEN" ] || warn "No patient bot: patients can't message you until you add one in Coolify."
  echo
  info "Staff notifications. iPhone push goes through Firstline's central push server,"
  info "which only serves organizations Firstline hosts: Apple accepts pushes only from"
  info "the app's publisher. On your own server, staff get their notices through a staff"
  info "Telegram bot instead (recommended). Make it a second bot, not the patient bot."
  if [ -z "$STAFF_BOT_TOKEN" ] && confirm "Set up the staff Telegram bot?" Y; then
    ask_bot STAFF_BOT_TOKEN STAFF_BOT_NAME "Staff bot"
  fi
  echo
  if [ -z "$RESEND_KEY" ] && confirm "Send email (sign-up confirmations, password resets) through Resend?" Y; then
    info "Get an API key at resend.com and verify your sending domain there."
    ask_secret RESEND_KEY "Resend API key (Enter to add it later):"
    [ -z "$RESEND_KEY" ] || ask EMAIL_FROM "Send emails from:" "Firstline <no-reply@${DOMAIN#*.}>"
  fi
fi
if [ -n "$STAFF_BOT_TOKEN" ] && [ "$STAFF_BOT_TOKEN" = "$PATIENT_BOT_TOKEN" ]; then
  fail "The staff bot and the patient bot must be two different bots."
fi
for t in "$STAFF_BOT_TOKEN" "$PATIENT_BOT_TOKEN"; do
  if [ -n "$t" ] && ! printf '%s' "$t" | grep -Eq '^[0-9]+:[A-Za-z0-9_-]{30,}$'; then
    fail "That doesn't look like a Telegram bot token (it looks like 123456:ABC...)."
  fi
done
# Tokens given as options: check them and read the patient bot's name.
if [ -n "$PATIENT_BOT_TOKEN" ] && [ -z "$PATIENT_BOT_NAME" ]; then
  rc=0; PATIENT_BOT_NAME="$(bot_check "$PATIENT_BOT_TOKEN")" || rc=$?
  [ "$rc" != 1 ] || fail "Telegram doesn't accept the patient bot token."
  [ -n "$PATIENT_BOT_NAME" ] || fail "Couldn't read the patient bot's name from Telegram; pass --patient-bot-name."
fi
if [ -n "$STAFF_BOT_TOKEN" ] && [ -z "$STAFF_BOT_NAME" ]; then
  rc=0; STAFF_BOT_NAME="$(bot_check "$STAFF_BOT_TOKEN")" || rc=$?
  [ "$rc" != 1 ] || fail "Telegram doesn't accept the staff bot token."
fi
if [ "$INTERACTIVE" = 0 ] && [ -z "$PATIENT_BOT_TOKEN" ]; then
  warn "No patient bot (--patient-bot-token): patients can't message you until you add one."
fi

# ---------------------------------------------------------------- 3. DNS

step "Checking DNS"
info "this server: $PUBLIC_IP"
resolve() {
  # Ask public DNS (what Let's Encrypt sees) when dig is there; otherwise the
  # system resolver, with its cache flushed so an old answer doesn't stick.
  if command -v dig >/dev/null; then
    dig +short A "$1" @1.1.1.1 2>/dev/null | grep -E '^[0-9.]+$' | tail -1
  else
    resolvectl flush-caches >/dev/null 2>&1 || true
    getent ahostsv4 "$1" 2>/dev/null | awk '{print $1; exit}'
  fi
}
dns_ok() {
  [ "$(resolve "$DOMAIN")" = "$PUBLIC_IP" ] && [ "$(resolve "$STORAGE_DOMAIN")" = "$PUBLIC_IP" ] &&
    { [ -z "$SYNC_DOMAIN" ] || [ "$(resolve "$SYNC_DOMAIN")" = "$PUBLIC_IP" ]; }
}
if dns_ok; then
  ok "$DOMAIN, $STORAGE_DOMAIN${SYNC_DOMAIN:+ and $SYNC_DOMAIN} point here"
elif [ "$SKIP_DNS" = 1 ]; then
  warn "DNS doesn't point here yet (--skip-dns): certificates come once it does"
else
  warn "Add these DNS records at your domain registrar:"
  printf '\n      %-6s %-40s %s\n' "A" "$DOMAIN" "$PUBLIC_IP"
  printf '      %-6s %-40s %s\n' "A" "$STORAGE_DOMAIN" "$PUBLIC_IP"
  [ -z "$SYNC_DOMAIN" ] || printf '      %-6s %-40s %s\n' "A" "$SYNC_DOMAIN" "$PUBLIC_IP"
  echo
  info "Waiting for them (Ctrl+C to stop; run again with --skip-dns to go ahead without)."
  for _ in $(seq 1 90); do dns_ok && break; sleep 10; printf '.'; done; echo
  dns_ok || fail "DNS still doesn't point here after 15 minutes."
  ok "DNS points here"
fi

# ---------------------------------------------------------------- 4. Coolify

COOLIFY_LOGGED_IN=0
coolify_password_changed() {
  [ "$(docker exec coolify-db psql -U coolify -d coolify -At -c \
    "select force_password_reset from users where id = 0" 2>/dev/null)" = "f" ]
}
login_gate() {
  local line="  ${R}${B}════════════════════════════════════════════════════════════════════${N}"
  printf '\n%s\n' "$line"
  printf '  %s%s  STOP. LOG IN TO COOLIFY NOW, BEFORE ANYTHING ELSE.%s\n' "$R" "$B" "$N"
  printf '%s\n\n' "$line"
  printf '  Coolify controls this whole server: Firstline, its database and every\n'
  printf '  patient record. Right now its only password is the one on this screen,\n'
  printf '  and its login page is open to the internet over plain HTTP.\n'
  printf '  Log in now and choose your own password. Do not skip this.\n\n'
  printf '    Open      %s%s%s\n' "$B" "http://$PUBLIC_IP:8000" "$N"
  printf '    Email     %s%s%s\n' "$B" "$ADMIN_EMAIL" "$N"
  printf '    Password  %s%s%s   (works once: Coolify makes you choose a new one)\n\n' "$B" "$COOLIFY_PASSWORD" "$N"
  if [ "$INTERACTIVE" = 0 ] || [ "$LOGIN_WAIT" = 0 ]; then
    warn "Not waiting (--no-login-wait / --non-interactive). Log in as soon as you can."
    return 0
  fi
  info "Waiting until you've logged in and set your own password. Firstline is built after that."
  info "Type skip and press Enter to go on without logging in (not recommended)."
  local ans="" waited=0
  while ! coolify_password_changed; do
    ans=""
    read -r -t 5 ans <&3 || true
    if [ "$ans" = "skip" ]; then
      warn "${R}${B}Skipped. Log in to Coolify and change its password as soon as this finishes.${N}"
      return 0
    fi
    waited=$((waited + 5))
    [ $((waited % 60)) -ne 0 ] || info "still waiting for you to log in at http://$PUBLIC_IP:8000"
  done
  COOLIFY_LOGGED_IN=1
  ok "Logged in to Coolify, with your own password. Thank you."
}

if [ "$NEW_COOLIFY" = 1 ] && [ "$DOCKER_SOURCE" = none ] && { [ "$OS_ID" = ubuntu ] || [ "$OS_ID" = debian ]; }; then
  step "Installing Docker"
  info "from Docker's official packages${DOCKER_PIN:+, version $DOCKER_PIN}"
  install_docker
  docker_state
  [ -n "$DOCKER_ENGINE" ] || fail "Docker was installed but doesn't answer (see /root/docker-install.log)."
  ok "Docker Engine $DOCKER_ENGINE, Compose $DOCKER_COMPOSE${DOCKER_PIN:+ (held at this version: apt-mark unhold docker-ce docker-ce-cli to allow upgrades)}"
fi

if [ "$NEW_COOLIFY" = 1 ]; then
  step "Installing Coolify $COOLIFY_INSTALL_VERSION"
  # Coolify wants upper and lower case, a number and a symbol.
  COOLIFY_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-20)-Fl9"
  info "this takes a few minutes"
  coolify_arg="$COOLIFY_INSTALL_VERSION"; [ "$coolify_arg" != latest ] || coolify_arg=""
  # shellcheck disable=SC2086  # empty means no argument: Coolify's newest
  curl -fsSL https://cdn.coollabs.io/coolify/install.sh | \
    env ROOT_USERNAME="admin" ROOT_USER_EMAIL="$ADMIN_EMAIL" ROOT_USER_PASSWORD="$COOLIFY_PASSWORD" bash -s -- $coolify_arg \
    > /root/coolify-install.log 2>&1 || fail "Coolify's installer failed; see /root/coolify-install.log"
  if grep -q "root user was not created" /root/coolify-install.log; then
    fail "Coolify installed, but its admin account wasn't created (see /root/coolify-install.log)."
  fi
  installed_version="$(docker inspect coolify --format '{{.Config.Image}}' 2>/dev/null | sed 's/.*://')"
  if [ "$COOLIFY_INSTALL_VERSION" != latest ] && [ -n "$installed_version" ] && [ "$installed_version" != "$COOLIFY_INSTALL_VERSION" ]; then
    warn "Asked for Coolify $COOLIFY_INSTALL_VERSION, but $installed_version is running."
  fi
  ok "Coolify ${installed_version:-$COOLIFY_INSTALL_VERSION} installed (log: /root/coolify-install.log)"
  info "Coolify updates itself every night by default; change that in Coolify → Settings → Update."
  # Make Coolify ask for a new password at the first login, so the one printed
  # below stops working as soon as the admin has logged in.
  for _ in $(seq 1 30); do
    tinker 'App\Models\User::where("id", 0)->update(["force_password_reset" => true]); echo "OK";' 2>/dev/null | grep -q OK && break
    sleep 5
  done
  login_gate
fi

step "Connecting to Coolify"
for _ in $(seq 1 60); do
  curl -s -o /dev/null --max-time 5 "$COOLIFY_API/health" && break
  sleep 5
done
curl -s -o /dev/null --max-time 5 "$COOLIFY_API/health" || fail "Coolify doesn't answer on port 8000."

if [ -z "$TOKEN" ]; then
  # A short-lived token for the root team, made inside Coolify so nobody has to
  # click through Keys & Tokens. Deleted again at the end (unless --keep-token).
  out="$(tinker '
$s = App\Models\InstanceSettings::get();
echo "API_WAS_ENABLED=" . ($s->is_api_enabled ? 1 : 0) . PHP_EOL;
$s->is_api_enabled = true; $s->save();
$u = App\Models\User::find(0) ?? App\Models\Team::find(0)?->members()->wherePivotIn("role", ["owner", "admin"])->first();
if (! $u) { echo "NO_ADMIN" . PHP_EOL; return; }
$t = $u->createToken("firstline-installer", ["root"], now()->addHours(3), 0);
echo "TOKEN=" . $t->plainTextToken . PHP_EOL;
' 2>&1)" || fail "Couldn't create a Coolify API token: $out"
  API_WAS_ENABLED="$(printf '%s\n' "$out" | sed -n 's/^API_WAS_ENABLED=//p')"
  if printf '%s' "$out" | grep -q NO_ADMIN; then
    fail "Coolify has no admin account yet. Open http://$PUBLIC_IP:8000 and create it, then run this again."
  fi
  TOKEN="$(printf '%s\n' "$out" | sed -n 's/^TOKEN=//p')"
  TOKEN_ID="${TOKEN%%|*}"
  [ -n "$TOKEN_ID" ] || fail "Couldn't create a Coolify API token: $out"
fi
api GET /version >/dev/null || fail "Coolify API refused the token (HTTP $API_STATUS). If Coolify limits API access by IP, allow 127.0.0.1."
ok "Coolify API ready"

if [ "$NEW_COOLIFY" = 1 ]; then
  SERVER_UUID="$(api GET /servers | jq -r '.[0].uuid')"
  api PATCH "/servers/$SERVER_UUID" '{"proxy_type":"caddy"}' >/dev/null 2>&1 || true
fi
SERVER_UUID="$(api GET /servers | jq -r '[.[] | select(.ip == "host.docker.internal" or .name == "localhost")][0].uuid // .[0].uuid')"
[ -n "$SERVER_UUID" ] && [ "$SERVER_UUID" != null ] || fail "Couldn't find this server in Coolify."

# ---------------------------------------------------------------- 5. deploy

step "Creating Firstline in Coolify"
PROJECT_UUID="$(api GET /projects | jq -r --arg n "$PROJECT" '[.[] | select(.name == $n)][0].uuid // empty')"
if [ -n "$PROJECT_UUID" ]; then
  info "project '$PROJECT' exists; reusing it"
else
  PROJECT_UUID="$(api POST /projects "$(jq -nc --arg n "$PROJECT" '{name: $n, description: "Firstline EMR"}')" | jq -r .uuid)" \
    || fail "Couldn't create the project (HTTP $API_STATUS)"
  ok "project '$PROJECT'"
fi

# Only look inside this project's production environment, never elsewhere on the server.
ENV_ID="$(api GET "/projects/$PROJECT_UUID/production" 2>/dev/null | jq -r '.id // empty' || true)"
APP_UUID=""
if [ -n "$ENV_ID" ]; then
  APP_UUID="$(api GET /applications | jq -r --argjson env "$ENV_ID" \
    '[.[] | select(.name == "firstline" and .environment_id == $env)][0].uuid // empty' 2>/dev/null || true)"
fi
if [ -n "$APP_UUID" ]; then
  info "resource 'firstline' exists; updating and redeploying it"
  # Follow --repo / --branch on a re-run too (only this resource is touched).
  # Coolify stores GitHub repositories as "owner/name" and adds the host back.
  repo_short="$(printf '%s' "$REPO" | sed -E 's#^https?://github\.com/##; s#\.git$##; s#/$##')"
  current_repo="$(api GET "/applications/$APP_UUID" | jq -r '.git_repository // empty' || true)"
  patch_body="$(jq -nc --arg branch "$BRANCH" '{git_branch: $branch}')"
  if [ -n "$current_repo" ] && [ "${current_repo%/}" != "$repo_short" ]; then
    patch_body="$(jq -nc --arg branch "$BRANCH" --arg repo "$repo_short" '{git_branch: $branch, git_repository: $repo}')"
  fi
  api PATCH "/applications/$APP_UUID" "$patch_body" >/dev/null || fail "Couldn't update the resource's branch (HTTP $API_STATUS)"
else
  body="$(jq -nc \
    --arg project "$PROJECT_UUID" --arg server "$SERVER_UUID" \
    --arg repo "$REPO" --arg branch "$BRANCH" \
    --arg web "https://$DOMAIN:3000" --arg storage "https://$STORAGE_DOMAIN:9100" \
    '{project_uuid: $project, server_uuid: $server, environment_name: "production",
      git_repository: $repo, git_branch: $branch, build_pack: "dockercompose",
      ports_exposes: "3000", docker_compose_location: "/docker-compose.yaml",
      name: "firstline", description: "Firstline EMR",
      docker_compose_domains: [{name: "web", domain: $web}, {name: "rustfs-server", domain: $storage}],
      instant_deploy: false}')"
  resp="$(api POST /applications/public "$body")" || fail "Couldn't create the resource (HTTP $API_STATUS): $resp"
  APP_UUID="$(printf '%s' "$resp" | jq -r .uuid)"
  ok "resource 'firstline' (web, database, storage, notifications)"
fi

# Offline sync: route the powersync service at --sync-domain. Coolify keeps a domain only for
# a service it has already seen in the compose file, so an older resource (made before the
# file had the service) gets its compose file reloaded from the repository first.
if [ -n "$SYNC_DOMAIN" ]; then
  sync_routed() { [ "$(cq "select coalesce(nullif(docker_compose_domains, ''), '{}')::jsonb ? 'powersync' from applications where uuid = '$APP_UUID'")" = t ]; }
  if ! sync_routed; then
    if [ "$(cq "select coalesce(docker_compose_raw, '') ~ '(^|\n)\s+powersync:\s*(\n|$)' from applications where uuid = '$APP_UUID'")" != t ]; then
      tinker "App\\Models\\Application::where(\"uuid\", \"$APP_UUID\")->firstOrFail()->loadComposeFile(); echo \"RELOADED\";" 2>&1 |
        grep -q RELOADED || fail "Couldn't reload docker-compose.yaml from the repository (Coolify → firstline → Reload Compose File)."
    fi
    body="$(jq -nc --arg web "https://$DOMAIN:3000" --arg storage "https://$STORAGE_DOMAIN:9100" --arg sync "https://$SYNC_DOMAIN:6061" \
      '{docker_compose_domains: [{name: "web", domain: $web}, {name: "rustfs-server", domain: $storage}, {name: "powersync", domain: $sync}]}')"
    api PATCH "/applications/$APP_UUID" "$body" >/dev/null || fail "Couldn't set the sync address (HTTP $API_STATUS)"
    sync_routed || fail "Coolify didn't keep the sync address: the branch's docker-compose.yaml has no powersync service."
  fi
  ok "offline sync at https://$SYNC_DOMAIN"
fi

set_env() { # set_env KEY VALUE: create or update one variable on the resource
  [ -n "$2" ] || return 0
  local body
  body="$(jq -nc --arg k "$1" --arg v "$2" '{key: $k, value: $v, is_preview: false}')"
  api PATCH "/applications/$APP_UUID/envs" "$body" >/dev/null 2>&1 ||
    api POST "/applications/$APP_UUID/envs" "$body" >/dev/null ||
    fail "Couldn't set $1 (HTTP $API_STATUS)"
}
set_env STAFF_BOT_TOKEN "$STAFF_BOT_TOKEN"
# Where admins open Coolify from Firstline's admin dashboard: Coolify's own
# domain if it has one, otherwise the server's address on port 8000.
coolify_fqdn="$(cq "select coalesce(fqdn, '') from instance_settings limit 1" || true)"
case "$coolify_fqdn" in
  "") COOLIFY_DASHBOARD="http://$PUBLIC_IP:8000" ;;
  http://*|https://*) COOLIFY_DASHBOARD="${coolify_fqdn%/}" ;;
  *) COOLIFY_DASHBOARD="https://${coolify_fqdn%/}" ;;
esac
[ -n "$PUBLIC_IP" ] || [ -n "$coolify_fqdn" ] || COOLIFY_DASHBOARD=""
set_env FIRSTLINE_COOLIFY_URL "$COOLIFY_DASHBOARD"
env_uuid="$(api GET "/projects/$PROJECT_UUID/production" 2>/dev/null | jq -r '.uuid // empty' 2>/dev/null || true)"
if [ -n "$env_uuid" ]; then
  set_env FIRSTLINE_COOLIFY_RESOURCE_PATH "/project/$PROJECT_UUID/environment/$env_uuid/application/$APP_UUID"
fi
set_env TELEGRAM_BOT_TOKEN "$PATIENT_BOT_TOKEN"
[ -z "$SYNC_DOMAIN" ] || set_env PUBLIC_POWERSYNC_URL "https://$SYNC_DOMAIN"
set_env NEXT_PUBLIC_TELEGRAM_BOT_NAME "$PATIENT_BOT_NAME"
set_env RESEND_API_KEY "$RESEND_KEY"
set_env EMAIL_FROM_ADDRESS "$EMAIL_FROM"
[ -z "${FIRSTLINE_TEST_LABEL:-}" ] || info "test run"

step "Building and starting Firstline"
info "the first build takes 5-15 minutes"
DEPLOY_UUID="$(api POST "/deploy?uuid=$APP_UUID&force=false" | jq -r '.deployments[0].deployment_uuid // empty')" ||
  fail "Couldn't start the deployment (HTTP $API_STATUS)"
[ -n "$DEPLOY_UUID" ] || fail "Coolify didn't return a deployment"
start=$(date +%s); last=""
while :; do
  status="$(api GET "/deployments/$DEPLOY_UUID" | jq -r '.status // empty' 2>/dev/null || true)"
  if [ "$status" != "$last" ]; then [ -z "$status" ] || info "$status"; last="$status"; fi
  case "$status" in
    finished) break ;;
    failed|cancelled*)
      warn "Last lines of the deployment log:"
      api GET "/deployments/$DEPLOY_UUID" | jq -r '.logs // "[]"' | jq -r '.[]?.output // empty' 2>/dev/null | tail -25 | sed 's/^/      /'
      fail "The deployment $status. Full log in Coolify → $PROJECT → firstline → Deployments." ;;
  esac
  [ $(( $(date +%s) - start )) -lt 2400 ] || fail "The deployment is taking more than 40 minutes; check it in Coolify."
  sleep 10
done
ok "built and started in $(( ($(date +%s) - start) / 60 )) min"

step "Waiting for https://$DOMAIN"
for _ in $(seq 1 60); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "https://$DOMAIN/api/health")" = 200 ] && break
  sleep 5
done
[ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "https://$DOMAIN/api/health")" = 200 ] ||
  fail "https://$DOMAIN/api/health doesn't answer yet. Check DNS and the certificate in Coolify, then open the address."
ok "online, with a certificate"

# ---------------------------------------------------------------- 6. summary

SETUP_CODE="$(api GET "/applications/$APP_UUID/envs" | jq -r '[.[] | select(.key == "SERVICE_PASSWORD_SETUPCODE")][0].value // empty')"
# The storage key Coolify made for this install (FIRSTLINE_STORAGE_KEY): every stored file is
# encrypted with it. Its fingerprint is what Server Setup shows; the key itself goes only
# into the root-only summary file, for a printed copy kept offline.
STORAGE_KEY="$(api GET "/applications/$APP_UUID/envs" | jq -r '[.[] | select(.key == "SERVICE_PASSWORD_64_STORAGEKEY")][0].value // empty')"
storage_key_fingerprint() { # the key id, as apps/web/lib/storage/storageKey.ts computes it
  local hex
  if printf '%s' "$1" | grep -Eq '^[0-9a-fA-F]{64}$'; then hex="$1"
  else hex="$(printf '%s' "$1" | openssl dgst -sha256 -r | cut -c1-64)"; fi
  printf '%s' "firstline storage key id" | openssl dgst -sha256 -mac HMAC -macopt "hexkey:$hex" -r |
    cut -c1-16 | sed -E 's/(....)(....)(....)(....)/\1 \2 \3 \4/'
}
STORAGE_KEY_FP=""
[ -z "$STORAGE_KEY" ] || STORAGE_KEY_FP="$(storage_key_fingerprint "$STORAGE_KEY")"
COOLIFY_URL="http://$PUBLIC_IP:8000"
if [ "$NEW_COOLIFY" = 1 ] && coolify_password_changed; then COOLIFY_LOGGED_IN=1; fi
umask 077
{
  echo "Firstline install, $(date -u +%Y-%m-%dT%H:%MZ)"
  echo
  echo "Open:        https://$DOMAIN/setup"
  echo "Setup code:  $SETUP_CODE"
  echo "Storage:     https://$STORAGE_DOMAIN"
  [ -z "$SYNC_DOMAIN" ] || echo "Sync:        https://$SYNC_DOMAIN"
  echo "Coolify:     $COOLIFY_URL (project '$PROJECT', resource 'firstline')"
  if [ "$NEW_COOLIFY" = 1 ] && [ "$COOLIFY_LOGGED_IN" = 1 ]; then
    echo "Coolify login: $ADMIN_EMAIL (with the password you chose)"
  elif [ "$NEW_COOLIFY" = 1 ]; then
    echo "Coolify login: $ADMIN_EMAIL / $COOLIFY_PASSWORD (one-time: log in and change it now)"
  fi
  echo
  echo "Keep a copy of /data/coolify/source/.env somewhere safe: Coolify needs it to"
  echo "read its own stored secrets after a restore."
  echo
  if [ -n "$STORAGE_KEY" ]; then
    echo "Storage key (FIRSTLINE_STORAGE_KEY): $STORAGE_KEY"
    echo "Fingerprint: $STORAGE_KEY_FP (Admin → Server setup shows the same)"
    echo "Every stored file is encrypted with this key. Print this page and keep it offline:"
    echo "without the key, stored files and stored backups can't be opened."
  else
    echo "Storage key: not found. Open Admin → Server setup: it says how to add FIRSTLINE_STORAGE_KEY."
  fi
} > "$INSTALL_TXT"

printf '\n%s  Firstline is ready.%s\n\n' "$G$B" "$N"
printf '  Open        %shttps://%s/setup%s\n' "$B" "$DOMAIN" "$N"
printf '  Setup code  %s%s%s\n\n' "$B" "${SETUP_CODE:-see Coolify: SERVICE_PASSWORD_SETUPCODE}" "$N"
bot_line() { # bot_line TOKEN NAME OFF_TEXT
  if [ -n "$1" ]; then echo "on${2:+ (@$2)}"; else echo "$3"; fi
}
printf '  Patient bot %s\n' "$(bot_line "$PATIENT_BOT_TOKEN" "$PATIENT_BOT_NAME" "${R}off: patients can't message you. Add TELEGRAM_BOT_TOKEN and NEXT_PUBLIC_TELEGRAM_BOT_NAME in Coolify${N}")"
printf '  Staff bot   %s\n' "$(bot_line "$STAFF_BOT_TOKEN" "$STAFF_BOT_NAME" "off (recommended: add STAFF_BOT_TOKEN in Coolify)")"
printf '  Sync        %s\n' "$([ -n "$SYNC_DOMAIN" ] && echo "on (https://$SYNC_DOMAIN)" || echo "off: the iPhone app needs it (run again with --sync-domain)")"
printf '  Email       %s\n\n' "$([ -n "$RESEND_KEY" ] && echo "on" || echo "off (add RESEND_API_KEY in Coolify)")"
if [ -n "$STORAGE_KEY_FP" ]; then
  printf '  %sStorage key%s fingerprint %s. Files are stored encrypted with it.\n' "$B" "$N" "$STORAGE_KEY_FP"
  info "Print the key from $INSTALL_TXT and keep it offline: stored files can't be opened without it."
  echo
fi
info "Saved to $INSTALL_TXT (only root can read it)."
echo
printf '  %sChanging settings later%s\n' "$B" "$N"
info "In Firstline: Admin → Server setup lists every setting, what's set and what's missing."
info "Day-to-day settings (staff accounts, sign-in rules, the staff bot) are in the admin dashboard."
info "Server settings live in Coolify: $PROJECT → firstline → Environment Variables."
info "Change a value there, then press Redeploy."
echo
printf '  %sNext%s\n' "$B" "$N"
info "After you sign in, the admin dashboard opens with a checklist of the steps that are left."
info "If something goes wrong later, run the same command with --doctor: it checks the server"
info "and says how to fix what it finds."
if [ "$NEW_COOLIFY" = 1 ]; then
  echo
  if [ "$COOLIFY_LOGGED_IN" = 1 ]; then
    info "Coolify: http://$PUBLIC_IP:8000. Next: give it a domain in Settings, then close port 8000."
  else
    printf '  %s%s! You have not logged in to Coolify yet. Do it now: http://%s:8000%s\n' "$R" "$B" "$PUBLIC_IP" "$N"
    printf '  %s  Email %s, password %s (Coolify then asks for a new one).%s\n' "$R" "$ADMIN_EMAIL" "$COOLIFY_PASSWORD" "$N"
  fi
fi
if [ "$KEEP_TOKEN" = 1 ] && [ -n "$TOKEN_ID" ]; then
  info "Coolify API token kept for the CLI: coolify context add firstline $COOLIFY_URL '$TOKEN'"
fi

# ---------------------------------------------------------------- 7. Coolify CLI and AI agents
# docs/features/agent-setup/plan.md (D7). Kept in one block: other branches edit this file too.
# The installer's own token is deleted either way; the admin makes their own for the CLI.

# The values a prompt for an agent needs, read from Coolify so a re-run without
# --sync-domain still lists every domain. Falls back to what this run was given.
cli_domains="$(cq "select coalesce(nullif(docker_compose_domains, ''), '{}') from applications where uuid = '$APP_UUID'" |
  jq -r 'to_entries[] | select((.value.domain // "") != "") | "\(.key)=\(.value.domain)"' 2>/dev/null || true)"
[ -n "$cli_domains" ] || cli_domains="$(printf 'web=https://%s:3000\nrustfs-server=https://%s:9100' "$DOMAIN" "$STORAGE_DOMAIN"
  [ -z "$SYNC_DOMAIN" ] || printf '\npowersync=https://%s:6061' "$SYNC_DOMAIN")"
cli_host() { # every domain of one service, without ports
  printf '%s\n' "$cli_domains" | sed -n "s#^$1=##p" | head -1 | sed -E 's#(://[^:/,]+)(:[0-9]+)?[^,]*#\1#g; s#,#, #g'
}
cli_other="$(printf '%s\n' "$cli_domains" | grep -Ev '^(web|rustfs-server|powersync)=' | paste -sd ' ' - || true)"
{
  echo
  echo "For the Coolify CLI (https://firstline.care/install/agent/)"
  echo "Resource UUID: $APP_UUID"
  echo "Project:       $PROJECT"
  echo "Firstline:     $(cli_host web)"
  echo "Storage:       $(cli_host rustfs-server)"
  if [ -n "$(cli_host powersync)" ]; then echo "Sync:          $(cli_host powersync)"; else echo "Sync:          off"; fi
  [ -z "$cli_other" ] || echo "Other domains: $cli_other"
} >> "$INSTALL_TXT"

if [ "$AGENT" != 1 ] && [ "$INTERACTIVE" = 1 ]; then
  echo
  confirm "Use the Coolify CLI or an AI agent with this server?" N && AGENT=1
fi
if [ "$AGENT" = 1 ]; then
  KEEP_API=1
  echo
  printf '  %sCoolify CLI and AI agents%s\n' "$B" "$N"
  info "Coolify's API stays on. Make a token for the CLI yourself, on your own computer:"
  info "1. In Coolify: Keys & Tokens → API tokens. Permissions read, write and deploy."
  info "   Never root or read:sensitive: without them the token can't read passwords or keys."
  info "2. Install the Coolify CLI, then run this yourself (not through an agent):"
  info "   coolify context add firstline ${COOLIFY_DASHBOARD:-$COOLIFY_URL} <token>"
  info "The token reaches every resource in your Coolify team. Delete it when you're done."
  info "Prompts for an agent: https://firstline.care/install/agent/"
  info "The values they need are in $INSTALL_TXT (For the Coolify CLI)."
elif [ "$API_WAS_ENABLED" = 0 ] && [ "$KEEP_TOKEN" != 1 ]; then
  info "Coolify's API is off again. Run again with --agent to leave it on for the Coolify CLI."
fi
echo
