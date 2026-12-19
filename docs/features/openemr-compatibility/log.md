# Handoff log

Newest at the bottom. Format and rules are in `agents.md` → "`log.md` entries". Read the last
three entries before starting.

## 2026-12-13 · planning · Hermes session with Kyle

Did:        Wrote this plan from a read of both repos. No code changed. OpenEMR cloned to
            `~/ws/openemr` (master `e2066ce`).
State:      This folder is untracked in the main checkout (`~/ws/firstline-emr`, on `main`).
            No branch or worktree exists yet. Nothing is running.
Next:       Phase 0, P0-A: make the `openemr` worktree, move this folder into it, commit it alone.
Watch out:  Every OpenEMR fact here was read from source, not run. P0-B checks them (V1–V11)
            before Phase 2 or 3 lean on them. `main` deploys on push. No Java on this Mac.

## 2026-12-13 · planning, round 2 · Hermes session with Kyle

Did:        Kyle answered Q1–Q14. Researched the three he asked about in the OpenEMR source.
            Notes: FHIR refuses them, but OpenEMR's own API takes document uploads, so notes go
            as text documents in Phase 3 (O11, D6, D20, P3-G). Medicine orders: one FHIR order
            per line, sent in Phase 3. "No known allergies": HL7's free code. ICD-10: one
            `code_concepts` table with ICD-10-CM in Phase 1 (P1-G). Also found FHIR Procedure
            writes are refused: surgeries use OpenEMR's own API. Added "Where to test" and P0-F.
State:      Still untracked in the main checkout, no branch, nothing running. The test install
            was up on the `feat/coolify-link` build when checked; the test server had about
            4.9 GB of memory free.
Next:       Phase 0, P0-A.
Watch out:  V12–V18 are new and gate P3-G. The API guide's upload example doesn't match the
            code (field name, id type): trust the test server. Prescription lines have no ids;
            medicine-order lines do.

## 2026-12-13 · planning, round 3 · Hermes session with Kyle

Did:        Kyle answered Q15, Q16, Q18 and parked Q17. Transcripts are now sent (labelled).
            D11 gained the rule "send as much as possible". Q17 is tracked under README →
            Tracking → "Come back to" and in the Phase 3 phase check.
State:      Unchanged: untracked in the main checkout, no branch, nothing running.
Next:       Phase 0, P0-A, when Kyle says go.
Watch out:  Q17 must be asked at the end of Phase 3; Kyle made that a condition.

## 2026-12-13 · Phase 0, P0-A · lead (Hermes, overnight run)

Did:        Worktree `~/ws/firstline-emr-openemr` on `openemr` (from `origin/main` 72f3303); plan
            committed alone (c87d995). `external_identifiers` + `data_exchange_log` in
            `db/schema/dataExchange.ts`, migration 0053, baseline. `@types/fhir` added. History
            separators written into P1-0. Neither new table is in sync rules or backups (Phase 2).
Baseline:   web types 1 error (old `migrate-license-keys`); web tests 119 pass / 0 fail (needs the
            local sharp darwin binaries, see `firstline-web-verify`; without them 110/1); shared 42/0;
            mobile types 0; mobile jest 207 pass / 4 fail (App, SharedComponents, AdminContext,
            adminApi: old mock issues); docs code-refs 109 refs ok; db:check and baseline:check ok.
State:      `openemr` pushed at c60c6c9. Nothing running.
Next:       P0-B, P0-C, P0-E, P0-F in parallel (workers), then P0-D.
Watch out:  The harness config is copied to `scripts/install/test/.env.local` (gitignored).

## 2026-12-13 · Phase 0 packages running; P1-0 drafted ahead · lead

Did:        Dispatched P0-B, P0-C, P0-E, P0-F (first half: deploy, seed, sign-in, runbook) to
            workers in `~/ws/firstline-emr-openemr-p0-*`. While they run, drafted the Phase 1
            contract on `openemr-p1-contract` (7d26ec6, pushed, NOT merged; merge after the
            Phase 0 check). Migration 0054 tested from a `main`-built scratch DB: 19 patients,
            114 old fields compared with summaries, 0 mismatches; record numbers in creation order.
State:      `openemr` at the previous entry + this one. Scratch Postgres on :5499 (pgup.sh).
Next:       Merge Phase 0 packages as they report; P0-D after P0-C; P0-F step 4 (OpenEMR on the
            test server) after P0-B.
Watch out:  `cp -R` of the sharp binaries copies symlinks; use `cp -RL`. drizzle-kit asks
            "create or rename?" on a table swap: answer through `script -q /dev/null` with piped
            Enter keys. The deploy gate refuses UPDATE/DROP: 0054 carries an allow marker with
            its reason, and `icd10_codes` is kept until Phase 5b.

## 2026-12-13 · Phase 0: B, C, E, F(1–3) merged · lead

Did:        Merged P0-B (test OpenEMR, V1–V18 all answered twice from reset), P0-C (FHIR core,
            web tests 191/0), P0-E (docs page `/openemr/`), P0-F first half (t2 deployed at 182ce20,
            seeded, web + iOS sim sign-in). Fixed the plan from the V results (bab9f32): Phase 2
            import (ICD-10 OID, uncoded problems, sent documents coming back), Phase 3 client
            (create answers, no versioning → `lastUpdated`, `medical_record`, medicines per
            patient on pull, own-API medication list for reported medicines), DOB rounding.
            Q19–Q23 added with defaults. No D-number changed: D10's "version" becomes
            `lastUpdated`, D20 gains the medication list (Q19).
State:      `openemr` at bab9f32 + this entry. Workers running: P0-D (validator), P0-F step 4 +
            t2 redeploy, and an Android build fix on `openemr-android-build` (not for merging).
Next:       Merge P0-D and P0-F step 4; Phase 0 check; then merge `openemr-p1-contract` and
            start P1-A, B, C, G.
Watch out:  The harness `.env.local` with `TEST_DEMO_PASSWORD` lives only in the
            `openemr-p0-test-install` worktree; run harness commands from there.
            P1-0 route shapes are plain TS validators, not zod: shared has no zod and web/mobile
            use zod 4/3.

## 2026-12-13 · Phase 0 done · lead

Did:        Merged P0-D (validator; P0-D chose (a) the HL7 validator jar: it checks files with no
            server or state, gives exact FHIRPath errors, and runs offline once its cache is
            filled) and P0-F step 4 (OpenEMR on the test server over HTTPS, then removed). Phase
            check: web 191/0, types at baseline, fixtures 0 validator errors, t2 at 5c05340 with
            sign-in working. Android: builds on `openemr-android-build` (not merged; Q22).
State:      `openemr` pushed. t2 runs 5c05340. Nothing running locally; test OpenEMR down on
            both the Mac and the test server (its images stay cached on the server).
Next:       Phase 1: merge `openemr-p1-contract`, then P1-A, B, C, G.
Watch out:  The Pixel is locked: phone UI checks there are for a person; logcat can still prove
            an app starts. `code_concepts` is reference data: not in backups (P1-0).

## 2026-12-13 · Phase 1 start: P1-0 merged · lead

Did:        Merged `openemr-p1-contract` (P1-0). Migration 0054 on a DB built from `main` +
            seed + three tricky patients: 19 patients, 114 old fields, 0 mismatches between old
            text and summaries; list rows problem 6, surgery 2, family 1, allergy 20 (mostly "no
            known allergies"), medication 5 active + 2 inactive; record numbers 1–19 in creation
            order, next 20. Fresh DB from baseline + seed: 16 patients all numbered, 0 rows (the
            seed still writes text: P1-D). Gender set is now Male, Female, Other, Prefer not to
            say (what the phone already offers). `code_concepts` is server-only and not backed
            up; `icd10_codes` is kept (unused) until 5b so a running old release keeps working.
            The FHIR mapper takes the numeric `mrn` and pads it (web 193/0).
State:      `openemr` pushed. Scratch Postgres :5499 holds oe_p1_up / oe_p1_fresh.
Next:       P1-A, P1-B, P1-C, P1-G in parallel; then P1-D, P1-E; P1-F last.
Watch out:  The migration test script is `~/.hermes/cache/scratch/oe/p1-migrate-test.sh <worktree>`.

## 2026-12-13 · Phase 1 packages dispatched · lead

Did:        P1-A (api), P1-B (chart), P1-C (forms), P1-G (codes) running in
            `~/ws/firstline-emr-openemr-p1-*`, each on its own scratch DB (oe_p1_*) and port
            3411–3414. Shared environment notes for workers: `~/.hermes/cache/scratch/oe/p1-env-brief.txt`.
State:      `openemr` at this entry. Nothing merged since P1-0.
Next:       Merge A first, then B, C, G; brief P1-D (backup/restore/seed) after A; P1-E docs
            after B and C; P1-F (old phone build) last; phase check on t2.
Watch out:  B and C merge `origin/openemr-p1-api` into their branches to test; merge A into
            `openemr` before them.

## 2026-12-13 · Phase 1: A, B, C, G merged · lead

Did:        Merged P1-A (routes, `lib/clinical/listItems.ts`, bridge), P1-B (chart lists, record
            number, PDF from rows), P1-C (intake, create-patient, CSV), P1-G (ICD-10-CM FY2027
            from CDC, 74,879 codes, bundled 554 KB, loaded by the migrate service after the gate;
            licence: public domain from CDC with attribution, no endorsement, unchanged titles,
            free). Lead fixes (47a5a95): `mrn` in the patient read, left out of anonymous exports;
            Dockerfile migrator loads codes; `db:load-codes` script; session on CPT search;
            `UpdateListItemRequest` type. Checks: web types 1 (old), web 276 pass / 10 skip /
            0 fail, shared 68/0, mobile types 0, code-refs ok; fresh stack (baseline → codes →
            seed) ok; `phase-1.ts` 15/15 twice; main→openemr migration 114 fields, 0 mismatches.
State:      `openemr` pushed. Running: P1-D (backup/restore/seed), P1-E (docs), P1-F (old phone
            app on sim + Pixel against a local stack with its own PowerSync).
Next:       Merge D and E; P1-F results; deploy to t2 (seed with rows); browser pass there;
            phase write-up.
Watch out:  Lead stack: `~/.hermes/cache/scratch/oe/stack.sh db|dev|e2e N` (oe_lead, :3410).
            Translations from P1-C go to testing.md for a person.
## 2026-12-13 · P1-D backup, restore, seed · worker

Did:        Backups carry `patient_list_items` (added to CLINICAL_BACKUP_TABLES after `patients`).
            Restore converts old-backup history text to `legacy_text` rows via refreshSummaries
            after all tables; new backups restore rows as-is (no doubles). Record numbers kept,
            missing ones drawn in creation order, sequence moved past the max. Seed writes rows.
            Test (main seed + 3 tricky patients): migration vs new-backup restore 19/19 identical
            (all 20 columns); vs old-backup restore 18/19, the tricky one differs (bridge dedupes).
State:      branch openemr-p1-backup; scratch DBs oe_p1_bk_* on :5499 dropped at the end.
Next:       Lead: TABLE_RESTORE_ORDER fix (missions before users breaks restores into an empty DB).
Watch out:  Server backups from `main` hold only columns whose snake and camel names match.


## 2026-12-13 · Phase 1 done · lead

Did:        Merged P1-D (backup/restore/seed; also fixed server backups dropping columns and a
            restore hang) and P1-E (docs). Lead: restore order, one text→rows rule for migration,
            restore and bridge, seed script for the test install, two fixes from the t2 browser
            pass (2ca41c2). Phase check: e2e 17/17 twice, migration from `main` 0 mismatches,
            t2 at 2ca41c2 with browser pass, P1-F all five checks on sim and Pixel.
State:      `openemr` at this entry, ready for Kyle to merge. t2 runs 2ca41c2. Local: scratch
            Postgres :5499 (oe_lead). Stopped container `fl-p1f-powersync` needs `docker rm` (blocked
            in unattended mode).
Next:       Phase 2: merge `openemr-p2-contract`, then P2-A, B, C, D.
Watch out:  Seeded patients on a fresh DB have rows; patients from a `main`-era DB got theirs
            from migration 0054. The "no known allergies" row is exclusive (409 on reactivation).

## 2026-12-13 · Phase 2 start: P2-0 merged · lead

Did:        Merged `openemr-p2-contract`: `fhir_jobs` (kinds export_all, import_file, pull, send;
            statuses queued → running → awaiting_confirmation → applying → done / failed /
            cancelled / undone; cursor, counts, report, options, file key, lock), and
            `imported_practitioners` (unique on source system + id), migration 0055, baseline.
            `lib/fhir/jobs/types.ts`: step function `(job, ctx{budgetMs, now, serverUrl}) →
            {cursor, done, counts, nextStatus?, report?}`, `JobReport` (per type: new, matched,
            possible duplicate, changed here kept, skipped/failed with reasons), `WriteIntent`
            and the `Mapper` interface. Admin section id `data-exchange` (System Tools) with a
            placeholder view.
Decisions:  Backups: `external_identifiers`, `imported_practitioners`, `fhir_jobs` and
            `data_exchange_log` are in every server backup and accepted by every restore through
            `lib/backup/tables.ts` (not the shared lists, so phones never list them); uploaded
            files are not in backups. Round trip tested: 1 row each in and out.
            The phone's admin screen keeps its own section list (`AdminDashboardView.tsx`), so a
            new shared id shows nothing there and needs no phone change.
State:      `openemr` pushed. Checks at baseline (web 295/0, types 1 old).
Next:       P2-A, P2-B, P2-C, P2-D in parallel; then P2-E, P2-F.

## 2026-12-13 · Phase 2 packages dispatched · lead

Did:        Pinned the admin route shapes (`lib/fhir/jobs/api.ts`, bf444b2). P2-A (export),
            P2-B (import), P2-C (jobs + routes), P2-D (screens) running in
            `~/ws/firstline-emr-openemr-p2-*`, scratch DBs oe_p2_*, ports 3421–3424. A shared
            throwaway S3 store runs locally (container `fl-oe-rustfs`, 127.0.0.1:9310, one bucket
            per worker; `~/.hermes/cache/scratch/oe/s3.sh`). Worker notes: `p2-env-brief.txt`.
            Incoming clinical mappers live in `lib/fhir/import/` (P2-B), outgoing in
            `lib/fhir/mappers/` (P2-A), so the two run in parallel.
State:      Phase 1 ready for Kyle to merge. `openemr` at this entry.
Next:       Merge A and B, then C, then D; P2-E (e2e, OpenEMR round trip, size measurement);
            P2-F docs; phase check on t2.
Watch out:  Unattended turns block `docker stop/rm`: remove `fl-oe-rustfs` and `fl-p1f-powersync`
            when a person is around (`docker rm -f`).
## 2026-12-13 · P2-B import engine · worker

Did:        `apps/web/lib/fhir/import/`: parse (Bundle, NDJSON, gzip, zip via node:zlib), incoming
            mappers, pure planner, batched apply, undo, practitioners, step functions. 58 tests
            (7 on a scratch DB, gated on IMPORT_TEST_DATABASE_URL; also run against the S3 bucket).
State:      branch `openemr-p2-import`, pushed. Scratch DB oe_p2_import dropped.
Next:       Lead: README edge-case rows and the listItems.ts delete helper (P2-B report).
Watch out:  OpenEMR exports surgeries without their title and 7.0.0 sends 9 of 20 problems with
            neither code nor text; allergy titles are only in the narrative. Files without
            meta.source get their source system from their single Organization.

## 2026-12-13 · P2-C job runner and admin API · worker

Did:        `lib/fhir/jobs/` runner (atomic claim on locked_until, fenced save on token + status),
            registry, service, files (upload, retention sweep, signed links), 8 routes under
            `app/api/admin/data-exchange/`. Merged A and B; real steps registered, stand-ins gone.
            Kill-and-resume done for real: export_all (520k lines) and import_file (60k
            resources) both finish with correct counts after SIGTERM mid-step.
State:      branch `openemr-p2-jobs`, pushed (contains merges of A and B). Scratch DB dropped.
Next:       Lead: raise Next's proxy body limit (P2-C report) before uploads over 10 MB work.
Watch out:  A request killed mid-step keeps its lock for STEP_LOCK_MS (60 s): steps answer
            "busy" with Retry-After until then. DB tests: JOBS_TEST_DATABASE_URL.
## 2026-12-13 · P2-D admin screens and chart export option · worker

Did:        `adminDashboard/sections/data-exchange/`: export all (progress, download links,
            notes), import (file + optional mission → preview per type → possible-duplicate
            choices → confirm → report → undo with confirmation), past runs, people from imported
            files. Steps while the page is open and visible; otherwise "Paused". Chart: export
            dialog moved to `patient-chart/export/ExportChartDialog.tsx` with a FHIR choice and one
            patient-data warning for every format. 20 tests.
State:      branch `openemr-p2-screens` (A, B, C merged in), pushed. Scratch DB oe_p2_screens dropped.
Next:       Lead: point `lib/fhir/jobs/stepModules.ts` at the real steps (tested locally).
Watch out:  The browser tab is hidden between agent browser calls, so the page shows runs as
            paused there; bring it to front first. The 8.6.0 fixture has no Practitioner lines.

## 2026-12-13 · Phase 2 merged packages, Phase 3 contract

- Phase 2: P2-A to P2-D merged into openemr (54af6b3 lead fixes, d4c7fb7 docs). Web types 1 (old);
  web tests 424 pass / 30 skip / 0 fail, 448 pass / 0 fail with the scratch-DB tests on. Running:
  P2-E (end-to-end, round trip, size), P2-F (docs). Phase 2 check not yet run.
- Phase 3 contract on `openemr-p3-contract` (ba3872e), kept off openemr until the Phase 2 check
  passes: `fhir_connections` (one row, migration 0056), `lib/fhir/secrets.ts`
  (FHIR_CONNECTION_KEY, AES-256-GCM), `remote/urlRules.ts`, `remote/types.ts`, `remote/api.ts`,
  send report types, pull and send slots in the job registry. Web tests 436 pass / 30 skip / 0 fail.
- Decision: `fhir_connections` is not in backups. A restore must not reconnect to a server chosen
  long ago, and its secrets are encrypted with this install's key.
- Pull and send jobs are created by the connection routes (P3-D) and stepped, confirmed and undone
  with the Phase 2 job routes, so no shared file needs two writers.
- Running: P3-A (client), P3-C (send). P3-B, P3-G and P3-D wait for P3-A or a free test OpenEMR
  (only one copy fits on this Mac; P2-E has it).
- Next: P2-E/P2-F results → merge → Phase 2 check (tests, phase-2.ts twice, deploy to t2, browser
  pass) → merge the P3 contract → P3-B, P3-G, P3-D.
## 2026-12-13 · P2-E end-to-end and size measurement · worker

Did:        `scripts/openemr-test/e2e/phase-2.ts` (export chart + all, HL7 validator, fixture
            import, re-import, undo, one summary notification), passes twice in a row (11/11).
            Round trip of two demo charts into the local test OpenEMR; 1,000 / 5,000-patient
            imports measured (`scripts/openemr-test/size/`). Findings in the P2-E report.
State:      branch `openemr-p2-e2e`, pushed. OpenEMR down (--volumes), scratch DBs dropped.
Next:       Lead: findings table into fhir-mapping.md, numbers into testing.md.
Watch out:  The script undoes its own leftovers by file name (`phase2-e2e-*`). An allergy with
            any `onsetDateTime` is refused by 8.6.0 (400); a stopped medicine is created active.

## 2026-12-13 · Phase 2 check running

- P2-E (`phase-2.ts`, size) and P2-F (docs) merged (5473c7f, 2032ad1). Lead: gzipped NDJSON
  accepted (ec0fbcd); round trip, size and questions Q31–Q34 written (ca40dd6). P3-C told about
  the round-trip send rules (allergy without onset, stopped orders created then updated, phone
  `use`, record number as `PT`).
- Checks so far on ca40dd6: web types 1 (old); web tests 424 pass / 30 skip / 0 fail; shared
  68/0; docs code-refs 113 resolve, shots 80/108, build exit 0.
- Running: `phase-2.ts` twice on the lead stack (oe_lead, :3410); deploy of `openemr` to t2.
- Next: seed t2, run `phase-2.ts` against t2, browser pass on t2 (Data Exchange section, chart
  export FHIR option, light and dark), tick Phase 2, merge the P3 contract.

## 2026-12-13 · Phase 3 staging, three packages running

- `phase-2.ts` on the lead stack failed the validator step twice (16 errors: US Core
  condition-category not resolvable offline); fixed by loading US Core 6.1.0 in the validator
  (0dd38f2). Then 11/11 twice, 0 validator errors on 95 files; `phase-1.ts` 17/17.
- t2 redeployed from `openemr` (12cc979, PASS) and seeded. Phase 2 browser pass on t2 running.
- P3-A (client, a5b597a…3f70f72: smoke 15/15 three times against 8.6.0) and P3-C (send,
  855d300…120680a: 35 unit + 7 DB tests) merged onto `openemr-p3-contract` (staging); lead wired
  the send step, log actions, step errors and a general client search (eea3464). Web tests
  492 pass / 39 skip / 0 fail.
- One shared test OpenEMR started from the staging worktree for P3-B, P3-G, P3-D (one copy fits).
- Running: P3-B (pull), P3-G (OpenEMR's own API, notes, surgeries; real send factory), P3-D
  (routes and screens), Phase 2 browser pass.
- Next: Phase 2 browser pass result → tick Phase 2 → merge staging into openemr; then P3 merges,
  P3-E (end-to-end) and P3-F (docs and privacy wording).

## 2026-12-13 · Phase 2 done

- Phase 2 check passed (see testing.md → Phase 2 → Phase check). Fix round from the test-install
  browser pass merged (openemr-p2-fixes: report pinned after reload, PDF prints only the asked
  mode, duplicate labels, organization names, mission line, outcome wording, no notification for
  a no-op import, non-admin guard). Lead: proxy.ts copied into the web image (7b9e65c), DOB on
  chart PDFs (0b26088), phase-2.ts expects no notification for a no-op re-import (5840ae7).
- Ready for Kyle to merge: `openemr` at the commit after this entry.
- Phase 3 staging (`openemr-p3-contract` a2363fd) holds P3-0, A, B, C, D, G with lead wiring;
  web tests 576 pass / 42 skip / 0 fail; DB suites each on their own seeded scratch DB:
  import 583/0, jobs 585/0, send 583/0, pull 577/0, codes 584/0.
- Next: merge staging into openemr, rerun checks, dispatch P3-E and P3-F.

## 2026-12-13 · P3-G notes and surgeries through OpenEMR's own API · worker

Did:        `remote/openemrApi.ts` (documents, surgery and medication lists, patient number),
            `send/notes.ts`, `send/surgeries.ts`, real client factory in `send/index.ts`.
            `p3g-notes-smoke.ts` passes twice on the shared 8.6.0: 4 documents (transcript
            labelled), none on resend, one v2 after an edit, Arabic bytes read back. p3c smoke
            passes twice with the real factory. Screenshots p3-documents/arabic-note/transcript.
State:      branch `openemr-p3-openemrapi`, pushed. Scratch DB dropped, no dev server.
Next:       Lead: move `await pid()` into the try blocks in execute.ts (P3-G report).
Watch out:  A missing document category answers `true` and files nothing; only a listing
            tells. List PUT takes the numeric row id; `comments` is never stored. The agent
            browser's capture_screenshot path is shared between sessions: save via CDP.

## 2026-12-13 · Phase 3 merged packages, Phase 5 started

- Phase 3 staging merged into openemr (bdb7326; conflicts with the Phase 2 fixes in the data
  exchange panel resolved by hand: pulls share the pinned import panel). Web types 1; web tests
  588 pass / 42 skip / 0 fail; DB suites each on a seeded scratch DB: import 595/0, jobs 597/0,
  send 595/0, pull 589/0, codes 596/0; phase-2.ts 11/11 twice, phase-1.ts 17/17.
- Marker branches for Kyle: `openemr-phase-1` (2ca41c2), `openemr-phase-2` (743229f).
- Running: P3-E (phase-3.ts locally and on the test install), P3-F (docs, privacy drafts).
- Phase 5 plan committed alone (26203c2; questions Q41–Q50). P5-0 on `openemr-p5-contract`:
  lead commit 2b77bd2 (clinical_lists bucket, phone schema table and mrn, migration 0057 tested
  against no publication / table list / FOR ALL TABLES). Worker finishing P5-0 (shared helpers,
  sync row helpers, local PowerSync stack scripts, simulator checks, bucket size).
- Next: P3-E/P3-F results → Phase 3 check and Q17; P5-0 result → merge → P5-A..D.

## 2026-12-13 · Phase 5 packages merged

- Merged P5-C (create-patient lists, drafts, CSV; phone CSV upload route fixed), P5-A (upload
  connector, uploadRoutes registry, F9 guard test), P5-B (phone chart lists, record number),
  P5-D (old fields out, dead screens deleted). Lead: draft columns for the three extra lists
  (6a313a1, Q53), six old columns off the phone's patients table and the deprecated type
  (0b82db6). Mobile types 0; mobile tests 337 pass / 4 old failures.
- Phase 3: P3-E (phase-3.ts 19/19 twice locally, once on the test install) and P3-F (docs,
  privacy drafts) merged; fix 4a0b4ad (sent records pulled back read "Sent from Firstline");
  test install redeployed at 4a0b4ad; Phase 3 browser pass running.
- Running: Phase 3 browser pass, P5-E (phase-5.ts, simulator, Pixel, old build), P5-F (docs).

## 2026-12-13 · Phase 3 done, Q17 pending

- Phase 3 check passed (testing.md → Phase 3 → Phase check). Browser pass fixes 6e9bfa1.
- Q17 is due: screenshots saved (see testing.md). Phase 3 is "done, Q17 pending"; nothing later
  depends on Q17.
- Marker branch `openemr-phase-3` (e31d9de). It also holds the merged Phase 5 packages 0, A–D
  (phone lists, not yet through the Phase 5 check), because the Phase 3 fixes came after them;
  merge it together with Phase 5, or merge `openemr-phase-2` first.
- Running: P5-E, P5-F. Next: Phase 5 check, then Phase 4.


## 2026-12-13 · Kyle's answers acted on

- Applied: privacy wording (0d3d8ab, English; template 2026-12b; 7 translations pending), Q40
  anonymous PDF trimmed (2f97115; browser check due at the next test-install pass).
- Branch off main for Kyle: `fix-web-image-and-logs` (web image includes proxy.ts; debug logging
  out of the patient routes; plain error on a failed create). Web tests 119/0.
- Running: P3-H (Q17 summary document, Q54 own-CA toggle, Q55 pull mission), Q51 fix on
  `fix-care-team-orders-sync` off main, P5-E, P5-F.
- Queued: Q22 merge `openemr-p5-android` once P5-E confirms the build; Q53 problems, surgeries
  and family history on the web create-patient form; Q23 PowerSync on the test install.
## 2026-12-13 · P5-F docs · worker
Did:        `clinicians/mobile-app.mdx`: lists on the phone, record number, adding patients
            (form, drafts, CSV rules), older app versions callout, offline tabs. One-line fixes in
            `clinicians/patient-chart.mdx` (From old record) and `leadership/offline.mdx`. Shots
            mobile-07..10 from the P5-B/P5-C simulator runs; mobile-11 (CSV preview) is a slot.
State:      branch openemr-p5-docs, pushed; nothing running.
Next:       lead: status row, meta.json/CLAUDE.md items in the report; capture mobile-11.
Watch out:  mobile-app.mdx is ~980 words of prose (target ~450; it was ~700 before): split it.
            The phone CSV parser splits the file on newlines before cells, so a quoted cell with a
            line break fails the row; only ";" separates items in practice.

## 2026-12-13 · Phase 5 checks in

- P5-E merged: phase-5.ts 16/16 six times in a row; phase-1 17/17, phase-2 11/11, phase-3 19/19
  after it; simulator (new build, iPhone SE, old build) and Pixel (new build from
  openemr-p5-android, old build) checks pass, screenshots in the P5-E report; Pixel left as found.
  P5-F docs merged. Q22: `openemr-p5-android` merged into openemr (5c06ade).
- Found: large text clips the phone chart header (fix running, openemr-p5-header-fix).
- Running: P3-H, Q51 (off main), Q53 web form, header fix. Then: t2 deploy and browser pass
  (web lists, create form, anonymous PDF, Phase 3 fixes), Phase 5 write-up. Q23 queued.

## 2026-12-13 · Kyle's third round

- P3-H merged (Q17 summary, Q54 own CA, Q55 pull mission). Q51 fix on its own branch off main;
  follow-up running there: approved accounts only for patients and orders (Q61), no order
  duplicate in the admin bucket.
- Queued (next free slots): a branch off main for older bugs (sign-in page in dark mode, phone
  number stored as JSON text by the phone, phone CSV countries, quoted CSV cells with line
  breaks); on openemr: chief complaint in the summary, send wording ("2 unchanged", header counts
  ready patients), names on a reopened send via a quiet lookup, the iPhone docs page split (Q59).
- After Kyle merges the Q51 fix into main: renumber openemr's migrations on top, rerun checks
  (Q60). After Phase 5's write-up: Phase 4, then 6 and 7.

## 2026-12-13 · Q35 trusted server certificate · worker openemr-q35-pin

Did:        "Trust this server's certificate" next to the own-CA switch: Check certificate (TLS
            handshake only, URL rules apply), confirm, fingerprint + expiry stored (migration
            0060, check constraint: never with ca_certificate). Every request opens its own TLS
            socket and hands it to the request only after an exact SHA-256 match, the host name
            and the dates pass; otherwise nothing is sent. Status warns 14 days before expiry.
Decisions:  host name still checked (subject CN only when the certificate has no DNS names);
            expired or not-yet-valid trusted certificates are refused; the local-test skip
            (insecureLocalTls) is ignored for a pinned connection; confirm re-fetches the
            certificate (409 if it changed since the check).
State:      branch openemr-q35-pin, pushed; nothing left running.
Watch out:  http.request({createConnection}) with agent undefined is what lets Node and Bun both
            wait for the check; with agent:false both ignore createConnection (checked).

## 2026-12-13 · P4-0 contract · worker openemr-p4-contract
Did:        tables patient_encounters, patient_observations, rx_order_items (server-only);
            notes/rx_orders.encounter_id; migration 0061 (items from every prescription line with
            rxLineId ids, one VR visit per call, transcripts linked, old visits rows copied, visits
            and covid_test dropped with the gate marker, two tables published); @firstline/shared/visits;
            lib/rx/items.ts, lib/visits/{legacy,types}.ts; backups; clinical_lists rules + phone
            schema; support.ts + fhir-mapping; mapper stubs + fixtures; README data model, D6/D15/O6.
Defaults:   Q70 new tables, Q71 items server-only, Q76 labs as a document, Q78 prescriptions import
            as medicines, Q83 calls not backed up, Q84 file_upload_urls not carried, Q87 drop visits
            after copying, Q88 clinical_lists bucket. All still open for Kyle.
Checked:    migration from openemr HEAD + seed + tricky rows: 344 fields, 0 mismatches; old visits
            rows found: 0 in the seed (3 made up in the test). Bucket (doctor): seed 32 visits/159
            vitals, 3 KB + 13 KB gzip; +1,000 patients × 2 visits × 5 vitals: 2,032 visits 177 KB
            and 10,159 observations 799 KB gzip (stream 14 MB raw).
State:      branch openemr-p4-contract, pushed; nothing left running.
Watch out:  the migration needs uuid-ossp (CREATE EXTENSION IF NOT EXISTS) for uuid v5 ids;
            PowerSync sends numeric value_num as text ("36.9").

## 2026-12-13 · P4-A visits service, routes, hooks · worker openemr-p4-visits
Did:        lib/visits/service.ts + rules.ts; encounter/observation routes; rx-order writes items in
            the same transaction (empty lines dropped, encounterId); notes keep encounterId,
            transcripts get their call's visit; video-call start/webhook make and move a VR visit;
            restore rebuilds rx items, clears links to missing calls/visits/users, ignores
            unknown tables (upload + restore routes); seed visits, vitals, labs, call, 3-drug rx.
Defaults:   Q72 (planned at start), Q73 (day's open visit, else new AMB in progress), Q83.
            Own: a removed visit can't be edited (409); a note naming an unknown visit is saved
            without a link; optional utcOffsetMinutes makes "the day" exact.
Checked:    web types 1 (old); web 684 pass / 0 fail; DB suites on fresh seeded DBs 0 fail
            (VISITS 16 new); route checks 89/89 twice; phase-1 19/19, phase-2 11/11; backup
            round trip (new and pre-Phase 4 shape) equal.
State:      branch openemr-p4-visits, pushed; scratch DB, bucket and dev server removed.
Watch out:  join/route.ts marks a pending call expired without touching its visit (lead file);
            seed-test-install.sh needs lib/visits, lib/rx, lib/fhir/{ids,systems,types}.ts.

## 2026-12-13 · P4-B export and import · worker openemr-p4-exchange
Did:        mappers encounter/observation (BP components, visit BMI files only, SpO2 + 2708-6),
            prescription rows (rxLineId ids, visit), note context.encounter; chart download and
            export-all; import of Encounter, vital/lab Observations, inline-text notes (Q79),
            own prescription lines matched not made medicines (Q78); undo for the new rows.
Defaults:   Q76 (labs exported as Observations; send is P4-C), Q78, Q79 as written.
Checked:    8.6.0 fixture → 2 visits, 10 vitals; export→import round trip on oe_p4b (ids stable,
            same server all matched) and into a second DB (new, re-import 0, undo clean);
            phase-1, phase-2 with the HL7 validator (0 errors); DB suites 0 fail.
State:      branch openemr-p4-exchange pushed; scratch DBs, bucket and dev server removed.
Watch out:  the demo seed writes rx_orders without rx_order_items: export reads the JSON lines
            for such orders until P4-A's seed calls writeRxItems.

## 2026-12-13 · Phase 5 done (waits for TestFlight)

- Phase check ticked with results (phase-5-phone-lists.md). Follow-ups merged since: Q53 web form,
  Q46 old builds and bridge, Q56, Q31, Q67, Q68, Q69 and polish (largest text, dark tabs), Q42
  offline ICD-10 codes on the phone (3,922 codes, 38 KB compressed).
- Waiting on Kyle: a TestFlight build from openemr; the docs status row stays "Being built" until
  he confirms it. Deploying the new sync rules makes every phone download everything once.
- Phase 4 under way: P4-0, A, B merged; C, D, F running; E (phone) starts now that this check is in.

## 2026-12-13 · P4-F LOINC and RxNorm code lists · worker openemr-p4-codes
Did:        `data/codes/loinc-2.83-subset.tsv.gz` (179 terms: 27 vitals, 152 labs incl. the pre-op
            set; 3.5 KB) and `rxnorm-prescribable-2026-12-07.tsv.gz` (21,628 RxCUIs: IN, PIN, MIN,
            SCD, GPCK; 253 KB), loaded add-only by `load-codes.ts --startup`; readers for
            Loinc.csv and RXNCONSO.RRF; `GET /api/codes/search?system=&q=` (ICD-10 ranking).
Licences:   LOINC 2.83 (https://loinc.org/license): free; section 10 lets portions ship in software
            with its notice, unchanged LOINC names, no third-party-copyright terms. Names came from
            tx.fhir.org `$lookup` (the table download needs a LOINC account). RxNorm Current
            Prescribable Content of 2026-12-07 (NLM download, no login): no licence, public domain;
            NLM asks for its statement and a "may not be current" note;
            SAB=RXNORM rows only. Details and notices in `apps/web/data/codes/README.md`.
Checked:    all 18 pre-op lab codes and every vital code ACTIVE in LOINC 2.83; 4548-4 is HbA1c;
            ESR display differs (4537-7). Start-up load on a fresh DB 1.6 s, second run adds 0 in
            0.4 s; code_concepts 28 → 35 MB; searches under 3 ms warm.
State:      branch openemr-p4-codes pushed; scratch DBs, dev server and raw downloads removed.
Watch out:  the LOINC notice must also be on the download page and in the terms (section 10).

## 2026-12-13 · P4-D web chart: visits, vitals, labs, PDF · worker openemr-p4-web
Did:        chart section "Visits, Vitals & Labs" (list, open a visit with vitals, labs, notes,
            prescriptions; add/edit/remove visits and readings with confirmation); vitals form
            (unit switch per field, BP as one reading, BMI worked out live, range warning only);
            labs form (pre-op set + other); latest-vitals card with typed and worked-out BMI;
            note visit picker (default the day's open visit) and visit tag; call history links
            to the call's visit; PDF part for Full and Anonymous (date only, no staff names).
Defaults:   Q73 (localDate + utcOffsetMinutes sent), Q74 (metric first, stored as entered),
            Q75 (typed field kept, worked-out value beside it on the card).
Checked:    web types 1 (old); web 725 / 0; shared 177 / 0; DB suites 0 fail; phase-1 19/19,
            phase-2 11/11; browser pass light, dark and both app/OS mixes, doctor, triage,
            non-member gate; Full/Anonymous captures; console errors 0.
State:      branch openemr-p4-web pushed; scratch DB, bucket, dev server and browser removed.
Watch out:  visits, vitals and labs are editable by any account that can open the chart (as the
            routes allow); the Anonymous PDF's older parts still print staff names and
            Telegram text.

## 2026-12-13 · Q74 units preference (web, server, shared, intake) · worker openemr-p4-units
Did:        per-user units (user_settings.unit_system, metric default; migration 0062) with a
            Metric / US switch on the profile page; shared helper visits/units.ts (exact factors,
            one-decimal display, ft+in, the toggles' converter, flip-back restores); vitals,
            latest-vitals card, PDF and Patient Info show the viewer's units (value as entered on
            hover/tap, beside it in the PDF); a unit toggle on every height/weight/temperature
            field; typed height and weight on the patient (new columns) on Patient Info and the
            intake form, which has one metric/US switch for the sheet (8 languages, unchecked).
Checked:    web types 1 (old); web 793 / 0; shared 213 / 0; DB suites 0 fail; gate applies 0062
            on an existing DB; phase-1 19/19, phase-2 11/11; browser light and dark.
State:      branch openemr-p4-units pushed; scratch DB, bucket, dev server and browser removed.
Watch out:  sync-rules lists user_settings columns by name: a new setting needs adding there.

## 2026-12-13 · P4-E phone visits and vitals · worker
Did:        Visits block (Info tab) and dashboard card from local SQLite; add vitals offline into the
            day's open visit or a new AMB visit (client uuid), edit, remove; labs read-only.
            visitUpload.ts: visit before vitals, 400/409 dropped, 401/404/5xx retried, a vital whose
            visit was refused is re-sent without encounterId (localDate + utcOffsetMinutes). Q71:
            rx_order_items synced read-only in `global` next to rx_orders (own commit).
State:      openemr-p4-phone pushed; local stack, sims and derived data removed; .app kept in
            ~/.hermes/cache/scratch/p4e/FajrEMR.app (JS bundle rebuilt after the Xcode build).
Next:       lead merges; migration line for rx_order_items in the publication (non-ALL setups).
Watch out:  value_num arrives on the stream as text ("5.4") and components as JSON text; the
            phone mappers accept both. The sheet's number pad has no Done key: tap a label.

### openemr-p4-phone2 (phone: Q74 units, Q93 larger code list, backup retry, Q95 undo)
Did:        Units setting on the phone (synced user_settings + PATCH), readings in the viewer's
            units with tap-to-see-as-entered, entry toggles, typed height/weight on Patient Info.
            Larger offline list (5,969 = 3,922 + 2,047; +20 KB gzipped) picked by
            organization_profile.phone_code_list (migration 0065, Organization Profile → Phones,
            sent in /api/org/profile). Backup leaves out refused tables and retries once. Remove
            visit + Undo (waits for upload, online, until restoreDeadline).
State:      pushed; mobile 454 pass / 4 old fails, types 0; web 822/0, types 1 old; shared 214/0.
Next:       simulator pass (skipped: disk under 8 GB); lead merges.
Watch out:  the undo state is in memory: an app restart inside the 20 minutes loses the button.

## 2026-12-14 · P4-H docs · worker openemr-p4-docs
Did:        what-moves, export, import, send (visits, vitals, labs document, prescription lines,
            notes in their visit, what OpenEMR drops, °F/lb/in, removed vitals, restored visits);
            patient-chart (Visits, Vitals & Labs, undo, latest vitals + BMI, units); new phone page
            visits-and-vitals; notes, video calls, backups, admin system/organization lines; Q85
            row applied (questions.md has before/after); Q97 notices in README + staff terms.
State:      branch openemr-p4-docs pushed; 9 new shots, 4 retaken; scratch stack removed.
Next:       lead: oemrsend-04-visit shot from the test OpenEMR; flip the status row.
Watch out:  disk fell under 8 GB during the docs build (stopped there); p4-files not merged, so
            PDFs/images from OpenEMR and calls in backups are not documented.

## 2026-12-14 · Phase 4 check · lead
Did:        merged openemr-p4-e2e (064f763) and openemr-p4-spo2 (4c5fda1); merge checks green;
            t2 deployed at 4c5fda1, `phase-4-test-install.sh` 22/22; browser pass on t2 for five
            roles, light and dark, send to the remote test OpenEMR with screenshots inside it.
State:      Phase 4 done except the phone pass of units, visit Undo and the larger code list (disk
            was under 15 GB, so no Xcode build; a JS-bundle swap of the earlier build is ready).
Next:       openemr-p4-followups-5; the phone pass; Phase 6 plan draft.
Watch out:  the sync rules changed in Phase 4: phones download `clinical_lists` again once.

## 2026-12-14 · Phase 6 plan draft · planning session
Did:        Recon of send, jobs, connection, write paths (63 calls in 30 files) and the
            notifications server; wrote `phases/phase-6-auto-send.md` (AF1–AF13, AD1–AD15,
            P6-0…P6-E). Q111–Q121 added with defaults. No code.
State:      branch openemr-p6-plan off origin/openemr fb302c4, docs only, pushed.
Next:       lead reads "Read first" (D17 and two outline lines change), then P6-0.
Watch out:  every send step refreshes the OpenEMR token (rotated each time): fix the
            cross-process refresh (AD5) before two senders can run at once.

## 2026-12-14 · Phase 4 follow-ups merged, Phase 6 plan drafted · lead
Did:        merged openemr-p4-followups-5 (visit picker on web prescriptions, send wording, PDF note
            visit and typed BMI, V28, edge-case audit), openemr-chart-access (patient routes apply
            the chart rule), openemr-p4-tabbar (phone sheets give the tab bar back correctly, undo
            bar 20 minutes), openemr-followups-6 (Q104 HEIC to JPEG, Q107 admin reminder) and
            openemr-p6-plan (Phase 6 plan draft, Q111–Q121). Simulator pass of the Phase 4 phone
            work finished. Merge checks green; the six DB suites pass.
State:      Phase 4 done; Phase 6 waits for Kyle's answers.
Watch out:  bun keeps mock.module for the whole run: a test that replaces "@/db" must keep its
            schema exports and hand back the real connection in afterAll, or the DB suites that run
            after it fail (fixed in the chart access route tests).

## 2026-12-14 · Phase 4 follow-ups 7 (Q108, Q109, Q124, Q125) · openemr-p4-followups-7
Did:        Q108 Undo for one removed vital or lab result (POST …/observations/{obsId}/restore);
            Q109 prescriptions through OpenEMR's POST /api/prescription (V29, scope
            user/prescription.crds); Q124 reminder dismissal per account (migration 0066);
            Q125 prescriptions in the visit line and the PDF.
State:      branch openemr-p4-followups-7, pushed; nothing running.
Next:       lead merges (renumber 0066 if openemr-p6-contract also adds one).
Watch out:  OpenEMR has no update route for prescriptions and FHIR never writes `dosage`: a changed
            dose is stop-and-recreate. An API-made row's FHIR lastUpdated moves on every read until
            written once. phase-3.ts resets the shared OpenEMR: export OPENEMR_RESET_LOG.

## 2026-12-14 · P6-0 plan update · contract session
Did:        applied Kyle's eighth-round answers (Q111–Q121) to `phases/phase-6-auto-send.md`:
            decisions table, 15 min quiet / 1 h cap (Q113), the Q112 prompt (AD16), settings in
            their own row `fhir_auto_send` (AD17), the change table per watched table, packages
            P6-0…P6-E with owners. README: D17, data model, Phase 6 edge cases, decisions,
            tracking. Q126–Q128 added with defaults.
State:      branch openemr-p6-contract off origin/openemr 0593a3a, docs commit, pushed.
Next:       P6-0 code (schema, migration, `lib/fhir/autosend/` contract, tests).
Watch out:  scan, not triggers: a trigger on `updated_at` would make imported rows read as
            "changed here" and restored rows lose their times.

## 2026-12-14 · P6-0 contract · contract session
Did:        schema + migration (`fhir_auto_send`, `fhir_outbox`, 5 `updated_at` indexes),
            baseline; `apps/web/lib/fhir/autosend/` types, api shapes, rules, tables, settings,
            tick stub, 44 tests; `SendJobOptions.selection` takes the Q112 run; backup comment.
Checked:    web types 1 error (the old one); web 1192 pass / 86 skip / 0 fail (baseline 1148);
            shared 214 pass; db:check, db:baseline:check; DB built by 0593a3a + seed, then this
            gate: 2 tables, 0 rows, 5 indexes; fresh baseline the same; disconnect cascades.
State:      branch openemr-p6-contract pushed. Nothing running.
Next:       lead merges; dispatch P6-A, P6-B, P6-C (phase file → Packages).
Watch out:  a fresh worktree needs `pnpm install --frozen-lockfile --force` for sharp, or 62 web
            tests fail on "Could not load the sharp module".

## 2026-12-14 · P6-A automatic sending, server side · worker session
Did:        `lib/fhir/autosend/` scan.ts (one grouped query per watched table, mergeChange,
            scope), drain.ts (oldest first, overwrite off, file rule, backoff / pause / row
            retry), store.ts (lease, patient lock, results, log rows, the link holder job),
            pauses.ts (sign-in, certificate, restore), tick.ts (replaces the stub; version and
            certificate pauses clear themselves; Q112 run stepped; Q118 notice), serviceKey.ts;
            route `POST /api/data-exchange/internal/auto-send/tick`. send/step.ts claims the
            patient's queue row and records manual outcomes there. Send token refresh runs under
            `SELECT … FOR UPDATE` on the connection row with the newest stored token; access
            tokens shared per process (remote/auth.ts, connection.ts, client.ts config field).
            Callback clears `sign_in`, certificate check clears `certificate`, restore pauses.
Audit (AF4): updates of watched tables without `updated_at`: `lib/rx-order-helpers.ts`
            `updateRxOrder` (no callers; fixed). Not sent columns, left as they are:
            `delete-mission` route (patients.mission_id), `lib/rx-access-gate.ts` (rx_orders
            patient-link open/lock counters). Every other update of the 8 tables sets it.
Checked:    web types 1 (old); web 1256 pass / 105 skip / 0 fail; shared 220; DB suites SEND,
            PULL, JOBS, AUTOSEND 0 fail; AUTOSEND suite 14 tests; live run on the local OpenEMR
            8.6.0 with only the tick route called every 15 s (quiet 20 s / cap 60 s on the
            settings row): change → sent after the quiet period; edited in OpenEMR then here →
            needs_attention, OpenEMR's edit kept; access token expired in OpenEMR → refreshed,
            stored token rotated, no pause; OpenEMR unreachable for this server only → backoff
            30/60/120 s, stuck_since moved back 24 h → one notice to both admins, back → drained,
            episode cleared; restore → paused `restore`, admin resume → sent. phase-4 24/0,
            phase-3 24/0.
State:      branch openemr-p6-server pushed. Nothing running.
Next:       lead merges with P6-B/P6-C; see the report's "Needs from lead".
Watch out:  links written by automatic sends carry the id of one `send` job per connection
            (options.automatic = true, done, no patients): link ownership and pull facts key on
            the job kind. It shows in Past runs until the list filters it.

## 2026-12-14 · P6-E docs · worker openemr-p6-docs
Did:        send.mdx "Automatic sending" (turn on, the question, 15 min / 1 h, Needs attention,
            pauses, 24 h notice, what it never does, the notifications server); status row Being
            built; index "Not a live sync"; Q120 applied on data-and-privacy (questions.md has
            before/after); admin data-exchange, services/telegram-bot (third job, health),
            backups (restore pauses), overview, running, security lines. 6 shots oemrsend-05…10.
            Plan bookkeeping: P6-A/B/C boxes, edge-case ticks, Q126–Q128 decision, tracking,
            testing.md Phase 6, P6-B's CLAUDE.md lines under Blocked edits.
State:      branch openemr-p6-docs pushed; scratch DB oe_p6e, bucket oe-p6e, dev server, browser gone.
Next:       lead merges; flip the status row to Available at the phase check.
Watch out:  a made-up connection row (encrypted made-up secrets, openemr.example.org) is enough
            for every card state; keep `ticker_seen_at` fresh and due times ahead, or the open
            page ticks and tries to send to the made-up server.


## 2026-12-14 · Phase 7 plan · planning session openemr-p7-plan
Did:        phases/phase-7-fhir-api.md: findings RF1–RF15, decisions RD1–RD17, data model, flows,
            admin panel, packages P7-0…P7-F, phase check, edge cases for the README, Q129–Q138.
            Checked against SMART App Launch 2.2.0 (Backend Services, asymmetric client auth,
            scopes, discovery) and Bulk Data 3.0.0 (S1–S8 in the file). README: F16 and D18
            reworded, data model rows, C4 flow, Tracking, Next task. Outline's Phase 7 → pointer.
State:      branch openemr-p7-plan (docs only) pushed; nothing running.
Next:       after the Phase 6 check: merge this branch, then P7-0 (lead).
Watch out:  /api/oidc/* is hand-written, not the library's handler. Derived ids (patient-row
            Conditions, social history, care team, BMI) can't be reversed: RD8's index is timed
            in P7-0. Bulk Data's current page needs `STU3/en/export.html` (the bare URL is JS).

## 2026-12-14 · P6-D end-to-end · worker session
Did:        `e2e/phase-6.ts` (real Go notifications server ticking the web app, local OpenEMR
            8.6.0; quiet 5 s / cap 20 s on the settings row, put back to 900 / 3600) and
            `phase-6-test-install.sh` (the install's own notifications server, remote OpenEMR).
            Follow-ups: the card shows "Waiting for OpenEMR for 2 h" (`stuckSince`); the
            notifications server stops gracefully on SIGTERM.
Checked:    phase-6 20/0 twice in a row locally (runs 7, 8; earlier versions 20/0 four times);
            t2 at 2825459: 18/0, 2 local-only steps skipped; phase-4 24/0, phase-3 24/0; web
            1307 pass / 0 fail, types 1 (old); go 35 tests (also Go 1.23); AUTOSEND, AUTOSEND_ADMIN,
            SEND suites 0 fail.
State:      branch openemr-p6-e2e pushed. Nothing running; t2 reseeded, sending off.
Watch out:  the cap counts from the last send's mark while the scan's 10-minute window still
            holds sent changes (rules.ts mergeChange), so with a 20 s test cap it can come
            early; phase-6.ts checks it against the row's `first_changed_at`.

## 2026-12-14 · Lead · Phase 6 check

- Merged P6-D (`openemr-p6-e2e`): phase-6.ts 20/20 twice in a row locally with the real notifications
  server, 18/18 on t2 against the test OpenEMR (2 local-only steps skipped). Stuck time on the card;
  the notifications server stops on SIGTERM.
- Merge checks on the result: web types 1 (old), web 1307/0, mobile types 0, jest 519 with the 4 old
  failing suites, DB suites IMPORT, JOBS, SEND, PULL, CODES, VISITS, AUTOSEND, AUTOSEND_ADMIN 0 fail;
  phase-4 24/24 twice, phase-1 20/20, phase-2 11/11, phase-3 24/24, phase-5 13/13.
- Automatic sending is marked Available on the OpenEMR overview. Open person checks stay in testing.md.

## 2026-12-14 · Phase 8 plan · planning session openemr-cli-plan
Did:        phases/phase-8-cli.md: a `firstline` command line (one JS file, served by each server
            and in the web image) over the data-exchange routes, keys paired from the web, 5-minute
            tokens; findings CF1–CF15, OpenEMR command-line facts OF1–OF14, decisions CD1–CD14,
            commands, exit codes, the OpenEMR recipe, packages P8-0…P8-G, Q142–Q150. README D21,
            data model rows, phase table, Tracking, Next task; docs-section row.
State:      branch openemr-cli-plan (docs only) pushed; nothing running.
Next:       after the Phase 7 check and the IT admin guide: merge this branch, then P8-0 (lead).
Watch out:  Q139–Q141 are taken on `openemr-p7-contract` (not merged here), so this plan starts at
            Q142. OpenEMR's `bin/console` refuses root: `docker exec -u apache`. Its `install`
            command (OF13) is in the 8.6.0 image but not in `bin/console list`.

## 2026-12-14 · Phase 7 · lead · Kyle's tenth round applied
Did:        Q129–Q133, Q135, Q137, Q138 confirmed. Q134 (yes): deletion records
            (`fhir_deleted_resources`, RD18), `deleted` files in `_since` exports (RD19, Bulk Data
            S9), 410 on read and nothing in search (RD20, S11), kept 365 days (RD22, Q139).
            Q136 (yes): a mission is a Group with read, search and `$export` (RD21, S10).
            RF16–RF18: every hard delete of API-served rows, the FK cascades, the diff helper.
            Packages: P7-0 owns deletion recording; P7-B Group read/search and 410; P7-C Group
            export and the `deleted` file. New questions Q139–Q141 with defaults.
State:      branch openemr-p7-contract (docs commit) pushed; P7-0 code next on the same branch.
Next:       P7-0 code.
Watch out:  FHIR search can't say "deleted" (only `_history` can); `$export` with `_since` is the
            way to follow deletions. Bulk Data's `deleted` text is the same in STU 2 and 3.

## 2026-12-14 · P7-0 contract · lead
Did:        migration for the FHIR API (clients, hashed tokens, used assertion ids, usage, deletion
            records, `api_export`, `api_client_id`); `lib/fhir/api/` types, route shapes, constants,
            errors, scopes, rules, router, capability, filter, guard, handler slots, test helpers;
            export sources take the filter (export-all byte-identical on the seed); deletion
            records on all RF16 paths; `/api/fhir/*` 404 until a client exists (route + proxy).
            Checklist: migration + baseline yes; backups no (said in `lib/backup/tables.ts`; the
            `api_client_id` columns stay out of the column maps); sync rules, phone, seed, PDF,
            mapper, `support.ts`: no; patient delete: records written first, no FK.
Checked:    web types 1 (old), web 1401 pass / 0 fail / 135 skip, shared 220/0; DB suites, each on
            its own fresh DB, 0 fail: FHIRAPI, DELETIONS, IMPORT, JOBS, SEND, PULL, CODES, VISITS,
            AUTOSEND, AUTOSEND_ADMIN; live `next dev`: 15 paths 404 without a client, 501/404/405
            with one, 404 after revoke. RD8 index: 54–60 ms for 10 000 patients + 20 000 visits.
            CapabilityStatement: HL7 validator 0 errors.
State:      branch openemr-p7-contract pushed; scratch DBs dropped; nothing running.
Next:       merge into `openemr`; dispatch P7-A to P7-D (new DB test groups: FHIRAPI, DELETIONS).
Watch out:  no 32+ character hex or base64 literals in tests (a secret scanner flags them);
            compute hashes at run time.


## 2026-12-14 · P7-A token route, key sets, discovery · auth
Did:        `lib/fhir/api/auth/`: key sets (`keys.ts`: pasted JWKS or one JWK, public members only,
            `kid`s, RSA 2048+ / EC P-384, key by `kid` + `kty`), key set URLs (`jwks.ts`: D12 rules
            via `createRemoteHttp`, 5 s, 64 KB, no redirects, Cache-Control cache up to 1 h, one
            refetch on an unknown `kid` at most every 10 s), assertion checks (`assertion.ts`, RD5),
            the token route (`token.ts`: `jti` rows, 30 tokens a minute per client with Retry-After,
            hashed 5-minute tokens, no refresh token, usage counts, pruning), SMART discovery
            (`discovery.ts`). Handlers exported from `auth/index.ts`; not wired (lead).
Checked:    web types 1 (old); web 1433 pass / 0 fail / 143 skip; FHIRAPI suites (guard, filter,
            token) on a fresh seeded DB 0 fail; live `next dev` with local-only wiring: 26/26 twice
            (token, guard, replay, expiry, RS256, aud, scope, key set URL, 429, revoke, log clean).
State:      branch openemr-p7-token pushed; scratch DBs, bucket and dev server cleaned up.
Next:       lead wires `token`/`discovery` into `API_HANDLERS`.
Watch out:  without P7-B's usage hook the token route counts usage itself (`auth/usage.ts`).

## 2026-12-14 · P7-B read, search, rate, usage · worker openemr-p7-read
Did:        `lib/fhir/api/` read.ts (by id, 404 out of scope, 410 for a recorded deletion in
            scope, Last-Modified), resolve.ts (row owners, then the derived-id index; the patient's
            resources built by the chart download's code), derivedIndex.ts (RD8; extended at most
            once a minute on a miss), search.ts + paging.ts (capability table params, _lastUpdated
            gt/ge/lt/le/eq by precision, keyset `_cursor` bound to client + query, lenient,
            `_id` up to 100), group.ts (missions as Groups: read, `_id`, `name`, `_lastUpdated`),
            metadata.ts, rate.ts (token bucket in one conditional UPDATE), usage.ts (hourly upsert,
            `sweepUsage`), readWiring.ts (`READ_API_HANDLERS`, `READ_GUARD_HOOKS` for the lead).
            Import undo now clears notes' and prescriptions' visit link itself and moves their
            updated_at (the database's SET NULL didn't).
Checked:    web types 1 (old); web 1427 pass / 0 fail; DB suites on fresh DBs 0 fail: FHIRAPI (18
            new), DELETIONS (2 new), IMPORT, AUTOSEND, AUTOSEND_ADMIN, SEND, JOBS, PULL, CODES,
            VISITS. Live `next dev` (handlers wired locally, not committed), seeded scratch DB,
            tokens from insertTestToken: 13/13 (read, Condition?patient=, 6 Observation pages,
            out of scope 404, deleted 410, Group read/search, 401, 400/lenient, 429 at request 62
            with Retry-After 1). HL7 validator on metadata, Patient, two searchsets, Group, Group
            search, the 410 OperationOutcome: 0 errors (warnings: narrative, offline UCUM/BCP-47).
            Dev log: no seed patient name.
State:      branch openemr-p7-read pushed; scratch DBs dropped; nothing running.
Next:       lead wires READ_API_HANDLERS and READ_GUARD_HOOKS; guard.db.test then expects
            metadata 200 instead of 501.
Watch out:  the IMPORT group's import.db.test ends the app's pool, so DB tests that use the app
            `db` after it must live in another group (the undo-visit test is in DELETIONS).


## 2026-12-14 · P7-C bulk export · worker
Did:        `lib/fhir/api/bulk/`: kick-off (system, Patient, Group), status polls that step the
            job, manifest with `deleted` for `_since`, files streamed with gzip to the starting
            client only, DELETE, limits (1 per client, 2 per server, 2 s polls), 24 h files,
            sweep (files, idle exports, revoked clients, deletion records, usage, leftover
            folders), restore hook in `restoreService.ts`; `getObjectStream` in storage-service.
Checked:    web types 1 (old); web 1415 pass / 0 fail (baseline 1401); FHIRAPI suite on a seeded
            scratch DB 117/0 (bulk.db 11/0); live `next dev` with the wiring applied locally:
            45/45 checks, HL7 validator 0 errors on 152 lines.
State:      branch openemr-p7-bulk pushed; scratch DBs, bucket and dev server removed.
Next:       lead wires `bulkHandlers` into API_HANDLERS and `apiExportStep` into stepModules;
            P7-D calls `cancelClientExports` on revoke.
Watch out:  transactionTime is kick-off minus 10 min: a live `_since` check of a deletion has to
            wait 10 minutes after the delete.

## 2026-12-14 · P7 integration and P7-E · worker openemr-p7-integrate
Did:        wired API_HANDLERS (token, discovery, metadata, read, search, export, status, cancel,
            file), the guard's rate and usage hooks (set in handlers.ts) and `apiExport` in
            stepModules. One key rule: the admin save uses `parseKeySet` and the key set fetcher of
            `auth/` (stricter rule kept: 10 keys, kid up to 200, private key named first, only
            checked members stored; fetched sets read as at token time). Revoke calls
            `cancelClientExports`. One usage counter (`usage.ts`; `auth/usage.ts` removed) and one
            usage sweep; a token also sets `last_used_at`. Organization in API exports without a
            profile row. P7-E: `scripts/fhir-api-client/` (client, CLI, README), `phase-7.ts`,
            `phase-7-test-install.sh` (not run).
Checked:    web types 1 (old); web 1541 pass / 0 fail (baseline 1535); shared 220/0; DB suites
            each on its own seeded DB, 0 fail: FHIRAPI, DELETIONS, API_ADMIN, IMPORT (S3), JOBS,
            SEND, PULL, CODES, VISITS, AUTOSEND, AUTOSEND_ADMIN. phase-7.ts 20/20 twice in a row
            (HL7 validator 0 errors on metadata, a search Bundle and every export file), once
            more with E2E_KEY_URL=0 (19/19); phase-4 24/24; phase-3 24/24.
State:      branch openemr-p7-integrate pushed; scratch DBs, bucket and dev server removed.
Next:       lead: merge checks with the API_ADMIN group; testing.md and README edge rows.
Watch out:  phase-7.ts moves its made-up records 15 minutes back by SQL instead of waiting out
            the 10-minute export overlap (E2E_WAIT_OVERLAP=1 waits instead).

## 2026-12-14 · P7-F docs · worker openemr-p7-docs
Did:        openemr/api.mdx (register, what the other system needs, token, read/search, bulk and
            mission export, `_since` and `deleted`, limits, revoke, never, errors table); IT admin
            guide "Letting another system read from Firstline"; admin/data-exchange API clients;
            backups, security checklist, how-it-works lines; status row Being built; Q138 row on
            data-and-privacy (before/after in questions.md, privacy sentence drafted only); Q151.
            Shots fhirapi-01…05 (annotated, light and dark) and dataex-02 from scratch stack p7f.
Checked:    every curl on the page against the scratch stack (token via the sample client,
            read, search, Group, 400/401/403, 202 kick-off, 429 second export and fast poll,
            manifest, file, DELETE); code-refs, shots, docs build, internal links in out/.
State:      branch openemr-p7-docs pushed; DB oe_p7f, bucket oe-p7f, dev server, browser removed.
Next:       lead merges; flip the status row to Available at the phase check; Kyle reviews Q138.
Watch out:  records name staff as text (author, recorder, prescriber) even with Staff unticked
            (Q151); the docs say so. API exports don't show under Past runs.

## 2026-12-14 · Lead · Phase 7 check

- Merged P7-A token, P7-B read/search, P7-C bulk, P7-D admin (through `openemr-p7-integrate`: wiring,
  one key rule, revoke cancels exports, one usage counter, Organization without a profile), P7-E sample
  client and phase-7.ts, and P7-F docs.
- Merge checks: web types 1 (old), web 0 fail, mobile 4 old failing suites, DB suites IMPORT, JOBS,
  SEND, PULL, CODES, VISITS, AUTOSEND, AUTOSEND_ADMIN, FHIRAPI, DELETIONS, API_ADMIN all 0 fail;
  phase-4 24/24 twice, phase-1 20/20, phase-2 11/11, phase-3 24/24, phase-5 13/13.
- phase-7.ts 19/19 twice on the lead server (after a restart: a dev server started before the merge
  kept an old storage object), 19/19 on t2 at 12d18f1 over HTTPS.
- t2 found that the test-install seed bundle lacked lib/fhir; it now carries all of lib (1c31ec5).
- The FHIR API is marked Available on the OpenEMR overview. Q138 privacy row applied, Kyle reviews after.

## 2026-12-15 · P7 follow-ups 8 · worker openemr-p7-followups-8
Did:        Kyle's eleventh-round survey items. P7-ETAG: `lib/fhir/api/version.ts`; every resource
            from read, search and bulk carries `meta.versionId` (lastUpdated ms in base 36; a
            content hash without one), reads send `ETag: W/"…"` and answer 304 to a matching
            `If-None-Match`; a visit's BMI takes the latest change of the visit and its height and
            weight (also in file exports); CapabilityStatement `versioned`, `conditionalRead
            not-match`, no vread. P7-RATE-ERR: token 429 `rate_limited`, data 429 `throttled`
            naming the limit. P7-USAGE-SWEEP: token route runs `maybeSweepUsage` (once a minute
            per process). P7-PAST-RUNS: API exports in Past runs (client, level, status, counts,
            start/finish; no report, download or step; admin step/cancel refuse them).
            P6P-PANEL: the send-existing run says "Sending in the background" with the card's
            numbers while the notifications server runs. ITG-SYNC-ACCOUNT: "service account".
Checked:    web types 1 (old); web 1554/0 fail, shared 220/0; DB groups FHIRAPI, DELETIONS,
            API_ADMIN, JOBS, AUTOSEND 0 fail; phase-7.ts 22/22 twice with the HL7 validator
            (0 errors, `versioned` accepted); browser pass of Past runs and the Send panel, light
            and dark; docs code-refs and build.
Next:       lead merges into `openemr`.
Watch out:  API exports now count toward Past runs' newest 20; a client exporting often pushes
            imports and sends down the list.

## 2026-12-15 · P8-A keys · worker openemr-p8-keys
Did:        Command-line keys. `lib/cli/keys/` (code, store, http): create with a one-time code
            (4 + 10 characters, hashed, 10 minutes, single use, 5 wrong secrets end it; failures
            counted in one `cli_pair_failed` log row per hour), pair (ES384 public key; the
            stored JWK's kid is the key id), 300 s `flc_` tokens from P7-A's assertion checks
            (jti table, 30 a minute per key in rate_tokens/rate_at, last used time, address and
            CLI version), revoke, keys/self. withAdmin's verifyCli and a flc_ branch in the
            connection guard; `lib/cli/routes.ts` gives every data-exchange route its CLI scope
            (or web only) and `routes.test.ts` fails on a route without a row; the proxy refuses
            a flc_ token outside data exchange and /api/cli. `lib/cli/notices.ts`: expiry
            notices (tick hook hourly, token requests, keys list) and the hand-over notice
            (dismissed for every admin on confirm or cancel). Panel "Command-line keys"; Past
            runs shows "from the command line (<key>)" and "Waiting for an admin".
Checked:    web types 1 (old); web 1635/0 fail, shared 231/0; DB groups CLI_KEYS (new, 20
            tests), JOBS, IMPORT (with S3), SEND, PULL, AUTOSEND, FHIRAPI, API_ADMIN all 0 fail;
            live script 19/19 (key made in the admin route, paired with node:crypto ES384,
            token, GET /jobs, revoke stops the next call); tick hook sends a due notice once;
            browser pass light and dark, non-admin 403; dev log has no flc_, key names or codes.
Next:       lead merges; P8-B reads `warning` and `key_expires_at` from the token answer.
Watch out:  The assertion header's kid must be the key id. /api/cli/info is still P8-E's stub.


## 2026-12-15 · P8-E packaging and A↔B integration · worker openemr-p8-packaging
Did:        Gaps between P8-A and P8-B: `GET /api/cli/info` answers `{ contract, commit }` (commit
            from SOURCE_COMMIT, else the image's build commit; no sign-in, no DB, a Date header);
            keys/self adds `readiness { objectStorage, connectionKey, autoSend }` (booleans,
            `lib/cli/readiness.ts`, no log row); `warning` is on the shared TokenResponse; pair,
            token, whoami and the panel's login line share `cliServerUrl()` (the configured
            address as a URL origin, never request headers), so the CLI's aud matches behind a
            proxy; the CLI sends `cli_version` and `User-Agent: firstline/<v>` (it sent
            `firstline-cli/<v>`, which the server didn't read); `GET /jobs?kind=` (400 for an
            unknown kind); GET /connection already had `openemr` (no change). doctor prints one
            plain line when FHIR_CONNECTION_KEY is missing (it doubled the route's sentence).
            Packaging: a `cli` Dockerfile stage bundles apps/cli; the runner serves it at
            `/cli/firstline.mjs` (exact public route in proxy.ts, `CLI_DOWNLOAD_PATH`) and puts
            `/usr/local/bin/firstline` (apps/cli/container/firstline) on PATH: it runs that file
            with bun against 127.0.0.1:$PORT and keeps keys in /var/lib/firstline-cli (700,
            nextjs), a named volume `firstline-cli` in docker-compose.web.yml and the starter
            docker-compose.yaml.
Checked:    web types 1 (old); web 1655/217 skip/0 fail, shared 231/0, cli 123/0; CLI_KEYS DB
            group 21/0 (lib/cli 94/0 with it); proxy tests 23/0; commitlint. Live, scratch stack
            on :3483: the file downloaded from /cli/firstline.mjs without a cookie (same bytes),
            key made through the admin route, `firstline login` from stdin, doctor all green
            (exit 0), red with exit 6 and the right line without FHIR_CONNECTION_KEY and without
            object storage (dev server restarted each time), whoami, jobs (--kind filters),
            logout then whoami exit 3; token and keys/self with X-Forwarded-Host/Proto give 200
            and the same server. `node firstline.mjs --version` and `--help` on node:20-alpine,
            node:22-alpine and Node 26; node:18-alpine stops with "needs Node 20" (exit 2).
            Image (docker build, runner target): 709 MB before (2ea8613e) and after; the three
            new layers are 86 kB (the file), 20.5 kB (wrapper), 16.4 kB (keys folder). In the
            built image: `firstline --version`, `--help`, and a container on the scratch DB:
            `docker exec -i <web> firstline login` (code on stdin), doctor all green through
            127.0.0.1:3000 with aud the public address, key kept after recreating the container
            on the same volume, logout. No `flc_`, code or key name in the dev or container logs.
Next:       lead merges; P8-F's test-install run checks `docker exec <web> firstline doctor` on t2.
Watch out:  A key paired inside the container names NEXTAUTH_URL's origin; if that address
            changes, pair again (as on a laptop). Coolify may not pass SOURCE_COMMIT as a build
            arg; the container's runtime SOURCE_COMMIT covers /api/cli/info then.

## 2026-12-15 · P8-C export and import · worker openemr-p8-exchange
Did:        `firstline export patient`, `export all` (--mission, --types; zip, folder or stdout),
            `jobs download`, `import` (preview, duplicates through the core's step loop, hand-over,
            --dry-run, --duplicates new) and `import undo`. `apps/cli/src/zip.ts`: zip writer on
            node:zlib (streamed raw deflate, data descriptors, own CRC table; zlib.crc32 needs
            Node 20.15), checked with unzip -t and Python on Node 20.0.0 and 26. `files.ts`: 0600
            files through a temporary name, no overwrite without --force, no patient data on a
            terminal without --force. `lookup.ts` (missions) and `running.ts` (same-kind job,
            exit 5 or --wait) are shared helpers P8-D can reuse. Files route: `?stream=1` streams
            the object through the app (`lib/fhir/jobs/exportFile.ts`); the web keeps its 302.
Checked:    cli 179/0 and types; web types 1 (old); web 1639/0 fail; DB groups JOBS and IMPORT
            (with S3) 0 fail. Live, real CLI on two seeded scratch stacks: round trip twice (export
            all from A, import into B: preview per type plus notTaken = the export's 118 lines;
            unattended run exits 10 with one admin notice, dismissed after `jobs watch
            --duplicates new`; undo leaves 80 tables identical, only exchange bookkeeping changed);
            interactive duplicates through a pty; re-import shows matched; validator 0 errors on
            272 files (zip, folder with --mission/--types, one Bundle); dev logs and CLI output
            have no flc_ and no patient names.
Next:       lead merges; P8-D can use `lookup.ts` and `running.ts`.
Watch out:  The live run needed P8-E's /api/cli/info (copied in locally, not committed). One live
            download got a 200 with an empty body for a file with lines (not reproduced in 40
            tries); the CLI now asks again up to three times and checks every file's lines.


## 2026-12-15 · P8-D OpenEMR commands · worker openemr-p8-openemr
Did:        `firstline openemr status|connect|test|sign-in|pull|readiness|send|recipe`
            (`apps/cli/src/commands/openemr.ts`, `openemr/support.ts`): one connection route each;
            OpenEMR refusals that need a person (sign in again, certificate, client disabled) exit 9;
            no connection exits 6; sign-in prints the Firstline link and polls 10 minutes (5 s, then
            15 s after 2 minutes); readiness and send show record numbers, never names; `--wait` on
            pull and send. Recipe and setup script (`apps/cli/src/recipe/`): Docker lines or SQL plus
            the screen steps; `--script` writes a POSIX sh script (dry run, `--apply` after a
            confirm, only the four `globals` rows, login read on the host, MYSQL_PWD only).
            `recipe --address` added for before connecting. http.ts no longer retries the app's own
            JSON 502 (OpenEMR's refusals came back after 2 minutes as exit 8).
Checked:    cli 198/0, types clean; shellcheck, sh, dash and BusyBox sh on the script. Live, from the
            built CLI on a scratch stack against the local test OpenEMR, twice (pinned certificate,
            then --ca-file): connect, test pull 9 → enable clients → 0, test send 9 → sign-in → 0,
            pull, readiness 7, send 7 and 0; an unattended pull with a possible duplicate exited 10
            with one notice, dismissed for both admins after `jobs watch --duplicates new`. Script
            on throwaway 8.6.0 and 7.0.0 containers: dry run changes nothing, n at the confirm exits
            3, y sets the four rows (read back), rerun says nothing to change; 8.6.0's Docker lines
            set them on a recreate; plain-install path in Alpine. web types 1 (old), web 1635/0,
            shared 231/0, DB groups PULL and SEND 0 fail.
Next:       lead merges after P8-C (one-line conflict in main.ts HANDLERS).
Watch out:  /api/cli/info is still a 501 stub, so no CLI command runs against a real server until
            P8-E; the live run used a local stand-in route, not committed. The 7.0.0 image reads
            OPENEMR_SETTING_* at its first install only (OF8 corrected).

## 2026-12-15 · Phase 8 follow-ups 1 (Kyle's answers) · worker openemr-p8-followups-1
Did:        Key expiry after ticks once a day (CD15). FHIR API exports left Past runs and
            `GET /jobs` (unless `?kind=api_export`) for "Exports by these systems" in the API
            clients panel (`GET /api-clients/exports?limit=`, 20 then Show more, max 200). Web
            admins hand a waiting import or pull over ("Leave for another admin"; same route and
            `admin_notice_at` claim; `sendToAdmins` takes `excludeUserIds`). Opened to keys:
            automatic sending status/settings/start and connection PATCH/DELETE (`openemr`),
            API clients (new scope `api-clients`, migration 0070 for the CHECK, never ticked by
            default, caution in the panel), patient-names and practitioners (any). CLI:
            `openemr auto-send status|on|missions <m>...|off`, `openemr disconnect`,
            `openemr document-category [<name>]`, `api-clients list|add|edit|revoke`; `openemr
            status` shows automatic sending; the parser takes a last variadic argument.
Checked:    web types 1 (old); cli 290/0, shared 231/0; DB groups CLI_KEYS, API_ADMIN, AUTOSEND,
            AUTOSEND_ADMIN, JOBS, FHIRAPI 0 fail; built CLI live on a scratch stack against the
            local test OpenEMR (every new command, confirms, exit codes, log rows carry the key);
            a real FHIR API export shows in the new list, not in Past runs; browser light and
            dark (exports list, key scope caution, Leave for another admin: notice to the other
            admin only, dismissed on cancel); docs code-refs and build.
Next:       lead merges; questions.md Q147 still reads "web only" (the lead moves answers).
Watch out:  No CLI command uses the patient-names or practitioners lookups yet; they are only
            opened. Pausing, resuming, retrying and the queue lists stay web only.

## 2026-12-15 · P8-F end to end · worker openemr-p8-e2e
Did:        `scripts/openemr-test/e2e/phase-8.ts` (30 steps): the built CLI run as a cron job would
            (stdin not a terminal, clean env, own config folder) on two scratch stacks and the
            local test OpenEMR, every command with --json (one object, cli.exitCode = exit code).
            Pairing through the admin route (code on stdin; a used code exit 3), whoami, doctor;
            export all from A (zip lines = job counts), export patient; import into B: dry run,
            hand-over (exit 10, one notice, twice handed over still one), `jobs watch
            --duplicates new` (notice dismissed for both admins), undo (B's tables as before);
            Past runs and log rows carry the key on both servers; exit 5 and 130 on an export
            another caller holds (job left as it was), then finished by `jobs watch`; OpenEMR
            connect (fingerprint), test 9 → clients enabled → 0, sign-in (harness browser step),
            recipe, a pull with a made-up duplicate (exit 10, decided in the web, notice cleared),
            readiness, send and a second send (unchanged); a key in its last week warns (also
            with --quiet) and one admin notice goes out; expired, revoked and lost-admin keys exit
            3 with their sentence; logout. Logs and CLI output: no names, no `flc_`.
            `phase-8-test-install.sh` (+ `phase-8-keys.ts`): docker exec login, doctor and an
            export to the host; laptop download (same bytes as the image's copy), login, whoami,
            doctor and export over HTTPS; keys revoked; no `flc_` in the web log.
            CLI fixes found by the run: `jobs cancel` had no handler; refused keys printed the
            bare `invalid_client` instead of the token route's sentence.
Checked:    phase-8 30/30 twice in a row; t2 at b948ec2 (deploy, reseed) phase-8-test-install 11/11,
            reseeded, no open session; phases 1 20/20, 2 11/11, 3 24/24, 4 24/24, 5 13/13, 6 20/20
            on one fresh stack, 7 21/21 on a fresh DB (18/21 right after phase-6 on the same DB);
            cli 267/0 and types; commitlint.
Next:       lead merges; P8-F boxes and testing.md lines from the report.
Watch out:  Next 16 runs one dev server per apps/web: stack B needs a second checkout. phase-8.ts
            disconnects A's earlier OpenEMR connection (web route) and connects again each run.

## 2026-12-15 · P8-G docs · worker openemr-p8-docs
Did:        openemr/command-line.mdx (getting it, keys and pairing, commands, --json and exit
            codes with a Source link to exitCodes.ts, automation examples, recipe and setup
            script, what it doesn't do, expiry notices, troubleshooting); shots fhircli-01…05;
            status row Being built; IT admin guide "From the command line"; links from export,
            connect, send, api; admin/data-exchange panel row, section and shot dataex-03;
            security checklist "Command-line keys"; backups (not in backups; a destructive
            restore with users removes keys).
Checked:    every CLI line and message on the page run against a scratch stack (login from
            stdin, whoami, doctor, export all, --json, exit 2/3/4/8/10, expiry warning, revoked
            key, chmod refusal, recipe and --script); every command and flag on the changed pages
            against --help; code-refs, shots, docs build, internal links in out/, commitlint.
Next:       lead merges; flip the status row to Available at the phase check.
Watch out:  The compose docs don't list volumes, so the firstline-cli volume is named on the
            command-line page only. "1 possible duplicate need an admin's decision" (CLI grammar).


## 2026-12-15 · Phase 8 check support · worker openemr-p8-check
Did:        phase-8.ts covers the follow-up commands (auto-send status/on/missions/off, document
            category, disconnect then connect and sign in again, api-clients with and without the
            scope, the web's Leave for another admin through the hand-over route). CLI fix: a 429
            (or a proxy's 502/503) from the token route was retried with the same signed assertion,
            which the server had already recorded: exit 3 "already used"; each attempt signs anew.
            phase-7.ts after phase-6.ts on one database: phase-6 restores a backup, and a `_since`
            before the last restore makes a full export (RD10); the run now moves that restore row
            back with its records (test state, not a product bug).
Checked:    phase-8 38/38 twice in a row; phase-6 20/20 then phase-7 18/21 before the change and
            21/21 after on one fresh DB (again 21/21 without a recent restore); cli 296/0 and types;
            t2 at 108de53b: laptop CLI exports across two redeploys, every zip equal to its job's
            counts (one started while t2 was down, one cut during its download), reseeded, key
            revoked, no open session; commitlint.
State:      branch openemr-p8-check pushed; scratch DBs, buckets, dev servers and keys removed.
Watch out:  a t2 redeploy stops the whole old stack before it starts the new one (about 20 s down;
            the web container takes its full 30 s stop timeout); no two web containers at once.

## 2026-12-15 · Lead · Phase 8 check

- Merged P8-0, P8-A keys, P8-B CLI core, P8-C export/import, P8-D OpenEMR commands and setup script,
  P8-E packaging, P8-F end to end, P8-G docs, follow-ups (auto-send, disconnect, document category,
  api-clients scope and commands, API exports' own list, Leave for another admin, daily expiry check)
  and the check package (assertion per token attempt; phase-7 after phase-6 on one database).
- Merge checks green: web types 1 (old), web 0 fail, apps/cli 0 fail, mobile 4 old failing suites,
  DB suites IMPORT, JOBS, SEND, PULL, CODES, VISITS, AUTOSEND, AUTOSEND_ADMIN, FHIRAPI, DELETIONS,
  API_ADMIN, CLI_KEYS all 0 fail; phases 1-5 and 7 pass (a phase-3 23/24 was an overlap on the shared
  test OpenEMR; rerun 24/24).
- phase-8.ts 38/38 twice; phase-8-test-install.sh 11/11 on t2 at b948ec24; at 108de53b a CLI export
  across two redeploys finished 11 of 11 with complete zips. Two web containers never overlap on
  Coolify (the old stack stops first), so that check ran as "export across a redeploy".
- The command-line status row is Available on the OpenEMR overview.


## 2026-12-15 · main into openemr (demo mode) · worker openemr-main-sync
Did:        Merged main (demo mode, open-routes fixes). Migrations: main's 0053/0054 kept; ours
            are 0062-0079 (0055-0061 left for the fix branches), generated again on top of 0054;
            SQL byte for byte as before, snapshots = old + demo_state. Demo seed moved to
            lib/demo/seed.ts with fixed ids (same rows as the old seed). Proxy: cherry-picked
            fix-proxy-static-files' public files, upload gate and drain; its matcher plus our
            admin/data-exchange/jobs, which now calls demoBlockForUpload. Demo rules for every
            data-exchange, CLI and FHIR API route; reset lists; db/journal.test.ts.
Checked:    types 1 old; web, shared, cli, 12 DB groups 0 fail; mobile 4 old suites; upgrade
            from main's 0054 + seed; phases 1-8 pass; demo smoke on a production build 37/37.
State:      branch openemr-main-sync pushed; scratch stacks, DBs and buckets removed.
Next:       lead merges into openemr; t2 needs a fresh install (old 0053-0070 ledger).
Watch out:  journal `when` is a watermark: fix branches renumbered after today get later
            `when`s than 0062-0079; journal.test.ts fails until ours are given later ones.

## 2026-12-19 · main (all fix branches, streaming restore) into openemr · worker openemr-main-sync-2
Did:        Merged origin/main fbf12f8a (40 conflicts). Migrations: main's 0055-0061 kept as they
            are; ours stay 0062-0079 (later `when`s); 0062-0079 snapshots carry main's five schema
            changes and 0062 points at main's 0061. Restore: openemr's steps on the streaming
            restore (ids for the after-steps noted while records stream; patients without a record
            number written without one, then numbered in the database in creation order;
            companion list rows from the table's record count); frozen reference = openemr's
            in-memory restore. Sync rules: rx_order_items moved next to rx_orders in
            medication_orders; clinical_lists only for approved accounts, like reference_data.
            Patient gender PATCH accepts the four patient_gender values; web CSV reads RFC 4180.
Checked:    types 1 old; web 2320, shared 283, cli 296 pass; 14 DB groups 0 fail; backup tests
            with RESTORE_TEST 76 (+2 new equivalence cases); mobile 4 old suites; migrations fresh
            and from main + seed + made-up rows; phases 1-8 pass (phase-5 with own PowerSync);
            demo live check. t2: main installed and seeded, then this branch over it: 0062-0079
            applied on the data, phase-7 21/21 and phase-8 11/11 on t2, sync stream as expected.
State:      branch openemr-main-sync-2 pushed; t2 on it, reseeded; scratch stacks removed.
Next:       lead merges into openemr, then openemr into main with Kyle; redeploy the sync service.
Watch out:  phase-3 needs a reset shared OpenEMR (logged in openemr-reset.log); phase-5's stream
            check counted visits as list rows (fixed).

