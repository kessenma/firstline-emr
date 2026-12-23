# Demo: sync on the server (Phase 2 steps)

Steps for Phase 2 of [the demo plan](./demo-mode-plan.md): the PowerSync service next to the web
app on the Coolify server, so the iPhone app can open the demo. Internal notes for whoever carries
them out.

What stands behind them: every server step was rehearsed on a local stack built the same way
(Postgres 17 started as on the server, the migration gate, the demo seed, the image and
`docker-compose.powersync.yml` from this branch) and the server was read, not changed. Steps marked
**(not run)** could only be checked against documentation or the installer's code, because they
change the server.

Placeholders: `<server>` is the server's SSH alias, `<web-host>` the web app's address,
`<sync-host>` the new sync address. The Coolify CLI context is `firstline`. Commands "on the
server" contain quotes inside quotes: put them in a file and run `ssh <server> 'bash -s' < file`.

## Carried out on 15 Dec 2026

Steps 2 to 5 were run on the demo server as written, after the web demo was live, and each check
below gave the expected answer. The create call answers `201` with the new id; Coolify shows the
domain without the `:6061` afterwards but writes the proxy rule with it. Coolify makes empty
entries for the other variables the compose file names; the file's defaults still apply. The
stream read with the demo's sync token returned four buckets and 152 operations (the seed now
has a reviewer account as well). Compaction runs nightly since 22 Dec 2026 (end of this file).

## What the server looked like before (read 15 Dec 2026)

- Coolify 4.7.10 with the **Caddy** proxy. Coolify writes the proxy labels for a service from the
  domain set on it, including `stream_close_delay=24h` on the `reverse_proxy` (seen on the web and
  storage containers). That is the setting that keeps open sync connections alive when the proxy
  reloads, so the compose file needs no proxy labels and no extra proxy setting.
- Postgres 17: `wal_level = replica`, `max_replication_slots = 10`, `max_wal_senders = 10`, no slot,
  no publication, no `powersync_views` schema. Database `firstline`, owner `firstline`
  (superuser). Coolify has no custom Postgres config for it. Data directory on a named volume.
- The database container is on the shared `coolify` network under its resource id, which is the
  host in the web app's `DATABASE_URL`. A second application on that network reaches it the same
  way.
- The web app is a Docker Compose application: this repository, branch `main`, compose file
  `/docker-compose.web.yml`, domain set on the `web` service. It already has an empty
  `PUBLIC_POWERSYNC_URL` and its own `JWT_SECRET` (different from `NEXTAUTH_SECRET`; sync tokens are
  signed with `JWT_SECRET`).
- Deploys are started by the Deploy workflow for `docs`, `site` and `web` only. Nothing redeploys a
  new sync application on push: deploy it by hand.
- 3.7 GiB RAM, 2.4 GiB available, 4 GiB swap, 24 GB disk free.

## Order

1. Merge this branch to `main` and push (Coolify builds `main` from GitHub).
2. Do the web demo deploy first when it includes emptying the database (plan Phase 1): no
   replication slot exists yet, so the database can be emptied any way you like. See "Emptying the
   database" for why the other order is harder.
3. Then steps 1 to 6 below. Step 2 (`wal_level`) can be done at any time before step 3.
4. `PUBLIC_POWERSYNC_URL` (step 4) needs a web redeploy: set it together with the Phase 1 variables
   if the web app is being redeployed anyway. Setting it before the sync service answers is
   harmless for the web; a phone pointed at the server just can't sync yet.

## 1. DNS

Add an `A` record for `<sync-host>` with the same address as `<web-host>`.

- Check: `dig +short <sync-host> @1.1.1.1` prints the same address as `dig +short <web-host> @1.1.1.1`.
  Wait for it before step 3: the proxy asks for the certificate when the service first deploys.
- Undo: delete the record.
- `sync.firstline.care` already points at the server. It is also what app builds in people's hands
  use for the built-in server when the server advertises nothing.

## 2. Logical replication (`wal_level`)

On the server:

```sh
PG=$(docker ps --format '{{.Names}} {{.Image}}' | grep 'postgres:17' | cut -d' ' -f1)
docker exec "$PG" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "ALTER SYSTEM SET wal_level = logical"'
docker restart "$PG"
sleep 5
docker exec "$PG" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "show wal_level"'
```

- Check: the last line prints `logical`, and `curl -s -o /dev/null -w '%{http_code}' https://<web-host>/api/health`
  prints `200`. If the web app has not recovered after a minute:
  `coolify --context firstline app restart <web uuid>`.
- The restart took under 2 seconds locally. Tell Kyle when it's done (plan F17).
- It lasts: `ALTER SYSTEM` writes `postgresql.auto.conf` in the data directory, which is on the
  volume. Locally the setting survived `docker restart` and removing and creating the container
  again on the same volume, which is what a Coolify restart or redeploy of the database does.
- Undo: only after the undo of step 3 (Postgres will not start below `logical` while a logical
  slot exists). Then `ALTER SYSTEM RESET wal_level` the same way and restart.

## 3. The sync application

**Create it (not run).** The CLI has no option for the compose file's path, so use the API call
the installer uses (`scripts/install/install.sh`), from the machine that has the CLI:

```sh
CFG=~/.config/coolify/config.json
API="$(python3 -c 'import json,sys; print(next(i["fqdn"] for i in json.load(open(sys.argv[1]))["instances"] if i["name"]=="firstline"))' $CFG)/api/v1"
TOKEN="$(python3 -c 'import json,sys; print(next(i["token"] for i in json.load(open(sys.argv[1]))["instances"] if i["name"]=="firstline"))' $CFG)"
get() { curl -s -H "Authorization: Bearer $TOKEN" -H 'Accept: application/json' "$API$1"; }
PROJECT=$(get /projects | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["uuid"])')
SERVER=$(get /servers | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["uuid"])')
BODY=$(python3 -c 'import json,sys; print(json.dumps({"project_uuid": sys.argv[1], "server_uuid": sys.argv[2], "environment_name": "production", "git_repository": "https://github.com/kessenma/firstline-emr", "git_branch": "main", "build_pack": "dockercompose", "ports_exposes": "6061", "docker_compose_location": "/docker-compose.powersync.yml", "name": "powersync", "description": "Offline sync (PowerSync)", "docker_compose_domains": [{"name": "powersync", "domain": "https://" + sys.argv[3] + ":6061"}], "instant_deploy": False}))' "$PROJECT" "$SERVER" "<sync-host>")
curl -s -X POST "$API/applications/public" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -H 'Accept: application/json' --data "$BODY"
```

The answer is `{"uuid":"…"}`: that is `$APP` below. Reading the address and token this way and the
two `get` calls were run; the `POST` was not. Check: `coolify --context firstline resource list`
shows `powersync`, and `get /applications` shows it with `docker_compose_location`
`/docker-compose.powersync.yml` and the domain. The `:6061` tells the proxy the container port;
phones use plain `https://<sync-host>`.

**Its settings (not run).** Four variables, copied or made without printing them:

| Name | Value |
| --- | --- |
| `POWERSYNC_SETUP_DATABASE_URL` | The web app's `DATABASE_URL`, unchanged (the owner) |
| `DATABASE_URL` | `postgres://powersync_replication:<new password>@<same host:port>/<same database>` |
| `POWERSYNC_STORAGE_URL` | The same with `/powersync_storage` as the database |
| `JWT_SECRET` | The web app's `JWT_SECRET` |

```sh
WEB=$(ssh <server> docker ps --format '{{.Names}}' | grep '^web-')
OWNER_URL=$(ssh <server> docker exec "$WEB" printenv DATABASE_URL)
JWT=$(ssh <server> docker exec "$WEB" printenv JWT_SECRET)
REST=${OWNER_URL#*@}; HOSTPORT=${REST%%/*}; DB=${REST#*/}; DB=${DB%%\?*}
PW=$(openssl rand -hex 24)
setenv() { coolify --context firstline app env update "$APP" "$1" --value "$2" >/dev/null 2>&1 || coolify --context firstline app env create "$APP" --key "$1" --value "$2" >/dev/null; echo "$1: $?"; }
setenv POWERSYNC_SETUP_DATABASE_URL "$OWNER_URL"
setenv DATABASE_URL "postgres://powersync_replication:$PW@$HOSTPORT/$DB"
setenv POWERSYNC_STORAGE_URL "postgres://powersync_replication:$PW@$HOSTPORT/powersync_storage"
setenv JWT_SECRET "$JWT"
unset OWNER_URL JWT PW TOKEN
```

The new password must be letters and digits only (the hex above is). Each line should end in
`: 0`. Update comes first because Coolify may already have made empty entries for the names the
compose file mentions (the installer sets variables the same way). Check:
`coolify --context firstline app env list $APP` lists the four names. No memory limit: the service
peaks near 400 MiB while it starts and a limit below that would stop it.

**Deploy (not run).** `coolify --context firstline deploy uuid $APP`, then wait until
`coolify --context firstline resource list` shows it `running:healthy` (the first build pulls a
630 MB image). On start the service prepares Postgres itself: the `powersync_replication` role,
the publication, the `powersync_views` schema and the `powersync_storage` database. Checks, on the
server:

```sh
C=$(docker ps --format '{{.Names}}' | grep '^powersync-')
docker logs "$C" 2>&1 | grep 'setup-database:'
docker exec "$PG" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select slot_name, active from pg_replication_slots"'
docker inspect "$C" --format '{{range $k, $v := .Config.Labels}}{{$k}}={{$v}}{{println}}{{end}}' | grep '^caddy_0'
```

Expected: `setup-database: ready (wal_level=logical, role powersync_replication, publication
powersync_publication, storage database powersync_storage)`; one slot `powersync_1_…|t`; labels
with `<sync-host>`, `{{upstreams 6061}}` and `stream_close_delay=24h`. If the log says Postgres
runs with another `wal_level`, step 2 was skipped: the container restarts by itself until it is
done.

- Undo: `coolify --context firstline app stop $APP` (or delete it), then as the database owner
  drop the slot (`select pg_drop_replication_slot(slot_name) from pg_replication_slots where slot_name like 'powersync%'`)
  and the `powersync_storage` database. A slot nobody reads makes Postgres keep its change log
  for ever. The role, publication and views that are left do nothing.
- Later redeploys and restarts are safe: replication carries on from the slot and phones keep
  what they have (measured below). The old cleanup step that reset replication on every deploy
  is gone on purpose.

## 4. Tell the web app (not run)

```sh
coolify --context firstline app env update <web uuid> PUBLIC_POWERSYNC_URL --value "https://<sync-host>"
```

Then redeploy the web app (`gh workflow run deploy.yml -f apps=web`, or with the Phase 1 deploy):
a running container keeps the variables it started with.

- Check: `curl -s https://<web-host>/api/org/profile` contains
  `"services":{"powersync":"https://<sync-host>"` (today it says `null`; the answer may be cached
  for 60 seconds). The phone reads this at its server check and uses it from the next connection.
  Without it the phone guesses `sync.` in front of the web host.
- The admin dashboard's PowerSync section reaches the service at `http://powersync:6061` on the
  shared network without a variable.
- Undo: set the value empty and redeploy.

## 5. Checks from outside

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://<sync-host>/probes/liveness      # 200
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<sync-host>/sync/stream \
  -H 'Content-Type: application/json' -d '{"buckets":[]}'                         # 401 without a token
```

A stream read needs a sync token for a seeded person: `powerSyncToken` in the answer of
`POST https://<web-host>/api/demo/session` once the web demo runs (contract, section 2), or of
`POST /api/auth/mobile-login` with a seeded account before that. With it in `$T`:

```sh
curl -s -N -m 10 -X POST https://<sync-host>/sync/stream -H "Authorization: Token $T" \
  -H 'Content-Type: application/json' -d '{"buckets":[],"include_checksum":true,"raw_data":true}' | head -c 600
```

Expected: a first line starting `{"checkpoint":{"last_op_id":…` that names four buckets for an
admin (`user_data`, `staff_directory`, `reference_data`, `global`) and three for a doctor (no
`global`), followed by `{"data":…}` lines. On the seed an admin receives 148 operations, about
150 kB: 16 patients, 5 notes, 10 note edits, 13 care team rows, 11 chat threads, 13 chat messages,
10 users. A 401 here means `JWT_SECRET` differs from the web app's.

The real proof is the plan's: a development build pointed at `<web-host>` shows the 16 patients.

## 6. Memory afterwards

`ssh <server> free -h` and `ssh <server> docker stats --no-stream`. Local numbers for comparison:

| | Sync container | Postgres container |
| --- | --- | --- |
| Just after start and first copy of the data | 374 to 379 MiB | 64 MiB |
| Idle later, and with one stream open | 95 to 165 MiB | 61 to 64 MiB |
| Right after a whole-data rewrite (a reset) | no visible change | 65 to 66 MiB |

Postgres without the sync service was not measured separately. The service holds 9 to 11 database
connections. Its storage database is 8.5 MB after the seed
(0.8 MB of tables) and 9.2 MB after three resets. Expect "available" on the server to drop by
about 0.4 GiB; if it drops under 1 GiB, say so before Phase 3.

## Emptying the database

- **Deleting rows and inserting them again is safe while sync runs**, and so is the seeder
  filling emptied tables. This is what the demo reset does; nothing else is needed.
- **Dropping the database is not possible while the slot exists** (Postgres refuses), and
  dropping its tables or schema under a running sync service was not tried. If the first clean-up
  of the old data is done by dropping, do it before step 3. If it has to happen later (not
  rehearsed here; the order is the one the install test's seed script uses): stop the sync
  application, drop its slot, empty and seed the database, drop the `powersync_storage` database,
  start the sync application. It sets itself up again and every phone downloads everything again.

## What a reset does to phones (measured)

One transaction that deletes every row of patients and what hangs off them (14 tables, 102 rows,
`DELETE FROM t WHERE true`) and inserts the same rows with the same ids:

- A connected admin received 216 operations (108 removals, 108 rows) in **one** checkpoint, within
  0.2 seconds of the commit, about 146 kB. A connected doctor received 72. A phone applies a
  checkpoint as a whole, so it never showed an empty patient list, and its content afterwards was
  identical to before.
- A client that connects afterwards gets exactly the rows and counts of the original seed.
- A row a visitor added (one patient) arrived as 2 operations; deleting it arrived as 2 removals.
- `TRUNCATE` instead of `DELETE` was **not tested**: the unattended session refused to run it.
  The plan's rule stands: the reset uses `DELETE`.
- **Each reset makes the next visitor's first download longer.** The service keeps the removed
  operations: 148 operations for a new admin on the seed, 364 after one reset, 584 after two, 840
  after three. PowerSync's `compact` command shrinks that only when no old row is still current,
  so the reset should also rewrite the synced rows it keeps (`UPDATE t SET id = id WHERE true` on
  users, admins, user settings, missions and the like; 40 extra operations for a connected
  admin) and compaction should run after it. With both, a new admin was back to 260 operations and
  158 kB after three resets; with compaction alone, 584 operations and 174 kB after two.
- Compaction ran inside the running container in 6 to 23 seconds:
  `node /app/service/lib/entry.js compact`. Since 22 Dec 2026 it runs as the Coolify scheduled
  task `powersync-nightly-compact` on the sync application (container `powersync`, `20 3 * * *`,
  20 minutes after the reset) through `apps/powersync-server/compact.sh`, which logs the stored
  operations before and after and skips a run while another one holds its lock. The task's
  command falls back to the bare `compact` call while the running image predates the script.

## Restarts (measured)

| Event | Sync answers again | New changes flow again | Connected phone that comes back | New phone |
| --- | --- | --- | --- | --- |
| Redeploy (container replaced) | 2 s | at once | 0 operations to download | same content |
| Crash (`SIGKILL`) | 5 s | 56 s later | 0 operations to download | same content |

Same replication slot before and after in both cases. After a crash the service waits about a
minute for its own stale lock to run out; nothing has to be cleaned by hand.
