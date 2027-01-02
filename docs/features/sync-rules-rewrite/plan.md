# Sync Streams: the plan for moving off Sync Rules

Status: plan, 2 Jan 2027. Nothing in the app is built. Written on `plan/sync-streams` from
`origin/main` at 12075ca20 (the rules file is the same as at 4b6dcbd6f, where the spike ran).
The evidence is a spike that ran the vendor's converter and the pinned sync service on our real file:
[`spikes/sync-streams-migration/`](../../../spikes/sync-streams-migration/README.md) (one command,
`./run.sh`). The background, the vendor's timeline and their words are in
[README.md](README.md); this file does not repeat them.

## Goal

Kyle, 2 Jan 2027:

> I thought we had a sync streams PR, but yeah if that doesn't exist yet this agent thread has
> enough context to research the move to sync streams. Can you research a bit first before the
> move and come up with a plan

There was no such pull request: `gh pr list --search "sync streams"` finds none, and no branch
name holds "stream" except `fix-backup-restore-stream` (unrelated).

## Why this is needed

- The sync service's major version released on 15 September 2027 will not start with a
  `bucket_definitions:` file, and from 15 December 2027 Sync Rules can't be deployed at all and
  get no security fixes ([README.md](README.md), "What the vendor says").
- Our file is in that style: `apps/powersync-server/config/sync-rules.yaml`, 1,478 lines, 25
  bucket definitions, 26 parameter queries, 158 data queries over 61 tables (63 names on the
  phone, with `patient_list` and `case_list`).
- The service is pinned to 1.32.4 (`apps/powersync-server/Dockerfile`, also
  `scripts/openemr-test/powersync/up.sh`). The phone's SDK is `@powersync/react-native` 2.4.4.

## Options looked at

| Option | What it is | Cost here | What the spike showed | Verdict |
| --- | --- | --- | --- | --- |
| A. The tool's draft as it is | `powersync migrate sync-rules` output: 3 streams merged by priority (`migrated_to_streams_prio_1/2/3`) | Smallest diff; tests that name definitions (13 of the 20 that read the file) lose their names; the file's comments drift from their queries | Refuses 6 queries until `key` and `plan` are quoted. Then: demo visitors' case rows go to seeded planners (26 rows to sara, 16 to rana), and 4 of 14 accounts lose 5 to 13 mission cases each. 6 alias warnings | No |
| B. The tool's draft, three mechanical fixes, then split into 25 named streams | A script runs the pinned tool on the old file, fixes the two-parameter definition, quotes aliases, switches off the edition 2 fixes, and writes one stream per old definition with its old name and priority | One generator script (~100 lines) and its CI check; tests keep reading by definition name | Accepted with no error and no warning. 14 of 14 accounts: same rows, data byte for byte, same buckets, same priority order (F5) | **Recommended** |
| C. Hand-written named streams | Rewrite 158 queries as streams with subqueries or joins instead of the CTE pattern | Days of review; the same checker proves it; could later drop `sync_scope` / `patient_access` | Not built. The converter's output shows the same shapes a person would write, minus the helper-table question | Later, per stream, after the switch |
| D. Stay on Sync Rules, pinned to the last old major | No change | Nothing now. Security fixes "may" come until 15 Dec 2027, then none; new Sync Config features go to streams only; self-hosters stay on an old major | The pinned 1.32.4 keeps serving our file unchanged | Only until the switch ships; never past December 2027 |

Answer: **B**. Generate the streams file from the rules file, prove it equal on the sync rig,
switch once.

## Outcome we want

- A streams file, generated from `sync-rules.yaml` by a script until the day of the switch, that
  gives every account exactly the rows, values and priorities it gets today.
- A checker that connects to the old and the new service for every seeded kind of account and
  compares rows and hashes, as a script and a CI job.
- One switch, costing each phone one full download, with a tested way back.

## Non-goals

Kept from the README:

- Changing who gets which rows. This is a translation.
- Letting the phone pick what it holds (on-demand streams). Phones keep everything they may open.
- Moving the service's working data to another database (F12: on 1.32.4 it would not spare
  phones a download).
- Tidying `sync_scope`, `patient_access` and their triggers.

Added by this plan:

- Taking the new time format (edition 2 fixes). Q3 keeps it a separate change.
- The Rust evaluator (F13).

## Findings that shape the plan

Numbers are from the spike's runs on 2 Jan 2027 (image `journeyapps/powersync-service:1.32.4`,
same digest as the Dockerfile; converter `powersync` 0.10.7; Postgres 17; a database built by
`apps/web/scripts/check-migrations.ts --apply` and `apps/web/scripts/seed-demo.ts --my-cases`, two demo
visitors, and 1,100 extra Spine charts for one clinician). Results: `results/results.json` in
the spike.

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The converter runs offline: npm package `powersync` (`@powersync/cli` does not exist on npm), `powersync migrate sync-rules --input-file … --output-file …`, with an empty HOME, no login, no linked instance | `spikes/sync-streams-migration/cli/migrate.sh` | It can run in CI and in a test |
| F2 | On today's file it refuses 6 queries: `key` (`case_templates`, `drug_list`, in `org_reference` and `demo_org`) and `plan` (`anesthesia_assessments`, in `anesthesia_record` and `chart`) are reserved words for it. Quoted (`"key"`, `"plan"`), it converts everything. The old service takes the quoted file and sends the same rows to all 14 accounts | `generated/tool-run-1.txt`, `equivalence_rules_vs_quoted_rules` | Phase 0 quotes them on `main`, with no change for phones |
| F3 | The tool converts the one definition with two parameter queries (`case_list_mission`) wrongly: it joins both CTEs in one `FROM` (a row then needs a match in both) and drops the brackets around the OR (`A OR B AND demo_space IS NULL`). Result: a seeded planner gets 26 demo visitors' cases, 34 assignments and 10 room teams; an anesthesia lead 16 cases; four other accounts (mission members, a triage planner, the heaviest clinician) lose 5 to 13 mission cases each, with their assignments | `equivalence_rules_vs_tool_draft_fixes_off` | The generator writes one query per parameter query. The equivalence check is required for every change, not a one-off |
| F4 | The tool leaves the six table aliases bare (`FROM surgical_cases AS case_list`). The service accepts them with six warnings ("The source row is synced under its alias …"). Quoted (`AS "case_list"`) the warnings go and the phone's table names stay | `validate` | The generator quotes them |
| F5 | The fixed draft ("candidate") is accepted with no error and no file warning, and for all 14 accounts (admins, triage, clinicians on and off care teams, a planner, mission members, an anesthesia lead, someone who left a team and a mission, pending, denied, two demo visitors, an unknown id) gives the same row ids, the same row text byte for byte, the same buckets per priority and the same order (priority 1 complete, then 2, then the rest). Bucket counts are equal except the two demo visitors (14 → 13, 24 → 23: two identical CTEs share a bucket inside the merged stream). Split into 25 named streams (the recommended shape), the file is also accepted with no warning and all 14 accounts are equal, bucket counts included | `equivalence_rules_vs_candidate`, `equivalence_rules_vs_named_streams` | B is safe to build |
| F6 | Edition 3 turns on the edition 2 fixes. With them, every row with a time changes (2,517 of 2,517 admin rows, 40 time columns): `2027-01-02 09:22:59.583Z` becomes `2027-01-02T09:22:59.583000Z`. Booleans (0/1), enums, JSON and arrays do not change. Switched off, all rows are byte for byte equal. The keys: `timestamps_iso8601: false`, `custom_postgres_types: false`, `fixed_json_extract: false`, under `config:` beside `edition: 3` | `values` | D3 |
| F7 | A row that two queries send with different column lists behaves as under Sync Rules, also inside one stream: both versions are sent, the last one wins and replaces the whole row on the phone (real Node SDK) | `shape_column_lists` | The tests that keep column lists equal stay |
| F8 | "A single stream can define at most 100 buckets" counts bucket shapes when the file is compiled, not buckets per person: 101 differently filtered queries in one stream are refused at validation (fatal), 100 pass. Our merged streams use 2, 8 and 17. A clinician with 1,116 chart buckets syncs | `buckets_per_stream_limit` | Our one-bucket-per-chart design is not affected |
| F9 | The two per-connection limits behave the same in both formats. At the service default both fail for the heavy clinician with `PSYNC_S2305` "Too many parameter query results (limit of 1000)" (the parameter limit trips first); at 5,000 (our `POWERSYNC_MAX_BUCKETS`) both work | `per_connection_limits` | `entrypoint.sh` keeps setting both |
| F10 | The switch as production does it (image rebuilt with the file inside, container replaced): about 1.3 s with no service while the container swaps; the new container then serves the **old** config to reconnecting phones, with new writes arriving in 0.6 to 1.4 s, while it reprocesses (about 17 s for 153,000 rows on a busy Mac, about 1 s for the seed alone); then it closes every stream and each phone downloads everything again (admin 153,775 ops, heavy clinician 152,329). Going back (old image) looks the same (about 19 s) and costs a second full download (153,781 ops) | `switch`, `switch_bulk` | Flows below. Rehearse with production-sized data to learn the real reprocessing time |
| F11 | A phone that was offline across the switch with a queued insert keeps it: after the switch the row is still on the phone, is uploaded, the queue empties, and the phone holds the new bucket names (real Node SDK `@powersync/node` 1.4.1) | `queued_write_across_switch` | No extra work; one edge case less |
| F12 | Storage on Postgres is version 2 on 1.32.4 (`powersync.sync_rules.storage_version` = 2). `storage_version: 4` passes `/validate` but the running service stops with `PSYNC_S1005` "Unsupported storage version 4 for PostgreSQL storage". Every later change to the streams file makes every phone download everything (a resumed admin: 3,719 ops on the seed, 153,721 with 150,000 extra rows). MongoDB storage v4 does not help us: with a Postgres source the same change also re-downloaded everything (the same counts), and the source says why: "Right now, only MongoDB source databases supports incremental reprocessing" (`MongoStorageProvider`, `supportsMultipleSyncConfigs`) | `storage_version_4_on_postgres`, `storage` | D7; no storage question for now |
| F13 | The Rust evaluator (`storage.rust_evaluation: force`, PR #937, in 1.31.0 and later; #960's functions are in the 1.32.4 addon) exists only for MongoDB storage and, per the changelog, "only works for MongoDB source databases"; and forced with our Postgres source it loops on `PSYNC_S1006` "Received decoded row from source database that should be evaluated in Rust." and never serves. Our `entrypoint.sh` starts the service without `--rust-addon` anyway | `storage` | D8: not used |
| F14 | MongoDB storage would cost memory and files: seed only, MongoDB 201 MiB and the service beside it 361 MiB against 137 MiB for the service on Postgres storage; with 153,000 rows the MongoDB container used 1.7 GiB (its cache grows to about half the machine's memory unless capped) and the service beside it 545 MiB, against 239 MiB for the service on Postgres storage. With our 61 tables, storage v4 made 928 collections and 1,662 index files after a few config versions, and MongoDB died on the container's default open-file limit (1,024) until it was raised | `storage`, spike `docker-compose.yml` | D7 |
| F15 | The deprecated `sync_rules:` key in the service config reads a streams file (no warning); `sync_config:` does the same | `started` | The switch can keep `entrypoint.sh`'s key; rename it in cleanup |
| F16 | 1.32.3 fixed a Sync Streams bug that could sync buckets a user should not see (GHSA-p587-8wpc-h8pp, service changelog). Our pin, 1.32.4, has the fix | service `CHANGELOG.md` | The guard test also refuses a streams file on an image older than 1.32.3 |
| F17 | Every phone build ever made carries `@powersync/react-native` 2.1.0 or later (2.4.4 since d746f2e03, 28 Dec 2026), above the vendor's minimum (1.25.0) and their Rust-client default (1.29.0). The connect options set no `clientImplementation`. Not tried on a device with a streams server | `apps/mobile/package.json` history | No phone release needed; Phase 3 tries one device |
| F18 | What reads the file: 20 test files read `sync-rules.yaml`, 13 of them by definition name; `apps/web/scripts/access-snapshot.ts` runs `parameterQueries()` from `apps/web/lib/accessSnapshot.ts`; the sync rig and `scripts/openemr-test/powersync/up.sh` copy it; `apps/powersync-server/diagnose-connection.sh` counts `bucket_definitions:`; 14 pages under `apps/docs/content` name the file or the style | `git grep` on `origin/main` | Phase 0's seam; the docs list in Phase 4 |

## Architecture decisions

| # | Decision | Why | Rejected |
| --- | --- | --- | --- |
| D1 | The streams file is generated from `sync-rules.yaml` by a script in the repo (the pinned converter plus the fixes of F2 to F4 and D3), committed, and checked in CI until the switch | Three threads are changing the rules now (PR #167, anesthesia, languages); hand-kept twins drift. Regenerating is one command | Hand-editing a second file; the tool's output unfixed (F3) |
| D2 | One stream per old definition, same name, same priority, `auto_subscribe: true`, parameter CTE `<name>_param` | Names keep the tests, the access snapshot and the docs readable; the file reads like today's | The tool's three merged streams (Option A): names lost, comments wrong |
| D3 | `config: edition: 3` with `timestamps_iso8601: false`, `custom_postgres_types: false`, `fixed_json_extract: false` | F6: then no value changes. The time format can move later on its own (Q3) | Taking the fixes with the switch |
| D4 | The proof is a comparison of two running services per account (row ids, a hash of each row, buckets per priority, order), as a script beside the sync rig and a CI job | F3 was visible only in the data, not in the parameter queries. The access snapshot alone would have missed it | Comparing parameter queries only |
| D5 | Tests and `access-snapshot.ts` read the rules through one module that understands both formats | 20 test files and a script would otherwise each learn a second parser; the module is the only place to change at cleanup | Rewriting each test at the switch |
| D6 | The switch ships as a new image: the Dockerfile copies `config/sync-streams.yaml` to the same `/config/sync-rules.yaml` path the entrypoint already names; going back is the previous image | Production rebuilds the image with the file inside (`docker-compose.powersync.yml`); no new setting; F15 shows the old key reads streams | An environment switch that picks one of two files (two paths to keep working) |
| D7 | Bucket storage stays on Postgres | One server, no new service. MongoDB storage would not spare phones a download on 1.32.4 with our Postgres source (F12) and costs 1.7 GiB here (F14). Look again when the vendor supports incremental reprocessing for Postgres sources | A MongoDB container on the same server |
| D8 | No Rust evaluator | F13 | — |
| D9 | A guard test fails when the Dockerfile's image is a new major while the rules still say `bucket_definitions:`, and when a streams file meets an image older than 1.32.3 | The README's "not built, worth a thought"; F16 | A comment in the Dockerfile |

## Flows

The switch, as production deploys the sync app today (hand redeploy in Coolify after the web
deploy; times from F10):

```
t=0      redeploy: old container stops (phones lose the stream)
~1.3 s   new container live; it finds the old config ACTIVE in its storage and starts
         processing the new one; phones reconnect and keep syncing on the OLD config
         (writes arrive within about a second)
+N s     new config ready ("Activated new replication stream" in the log); the service
         closes every stream; phones reconnect and download everything once
         (N = 17 s for 153,000 rows on a laptop; measure on the demo server)
```

Going back:

```
redeploy the previous image → same three steps → phones download everything once more
```

| Step | Who | Check |
| --- | --- | --- |
| Before | Lead | Equivalence job green on the commit; the demo rehearsal done (Phase 3) |
| Deploy web (as usual), then the sync app by hand | Lead | Log: `Sync config updated`, then `Activated new replication stream`; no `Sync config warning` |
| After | Lead | A phone of each kind: data present; the demo entry works for a new visitor |
| Back, if needed | Lead | Redeploy the previous image; same log lines; tell Kyle that phones downloaded twice |

## Edge cases

Access and identity:

| Case | Handling | Phase |
| --- | --- | --- |
| Denied or pending account | Same as today: only its own `users` row (2 rows, 1 bucket, both formats) | 2 (in the checker) |
| Someone who left a care team or a mission | Equal in the spike (sara left a team, lina a mission); stays in the checker's account list | 2 |
| Demo visitor in their own space | Equal (187 and 316 rows); the checker keeps two visitors | 2 |
| Demo visitor's rows reaching another account | The tool's draft did this (F3); the checker's seeded planner and anesthesia lead catch it. Keep both accounts in the list | 0, 2 |
| A running 24-hour look ends | Decided in the database (`patient_access` loses the row), read by the same parameter CTE; not tried in the spike. Add a look that ends to the checker's data | 2 |
| Heavy clinician (1,000+ charts) | Works with the 5,000 limits in both formats (F9) | — |

Phones:

| Case | Handling | Phase |
| --- | --- | --- |
| Old builds | All carry SDK 2.1.0 or later (F17); one device is tried against the demo server in the rehearsal | 3 |
| Offline across the switch, with queued writes | Kept and uploaded (F11) | — |
| A phone that never reconnects before going back | It resumes on whatever config is active; a full download either way | — |
| Time values | Unchanged with D3 (F6). The phone's readers that take both forms (`apps/mobile/src/utils/myCases/rows.ts` and others) stay as they are | — |

Limits and shapes:

| Case | Handling | Phase |
| --- | --- | --- |
| A new definition added before the switch | Added to `sync-rules.yaml` only; the generator makes the stream; CI shows the diff | 1 |
| A new definition with two parameter queries | The generator's fix handles the pattern by CTE names; a generator test with a second such definition | 1 |
| A new column named by a reserved word | The converter stops with the column named; quote it in `sync-rules.yaml` | 1 |
| Column lists that differ between two queries of one table | Still lose columns (F7); the existing tests keep guarding it | — |

Deploy overlap and going back:

| Case | Handling | Phase |
| --- | --- | --- |
| Web and sync deployed minutes apart | The sync app's file does not depend on the web release beyond existing tables | 5 |
| Going back | Previous image; second full download (F10). Works while the image is a 1.x release | 5 |
| Two sync containers at once during a deploy | Not tried here: production replaces the container (F10). Keep one replica in Coolify | — |

Self-hosters upgrading their own server:

| Case | Handling | Phase |
| --- | --- | --- |
| They pull a release with the streams file | Same as production: the image is rebuilt, phones download once. `apps/docs/content/docs/self-hosting/updating.mdx` says so | 4 |
| They edited `sync-rules.yaml` themselves | Their edits are lost when the file changes format; the updating page tells them to rerun the generator on their copy (or keep their fork on the old release until they do) | 4 |
| They move to the new major before updating Firstline | The service will not start (README). The guard test keeps our own pin honest; the updating page keeps saying "don't" until the switch ships | 0, 4 |

## Phases

One phase per branch. Each phase's pull request runs the checks named in its "Done when".

### Phase 0: groundwork, no behaviour change

- [ ] Quote `key` and `plan` in `apps/powersync-server/config/sync-rules.yaml` (6 places; F2).
- [ ] One reader for the rules: `apps/web/lib/sync/syncConfigFile.ts` with
      `readSyncDefinitions(text)` → `{ name, priority, parameterQueries, dataQueries }[]` for a
      `bucket_definitions:` file and for a named-streams file (D2, D5). Move the 13 tests that name
      definitions, and `parameterQueries()` in `apps/web/lib/accessSnapshot.ts`, onto
      it. The other 7 tests that only search the text stay as they are.
- [ ] Guard test `apps/web/lib/sync/imagePin.test.ts` (D9).
- [ ] Equivalence checker: `scripts/sync-streams/equivalence.mjs` (from the spike's `compare()`:
      two services, the seeded accounts, rows, hashes, buckets per priority, order), run from
      `scripts/sync-rig/` so it reuses the rig's stack (`scripts/openemr-test/powersync/up.sh`,
      a second container on another port).
- [ ] The spike's account list becomes the checker's: seed two demo visitors, a clinician with
      1,100 extra charts, someone who left a team and a mission, and a look that ends.

Done when: the rules file change sends the same rows (the checker, old file vs quoted file,
all accounts equal); `pnpm test` in `apps/web` and `apps/mobile` pass; the access snapshot of a
seeded database is byte for byte the same before and after; the guard test fails on a
hand-edited `FROM journeyapps/powersync-service:2.0.0` line.

### Phase 1: the generated streams file, dark

- [ ] `scripts/sync-streams/generate.mjs` with the converter pinned (`powersync` 0.10.7 in
      `scripts/sync-streams/package.json`): quote aliases, split two-parameter definitions,
      edition 2 fixes off, split into named streams (the spike's `splitTwoParams`,
      `aliasQuoted`, `fixesOff`, `splitNamed`). Output:
      `apps/powersync-server/config/sync-streams.yaml`, not copied by the Dockerfile.
- [ ] Generator tests: a second two-parameter definition; a reserved word; an alias.
- [ ] CI job `.github/workflows/sync-streams.yml`: regenerate and fail on a diff; validate the
      file against the pinned image; run the checker.
- [ ] `readSyncDefinitions` reads both files in the tests: each promise holds for both.

Done when: CI on a pull request that adds a column to a table in `sync-rules.yaml` fails until
`sync-streams.yaml` is regenerated, and passes with every account equal after.

### Phase 2: equivalence on the sync rig

- [ ] `scripts/sync-rig/run.sh` takes `RIG_SYNC_CONFIG=streams` and starts the service with the
      streams file.
- [ ] Rig fixed set green on streams; the checker green on the rig's seeded stack.

Done when: `RIG_SYNC_CONFIG=streams scripts/sync-rig/run.sh` exits 0 with the same known
findings as on rules.

### Phase 3: rehearsal on the demo server

- [ ] Build the sync image with the streams file on a branch; deploy it to the demo's sync app by
      hand; record the reprocessing time, the log lines and one device's full download
      (Android phone, current build; an older TestFlight build if one is installed).
- [ ] Go back to the rules image; record the same. Then forward again or leave it on rules.

Done when: a short note in this folder gives the times, the ops per account and the device
result, and a new demo visitor gets their space after each step.

### Phase 4: docs, in the same merge as the switch

- [ ] Must change: `apps/docs/content/docs/developers/offline-sync.mdx` ("named buckets",
      "single-table SELECT"), `apps/docs/content/docs/services/offline-sync.mdx` (the limits
      page), `apps/docs/content/docs/self-hosting/updating.mdx` (the pin, the one-time download,
      self-hosters' own edits), `apps/docs/content/docs/developers/access-control.mdx`,
      `apps/docs/content/docs/developers/database-and-migrations.mdx`, and a line in
      `apps/docs/content/history/developers/offline-sync.md`.
- [ ] Check the rest of the 14 pages for "sync rules" wording (link-only or unchanged).
- [ ] `AGENTS.md` conventions line on sync rules; `apps/mobile/src/services/powersync/CLAUDE.md`.

Done when: `node apps/docs/scripts/code-refs.mjs` and the docs build pass, and no page under
`apps/docs/content` says "bucket definitions" except a history line.

### Phase 5: the switch

- [ ] `apps/powersync-server/Dockerfile` copies `config/sync-streams.yaml` to
      `/config/sync-rules.yaml` (D6). Same change in `scripts/openemr-test/powersync/up.sh` and
      the rig.
- [ ] Deploy as in Flows; tell Kyle before (one full download per phone).

Done when: the demo's sync log shows `Activated new replication stream` with no
`Sync config warning`, and a phone of each kind has its data.

### Phase 6: cleanup

- [ ] `sync-streams.yaml` becomes the source; `sync-rules.yaml` and the generator go; the
      reader drops the old format; CI keeps validate + checker against the previous release.
- [ ] `entrypoint.sh` and `config/powersync.yaml` write `sync_config:`;
      `diagnose-connection.sh` counts streams.
- [ ] The guard test now only checks the 1.32.3 floor.

Done when: `git grep bucket_definitions origin/main` finds only docs history and this folder.

## Coordinating with

| Work | What it touches | Order |
| --- | --- | --- |
| PR #167 `feat/cutover` (parked; Kyle merges it on a chosen day) | `sync-rules.yaml` (+83 −19: `user_specialties`, renamed columns), `apps/mobile/src/db/powerSyncSchema.ts`, `uploadRoutes.ts` | Either order with Phase 0 and 1: once the generator exists, #167 only edits `sync-rules.yaml` and reruns it. Land #167 before Phase 5, so phones download once for both |
| Anesthesia threads (`feat/anes2-*`; fef491393, 5eeaeda0e added tables) | New tables in `sync-rules.yaml` | Same: they edit the rules; CI regenerates. No phone phase waits on this plan |
| Languages (`feat/known-languages`, +12 −5 in the rules; 76f3ef8db) | New columns | Same |
| Phase 0's quoting of `key` and `plan` | Lines other branches also edit (`org_reference`, `anesthesia_record`, `chart`) | Small; merge early, tell those threads in their notes |

Until the switch, nobody edits `sync-streams.yaml` by hand; the CI job says so when it differs.

## Open questions

On the question board `sync-streams` (to be pushed by the lead from
`~/.hermes/cache/scratch/sync-streams/new.json`). Each has the answer we build on until Kyle
says otherwise.

| # | Question | Recommended | Why |
| --- | --- | --- | --- |
| Q1 (was S1) | When should the switch ship? | After PR #167 and the anesthesia round's phone phases are merged, and before outside testers; no later than end of June 2027 | One full download per phone, once, for all of them; three months before the vendor's September release |
| Q2 (was S2) | Which shape: the tool's three merged streams, or named streams generated from them? | Named streams generated from the tool's output (Option B) | The tool's draft is wrong for one definition (F3) and loses names; the named split is the same SQL, proven equal |
| Q3 (was S3) | Take the new time format with the switch? | No: switch the three edition 2 fixes off, and change the time format later on its own, if ever | With them every timestamp on every phone changes form (F6) |
| Q4 | Report the converter's two-parameter bug to PowerSync (public GitHub issue with a made-up example)? | Yes, with a made-up two-table example and no Firstline names | Others will hit it silently; our generator fixes it either way |

## Rules for agents working on this

- One phase per branch, from `origin/main`; commit messages as commitlint wants them
  (`test(spikes): …`, `feat(sync): …`, lowercase). pnpm 10 through `corepack pnpm`.
- Never edit `apps/powersync-server/config/sync-streams.yaml` by hand before Phase 6: edit
  `sync-rules.yaml` and run the generator.
- Every pull request that changes either file runs the equivalence checker; a difference is a
  bug until someone explains it in the pull request.
- Keep the column lists of a table equal wherever it is sent (F7).
- Docs travel with the switch (Phase 4), not before.
- Add new edge cases to the tables above in the same pull request.
- Stacks and containers on the Mac: a unique prefix, 127.0.0.1, spare ports, `docker compose
  down -v` at the end (the spike's `run.sh` shows how).

## Tracking

| Phase | Status |
| --- | --- |
| Spike | Done, 2 Jan 2027 (`spikes/sync-streams-migration/`) |
| 0 Groundwork | Not started |
| 1 Generated file, dark | Not started |
| 2 Rig on streams | Not started |
| 3 Demo rehearsal | Not started |
| 4 Docs | Not started |
| 5 Switch | Not started (waits on Q1) |
| 6 Cleanup | Not started |

Next task: Phase 0 on its own branch (quote `key` and `plan`, the reader, the guard test, the
checker), on the defaults above.
