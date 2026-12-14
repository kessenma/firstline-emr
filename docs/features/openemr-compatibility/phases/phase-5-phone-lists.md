# Phase 5: lists on the phone

The phone app reads and writes the five lists (problems, surgeries, family history, allergies,
medicines) as rows, offline first, like the web chart. The record number shows in the chart
header. The six old text fields leave the phone. Old phone builds keep working through the
Phase 1 bridge (D5) until Phase 5b, which waits for Kyle.

- Depends on: Phase 1 merged. Not on Phases 2 or 3 (the phase-2 and phase-3 e2e scripts are
  rerun only as a regression check).
- Read: README → F1, F8, F9, F11, D2, D5, D13, Data model, Edge cases (Phone app and lifecycle);
  `phase-1-clinical-lists.md` → route contract and P1-F; `testing.md` → Phase 1 (how P1-F ran);
  `questions.md` → Q22, Q23, Q25, Q26; `apps/mobile/src/services/powersync/CLAUDE.md`;
  `apps/mobile/src/components/patient-chart/CLAUDE.md` (BottomSheet rules, "never declare `id`",
  "a column is only on-device if it is in both files"); skill `firstline-mobile-verify`.
- Not in this phase: dropping any server column or the bridge (Phase 5b); ICD-10 or any code
  search on the phone (Q42); a minimum-version gate (Q45); the server's
  `patient_drafts` table and web drafts; vitals, visits, prescriptions as rows (Phase 4);
  limiting which patients a phone holds; TestFlight and store releases (Kyle).

What the code looks like today (recon, December 2026):

- Sync: `patient_list_items` was in no bucket (P5-0 adds `clinical_lists`). `patients` syncs
  with `SELECT *` in `reference_data` and `global`, so `mrn` already reaches phones. The
  `powersync_views.*` queries in `user_data` sync nothing: views write nothing to the WAL, so
  PowerSync never replicates them (seen on the simulator in P5-0; Q51).
- Upload: `PowerSyncService.processChange` handles `notes`, `patient_care_team`,
  `telegram_link_codes` specially, skips `care_team_conflicts` and
  `user_profile_update_requests` as server-written, and maps only `patients` and `users`
  through `tableToEndpoint`. The other 22 synced tables are skipped with a console warning.
- Chart: `PatientInfoView.tsx` edits the six fields as text and saves them with a direct online
  `PATCH /api/patient/{id}` (not through PowerSync). The header shows `ID: <uuid>`.
- Create: the single-patient form saves drafts to the phone's local-only `patient_drafts` table
  and publishes by inserting into local `patients` (uploaded as `POST /api/patient`, where the
  bridge turns the text into `legacy_app` rows). CSV upload posts each row online to
  `POST /api/patient` with `currentMeds` and `allergies` text.
- The phone has no translation system: every string is English in the code. Nothing to
  translate in this phase.

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P5-0 | Contract: sync bucket, phone schema, shared helpers, local sync stack | lead | first | `sync-rules.yaml`, `powerSyncSchema.ts`, migration, `packages/shared/src/clinical/chart.ts`, `clinical/sync.ts`, `apps/web/components/patient-chart/clinical-lists/clinicalListsHelpers.ts` (becomes a re-export), `apps/mobile/src/types/patient.ts` (mrn only), `apps/mobile/src/hooks/usePatients.ts` (mrn only), `scripts/openemr-test/powersync/**` |
| P5-A | Upload connector and the synced-table guard test | phone sync | after 0 | `apps/mobile/src/services/powersync/PowerSyncService.ts`, `services/powersync/uploadRoutes.ts`, `services/powersync/listItemUpload.ts`, `services/powersync/__tests__/**` |
| P5-B | Phone chart: five lists and the record number | phone UI | after 0 | `apps/mobile/src/components/patient-chart/clinical-lists/**` (new), `components/patient-chart/patient-info/PatientInfoView.tsx`, `PatientChartContext.tsx`, `PatientChartView.tsx`, `PatientChartDashboardView.tsx`, `hooks/useSectionSummaries.ts`, `apps/mobile/src/hooks/usePatientListItems.ts` (new) |
| P5-C | Create-patient form, drafts, CSV upload | phone UI | after 0 | `apps/mobile/src/components/create-patient/**`, `hooks/usePatientDraftViewModel.ts`, `utils/csvParser.ts`, `utils/patientFormListItems.ts` (new), `utils/__tests__/csvParser.test.ts`, `utils/__tests__/patientFormListItems.test.ts` |
| P5-D | The old fields out of the rest of the phone | phone | after 0 | `apps/mobile/src/types/patient.ts`, `viewModels/PatientInfoViewModel.ts`, `hooks/usePatients.ts`, `components/messages/PatientDetailBottomSheet.tsx`, `screens/patient-detail/**`, `screens/PatientDetailScreen.tsx` |
| P5-E | End-to-end and phone checks | test infra | after A–D | `scripts/openemr-test/e2e/phase-5.ts`; reports for `testing.md` |
| P5-F | Docs | docs | after B, C | pages named in `docs-section.md` → Phase 5 |

A, B, C and D run in parallel (four workers). B and C write rows locally and don't need A to
build; their simulator checks of the round trip wait until A merges. D and P5-0 both touch
`types/patient.ts` and `usePatients.ts`: P5-0 only adds `mrn`, D removes the six fields after
P5-0 has merged.

### P5-0 · Contract (lead)

Done 2026-12-13 (2b77bd2, fdad021, 388c86e; merged 20f3833). On the simulator a doctor account
had all 29 seeded list rows locally and a record number on every patient; a removed row left the
phone within 2 s. `clinical_lists` size: about 3.0 KB per patient on the phone (487 B per row),
4.9 MB sent for 1,016 patients (0.58 MB gzipped).

- [ ] `sync-rules.yaml`: a new `clinical_lists` bucket (D13), same audience as `reference_data`
  (`SELECT 'lists' AS list_id FROM users WHERE id = request.user_id()`), default priority.
  One data query on `patient_list_items` with every column listed by name (no `SELECT *`), and
  `status != 'entered_in_error'` if Q43 stays at its default (**verify** that PowerSync
  accepts `!=` in a data query and removes a row from devices when it stops matching). Don't
  touch `reference_data`, `global` or `user_data` (F8).
- [ ] `powerSyncSchema.ts`: table `patient_list_items` with the columns above as `column.text`
  (dates and timestamps as text), **no `id` column** (chart `CLAUDE.md`); indexes
  `patient_idx: ['patient_id']`, `patient_kind_idx: ['patient_id', 'kind']`;
  `TABLES.PATIENT_LIST_ITEMS`. On `patients`, add `mrn: column.integer`. Leave the six old
  columns in place until P5-D merges, then remove them here (P5-D lists it under "Needs from
  lead"). Leave the local-only `patient_drafts` as it is (Q44).
- [ ] One migration. A guarded `ALTER PUBLICATION powersync_publication ADD TABLE
  patient_list_items`, written like the block in `0020_add_patient_care_team.sql` (no-op when
  the publication is `FOR ALL TABLES` or missing). Phase 1's migration (`0054`) didn't add it.
  Regenerate the baseline and check the journal.
- [ ] Check the record number on care-team patients (**verify**): `user_accessible_patients`,
  `powersync_views.patients` and `powersync_views.care_team_patients` are built with `p.*` in
  `apps/powersync-server/custom-functions/user-functions.sql`, so on a database where that file
  ran before `0054` they have no `mrn`. If a care-team patient shows no record number on the
  simulator, recreate those views in the same migration (drop and create; `CREATE OR REPLACE`
  can't insert a column before `care_team_user_id`) and change `user-functions.sql` in the same
  commit (the file's own warning about drift).
- [ ] `packages/shared/src/clinical/chart.ts`: move the pure helpers out of
  `apps/web/components/patient-chart/clinical-lists/clinicalListsHelpers.ts` (kind order and
  copy, `allergyState`, `noKnownAllergiesInput`, `buildCreateInput`, `buildUpdate`,
  `statusChange`, `detailLine`, `displayCode`, `isFromOldRecord`, `sortByCreated`, `todayISO`)
  with their tests. The web file re-exports them, so its 10 importers don't change. Add it to
  `clinical/index.ts`.
- [ ] `packages/shared/src/clinical/sync.ts`, pure and tested: `listItemFromSyncRow(row)`
  (snake_case SQLite row → `ListItemRow`) and `syncRowFromInput(input, patientId, nowIso)`
  (`ListItemInput` → the row the phone inserts: client-made uuid, `source = clinician`,
  `status` default `active`, timestamps).
- [ ] `apps/mobile/src/types/patient.ts` and `hooks/usePatients.ts`: add `mrn` (number or null)
  and its mapping. Nothing else in those files.
- [ ] `scripts/openemr-test/powersync/` (`up.sh`, `down.sh`, `config.yaml.tmpl`, `README.md`):
  the local stack P1-F built by hand, made repeatable: scratch Postgres with `wal_level=logical`,
  `user-functions.sql`, the publication, a LOGIN REPLICATION role with a throwaway password, a
  storage database, the `journeyapps/powersync-service` container started with
  `--entrypoint node … start -r unified`, this branch's `sync-rules.yaml`, and
  `PUBLIC_POWERSYNC_URL` for the dev server (skill `firstline-mobile-verify` → "Old app against
  a local stack"). `down.sh` prints the `docker rm` it can't run unattended.
- [ ] Measure: on the seeded scratch DB and on 1,000 made-up patients
  (`scripts/openemr-test/size/gen-patients.ts`), the size of the `clinical_lists` bucket as the
  phone receives it (rows and bytes). Write both numbers in `log.md`.
- **Done when:** merged to `openemr`; on the local stack the simulator (current phone code plus
  the schema change) has the seeded list rows in its local `patient_list_items` table and a
  record number on a patient; mobile types 0 errors; shared tests pass; web tests and types at
  baseline.

Contract the workers build against:

| Phone action | Local write | Upload (P5-A) |
|---|---|---|
| Add an item | `INSERT` into `patient_list_items` with `syncRowFromInput` | `POST /api/patient/{patient_id}/list-items` `{ items: [ { id, kind, text, … } ] }`; an id already there returns the row (retry-safe) |
| Edit fields, mark inactive / active | `UPDATE` changed columns and `updated_at` | `PATCH /api/patient/{patient_id}/list-items/{id}` with the changed fields only |
| Remove | `UPDATE … SET status = 'entered_in_error'` (never `DELETE`) | `PATCH … {status: "entered_in_error"}` |

The phone never writes `source`, `recorded_by_*`, `mrn` or the six old columns. Every write is
checked first with `validateCreateListItems` / `validateUpdateListItem` and the "no known
allergies" rule from `allergyState`, so the server has no reason to refuse it.

### P5-A · Upload connector and the synced-table guard test

- [ ] `uploadRoutes.ts`: one registry of how each synced table uploads: `route` (patients,
  users), `special` (notes, patient_care_team, telegram_link_codes, patient_list_items) or
  `serverWrittenOnly` with a one-line reason (care_team_conflicts,
  user_profile_update_requests, and every table the phone never writes: today 22, e.g. rx_orders,
  med_orders, patient_media, internal_messages, missions). `processChange` reads it instead of
  the inline `if` chain and `tableToEndpoint`. Behaviour for existing tables doesn't change.
- [ ] `listItemUpload.ts` (pure, tested): `(op, opData, localRow) → { method, path, body }` per
  the contract table. `patient_id` comes from `opData` on `PUT` and from the local row on
  `PATCH` (`opData` holds only changed columns, as for notes). Send only fields the route
  accepts (camelCase), never `patientId`, `source`, timestamps or `recordedBy*`. A `DELETE` op
  logs and skips (the phone never deletes rows; rows leave through the sync rule).
- [ ] Errors: 401, 404 (the patient may still be uploading), 5xx and network errors throw so
  PowerSync retries; 400 and 409 are logged without item text and dropped, like other tables
  (Q49). Ordering: a patient created offline uploads before its items because
  `groupChangesByTable` keeps first-seen order; add a test for that order.
- [ ] Guard test (F9): every table in `powerSyncSchema` that isn't `localOnly` has a registry
  entry, and every registry entry is a schema table. Second assertion: every client table named
  by `sync-rules.yaml` (alias or unqualified name) is declared in the schema (read the YAML as
  text). It should report today's gap the other way round, schema tables with no sync rule
  (`notifications`, `notification_recipients`), as a known list, not a failure. If jest can't
  import `@powersync/react-native`, map it to `@powersync/common` in the test or parse the
  schema file; say which.
- [ ] Tests: create twice with the same id, edit after create in one batch, stale offline edit
  after a web edit (only changed fields go), remove, an item for a patient created in the same
  batch.
- **Done when:** the guard test fails when a table is added to the schema without a registry
  entry (show it once, then revert); the simulator on the local stack uploads an item added
  offline and the web chart shows it; mobile types 0; mobile jest at baseline plus the new tests.

### P5-B · Phone chart: five lists and the record number

- [ ] `clinical-lists/` (View + ViewModel, the chart's pattern): one "History, Allergies &
  Medicines" block with five sections in the web's order (Q41), on the Info tab where the
  "Past History" and "Prescription History" cards are now. Occupation, alcohol, smoking and drug
  use stay as a small "Social history" card with today's edit flow.
- [ ] Rows read from local SQLite through `usePatientListItems(patientId)`
  (`usePowerSyncQuery` on `patient_list_items`, ordered by `created_at`, mapped with
  `listItemFromSyncRow`). Four states: loading, error, empty, rows. Each row: text, detail line,
  code shown read-only when present, "from old record" for `legacy_text` and `legacy_app`.
- [ ] Add and edit in a bottom sheet (read the BottomSheet rules first): text plus the kind's
  fields (start and end date, relation, reaction and severity, dose). Mark inactive / make
  active (resolved problem, stopped medicine with end date today). Remove asks for confirmation
  and sets `entered_in_error`. "No known allergies" is one tap; "Add allergy" is disabled while
  it is active (web rule, Q24). All writes are local PowerSync writes, so they work offline.
- [ ] Codes: a code set on web is shown and kept when the item is edited on the phone (the
  update only sends changed fields). No code picker (Q42).
- [ ] `PatientInfoView.tsx`: the six fields leave the edit form, the read view and the `PATCH`
  body. `PatientChartContext.tsx`: drop `allergies` from `PatientInfo`.
- [ ] Header (`PatientChartView.tsx`): record number with `formatMrn` instead of `ID: <uuid>`.
  A patient created offline has no number until the server assigns it: show nothing then.
- [ ] Dashboard mode: a summary card for the block (counts per kind, active allergies first)
  in `PatientChartDashboardView.tsx` and `useSectionSummaries.ts`; it opens the same view.
- [ ] List content gets `paddingBottom` of at least 160 (the collapsed Data Preferences sheet
  and tab bar cover the bottom).
- [ ] Simulator pass in light and dark themes on the local stack: add, edit, stop a medicine,
  remove, no known allergies, airplane mode on and off.
- **Done when:** a clinician does all of the above on the simulator with the network off, and
  after reconnecting the web chart shows the same rows; the header shows `000123`-style numbers.

### P5-C · Create-patient form, drafts, CSV upload

- [ ] `patientFormListItems.ts` (pure, tested): the form's medicines and allergies → `ListItemInput[]`
  through `splitLegacyText` / `legacyTextToItems` from `@firstline/shared/clinical`. "No
  allergies" becomes the "no known allergies" row; an empty answer makes no row.
- [ ] `SinglePatientForm.tsx`: medicines and allergies become "add another" lists (like the
  web intake form), with "No allergies" kept as an answer. English only.
- [ ] `usePatientDraftViewModel.ts`: drafts stay in the local-only `patient_drafts` table, with
  the list joined by newlines in the existing `current_meds` / `allergies` columns (Q44).
  Publish inserts the patient without the old fields and its list rows in one local
  transaction, so it works offline and uploads patient first, then items.
- [ ] CSV (`csvParser.ts`, `BulkPatientUpload.tsx`, `BulkPatientCard.tsx`): the sheet's columns
  stay text. Upload sends `listItems` (which `POST /api/patient` already accepts) built from
  each cell, and no `currentMeds` / `allergies`. Stop turning an empty allergies cell into
  "Unknown" (today `row.allergies || 'Unknown'`, which becomes an allergy row called
  "Unknown"), and don't turn "None" in medicines into a medicine (Q46). Keep the template
  readable; update its example row if needed.
  Kyle (Q46, fourth round): old builds and the server bridge follow the same rule. One shared
  helper serves both CSV uploads and the bridge (openemr-followups-3, a80a961).
- [ ] Tests for the parser (a cell with two medicines split on `;`, an empty cell, "None",
  "No allergies") and for the form mapping.
- **Done when:** a patient created on the simulator offline, with two medicines and one
  allergy, shows three rows on web after reconnect; a draft saved, reopened and published keeps
  its lists; a CSV row with two medicines in one cell gives two rows and an empty allergies
  cell gives none.

### P5-D · The old fields out of the rest of the phone

- [ ] `types/patient.ts`, `viewModels/PatientInfoViewModel.ts` (`getExpandedDetails`),
  `hooks/usePatients.ts` (row mapping): remove `pmhx`, `pshx`, `famhx`, `allergies`,
  `currentMeds`, `prevMeds`.
- [ ] `components/messages/PatientDetailBottomSheet.tsx` (the patient card in staff chat): show
  active allergies from the rows, not `row.allergies`.
- [ ] Delete the unused old patient screen: `screens/PatientDetailScreen.tsx` and
  `screens/patient-detail/**` (`PatientDetailScreenView.tsx`, `usePatientDetailViewModel.ts`,
  `PatientChartScreenView.tsx`, `index.ts`). Nothing imports them (grep again first; Q48).
- [ ] Needs from lead: remove the six columns from `patients` in `powerSyncSchema.ts`.
- [ ] Finish with a grep: no `pmhx|pshx|famhx|current_meds|prev_meds|currentMeds|prevMeds` and
  no patient `allergies` field left under `apps/mobile/src` outside the local draft code.
- **Done when:** the grep is clean; mobile types 0; jest at baseline.

### P5-E · End-to-end and phone checks

- [ ] `scripts/openemr-test/e2e/phase-5.ts` against a scratch stack: replays the phone's
  upload requests built by `listItemUpload.ts` (create, create again with the same id, edit,
  stale offline edit after a web edit, remove, an item for a patient created in the same run)
  and checks rows and summaries; an old-app `PATCH` with text still adds a `legacy_app` row.
  With `POWERSYNC_URL` set, it also reads the sync stream with a minted token and checks that
  `clinical_lists` carries a new row and drops a removed one (**verify** the stream endpoint).
- [ ] Simulator (new build, local stack with PowerSync, `sim-pick`): every "Done when" of B and
  C, plus: an item added offline appears on web after reconnect; an item added and one removed
  on web appear and disappear on the phone; the same item edited on web and offline on the
  phone ends with the later edit per field.
- [ ] Pixel: the same list, with an APK built from `openemr-android-build` rebased onto this
  phase (Q22), the cleartext copy for `http://localhost` (`scripts/cleartext_apk.py`). Kyle's
  phone rules: install only if `pm list packages | grep -i -E 'firstline|fajremr'` is empty;
  record the sorted package list and `screen_off_timeout` first; `hermes-android unlock`, never
  type or print the PIN; Back on Google's save-password prompt; uninstall after, diff the
  package list, timeout back to 30000, `hermes-android done`; read logcat with `-d`/`-T`, never
  `logcat -c`; his study data untouched.
- [ ] Old build against this server (compat): the app from `main`, simulator and Pixel, on the
  local stack: history shows as summary text; a line added becomes a row on web and on the new
  build; a patient created there gets rows; the app runs normally although `clinical_lists`
  rows reach it with no local table.
- [ ] Rerun `phase-1.ts`, `phase-2.ts` and `phase-3.ts` (if merged by then).
- **Done when:** `phase-5.ts` passes twice in a row; each phone item above is pass or fail with
  a screenshot path; nothing is left installed on the Pixel.

### P5-F · Docs

- [ ] `clinicians/mobile-app/lists-and-adding-patients.mdx`: the lists on the phone (add, edit, stop, remove, no known
  allergies, works offline), the record number. Replace the Phase 1 stopgap line with one line
  for older app versions ("if history shows as text, update the app"); 5b removes it.
- [ ] Screenshots from the simulator with demo data; update the shot list.
- [ ] Proposed edits for the two mobile `CLAUDE.md` files (single-writer, may need Kyle): the
  new synced table and bucket in the PowerSync guide (and its stale "27 synced tables"), the
  upload registry and guard test, the lists in the chart guide's section table, and that list
  writes are local PowerSync writes (the guide says chart writes go through the API).
- **Done when:** docs build, code-refs and shots pass; the `CLAUDE.md` proposals are with the
  lead.

## Q42 follow-up: ICD-10 codes on the phone

Kyle (Q42, 2026-12-13): "A small offline code list on the phone". Branch `openemr-q42-codes`.

Sizes measured on the server's FY2027 file (`apps/web/data/codes/icd10cm-2027.tsv.gz`):

| Candidate | Codes | Text | Gzipped |
|---|---|---|---|
| Full list | 74,879 | 6.2 MB (6.7 MB as JSON) | 540 KB |
| Prefixes seen at least once in the surveys below | 16,258 | 1.1 MB | 135 KB |
| … at least 10 times | 5,228 | 351 KB | 47 KB |
| … at least 20 times | 3,096 | 204 KB | 29 KB |
| Humanitarian categories only | 955 | 48 KB | 9 KB |
| **Chosen:** 20+ mentions, humanitarian categories, demo codes | **3,922** | **268 KB** | **38 KB** |

- "Common" comes from data, not memory: diagnosis prefixes recorded at least 20 times in CDC/NCHS
  public-use surveys NAMCS 2019 (office doctors) and NHAMCS 2022 (emergency departments),
  plus a by-hand list of categories common in humanitarian settings (cholera, malaria, measles,
  malnutrition, scabies, tetanus, burns by extent …) and the demo data's codes. Every valid code
  under a picked prefix goes in; injury codes only for the initial encounter (7th character A).
- Every code and title comes from the server's own file; a jest test checks them against it.
  Generator and inputs: `scripts/phone-codes/` (README there). Output:
  `apps/mobile/src/data/icd10cmCommon.ts`.
- Search: `searchCodeIndex` (`packages/shared/src/clinical/codeSearch.ts`) ranks like the server
  (code prefix with or without the dot first, then words in any order, shortest titles first,
  Q30). The scratch-database code test compares both on the full list for 25 queries.
- Problem form (`clinical-lists/CodePickerField.tsx`, `useProblemCodeSearch.ts`): the phone's
  results show at once; after a 350 ms pause the server's `GET /api/icd10/search` is asked and
  its answer replaces them for the same query. Any failure keeps the phone's results silently.
  Picked codes are stored like web picks (`code_system`, `code`, `code_display`), so sync,
  export and send don't change. Imported (non-ICD) codes stay read-only.
- Not done: no in-app attribution line for the code list (the web has none either); no Pixel run.

## Phase check (lead)

- [x] Mobile types: 0 errors (baseline 0 on `openemr` bdb7326). Mobile jest: 207 pass / 4 fail
  at baseline (App, adminApi, AdminContext, SharedComponents: old mocks); after the phase the
  same 4 fail and passes go up by the new tests. Result (openemr 919e2be, 2026-12-13): types 0; jest 358 pass / 4 fail (the same 4).
- [x] Web types at baseline (1 old error); web tests and shared tests pass; migration checks
  (`db:check`, `db:baseline:check`). Result: web types 1 (old error); web 708 / 0; shared 190 / 0; `db:baseline:check` current.
- [x] `phase-1.ts`, `phase-2.ts`, `phase-3.ts` (if merged) and `phase-5.ts` pass. Result: phase-5.ts 16/16 six runs in a row (P5-E); after later merges phase-1 19/19, phase-2 11/11, phase-3 24/24 twice (Q35).
- [x] Local stack with PowerSync: a list item added offline on the simulator appears on web
  after reconnect, and one added on web appears on the simulator. The same on the Pixel with
  the Android build branch and Kyle's phone rules. Result: P5-E simulator and Pixel (openemr-p5-android build, Kyle's phone rules, Pixel left as found); the follow-ups were simulator-checked again (Q53, Q68, Q42).
- [x] Old phone build against this server (P5-E compat list) passes on the simulator and Pixel. Result: P5-E, simulator and Pixel, pass; Q46 bridge rules tested with the old builds' exact payloads.
- [x] Browser pass on the web chart's lists in both themes (the helpers moved to shared), and
  the Info tab and dashboard on the phone in both themes. Result: t2 pass 2026-12-13 (A–F, light and dark); phone Info tab and dashboard in both themes (P5-E, p5-polish, iPhone SE at the largest text size).
- [x] The test install: deploy the branch; the web chart is unchanged and the phone signs in
  there (no sync service there, Q23, so no list check). Result: t2 runs openemr with a sync service since Q23; lists sync both ways there (16 patients, 29 items; phone add → web, web remove → phone).
- [x] Bucket size measured and written in the log; the README edge cases for Phase 5 each have
  a test or a `testing.md` line. Result: about 3 KB per patient (1,016 patients = 4.9 MB, 0.58 MB compressed), in log.md; edge cases have tests or testing.md lines.
- [ ] Docs: status row "The same lists on the iPhone app" flipped only after Kyle confirms the
  TestFlight build; until then it stays "Being built".
- [ ] Tell Kyle: a TestFlight build from this branch is ready to make; deploying the new sync
  rules makes every phone download everything again (see Recon notes).

## Done when

- On the phone a clinician sees, adds, edits, stops and removes list items, offline, and the
  web chart agrees after sync, both ways.
- The phone creates patients (form, draft, CSV) with list rows and never sends the old fields.
- The record number shows in the phone chart header.
- Old phone builds still read history and add to it.
- A synced table without an upload entry fails a test.

---

## Phase 5b: drop the old columns

**Waits for Kyle: only after the new build is the only one in use.** Not built now. There is
no minimum-version mechanism (Recon notes), so Kyle decides when. Evidence to show him first:
no `patient_list_items` rows with `source = legacy_app` created in the last 30 days, and the
`push_devices.app_version` values seen recently (iOS only; Android reports "1.0" for every
build).

What it removes, in one migration and one short package:

- Columns: `patients.pmhx`, `pshx`, `famhx`, `allergies`, `current_meds`, `prev_meds`
  (`apps/web/db/schema/patients.ts`, baseline). The views built with `p.*` in
  `user-functions.sql` (`user_accessible_patients`, `powersync_views.patients`,
  `powersync_views.care_team_patients`) depend on every column, so the migration drops and
  recreates them (and `user-functions.sql` changes in the same commit). Test the migration on a
  database where `user-functions.sql` ran; the baseline alone doesn't have the views.
- Bridge code: `apps/web/lib/clinical/bridge.ts` and `bridge.test.ts`; `applyLegacyText`,
  `computeSummaries`, `refreshSummaries` and the summary write in `lib/clinical/listItems.ts`;
  the bridge calls in `app/api/patient/route.ts` (POST, PATCH), `app/api/patient/[id]/route.ts`
  (PATCH) and `app/api/patient/[id]/telegram-intake/route.ts`; the old fields in the GET
  answers of `patient/route.ts`, `[id]/route.ts`, `archived/route.ts`,
  `unassigned-specialty/route.ts`. Requests that still carry the six fields (a queued upload
  from an old build) are ignored, never refused.
- Web readers of the summaries: `components/messages/PatientDetailSheet.tsx`,
  `notifications/UnassignedSpecialtyPatientModal.tsx`, `patient-chart/PatientViewModel.tsx`,
  `summaryOneLine` in the chart helpers: read rows.
- Shared: `summarize`, `newLinesIn`, `newItemsFromLegacyText`, `LEGACY_COLUMN_CAMEL`. Keep
  `splitLegacyText`, `legacyTextToItems` and the column-to-kind map: restore and CSV use them.
- Drafts: `drafts/publish/route.ts` keeps converting draft text, through `legacyTextToItems` and
  `createListItems` instead of `applyLegacyText`. The server's `patient_drafts.allergies` and
  `current_meds` stay (web only; Q44). The phone's local draft columns stay (local only).
- Backup: the six entries under `patients` in `apps/web/lib/backup/columnMaps.ts`. Restore keeps
  converting text to rows when a backup has the six columns and no list rows (backups from
  before Phase 1, and phone backups from old builds), and ignores the columns when rows are
  present.
- Seed, docs: `seed-demo.ts` comments; the "older app versions" line in `mobile-app.mdx`.
- Checks: web and mobile types, all tests, every e2e script, `db:check`, baseline, a restore of
  a pre-Phase 1 backup and of a Phase 5 backup.
- **Done when:** the six columns are gone, all checks pass, and the restore of an old backup
  still gives list rows.
