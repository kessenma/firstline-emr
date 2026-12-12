#!/usr/bin/env bash
# Remove what install test runs left on the shared test server.
#
# Only touches things a test created: Docker containers, volumes and networks
# labelled firstline-install-test=1, and Coolify projects named firstline-test-*.
# Never touches the server's other apps or their data.
#
# Coolify projects are only listed for now: deleting them through Coolify's API
# comes with the installer (Phase 2), which creates them.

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
  log "Coolify test projects still there (delete them in Coolify for now):"
  echo "$projects" >&2
fi

left="$(remote "docker ps -a --filter label=$TEST_LABEL --format '{{.Names}}'")"
[ -z "$left" ] || die "still present: $left"
log "cleanup done"
