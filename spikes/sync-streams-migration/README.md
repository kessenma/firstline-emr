# Sync Streams migration spike

Throwaway spike for [`docs/features/sync-rules-rewrite/plan.md`](../../docs/features/sync-rules-rewrite/plan.md).
It answers, by running things, every "Not stated" row of "Which shapes change" and every row of
"Could not find" in [`docs/features/sync-rules-rewrite/README.md`](../../docs/features/sync-rules-rewrite/README.md).

**Question:** can Firstline's `apps/powersync-server/config/sync-rules.yaml` (origin/main,
1,478 lines, 25 bucket definitions) move to Sync Streams with the vendor's converter, on the
pinned service, with every account getting exactly the same rows and values; and what does the
switch cost phones?

## Run

```sh
./run.sh            # everything, ~30 min on a busy Mac; tears the stack down at the end
KEEP=1 ./run.sh     # leave the stack up, then: node run.mjs <phase ...>
./run.sh down       # tear down only
```

Needs Docker, Node 22.5+, bun, psql, and `corepack pnpm install --frozen-lockfile --filter
web... --filter firstline-sync-rig` done in this checkout once.

| File | What |
| --- | --- |
| `cli/migrate.sh` | Runs the vendor's converter (npm `powersync` 0.10.7, pinned in `cli/package.json`) on a copy of the rules from `origin/main`, with an empty HOME. Writes `generated/` |
| `generated/sync-rules.input.yaml` | The rules as on `origin/main` |
| `generated/tool-run-1.txt`, `tool-run-2.txt` | The converter's own output: on the file as it is, and with `key`/`plan` quoted |
| `generated/sync-streams.tool-draft.yaml` | The converter's draft, raw (from the quoted file) |
| `generated/sync-streams.candidate.yaml` | The draft with the spike's fixes (`run.mjs`: `fixesOff`, `aliasQuoted`, `splitTwoParams`) |
| `generated/sync-streams.named.yaml` | The candidate split into 25 named streams (`splitNamed`): the shape the plan recommends |
| `docker-compose.yml` | `pss-pg` (postgres:17, 127.0.0.1:56532), `pss-old`/`pss-new`/`pss-alt` (the pinned image, started as `entrypoint.sh` starts it, 56561-56563), `pss-rust` (the image's own entrypoint with the Rust addon, 56564), `pss-prod` (the production image built from a copy of `apps/powersync-server`, 56565), `pss-mongo` (MongoDB storage checks). Network `pss-net`, volumes `pss-pgdata`, `pss-mongodata`. Made-up secrets only |
| `setup.sh` | Builds the database with the repo's own scripts, as the sync rig's stack does: `apps/web/scripts/check-migrations.ts --apply`, `apps/web/scripts/seed-demo.ts --my-cases`, then `accounts.ts` |
| `accounts.ts` | Runs inside `apps/web` (copied in, deleted after): two demo visitors through the app's own `enterDemo`, 1,100 extra Spine charts for one clinician, someone leaving a team and a mission, a row with awkward values |
| `run.mjs` | One phase per question: `candidate validate equiv quoted named values shapes limits storage switch`. Raw `/sync/stream` client with HS256 tokens from `node:crypto` |
| `client/check.mjs` | The real Node SDK (`@powersync/node` 1.4.1, `@powersync/common` 2.5.1, the sync rig's versions) for the column-list and queued-write checks |
| `results/results.json`, `results/run.log`, `results/logs/` | Every observation, the run's log, service logs |

**Versions and date:** run on 2 Jan 2027, macOS arm64, Docker Desktop (6 GB VM). Image
`journeyapps/powersync-service:1.32.4@sha256:4b6ea04c510abac8fd3854690cfa0445224cc8327afa3328b125e60adfc91a77`
(the Dockerfile's pin), converter `powersync` 0.10.7, Postgres 17, MongoDB 8.0, Node 26.12.1.
Database: 11 seeded staff plus 2 demo visitors, 1,149 patients, 2,517 rows for an admin. The
last switch run adds 150,000 vital signs to the heavy clinician's charts (`PSS_BULK`). A first
pass ran `storage` after those rows were in; its log is kept in `results/logs/first-pass-153k.out`.

## Accounts compared

admin (triage + admin), admin (doctor + admin), triage, triage + planner, clinician on care
teams who is a planner and left one team, clinician with team and specialty who is a mission
member, clinician off the care team who left a mission, the heaviest clinician (1,116 chart
buckets), anesthesia lead, pending, denied, demo visitor A (doctor, own space), demo visitor B
(admin rights, own space), an id with no account. "Outside their own space" is checked by the
seeded planner and anesthesia lead, who must not receive visitors' rows.

## Results

| # | Question | Observed | Verdict |
| --- | --- | --- | --- |
| 1 | Does the converter run with no account or linked instance? Which queries does it refuse? | The npm package is `powersync` (`@powersync/cli` does not exist on npm). `powersync migrate sync-rules --input-file … --output-file …` ran with an empty HOME, no token, no `cli.yaml`. On the file as it is: exit 1, six errors "Expected an expression here, but got a reserved keyword. Did you mean to use it as a column? Try wrapping it in double quotes ("key")" (4×, `case_templates.key`, `drug_list.key` in `org_reference` and `demo_org`) and ("plan") (2×, `anesthesia_assessments.plan` in `anesthesia_record` and `chart`). Its "line" numbers are character offsets ("at line 34751", "74430" in a 1,478-line file). With the six names quoted: exit 0, "Wrote … with migrated sync streams", no warnings. The output keeps the old header comments; the file's own comments no longer sit beside the queries they describe | **VALIDATED** (runs offline); it needs the six names quoted first |
| 2 | Does the pinned service take the converted file, with no errors and no warnings? The edition 2 switch? | Tool draft: accepted, 6 warnings "The source row is synced under its alias 'case_list' instead of 'surgical_cases' … quote it (`AS "case_list"`)" (4× `case_list`, 2× `patient_list`). With the aliases quoted: no errors, no warnings, in `/validate`, in diagnostics and in the log. The switch: `timestamps_iso8601: false`, `custom_postgres_types: false`, `fixed_json_extract: false` beside `edition: 3` under `config:` (names from `packages/sync-rules/src/compatibility.ts` in the image, accepted by the service). `versioned_bucket_ids: false` is accepted too. A streams file under the deprecated `sync_rules:` key (what `entrypoint.sh` writes) works with no warning | **PARTIAL**: accepted as is with 6 warnings; clean after quoting the aliases |
| 3 | Same rows for every account? Buckets? Priority 1 first? | Tool draft (fixes off): **not equal**. `case_list_mission` became `FROM surgical_cases AS case_list,case_list_mission_param0 AS bucket0,case_list_mission_param1 AS bucket1 WHERE case_list.mission_id = bucket0.mission_id OR case_list.mission_id = bucket1.mission_id AND case_list.demo_space IS NULL`. The seeded planner got 26 more case rows, 34 assignments and 10 room teams (demo visitors' copies), the anesthesia lead 16/16/10 more; four accounts lost rows (triage + planner −5 cases −9 assignments, mission member −13/−17/−5, lina and youssef −8/−8/−5). Brackets alone: the extra rows go, the missing stay. Candidate (one query per parameter CTE): all 14 accounts equal in row ids and row text; buckets equal except the two visitors (14→13, 24→23). Named streams: all 14 equal, buckets equal too. Priority order the same for every account: `checkpoint > data > partial(p1) > data > partial(p2) > data > complete`; buckets per priority equal (admin 1/5/11, heaviest clinician 7/3/1106) | **INVALIDATED** for the tool's draft as it is; **VALIDATED** for the fixed draft and the named split |
| 4 | Values byte for byte, fixes off and on | Fixes off: 2,517 of 2,517 admin rows in 44 tables byte for byte equal. Fixes on: 2,517 of 2,517 differ, only in timestamp columns (40 column names), e.g. `admin_notifications.created_at` `"2027-01-02 09:22:59.583Z"` → `"2027-01-02T09:22:59.583000Z"`, `updated_at` `"2027-01-01 00:00:00Z"` → `"2027-01-01T00:00:00.000000Z"`, `dob` `"1990-01-01 21:34:05.123456Z"` → `"1990-01-01T21:34:05.123456Z"`. Unchanged with fixes on (same test row): booleans (`is_patient: 0`), enums (`"priority": "Not Selected"`, `"status": "Pre-Op / Not Cleared"`), JSON (`"phone": "{\"mobile\":…,\"whatsapp\":true}"`), arrays (`"specialties": "[\"Spine\"]"`), text with accents and newlines | **VALIDATED** (fixes off = no change) |
| 5a | A constant as the parameter (`'global'`) | Converted to a CTE (`global_param: SELECT 'global' AS global_id FROM admins WHERE …`), data queries keep `bucket.global_id = 'global'`; equal rows for both admins and for non-admins | **VALIDATED** |
| 5b | Two parameter queries for one definition | Converted wrongly (row 3). Written as one query per CTE, equal | **INVALIDATED** (tool) / **VALIDATED** (fixed) |
| 5c | The bracketed OR on `role` | Kept inside the CTE as `AND(role = 'planner' OR role = 'anesthesia_lead')`; the planner, the triage + planner and the anesthesia lead equal in the candidate | **VALIDATED** |
| 5d | Fifteen (now 17) differently filtered definitions merged into one stream | Accepted; `migrated_to_streams_prio_3` compiles to 17 bucket shapes (prio 1: 2, prio 2: 8) | **VALIDATED** |
| 5e | A row sent by several queries with different column lists | Under streams both versions are sent, also when the two queries are in one stream (same bucket, same subkey). In the client table the last one wins and replaces the row: narrow then wide gives every column, wide then narrow gives `b: null, c: null`, also after an update. The same as Sync Rules | **VALIDATED** (the rule stays) |
| 5f | The 100-buckets-per-stream limit vs one bucket per chart | 100 differently parametered queries in one stream pass; 101 are refused at validation: "fatal: This stream defines too many buckets (101, at most 100 are allowed) …". It counts bucket shapes in the file (`querier_graph.ts`, `maxBucketsPerStream = 100`), not a person's buckets: the clinician with 1,116 chart buckets syncs | **VALIDATED** (not a limit for us) |
| 5g | The two per-user 1,000 limits | Service defaults, heaviest clinician: rules and candidate both `500 PSYNC_S2305 "Too many parameter query results (limit of 1000)"` (the log lists per definition/stream what ran and that `chart` / `patient_access` "exceeded the remaining limit of 991"). With both at 5,000 (as `entrypoint.sh` sets them): both 200, 1,116 buckets | **VALIDATED** (same in both formats) |
| 6 | The switch as production deploys it; going back | Production image built from a copy of `apps/powersync-server` (file baked in, its `entrypoint.sh`), container replaced with `docker compose up --force-recreate` under two live clients (admin, heaviest clinician) and a write every second. Seed only: ~1.2 s with no service, new config ready within ~1 s, full download (admin 3,721 ops, heavy 2,310). With 150,000 extra rows (`switch_bulk`): 1.3 s with no service (container started 0.5 s, live 1.7 s); the new container then served the **old** config to the reconnected clients, writes delivered in 0.6–1.4 s, for ~17 s while it reprocessed; then it closed every stream and each client downloaded everything again (admin 153,775 ops after 153,721 before, heavy 152,329). Going back to the old image: the same pattern (~19 s of old-config service, then admin 153,781 ops). Bucket version prefixes 1 → 2 → 3 | **VALIDATED**: phones keep syncing during reprocessing; each switch (and each way back) is a full download |
| 6b | A phone offline across the switch with a queued write | SDK client synced on rules, went offline, inserted a row (1 in `ps_crud`); the service switched to streams; on reconnect the row was still local, was uploaded, `ps_crud` emptied, the server had it, the phone held `5#probe\|0[]` (was `4#probe[]`) | **VALIDATED** |
| 7 | The Rust evaluator (PR #937, #960) | In the image: `/app/rust/open_edition_js_entrypoint.node`, loaded by the image's own entrypoint (`--rust-addon`), which Firstline's `entrypoint.sh` leaves out. `storage.rust_evaluation: force` exists for MongoDB storage only; changelog 1.31.0: "the option required incremental reprocessing and `edition: 3` Sync Streams, doesn't support most SQL functions and expressions yet and only works for MongoDB source databases." With our Postgres source: `PSYNC_S1006 "Received decoded row from source database that should be evaluated in Rust."` in a loop; the config never became active. The addon holds #960's functions (`uuid_blob`, `st_asgeojson`, `unixepoch`) | **INVALIDATED** for Firstline |
| 8 | Storage version; does MongoDB storage help? | Postgres storage: `powersync.sync_rules.storage_version` = 2 for every config; `storage_version: 4` passes `/validate` and then stops replication with `PSYNC_S1005 "Unsupported storage version 4 for PostgreSQL storage"`. Adding one stream: on Postgres storage v2 a resumed admin downloaded everything again (3,719 ops seed only; 153,721 with the extra rows). On MongoDB storage v4 (same candidate, same rows as Postgres storage for 5 accounts): also everything again (3,719; 153,721), with a new replication stream. Incremental reprocessing is off for non-MongoDB sources (`MongoStorageProvider`: "Right now, only MongoDB source databases supports incremental reprocessing"). Memory, seed only: MongoDB 201 MiB, service on MongoDB 361 MiB, service on Postgres 137 MiB; with 153,000 rows: MongoDB 1.71 GiB (WiredTiger cache), service on MongoDB 545 MiB, service on Postgres 239 MiB (`results/logs/first-pass-153k.out`). MongoDB crashed on Docker's default 1,024 open files (928 collections, 1,662 index files after a few config versions with the extra rows) until `nofile` was raised | **VALIDATED** (v2; every streams change re-downloads); MongoDB storage **INVALIDATED** as a fix on 1.32.4 |

## Verdict: PARTIAL

The converter runs offline and gets almost everything right, but on Firstline's file it needs
two inputs fixed (reserved words) and one output fixed (the two-parameter definition), without
which demo visitors' rows reach other accounts and mission case lists disappear. With those fixes
and the edition 2 fixes switched off, the service takes the file cleanly and every account gets
the same rows, values, buckets and priority order. The switch costs each phone one full
download, and so does going back.

### Surprises

- The tool's output for `case_list_mission` is wrong in two ways at once (a cross join of two
  CTEs, and an OR without brackets); only a data comparison shows it.
- `key` and `plan` are reserved words for the new parser, not for the old one.
- The tool's "line" in its errors is a character offset.
- `/validate` accepts `storage_version: 4`; the running service then refuses it.
- MongoDB storage v4 does not bring incremental reprocessing to a Postgres source.
- The "100 buckets per stream" limit is about the file, not about people.
- Two identical parameter CTEs in one merged stream share a bucket (visitors' bucket counts
  drop by one); separate named streams keep today's counts.
- An earlier pass read "0 ops after a change on MongoDB v4"; it had sampled the old config right
  after the restart. `waitActive` now waits for the file's own content to be active.

### Recommendation for the real build

Generate the streams file from the rules file with the pinned converter plus the fixes in
`run.mjs` (`fixesOff`, `aliasQuoted`, `splitTwoParams`, `splitNamed`), keep the account-by-account
comparison (`compare()`) as a CI check, and switch once. Details: the plan.

## Not covered

- A real phone against a streams server (the Node SDK and a raw client only).
- Production-sized data: reprocessing time scales with rows (17 s for 153,000 here).
- A 24-hour look that ends (decided in the database, read by the same CTE; not exercised).
- WebSocket transport (the raw client uses HTTP streaming; the SDK its default).
