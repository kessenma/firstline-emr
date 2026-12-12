#!/usr/bin/env bash
# Remove what install test runs left on the shared test server.
#
# Only touches things a test created: Docker containers, volumes and networks
# labelled firstline-install-test=1, and Coolify projects named
# firstline-test-* (with every resource in them, volumes included). Never
# touches the server's other apps or their data.

# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

log "removing labelled test containers, volumes and networks"
remote "set -e
  ids=\$(docker ps -aq --filter label=$TEST_LABEL)
  [ -z \"\$ids\" ] || docker rm -f \$ids
  vols=\$(docker volume ls -q --filter label=$TEST_LABEL)
  [ -z \"\$vols\" ] || docker volume rm \$vols
  nets=\$(docker network ls -q --filter label=$TEST_LABEL)
  [ -z \"\$nets\" ] || docker network rm \$nets
  true"

projects="$(remote "docker exec coolify-db psql -U coolify -d coolify -At -c \"select uuid || ' ' || name from projects where name like 'firstline-test-%';\"" || true)"
if [ -n "$projects" ]; then
  log "deleting Coolify test projects:"
  echo "$projects" >&2
  # Coolify's own delete job: stops containers, removes volumes, networks and
  # config. Then the empty environments and the project.
  # shellcheck disable=SC2016  # PHP, not shell
  php='
$projects = App\Models\Project::where("name", "like", "firstline-test-%")->get();
foreach ($projects as $p) {
  foreach ($p->environments as $e) {
    foreach ($e->applications as $a) { App\Jobs\DeleteResourceJob::dispatchSync($a, true, true, true, true); echo "deleted app ".$a->uuid.PHP_EOL; }
    foreach ($e->services as $s) { App\Jobs\DeleteResourceJob::dispatchSync($s, true, true, true, true); echo "deleted service ".$s->uuid.PHP_EOL; }
  }
  foreach ($p->environments as $e) { $e->delete(); }
  $p->delete();
  echo "deleted project ".$p->name.PHP_EOL;
}'
  printf '%s' "$php" | remote_in "cat > /tmp/fltest-cleanup.php && docker cp /tmp/fltest-cleanup.php coolify:/tmp/fltest-cleanup.php && rm /tmp/fltest-cleanup.php && docker exec coolify sh -c 'php artisan tinker --execute=\"\$(cat /tmp/fltest-cleanup.php)\"; rm -f /tmp/fltest-cleanup.php'" >&2
fi

left="$(remote "docker ps -a --filter label=$TEST_LABEL --format '{{.Names}}'")"
[ -z "$left" ] || die "still present: $left"
left="$(remote "docker exec coolify-db psql -U coolify -d coolify -At -c \"select name from projects where name like 'firstline-test-%';\"" || true)"
[ -z "$left" ] || die "Coolify projects still present: $left"
log "cleanup done"
