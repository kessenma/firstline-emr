# Local stack with its own PowerSync

For checking what the phone app syncs (new buckets, schema changes, removed rows) against a
local server, without touching a shared database or PowerSync. Scratch use only; made-up data.

```
scripts/openemr-test/powersync/up.sh [--fresh]   # Postgres + seed + PowerSync container
# web dev server (up.sh prints the exact line):
cd apps/web && bash -c 'source <state dir>/web.env && exec node ./node_modules/next/dist/bin/next dev --webpack -p 3418'
bun scripts/openemr-test/powersync/measure-buckets.ts [--email …]   # what a phone downloads
scripts/openemr-test/powersync/down.sh [--keep-data]
```

## What up.sh sets up

| Piece | Default | Setting |
|---|---|---|
| State dir (Postgres data, PowerSync config, logs, `web.env`) | `${TMPDIR:-/tmp}/fl-powersync-stack` | `PS_STATE_DIR` |
| Postgres of its own: `initdb`, `wal_level=logical`, listens on 127.0.0.1 only, no password for local `postgres` | port 5496 | `PS_PG_PORT`, `PG_BIN` |
| App database: baseline + migrations (`check-migrations.ts --apply`), made-up seed (`seed-demo.ts`); ICD-10 lists only with `PS_LOAD_CODES=1` | `fl_ps` | `PS_DB`, `PS_SEED=0` |
| `apps/powersync-server/custom-functions/user-functions.sql` (the `powersync_views` schema) and `CREATE PUBLICATION powersync_publication FOR ALL TABLES` | | |
| Role `fl_ps_repl` (LOGIN REPLICATION, SELECT on public and powersync_views) with a new random password on every run, never printed; PowerSync refuses a URI without a password | | |
| Storage database for PowerSync | `fl_ps_storage` | |
| Container `journeyapps/powersync-service` (the version pinned in `apps/powersync-server/Dockerfile`), `--entrypoint node … start -r unified`, `POWERSYNC_CONFIG_PATH=/config/config.yaml`, this checkout's `sync-rules.yaml`, published on 127.0.0.1 | `fl-p5-powersync`, port 6096 | `PS_CONTAINER`, `PS_PORT`, `PS_IMAGE` |
| `web.env` for the dev server: `DATABASE_URL`, `PUBLIC_POWERSYNC_URL=http://localhost:6096` (served by `/api/org/profile`, the app picks it up), `NEXTAUTH_URL` etc. | port 3418 | `PS_WEB_PORT` |

`config.yaml.tmpl` is the PowerSync config with `{{…}}` placeholders; up.sh writes the filled
copy to `<state dir>/psconf/config.yaml` (mode 644 inside a mode 700 dir). The token key is the
web's `JWT_SECRET` (base64url, kid `firstline-emr-key`), as `apps/powersync-server/entrypoint.sh`
does. Without `JWT_SECRET` in the environment, up.sh makes throwaway web secrets once
(`<state dir>/secrets.env`, mode 600) and `web.env` sources them, so the dev server and PowerSync
agree.

Re-running up.sh keeps the database (use `--fresh` to rebuild it and PowerSync's storage), sets
a new role password and restarts the container with the new config. After changing
`sync-rules.yaml`, re-run up.sh: it copies the file again and restarts the container, which
reprocesses the rules. Check the container log for sync-rule errors (`docker logs
fl-p5-powersync`); the "bucket_definitions are deprecated" warning is expected.

## Phone

Point the app (simulator: `http://localhost:3418`) at the dev server and sign in with a demo
account (seed's public password `firstline-demo`). Sync starts after "Continue" in the Data
Preferences sheet. The iOS build must be signed with `CODE_SIGN_IDENTITY=-` (simulated
entitlements; without them the Keychain fails and PowerSync never opens its database). The local
database is `powersync.db` (or similar) in the app's data container: `xcrun simctl get_app_container
<udid> care.firstline data`, then `find … -name '*.db'` and query it with `sqlite3` (tables are
views over `ps_data__<table>`; `ps_oplog` holds the per-bucket ops).

## measure-buckets.ts

Signs in through `/api/auth/mobile-login`, reads PowerSync's `/sync/stream` as the app does
(JSON lines) until the first complete checkpoint and prints per bucket and table: rows, the rows'
JSON bytes, the ops' bytes as sent and the ops gzip-compressed. Different users get different
buckets (admins also get `global`).

## down.sh

Stops a dev server it started from this checkout on `PS_WEB_PORT`, ends PowerSync's replication
connection, drops the replication slot and both databases (`--keep-data` keeps them) and stops
Postgres. It PRINTS, and does not run, `docker rm -f <container>` and the `rm -rf` of the state
dir: unattended agents may not stop or remove containers or delete directories, so they pass
those lines on. Run them by hand when done.

## Notes

- `initdb`/`postgres` need a locale: the scripts set `LC_ALL=en_US.UTF-8` (otherwise "postmaster
  became multithreaded during startup").
- Docker Desktop reaches the host's 127.0.0.1 Postgres as `host.docker.internal`.
- Postgres views are not replicated: rows that sync rules select `FROM powersync_views.*` never
  reach a phone (PowerSync replicates tables from the WAL). Today patients reach every phone
  through `reference_data` (`SELECT * FROM patients`).
