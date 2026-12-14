#!/usr/bin/env bash
# Wipe a test install's database, reinstall the schema and load the demo seed.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. "${TEST_ENV_FILE:-scripts/install/test/.env.local}"   # harness config; TEST_ENV_FILE if it lives elsewhere
: "${TEST_SSH_HOST:?}" "${TEST_DEMO_PASSWORD:?set TEST_DEMO_PASSWORD in .env.local}"
NAME="${1:-t2}"
PROJECT="firstline-test-$NAME"
STATE=/root/firstline-install-test

printf '%s' "$TEST_DEMO_PASSWORD" | ssh -o BatchMode=yes "$TEST_SSH_HOST" \
  "umask 077; mkdir -p $STATE; cat > $STATE/demo-password"

# Files the migrate image lacks: the seed, its data import, the path aliases, @firstline/shared.
tmp="$(mktemp -d)"
mkdir -p "$tmp/scripts" "$tmp/packages"
cp apps/web/scripts/seed-demo.ts "$tmp/scripts/"
# All of lib/ (about 4 MB): the seed writes through lib/clinical, visits and rx, and those reach
# far into lib/fhir (deletion records, export mappers). Copying the folder keeps up with new imports.
mkdir -p "$tmp/lib" && (cd apps/web && find lib -type f ! -name '*.test.ts' ! -name '*.test.tsx' -print0 \
  | xargs -0 tar --no-xattrs -cf -) | tar -xf - -C "$tmp"
cp -R apps/web/data "$tmp/"
cp apps/web/tsconfig.json "$tmp/"
rsync -a --exclude node_modules packages/shared "$tmp/packages/"
COPYFILE_DISABLE=1 tar --no-xattrs -czf - -C "$tmp" . | ssh -o BatchMode=yes "$TEST_SSH_HOST" "cat > $STATE/seed.tgz"
rm -rf "$tmp"

ssh -o BatchMode=yes "$TEST_SSH_HOST" "PROJECT=$PROJECT STATE=$STATE bash -s" <<'REMOTE'
set -euo pipefail
q() { docker ps -aq --filter "label=coolify.projectName=$PROJECT" --filter "label=com.docker.compose.service=$1" | head -1; }
W="$(q web)"; PG="$(q postgres)"; PS="$(q powersync)"
[ -n "$W" ] && [ -n "$PG" ] || { echo "no running install for $PROJECT" >&2; exit 1; }
UUID="$(docker inspect "$W" --format '{{index .Config.Labels "coolify.applicationUuid"}}')"
IMG="${UUID}_migrate:$(docker exec "$W" printenv SOURCE_COMMIT)"
docker image inspect "$IMG" >/dev/null
umask 077
{ echo "DATABASE_URL=$(docker exec "$W" printenv DATABASE_URL)"
  echo "DEMO_PASSWORD=$(cat "$STATE/demo-password")"
  echo "NODE_ENV=development"; } > "$STATE/seed.env"
trap 'rm -f "$STATE/seed.env" "$STATE/seed.tgz" "$STATE/demo-password" "$STATE/seed.log"' EXIT

# With offline sync on, PowerSync holds a replication slot on the database, so it can't be
# dropped. Stop PowerSync and drop its slot first; it sets both up again when it starts.
PS_WAS_RUNNING=""
if [ -n "$PS" ] && [ "$(docker inspect "$PS" --format '{{.State.Running}}')" = true ]; then
  echo "== stop sync service"
  docker stop "$PS" >/dev/null
  PS_WAS_RUNNING=1
fi
docker exec "$PG" sh -c 'psql -qtA -U "$POSTGRES_USER" -d postgres -c "select pg_drop_replication_slot(slot_name) from pg_replication_slots where database = '"'"'firstline'"'"' and not active"' >/dev/null
echo "== wipe database ($PROJECT)"
docker exec "$PG" sh -c 'psql -q -U "$POSTGRES_USER" -d postgres -c "drop database if exists firstline with (force)" -c "create database firstline"'
echo "== install schema"
docker run --rm --network "$UUID" --env-file "$STATE/seed.env" "$IMG" 2>&1 | tail -3
echo "== seed"
docker run --rm -i --network "$UUID" --env-file "$STATE/seed.env" "$IMG" sh -c '
  tar xzf - -C /app &&
  mkdir -p node_modules/@firstline && ln -sfn /app/packages/shared node_modules/@firstline/shared &&
  bun scripts/seed-demo.ts' < "$STATE/seed.tgz" > "$STATE/seed.log" 2>&1 \
  || { grep -viE password "$STATE/seed.log" | tail -20; exit 1; }
grep -viE password "$STATE/seed.log" | tail -25
echo "== restart web"   # drops cached settings and sessions from before the wipe
docker restart "$W" >/dev/null
for i in $(seq 1 30); do
  s="$(docker inspect "$W" --format '{{.State.Health.Status}}')"; [ "$s" = healthy ] && break; sleep 4
done
echo "web: $s"
if [ -n "$PS_WAS_RUNNING" ]; then
  echo "== start sync service"
  docker start "$PS" >/dev/null
  for i in $(seq 1 30); do
    p="$(docker inspect "$PS" --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}')"
    case "$p" in healthy|running) break;; esac; sleep 4
  done
  echo "sync: $p"
fi
REMOTE
