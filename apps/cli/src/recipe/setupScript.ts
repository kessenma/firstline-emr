// Docs: https://docs.firstline.care/openemr/command-line/
// apps/cli/src/recipe/setupScript.ts
// The script `firstline openemr recipe --script` writes (OpenEMR plan, Phase 8 → CD11, "The setup
// script"). Whoever runs OpenEMR reads it and runs it on the OpenEMR host; Firstline never runs
// it, and it holds nothing secret: OpenEMR's address, the Firstline server's address and commit in
// the header, and the four setting names.
//
// POSIX sh (checked with dash and BusyBox sh). It finds OpenEMR (a running openemr/openemr
// container, or a plain install's sites/default/sqlconf.php), reads the four `globals` rows and
// shows "now → would be" (a dry run unless --apply). With --apply and a confirm it runs one
// `UPDATE globals ... WHERE gl_name IN (...)` pair, reads the rows back, and prints the screen
// steps that stay in OpenEMR. The database login is read on that host (inside the container, or
// from sqlconf.php; else asked) and reaches the client through MYSQL_PWD, never the command line.
//
// The script text is a raw template: shell `${...}` can't appear in it (TypeScript would read it
// as a placeholder), so the shell side uses plain `$NAME` only.

import { addressProblem, API_SWITCHES, dockerLines, RECIPE_SETTINGS, screenSteps, SITE_ADDRESS_SETTING, sqlLines, type ClientIds } from "./recipe";

export interface SetupScriptInput {
  /** OpenEMR's own address (site_addr_oath); empty when unknown (then --site-address is required). */
  siteAddress: string;
  /** The Firstline server's public address, for the header. */
  firstlineServer: string;
  /** The server's short commit, for the header. */
  commit: string | null;
  cliVersion: string;
  /** YYYY-MM-DD. */
  writtenOn: string;
  connected: boolean;
  clients?: ClientIds;
}

/** Only plain characters reach the script's comments and strings. */
const plain = (v: string | null | undefined, re: RegExp) => (v && re.test(v) ? v : "");

export function setupScript(input: SetupScriptInput): string {
  if (input.siteAddress && addressProblem(input.siteAddress)) {
    throw new Error(addressProblem(input.siteAddress)!);
  }
  const site = input.siteAddress;
  const server = plain(input.firstlineServer, /^https?:\/\/[A-Za-z0-9._~:/%-]+$/);
  const commit = plain(input.commit, /^[0-9A-Za-z._-]{1,40}$/);
  const version = plain(input.cliVersion, /^[0-9A-Za-z.+-]{1,40}$/);
  const day = plain(input.writtenOn, /^\d{4}-\d{2}-\d{2}$/);
  const switches = API_SWITCHES.join(" ");
  const inList = RECIPE_SETTINGS.map((n) => `'${n}'`).join(", ");
  const comment = (lines: string[]) => lines.map((l) => `# ${l}`.trimEnd()).join("\n");
  // The screen steps are printed by the script with the address it ends up using.
  const steps = (addr: string) => screenSteps({ first: 1, connected: input.connected, address: addr, clients: input.clients });
  const stepsText = steps("__SITE__").map((l) => l.replace(/"/g, '\\"'));
  const ids = [input.clients?.pull, input.clients?.send].filter((x): x is string => !!x);
  if (ids.some((id) => !/^[A-Za-z0-9._~-]{1,120}$/.test(id))) throw new Error("Unexpected client id");

  return String.raw`#!/bin/sh
# setup-openemr.sh: turns on the four OpenEMR settings Firstline needs.
# Written by "firstline openemr recipe --script" (firstline ${version || "?"}) on ${day || "?"}
# for the Firstline server ${server || "(unknown)"}${commit ? ` (commit ${commit})` : ""}.
#
# Read it before running it. Run it on the OpenEMR host; Firstline never runs it, and it holds
# no secret. It changes only these rows of OpenEMR's "globals" table, nothing else:
#   ${switches}  ->  1
#   ${SITE_ADDRESS_SETTING}  ->  OpenEMR's own address${site ? ` (${site})` : " (give it with --site-address)"}
# OpenEMR's database login is read on this host (inside the OpenEMR container, or from
# sites/default/sqlconf.php), or asked; it is passed to mysql in MYSQL_PWD, never as an argument.
#
# Usage: sh setup-openemr.sh [--apply] [--yes] [--container NAME] [--openemr-dir DIR]
#                            [--site-address URL]
#   (nothing)          dry run: shows each setting now and what it would become; changes nothing
#   --apply            makes the change after a confirm (--yes answers it)
#   --container NAME   the OpenEMR container, when more than one runs here
#   --openemr-dir DIR  OpenEMR's folder (holds sites/default/sqlconf.php); inside the container
#                      when used with Docker
#   --site-address URL OpenEMR's own address${site ? ` (default ${site})` : " (required)"}
# Exit: 0 done or nothing to change, 1 failed, 2 can't tell what to change (prints the SQL
# instead), 3 declined at the confirm.
#
# The same settings by hand:
#   Docker (the 8.x image writes these on every start; the 7.x images ignore them):
${comment((site ? dockerLines(site) : dockerLines("https://openemr.example.org")).map((l) => `    ${l}`))}
#   Other installs and the 7.x images, in OpenEMR's database:
${comment((site ? sqlLines(site) : sqlLines("https://openemr.example.org")).map((l) => `    ${l}`))}

set -eu

SITE_ADDRESS='${site}'
SITE_NAME='default'
APPLY=0
YES=0
CONTAINER=''
OPENEMR_DIR=''
SETTINGS='${RECIPE_SETTINGS.join(" ")}'
USUAL_DIRS='/var/www/localhost/htdocs/openemr /var/www/html/openemr /var/www/openemr'

say() { printf '%s\n' "$*"; }
err() { printf '%s\n' "$*" >&2; }

usage() {
  say 'Usage: sh setup-openemr.sh [--apply] [--yes] [--container NAME] [--openemr-dir DIR] [--site-address URL]'
  say '  Without --apply it only shows what it would change. See the comments at the top.'
}

while [ $# -gt 0 ]; do
  case "$1" in
    --apply) APPLY=1 ;;
    --yes) YES=1 ;;
    --container|--openemr-dir|--site-address)
      if [ $# -lt 2 ] || [ -z "$2" ]; then err "$1 needs a value"; exit 2; fi
      case "$1" in
        --container) CONTAINER=$2 ;;
        --openemr-dir) OPENEMR_DIR=$2 ;;
        --site-address) SITE_ADDRESS=$2 ;;
      esac
      shift ;;
    -h|--help) usage; exit 0 ;;
    *) err "Unknown option: $1"; usage >&2; exit 2 ;;
  esac
  shift
done

# OpenEMR's address goes into SQL: plain URL characters only.
SITE_ADDRESS=$(printf '%s' "$SITE_ADDRESS" | sed 's:/*$::')
case "$SITE_ADDRESS" in
  https://?*|http://?*) ;;
  '') err "OpenEMR's own address is needed: --site-address https://openemr.example.org"; exit 2 ;;
  *) err "OpenEMR's address must start with https:// (or http:// for a test server)"; exit 2 ;;
esac
case "$SITE_ADDRESS" in
  *[!A-Za-z0-9._~:/%-]*) err "OpenEMR's address can only hold letters, digits and . _ ~ : / % -"; exit 2 ;;
esac

SQL_READ="SELECT gl_name, gl_value FROM globals WHERE gl_name IN (${inList}) ORDER BY gl_name;"
SQL_UPDATE="UPDATE globals SET gl_value = '1' WHERE gl_name IN (${API_SWITCHES.map((n) => `'${n}'`).join(", ")}); UPDATE globals SET gl_value = '$SITE_ADDRESS' WHERE gl_name = '${SITE_ADDRESS_SETTING}';"

print_sql() {
  say "Run this in OpenEMR's database (as its own database user); no restart is needed:"
  say ''
  say "  UPDATE globals SET gl_value = '1'"
  say "    WHERE gl_name IN (${API_SWITCHES.map((n) => `'${n}'`).join(", ")});"
  say "  UPDATE globals SET gl_value = '$SITE_ADDRESS' WHERE gl_name = '${SITE_ADDRESS_SETTING}';"
}

docker_lines() {
${API_SWITCHES.map((n) => `  say "    OPENEMR_SETTING_${n}: 1"`).join("\n")}
  say "    OPENEMR_SETTING_${SITE_ADDRESS_SETTING}: '$SITE_ADDRESS'"
}

screen_steps() {
  say ''
  say 'Then, in OpenEMR and here (these stay in OpenEMR on purpose: enabling a client writes'
  say "OpenEMR's own audit entry):"
${stepsText.map((l) => `  say "  ${l.replace(/__SITE__/g, "$SITE_ADDRESS")}"`).join("\n")}
}

# The part that runs next to OpenEMR (inside the container, or on this host). Arguments: what to
# do (info | sql), OpenEMR's folder or "auto", the site name. SQL comes on stdin. It reads
# sqlconf.php, or FL_DB_* when set (a login typed at the prompt), and gives the password to the
# client in MYSQL_PWD only.
DB_HELPER=$(cat <<'HELPER'
what=$1; dir=$2; site=$3
if [ "$dir" = auto ]; then
  dir=''
  for d in /var/www/localhost/htdocs/openemr /var/www/html/openemr /var/www/openemr; do
    if [ -f "$d/sites/$site/sqlconf.php" ]; then dir=$d; break; fi
  done
  [ -n "$dir" ] || { echo "no-openemr"; exit 4; }
fi
conf="$dir/sites/$site/sqlconf.php"
if [ "$what" = info ]; then
  [ -f "$conf" ] || { echo "no-openemr"; exit 4; }
  echo "dir=$dir"
  v=$(for k in major minor patch; do
    sed -n "s/^[[:space:]]*[\$]v_$k[[:space:]]*=[[:space:]]*['\"]\([0-9]*\)['\"].*/\1/p" "$dir/version.php" 2>/dev/null | head -n 1
  done | tr '\n' . | sed 's/\.$//')
  echo "version=$v"
  if grep -q OPENEMR_SETTING_ /root/devtoolsLibrary.source "$dir/openemr.sh" 2>/dev/null; then echo "envsettings=yes"; else echo "envsettings=no"; fi
  if [ -r "$conf" ]; then echo "readable=yes"; else echo "readable=no"; fi
  if command -v mariadb >/dev/null 2>&1 || command -v mysql >/dev/null 2>&1; then echo "client=yes"; else echo "client=no"; fi
  exit 0
fi
val() {
  sed -n "s/^[[:space:]]*[\$]$1[[:space:]]*=[[:space:]]*['\"]\(.*\)['\"][[:space:]]*;.*/\1/p" "$conf" | head -n 1 | sed -e "s/\\\\'/'/g" -e 's/\\\\/\\/g'
}
if [ -n "$FL_DB_LOGIN" ]; then
  host=$FL_DB_HOST; port=$FL_DB_PORT; login=$FL_DB_LOGIN; dbase=$FL_DB_NAME
else
  [ -r "$conf" ] || { echo "can't read $conf" >&2; exit 6; }
  host=$(val host); port=$(val port); login=$(val login); dbase=$(val dbase)
  MYSQL_PWD=$(val pass); export MYSQL_PWD
fi
client=$(command -v mariadb || command -v mysql || true)
[ -n "$client" ] || { echo "no mysql client here" >&2; exit 5; }
[ -n "$host" ] || host=localhost
[ -n "$port" ] || port=3306
sqlin=$(cat)
if out=$(printf '%s\n' "$sqlin" | "$client" --batch --skip-column-names -h "$host" -P "$port" -u "$login" "$dbase" 2>&1); then
  printf '%s\n' "$out"; exit 0
fi
# OpenEMR's own image talks to its database without TLS (--skip-ssl); a newer client refuses
# that unless told. Only then try the same.
case "$out" in
  (*SSL*|*TLS*|*ssl*) printf '%s\n' "$sqlin" | exec "$client" --skip-ssl --batch --skip-column-names -h "$host" -P "$port" -u "$login" "$dbase" ;;
esac
printf '%s\n' "$out" >&2
exit 1
HELPER
)

MODE=''
FL_DB_LOGIN=''; FL_DB_HOST=''; FL_DB_PORT=''; FL_DB_NAME=''
export FL_DB_LOGIN FL_DB_HOST FL_DB_PORT FL_DB_NAME

helper() {
  if [ "$MODE" = docker ]; then
    docker exec -i "$CONTAINER" sh -c "$DB_HELPER" setup-openemr "$1" "$TARGET_DIR" "$SITE_NAME"
  else
    sh -c "$DB_HELPER" setup-openemr "$1" "$TARGET_DIR" "$SITE_NAME"
  fi
}

# ── Find OpenEMR ──

TARGET_DIR=auto
[ -z "$OPENEMR_DIR" ] || TARGET_DIR=$OPENEMR_DIR

if [ -n "$CONTAINER" ]; then
  MODE=docker
elif [ -z "$OPENEMR_DIR" ] && command -v docker >/dev/null 2>&1; then
  if LIST=$(docker ps --format '{{.Names}} {{.Image}}' </dev/null 2>/dev/null); then
    FOUND=$(printf '%s\n' "$LIST" | while read -r name image; do
      case "$image" in (openemr/openemr*|*/openemr/openemr*) printf '%s\n' "$name" ;; esac
    done)
    COUNT=$(printf '%s' "$FOUND" | grep -c . || true)
    if [ "$COUNT" -gt 1 ]; then
      err 'More than one OpenEMR container runs here:'
      printf '%s\n' "$FOUND" | sed 's/^/  /' >&2
      err 'Say which one: --container NAME'
      exit 2
    fi
    if [ "$COUNT" -eq 1 ]; then MODE=docker; CONTAINER=$FOUND; fi
  else
    err "Docker is installed but \"docker ps\" failed here (permissions?); looking for a plain install."
  fi
fi
if [ -z "$MODE" ]; then
  if [ -n "$OPENEMR_DIR" ]; then
    MODE=plain
  else
    for d in $USUAL_DIRS; do
      if [ -f "$d/sites/$SITE_NAME/sqlconf.php" ]; then MODE=plain; TARGET_DIR=$d; break; fi
    done
  fi
fi
if [ -z "$MODE" ]; then
  err "Found neither a running openemr/openemr container nor OpenEMR in $USUAL_DIRS."
  err 'Give --container NAME or --openemr-dir DIR, or run the SQL below yourself.'
  print_sql
  exit 2
fi

if ! INFO=$(helper info </dev/null); then
  if [ "$MODE" = docker ]; then err "Couldn't find OpenEMR inside container $CONTAINER (give --openemr-dir)."; else err "No OpenEMR at $TARGET_DIR."; fi
  print_sql
  exit 2
fi
info() { printf '%s\n' "$INFO" | sed -n "s/^$1=//p"; }
TARGET_DIR=$(info dir)
OE_VERSION=$(info version)
ENV_SETTINGS=$(info envsettings)
case "$OE_VERSION" in 7.*|6.*|5.*) ENV_SETTINGS=no ;; esac
if [ "$MODE" = docker ]; then
  say "OpenEMR $OE_VERSION in container $CONTAINER ($TARGET_DIR)"
else
  say "OpenEMR $OE_VERSION at $TARGET_DIR"
fi

if [ "$(info client)" = no ]; then
  err "No mysql or mariadb client here to read OpenEMR's settings."
  print_sql
  exit 2
fi
if [ "$(info readable)" = no ]; then
  # A plain install's sqlconf.php often belongs to the web server's user.
  if [ "$MODE" = docker ] || [ ! -t 0 ]; then
    err "Can't read $TARGET_DIR/sites/$SITE_NAME/sqlconf.php as $(id -un). Run as the web server's user or with sudo."
    exit 1
  fi
  say "Can't read sqlconf.php as $(id -un); type OpenEMR's database login instead."
  printf 'Database host [localhost]: '; read -r FL_DB_HOST || true
  printf 'Database port [3306]: '; read -r FL_DB_PORT || true
  printf 'Database name [openemr]: '; read -r FL_DB_NAME || true
  printf 'Database user [openemr]: '; read -r FL_DB_LOGIN || true
  printf 'Password (not shown): '
  stty -echo 2>/dev/null || true
  read -r MYSQL_PWD || true
  stty echo 2>/dev/null || true
  printf '\n'
  export MYSQL_PWD
  [ -n "$FL_DB_HOST" ] || FL_DB_HOST=localhost
  [ -n "$FL_DB_PORT" ] || FL_DB_PORT=3306
  [ -n "$FL_DB_NAME" ] || FL_DB_NAME=openemr
  [ -n "$FL_DB_LOGIN" ] || FL_DB_LOGIN=openemr
fi

# ── Read, compare ──

read_settings() {
  if ! CURRENT=$(printf '%s\n' "$SQL_READ" | helper sql); then
    err "Couldn't read OpenEMR's settings (see the message above)."
    exit 1
  fi
}
now_value() { printf '%s\n' "$CURRENT" | awk -F '\t' -v n="$1" '$1 == n { print $2; exit }'; }
want_value() { if [ "$1" = ${SITE_ADDRESS_SETTING} ]; then printf '%s' "$SITE_ADDRESS"; else printf '1'; fi; }
has_row() { printf '%s\n' "$CURRENT" | awk -F '\t' -v n="$1" '$1 == n { found = 1 } END { exit !found }'; }

read_settings
CHANGES=0
MISSING=0
say ''
say 'Setting                 now -> would be'
for s in $SETTINGS; do
  if has_row "$s"; then now=$(now_value "$s"); else now='(no row)'; MISSING=1; fi
  want=$(want_value "$s")
  if [ "$now" = "$want" ]; then
    printf '  %-22s %s (already)\n' "$s" "$now"
  else
    printf '  %-22s %s -> %s\n' "$s" "$now" "$want"
    CHANGES=1
  fi
done
say ''

if [ "$MISSING" = 1 ]; then
  err 'Some settings have no row in OpenEMR yet. Open Admin -> Config -> Connectors once and press'
  err 'Save, then run this script again. (It only changes rows that exist.)'
  exit 1
fi

ENV_HAS_ALL=0
if [ "$MODE" = docker ] && [ "$ENV_SETTINGS" = yes ]; then
  # The four OPENEMR_SETTING_* lines the container already has (names and values of these four only).
  ENVSET=$(docker exec "$CONTAINER" sh -c 'printenv' </dev/null 2>/dev/null | grep -E '^OPENEMR_SETTING_(${RECIPE_SETTINGS.join("|")})=' || true)
  CONFLICT=''
  ENV_HAS_ALL=1
  for s in $SETTINGS; do
    line=$(printf '%s\n' "$ENVSET" | grep "^OPENEMR_SETTING_$s=" | head -n 1 || true)
    if [ -z "$line" ]; then ENV_HAS_ALL=0; continue; fi
    v=$(printf '%s' "$line" | sed 's/^[^=]*=//')
    [ "$v" = "$(want_value "$s")" ] || CONFLICT="$CONFLICT OPENEMR_SETTING_$s"
  done
  if [ -n "$CONFLICT" ]; then
    ENV_HAS_ALL=0
    say "Note: the container sets these itself on every start, to other values, which win over"
    say 'this script after the next restart:'
    for c in $CONFLICT; do say "  $c"; done
    say 'Change them in the compose file to the values below.'
    say ''
  fi
fi

ENV_HINT=0
if [ "$MODE" = docker ] && [ "$ENV_SETTINGS" = yes ] && [ "$ENV_HAS_ALL" = 0 ]; then ENV_HINT=1; fi

if [ "$CHANGES" = 0 ]; then
  say 'Nothing to change: the four settings are already on.'
  if [ "$ENV_HINT" = 1 ]; then
    say 'To keep them across rebuilds, the OpenEMR service environment in the compose file can hold:'
    docker_lines
  fi
  screen_steps
  exit 0
fi

if [ "$APPLY" = 0 ]; then
  say "Dry run: nothing was changed. To make these changes: sh $0 --apply"
  if [ "$ENV_HINT" = 1 ]; then
    say 'With Docker, also add these to the OpenEMR service environment so they stay after a rebuild:'
    docker_lines
  fi
  exit 0
fi

# ── Apply ──

if [ "$ENV_HINT" = 1 ]; then
  say 'This script edits no files. Add these to the OpenEMR service environment in the compose file'
  say 'by hand; the image writes them on every start, so they keep the settings across rebuilds:'
  docker_lines
  say ''
  say 'The change below makes the settings work now, without a restart.'
elif [ "$MODE" = docker ] && [ "$ENV_SETTINGS" = no ]; then
  say "This image reads OPENEMR_SETTING_* only when it first installs OpenEMR, so on a running install"
  say 'the database change below is the way.'
fi

if [ "$YES" = 0 ]; then
  if [ ! -t 0 ]; then
    err 'No terminal to confirm on: nothing changed. Run it again with --yes to change the settings.'
    exit 3
  fi
  printf "Change these settings in OpenEMR's database now? [y/N] "
  read -r answer || answer=''
  case "$answer" in
    y|Y|yes|YES|Yes) ;;
    *) say 'Nothing changed.'; exit 3 ;;
  esac
fi

if ! printf '%s\n' "$SQL_UPDATE" | helper sql >/dev/null; then
  err "The change failed (see the message above); OpenEMR's settings are as they were before."
  exit 1
fi

read_settings
say 'Read back from OpenEMR:'
BAD=0
for s in $SETTINGS; do
  now=$(now_value "$s")
  printf '  %-22s %s\n' "$s" "$now"
  [ "$now" = "$(want_value "$s")" ] || BAD=1
done
if [ "$BAD" = 1 ]; then
  err 'Some settings still differ after the change.'
  exit 1
fi
say 'Done: the four settings are on.'
screen_steps
exit 0
`;
}
