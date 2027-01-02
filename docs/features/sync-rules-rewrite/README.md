# Sync rules: the rewrite the sync service's next major version needs

Status: a write-up for a future piece of work, 28 Dec 2026. Nothing here is built and nothing
starts now. Written on `anesthesia-gaps-plan` with `main` at bd01a0b2 merged in. Paths are from
the repository root. The vendor's pages were read on 28 Dec 2026; text in quotation marks with a
number after it is theirs, word for word, and the numbers point at [Sources](#sources).

**Update, 2 Jan 2027:** the plan is in [plan.md](plan.md). A spike ran the vendor's tool and the
pinned service on the file: [`spikes/sync-streams-migration/`](../../../spikes/sync-streams-migration/README.md). The service is now
1.32.4 and the phone's SDK 2.4.4; on `main` the file has 1,478 lines, 25 definitions, 26
parameter queries, 158 data queries and 61 tables. The "Not stated" rows and the "Could not find"
table below now link the answers.

## Goal

Kyle, 28 Dec 2026:

> if you want to write up a sync doc with the style of rules that are going to break. And then
> attach it to the roadmap for what we need to fix in the future that would be good.

So: what the sync service warns about, what replaces it, what we have, what a rewrite touches and
has to prove, and what to do until then.

## What the sync service says

The sync service is PowerSync's, pinned to release 1.31.1 by tag and digest in
`apps/powersync-server/Dockerfile`. When it starts it writes this line to its log, at level
`warn` (copied from a local run of the pinned image on 28 Dec 2026):

> Sync config warning: Sync Rules (`bucket_definitions`) are deprecated and will be removed in
> the next major version of the PowerSync Service. Migrate to Sync Streams:
> https://docs.powersync.com/sync/rules/migrate-to-sync-streams.

Nothing stops working. The vendor's release notes say the service has logged this since release
1.27.1: "Sync Config warnings are now logged when the Service starts, deploys a Sync Config, or
reprocesses one."[3] and "This includes a new non-fatal deprecation warning for legacy Sync
Rules"[3].

Our rules are in that style: `apps/powersync-server/config/sync-rules.yaml` has one top-level
key, `bucket_definitions:`. The vendor: "If your Sync Config has a `bucket_definitions:` section,
you use Sync Rules and this guide applies to you."[2]

## What the vendor says

| Point | Their words |
| --- | --- |
| The plan | "We're phasing out Sync Rules over the next 15 months in favor of Sync Streams"[1] (posted 22 September 2026) |
| Today | "Now: Sync Rules are deprecated. Existing instances on Sync Rules keep running and stay fully supported."[1] "New Sync Config features are added to Sync Streams only."[4] |
| The removal | "15 September 2027: We release a new major version of the PowerSync Service that removes Sync Rules. Instances still on Sync Rules stay on the last major version that supports them. That version may receive security fixes but no new features. Self-hosted instances on the new major version or later won't start with Sync Rules in their config."[1] |
| The end of support | "15 December 2027: You can no longer deploy Sync Rules. From this point, migrating to Sync Streams is the only way to change your Sync Config. Instances still on Sync Rules keep running, but we no longer release security fixes for them. Support for Sync Rules ends."[1] |
| What replaces the style | Sync Streams: a file with `streams:` and `config: edition: 3` in place of `bucket_definitions:`. "Migrating does not change what your app syncs. Sync Streams support everything Sync Rules do, and the migration tool converts your Sync Rules into streams with the same behavior."[1] |
| The tool | A command, `powersync migrate sync-rules`[12], that reads a rules file and writes a streams file: "Path to the input sync rules file."[13] "Path to the output sync streams file."[13] |
| When the tool cannot | "Queries the tool can't convert: This is rare. When it happens, the tool stops and highlights the line in your Sync Rules."[1] |
| What it costs a phone | "After the switch, each client does a one-time full re-sync."[2] |
| What it needs | "PowerSync Service v1.20.0+ (Cloud instances already meet this)"[2]; for the phone's SDK, React Native 1.25.0 at least, with the newer sync client on by default from 1.29.0[2]. "Once your SDKs meet the minimum versions, no client-side code changes are needed."[2] |
| If something blocks | "If anything blocks your migration before 15 December 2027, get in touch early so we can discuss options."[1] |

We are on service 1.31.1, and the phone's lockfile holds the React Native SDK at 2.1.0, so both
are past the vendor's minimums.

## What we have today

Counted by a script from the rules file at two commits: `main` (bd01a0b2), and the anesthesia
round 2 database change, Phase 5, as pushed on `feat/anes2-server` (809fbe2f). That branch is
not on `main` as this is written; its counts moved by one during the evening and may move again.

| | `main` | with Phase 5 |
| --- | --- | --- |
| Lines in the file | 1276 | 1422 |
| Bucket definitions | 23 | 25 |
| Parameter queries | 24 | 26 |
| Data queries | 135 | 149 |
| Tables sent to phones | 51 | 56 |
| Definitions at priority 1 / priority 2 / none set | 2 / 6 / 15 | 2 / 6 / 17 |

The shapes the queries use. Line numbers are in the file on `main` unless said.

| # | Shape | `main` | with Phase 5 | A real example |
| --- | --- | --- | --- | --- |
| 1 | A parameter query over a table, filtered by the signed-in account (`request.user_id()`). Every parameter query has this shape. None reads the token alone, none reads another claim of the token, none takes a parameter from the phone | 24 | 26 | Line 62: `SELECT id as user_id FROM users WHERE id = request.user_id()` |
| 2 | A constant as the parameter: "is this account in the group?". The data queries then compare the constant | 13 | 14 | Lines 142 and 152: `SELECT 'global' as global_id FROM admins WHERE user_id = request.user_id() AND demo_space IS NULL`, then `WHERE bucket.global_id = 'global' AND demo_space IS NULL` |
| 3 | A key read from a table, often a linking table because the style has no join: one bucket per key | 11 | 12 | Line 730: `SELECT patient_id FROM patient_access WHERE user_id = request.user_id()` (one bucket per chart a clinician may open) |
| 4 | Two parameter queries for one definition (either one gives the bucket) | 1 definition | 1 | Lines 933 and 936: a mission's list for its members (`team_members`) and for its marked people (`mission_roles`) |
| 5 | An OR in brackets on `role`, in a parameter query | 0 | 2 | Phase 5 branch, line 1000: `AND (role = 'planner' OR role = 'anesthesia_lead')` |
| 6 | A filter per demo space. Shared definitions send only rows of no space; the demo definitions send one space | 56 and 19 data queries | 65 and 22 | Line 152: `demo_space IS NULL`. Line 1036: `WHERE demo_space = bucket.space` |
| 7 | A column list instead of every column, so a phone holds less than the table | 99 of 135 | 113 of 149 | Line 67: fourteen named columns of `users`, not the whole row |
| 8 | A table sent under another name for the phone | 6 | 6 | Line 694: `FROM patients AS patient_list`. Line 887: `FROM surgical_cases AS case_list` |
| 9 | A worked-out column | 2 | 2 | Line 693: `iif(telegram_chat_id IS NULL OR telegram_chat_id = '', 0, 1) AS has_telegram` |
| 10 | A join, a subquery, `IN`, a cast, a JSON operator, `ORDER BY`, `LIMIT` | 0 | 0 | None. The style refuses most of them: "**Not supported:** subqueries, JOINs, CTEs, aggregation, sorting, or set operations"[5] |

Things in the file and around it that exist because of this style:

- **The constant parameter** (shape 2) is how the file says "all admins share one bucket".
- **Two helper tables kept by database triggers**, `sync_scope` and `patient_access`
  (`apps/web/db/migrations/chart_sync_scope.sql`), so that "which charts may this account open"
  is one single-table query. Six parameter queries read them.
- **The brackets around the OR** (shape 5). The vendor allows OR in this style "when both sides
  of the `OR` reference the exact same set of parameters"[5]. Tried on the pinned service by the
  Phase 5 worker: with brackets it is accepted; without them the service refuses the file ("Left
  and right sides of OR must use the same parameters"); `IN` with a list is refused too. The
  rules file says so in a comment beside the query.
- **The same column list wherever a table is sent twice.** Every one of the 51 tables is sent by
  at least two definitions (the demo definitions repeat the shared ones). The file's own comment,
  lines 64 to 66: a row several buckets send keeps one copy, whole, so differing lists lose columns.
  Tests hold the lists equal.
- **No view, ever**: a view is not replicated, so a rule reading one sends nothing, without an
  error (the file's header).

## Which shapes change

"Stated" means the vendor's pages say it. "Not stated" means we did not find it on the pages
read, and the answer comes from trying the tool on our file.

| Shape | Ours | What the vendor says | How sure |
| --- | --- | --- | --- |
| The top of the file | 1 | `streams:` with `config: edition: 3`; the tool removes `bucket_definitions:`[2] | Stated |
| The definitions themselves | 23 (25) | Merged by priority: "If your bucket definitions use different priorities, the tool creates one stream per priority, named `migrated_to_streams_prio_<priority>`."[2] Ours would become three streams. "Every generated stream has `auto_subscribe: true`, so clients keep syncing all their data when they connect, exactly as they do with Sync Rules."[2] | Stated |
| Bucket names | 23 (25) | Gone from the file. A stream makes its buckets itself: "A stream creates **one bucket for each unique value of its filter**."[8] | Stated |
| `request.user_id()` | 24 (26) | Becomes `auth.user_id()`[2] | Stated |
| A parameter query over a table (shapes 1 and 3) | 24 (26) | "Parameter queries that read from a table become CTEs in a `with:` block, named `<bucket_definition>_param`, and the data queries join them under the alias `bucket`."[2] | Stated |
| The constant parameter (shape 2) | 13 (14) | No example with a constant. It is a parameter query that reads a table, so the line above should cover it | Not stated. Tried: becomes a CTE, same rows ([spike 5a](../../../spikes/sync-streams-migration/README.md#results)) |
| Two parameter queries for one definition (shape 4) | 1 (1) | No example | Not stated. Tried: **converted wrongly**, visitors' rows reach other accounts; one query per parameter query fixes it ([spike 3, 5b](../../../spikes/sync-streams-migration/README.md#results)) |
| The OR in brackets (shape 5) | 0 (2) | In streams OR is "Supported, including `OR` nested inside `AND`. PowerSync rewrites combinations like `A AND (B OR C)` into separate branches before evaluating."[6] What the tool does with ours is not shown | Stated in general, ours not shown |
| Fifteen definitions with different filters in one stream | 15 (17) at no priority | The tool merges them. Another page says: "For multiple queries in one stream to be valid, they must use compatible parameter inputs."[14] We did not find how the two fit together | Not stated. Tried: accepted, 17 bucket shapes in one stream ([spike 5d](../../../spikes/sync-streams-migration/README.md#results)) |
| A table under another name (shape 8) | 6 | Kept: "The alias maps the table to the new client-side name."[9] | Stated |
| `iif`, `IS NULL`, a comparison with a constant (shapes 6 and 9) | most data queries | Listed as supported: `iif` "Returns y if x is true, otherwise returns z."[6]; "Compare a row column to a static value, a parameter, or another column"[6] | Stated |
| **How a time looks on the phone** | every time column sent (not counted) | The new edition changes it unless switched off: "If your Sync Rules had no `edition` set, `edition: 3` also turns on the edition 2 fixes, such as ISO 8601 timestamp formatting and custom Postgres type handling. These change how some values look in the client database."[2] "For Postgres: `2025-09-22 14:29:30` without the fix, `2025-09-22T14:29:30.000000` with the fix applied."[7] Our file sets no edition | Stated |
| Database enum columns | 57 enum types in 23 schema files; how many are in synced columns was not counted | The same fix names domain types ("`DOMAIN TYPE`s are synced as their inner type."[7]), arrays, composite types and ranges. Enums are not named | Not stated. Tried: enums unchanged with the fixes on or off; only times change ([spike 4](../../../spikes/sync-streams-migration/README.md#results)) |
| The same row from several queries, with equal column lists | all 51 tables | Nothing found for streams. Our rule comes from the current style | Not stated. Tried: unchanged, the last copy replaces the whole row ([spike 5e](../../../spikes/sync-streams-migration/README.md#results)) |
| Buckets per phone | one per chart a clinician may open; our start script raises the limit to 5000 | Buckets are counted per filter value, as above, and "PowerSync does not share buckets between streams."[8] The limits remain: "There are **two** limits. Both default to 1,000."[8] Also new: "A single stream can define at most 100 buckets. A single filter can expand to at most 100 `OR` terms."[8] Whether a phone's count changes after the tool's merge is not said | Not stated. Tried: the 100 counts bucket shapes in the file, not a phone's buckets; the merged draft drops 1 or 2 buckets per account, named streams keep the counts ([spike 3, 5f, 5g](../../../spikes/sync-streams-migration/README.md#results)) |
| A change to the file makes every phone download again | today, always | Stays so for us. "With Sync Rules, every deployment still reprocesses all data, and clients download all their data again."[10] The newer way is for streams ("Incremental reprocessing requires Sync Streams."[10]) and needs a storage format our setup cannot use: "Postgres bucket storage is not supported with version 4, so instances with Postgres bucket storage stay on version 2."[10] Our service keeps its working data in PostgreSQL | Stated, on two pages |
| The service's own settings key | `sync_rules:` in 3 files | "The top-level `sync_rules` key and the `POWERSYNC_SYNC_RULES_B64` environment variable are deprecated aliases for `sync_config` and `POWERSYNC_SYNC_CONFIG_B64`."[11] Still read today: "sync_rules is deprecated but still supported."[3] | Stated |

## What else leans on the current style

| What | Where | What it does with the rules today |
| --- | --- | --- |
| Tests that read the file as text | 15 test files on `main` (16 with Phase 5). Seven cut it up by bucket name and by its `parameters:` and `data:` blocks: `apps/web/lib/my-cases/syncRules.test.ts`, `apps/web/lib/demo/spaceSyncRules.test.ts`, `apps/web/lib/patient/chartSyncRules.test.ts`, `apps/web/lib/accessSnapshot.test.ts`, `apps/web/lib/anesthesia/syncRules.test.ts`, `apps/web/lib/demo/entrySpaces.db.test.ts`, `apps/mobile/src/services/powersync/__tests__/uploadRoutes.test.ts` | They hold promises: which columns a table sends, that two buckets send the same list, that every parameter query names the account, that a visitor's space stays apart, that every synced table has a name on the phone. After a rewrite the promises stay and the reading changes |
| The access snapshot | `apps/web/scripts/access-snapshot.ts` | Reads every bucket's parameter queries from the file and runs them against the database as they are, per account: its "which buckets would this account get" part. Streams have no separate parameter queries to run |
| The upgrade rehearsal | Not a file in the repository. The lead's ship check and the phases' own instructions start the pinned image with this file on a database built from `main`, beside `apps/web/scripts/check-migrations.ts` | It would be the first place a refused file shows |
| Two test stacks that start the same image | `scripts/openemr-test/powersync/up.sh` (the pin is repeated there, with `scripts/openemr-test/powersync/config.yaml.tmpl`); `scripts/sync-rig/src/stack.ts`, run by `.github/workflows/sync-rig.yml` | Each copies the rules file into a service it starts |
| The image and its start script | `apps/powersync-server/Dockerfile`, `apps/powersync-server/entrypoint.sh`, `apps/powersync-server/config/powersync.yaml`, `docker-compose.powersync.yml` | The file is built into the image; the start script writes `sync_rules:` and the two per-phone limits into the service's settings |
| The diagnosis scripts | `apps/powersync-server/diagnose-connection.sh`, `apps/powersync-server/diagnose-endpoints.sh` | The first counts lines saying `bucket_definitions:` and prints "Bucket definitions found"; after a rewrite it would print 0. The second prints the top of the file |
| The phone's table and column names | `apps/mobile/src/db/powerSyncSchema.ts`, `apps/mobile/src/db/myCasesSchema.ts`, `apps/mobile/src/db/anesthesiaSchema.ts`, tied to the rules by the test of `apps/mobile/src/services/powersync/uploadRoutes.ts` | Names stay if the aliases stay. Comments name buckets |
| How the phone reads a time | At least three places already take both forms, `apps/mobile/src/utils/myCases/rows.ts` among them. The rest was not read | Only matters if the time format changes (see the table above) |
| The docs site | 9 pages name the file or the style. The ones that explain it: `apps/docs/content/docs/developers/offline-sync.mdx` ("in named buckets", "single-table `SELECT`"), `apps/docs/content/docs/services/offline-sync.mdx` (the limit of 5000), `apps/docs/content/docs/self-hosting/updating.mdx` (the pinned image; phones download again) | Rewritten with the rules, in the same merge |
| Plans and contracts that name buckets | `docs/features/chart-access-sync.md`, `docs/features/demo-per-visitor.md`, the My cases and anesthesia contracts | Words to bring along |

## What a rewrite has to prove before it ships

Every account gets exactly the rows it got before, with the same values. In order:

1. **The tool's draft, read by a person.** Run the vendor's command on a copy of the file. Note
   every query it could not convert and every "Not stated" row above.
2. **The service takes it.** The pinned image starts with the new file on a seeded database, with
   no error and no warning about the file.
3. **The same answer to "which buckets".** The access snapshot, before and after, on the same
   database: equal files. The script has to learn to read the new file first, or to ask the
   service; until it can, this step is not proven.
4. **The same rows on a phone.** For each kind of account (admin, triage, a clinician on a care
   team, one off it, a planner, a mission member, someone who left, a demo visitor in their own
   space and outside it): connect a client to the old service and to the new one, and compare
   table by table the ids and a hash of each row. The sync rig already starts a service and a
   client. The vendor's own tool for one account at a time: "Connect a client as a specific user
   to check what your Sync Streams sync to them, without running your app."[15]
5. **The same values.** Times, booleans and enum columns byte for byte, or each difference
   listed and chosen on purpose.
6. **Under the limits.** The bucket count of the heaviest seeded clinician, and a made-up one
   with thousands of charts, against the limit the start script sets.
7. **Sign-in still waits on little.** What is priority 1 today is still small and still first.
8. **Old phone builds.** Which builds are in use and which SDK each carries, against the
   vendor's minimum. The admin dashboard's **Phone Builds** section (on `main` since 28 Dec
   2026, `apps/docs/content/docs/admin/system.mdx`) lists the build each signed-in phone runs,
   and a server setting can hold back builds older than a minimum.
9. **The tests keep their promises.** Each test that reads the file is rewritten to hold the
   same promise, not removed.

**What it costs each phone:** one full download, once, on its next sync after the sync service
is redeployed ("Clients do a one-time full re-sync afterwards."[1]). The vendor says the old
rules keep serving while the service prepares the new ones: "During deployment, the existing
Sync Config continues serving clients while the Service processes the new one."[16] That
sentence is about a running service that is given a new file; ours is rebuilt with the file
inside the image, so how long phones wait during the switch is something the rehearsal has to
measure.

**Going back:** redeploy the previous image, which holds the previous file. Phones download
everything once more. This works for as long as the image is a release that still reads the old
style.

## What to do until then

- **The image stays pinned by tag and digest**, in `apps/powersync-server/Dockerfile` and in
  `scripts/openemr-test/powersync/up.sh`. This is so today.
- **No update to a new major version of the image before this work is done.** A service of that
  version will not start with our file[1]. Updates within the current major version are a
  separate choice; the vendor says such instances "keep running and stay fully supported"[1].
- **Who would notice first.** The warning is in the service's log at every start, at level
  `warn`, so a log search for errors does not show it. A self-hoster would meet it by replacing
  the pin with a newer major release: the page that tells them how to change the pin
  (`apps/docs/content/docs/self-hosting/updating.mdx`) now says not to.
- **Not built, worth a thought:** a small test that fails when the tag in the Dockerfile is a
  new major version while the rules file still says `bucket_definitions:`.

## Non-goals

- Changing who gets which rows. The rewrite is a translation.
- Letting the phone pick what it holds (the vendor's on-demand streams). Phones keep getting
  everything they may open, for offline work.
- Moving the service's working data to another database.
- Tidying the two helper tables and their triggers. They may be simpler to replace afterwards;
  that is another piece of work.

## Open questions for Kyle

Not on a board. Each has the answer we would pick.

| # | Question | Recommended | Why |
| --- | --- | --- | --- |
| S1 | When should the rewrite be done? | After the anesthesia round's phone phases are out and before outside testers get the app; in any case before the vendor's September 2027 release | It costs every phone one full download and touches the tests that guard access. While Kyle is the only tester a download costs nothing; later it lands on a mission's Wi-Fi |
| S2 | Ship the vendor tool's draft as it is (three merged streams), or write named streams by hand? | The tool's draft first, proven equal, shipped. Split into named streams later only if that helps | The proof is "nothing changed". A hand-written file changes more at once. The vendor lists splitting a merged stream as a later change that needs no change on the phone[2] |
| S3 | Take the new time format with the rewrite, or keep the old one? | Keep the old one (switch that one fix off), and change it later by itself if wanted | One change at a time: the rewrite then changes how rows are chosen and nothing about how a value looks |

## Could not find

Answered by the spike on 2 Jan 2027 ([results](../../../spikes/sync-streams-migration/README.md#results)) unless said.

| What | Where we looked | Found by trying |
| --- | --- | --- |
| The number of the major version that removes the style | The vendor's plan gives a date, 15 September 2027, and says "a new major version"[1]. No number | Not looked for again |
| Whether the tool's command runs without a linked service | Its reference shows flags for an input and an output file[13]. The CLI page's list of commands for self-hosted services ("Only these commands apply to self-hosted instances:"[12]) does not name it. Not tried | Yes: npm `powersync` 0.10.7, empty HOME, no login. It refuses 6 queries until `key` and `plan` are quoted |
| What the tool makes of our constant parameters, our two-query definitions and our bracketed OR | No example on the pages read. Not tried: nothing was run for this write-up | Constants and the bracketed OR: right. Two-query definition: wrong (rows to the wrong accounts) |
| Whether fifteen differently filtered definitions are valid as one stream | Two of the vendor's pages, as quoted above | Valid (17 in one stream; up to 100 bucket shapes per stream) |
| Whether a phone's bucket count changes after the merge | The bucket count page explains the counting, not the tool's output | Merged: 1 or 2 fewer per account. Named streams: equal |
| Whether enum columns arrive differently under the new edition | The compatibility page | No. Times do, unless the fixes are off |
| How a row sent by several queries with different column lists behaves under streams | Not found | As today: the last copy replaces the whole row |
| Which SDK version each phone build in use carries | The lockfile says 2.1.0 today. Older builds were not looked up. The admin's Phone Builds section names the builds, not the SDK inside each | `apps/mobile/package.json` has said `^2.1.0` since it was added (21 Sep 2026) and `^2.4.4` since 28 Dec 2026: every build is past the minimum. Not tried on a device |
| How long phones wait during the switch on our setup | To be measured | About 1.6 s with no service, then the old config keeps serving while the new one is prepared (17 s for 153,000 rows on a laptop), then one full download. Going back: the same |

## Tracking

| Step | Status |
| --- | --- |
| Write-up | Written 28 Dec 2026 |
| Roadmap entry | Added with this write-up, under "Self-hosting and operations" |
| The rewrite | Not started. Spike done 2 Jan 2027; phases and questions (S1 to S3 are now Q1 to Q3) in [plan.md](plan.md) |

Next task: none until Kyle answers S1. The first step then is the tool's draft on a copy of the
file, on a branch, with nothing deployed.

## Sources

All read on 28 Dec 2026.

[1] https://releases.powersync.com/announcements/our-plan-for-phasing-out-sync-rules — Our Plan for Phasing Out Sync Rules (PowerSync product updates, 22 September 2026)

[2] https://docs.powersync.com/sync/rules/migrate-to-sync-streams — Migrate to Sync Streams (PowerSync documentation)

[3] https://releases.powersync.com/announcements/powersync-service — PowerSync Service release notes (PowerSync product updates; v1.27.1 of 21 October 2026)

[4] https://docs.powersync.com/sync/rules/overview — Sync Rules (Legacy) (PowerSync documentation)

[5] https://docs.powersync.com/sync/rules/supported-sql — Supported SQL with Sync Rules (PowerSync documentation)

[6] https://docs.powersync.com/sync/supported-sql — Supported SQL (Sync Streams) (PowerSync documentation)

[7] https://docs.powersync.com/sync/advanced/compatibility — Compatibility (PowerSync documentation)

[8] https://docs.powersync.com/sync/streams/bucket-count — Bucket Count and Limits (PowerSync documentation)

[9] https://docs.powersync.com/sync/advanced/multiple-client-versions — Multiple Client Versions (PowerSync documentation)

[10] https://docs.powersync.com/sync/rules/storage-version-4 — Storage Version 4 with Sync Rules (PowerSync documentation)

[11] https://docs.powersync.com/configuration/powersync-service/self-hosted-instances — Self-Hosted Instance Configuration (PowerSync documentation)

[12] https://docs.powersync.com/tools/cli — CLI (PowerSync documentation)

[13] https://github.com/powersync-ja/powersync-cli/blob/main/cli/README.md — powersync-cli README, command reference (GitHub)

[14] https://docs.powersync.com/sync/streams/queries — Writing Queries (PowerSync documentation)

[15] https://docs.powersync.com/tools/sync-test — Test What a User Syncs (PowerSync documentation)

[16] https://docs.powersync.com/maintenance-ops/self-hosting/update-sync-streams — Update Sync Streams (Sync Config), self-hosting (PowerSync documentation)
