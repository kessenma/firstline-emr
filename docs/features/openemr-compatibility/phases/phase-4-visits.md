# Phase 4: visits, vitals, labs and prescriptions as rows

> Planned 2026-12-13 from a read of `openemr` at 1fca998. Questions Q70–Q88 carry defaults;
> Kyle answers them on the survey page. Packages start after P4-0.

**Read first: no D-number is wrong, but three need a line changed before work starts**:

- **D15 / Data model** list `rx_order_items` as a synced table. The phone writes prescriptions
  online through the same route as the web (`POST /api/patient/{id}/medications/rx-order`) and
  reads the `prescriptions` JSON, so the rows can stay server-only. This plan proposes that
  (Q71); if Kyle wants them on phones, P4-E grows.
- **D6** says "once visits exist the document is tied to its visit". Only notes uploaded after
  Phase 4 can be: OpenEMR can't update or move a document (O11), so notes sent in Phase 3 stay
  untied. Reword D6 to "notes sent from Phase 4 on".
- **O6** is right but incomplete: OpenEMR also refuses BMI (derived from height and weight) and
  a second POST of the same vital at the same time (read from source, verify on 8.6.0). Vitals
  are sent without BMI, and changes go as updates.

---

Visits become rows. Each visit (`patient_encounters`) holds its vitals and lab results
(`patient_observations`), and notes and prescriptions can point at it. Every video call makes a
virtual visit. Each prescribed drug becomes a row (`rx_order_items`) while the patient link and
pharmacy flow keep reading the prescription as before. Export, import, pull and send learn
Encounter, vitals and lab Observations, and prescription MedicationRequests; notes sent to
OpenEMR are tied to their visit.

- Depends on: Phase 1 (web, server), Phase 3 (send, pull), Phase 5 check passed (phone part,
  P4-E only). The Q51 sync fix (`fix-care-team-orders-sync`, off `main`) if Kyle has merged it:
  rebase first and take the migration number after it (Q60).
- Read: README → F3, F4, F5, F8, F9, F12, F18, O1, O6, O7, O11, D6, D10, D11, D13, D14, D15, D16,
  D20, Data model, Edge cases (Data fidelity, Connection and delivery); all of
  `fhir-mapping.md`; `phase-3-connect-pull-send.md` (send order, P3-G notes); `testing.md` →
  Phase 3 (how the round trip ran) and Phase 5 (phone runs); `questions.md` → Q17, Q19, Q38,
  Q42, Q43, Q47, Q50, Q60, Q61; `apps/web/components/patient-chart/CLAUDE.md`;
  `apps/mobile/src/services/powersync/CLAUDE.md`; skills `firstline-web-verify`,
  `firstline-mobile-verify`.
- Not in this phase: automatic sending and outbox rows for the new types (Phase 6); reading them
  over Firstline's own FHIR API (Phase 7); appointments and scheduling (`patients.scheduled_vid_chat`
  and `surgery_date` stay on the patient row: scheduling is a non-goal); moving smoking,
  drinking, diagnosis or the typed `patients.bmi` off the patient row (D3); OpenEMR SOAP forms
  (Q77); a code picker on the phone (Q42 is Phase 5 follow-up work); immunizations; lab
  orders; billing codes on visits; photos or the old `visits.file_upload_urls` (Q84).

What the code looks like today (recon, December 2026):

- `visits` (`apps/web/db/schema/visits.ts`): visit date, `temp`, `blood_pressure` (text), 15 lab
  columns (`hba1c` … `urinalysis`, `type_and_screen`, `covid_test` enum), `file_upload_urls`.
  Imported only by `db/schema/index.ts` (relation) and `db/testSetup.ts` (unused import). No
  route, screen, sync rule, backup entry or seed writes it.
- Notes (`db/schema/notes.ts`): types `procedure`, `subjective` (SOAP), `blank`, `triage`,
  `patient_call` (machine transcript, `content.videoCallSessionId`); `draft` default true;
  `email` required; no visit link. Synced with `SELECT *` (`reference_data`, `global`); the phone
  writes them through the special `notes` upload handler.
- Video calls (`db/schema/videoCallSessions.ts`): one row per call, created only by
  `app/api/video-call/start/route.ts`; status `pending → active → completed | missed | expired`
  written by `app/api/video-call/webhook/route.ts`. Synced to phones without `invite_token`. Not
  in backups.
- Prescriptions (`rx_orders` in `db/schema/patients.ts`): `prescriptions` JSON array
  (`diagnosis`, `medication`, `dosage`, `frequency`), no line ids. Web and phone both create them
  online through `app/api/patient/[id]/medications/rx-order/route.ts`; the phone marks
  `rx_orders` read-only in `uploadRoutes.ts`. Read by 29 files (web chart, patient link
  `components/rxQrCode/PatientRxView.tsx`, pharmacy `PharmacyView.tsx`, shared
  `medications/*`, 6 phone files, export, send, backup). `shared-types.contract.ts` pins the
  row shape. Synced through `powersync_views.care_team_rx_orders` (the Q51 fix moves it to a
  table query in a `medication_orders` bucket).
- `med_orders.medications` JSON lines have `_id`; they are sent as MedicationRequest orders since
  Phase 3.
- `patients.bmi` is typed text, editable in web and phone Patient Info; the chart PDF shows it as
  "BMI (typed)" beside the worked-out one; the FHIR export leaves it out.
- Exchange gaps marked Phase 4 in code: `lib/fhir/support.ts` rows `note` (import),
  `prescription` (import, send), `visit`, `vitals`, `labs`; `lib/fhir/mappers/prescription.ts`
  (derived line ids, files only); `lib/fhir/import/mapResource.ts` (Encounter, Observation,
  DocumentReference → "not taken"); `lib/fhir/import/mappers/condition.ts` (encounter-diagnosis
  kept as problems) and `medicationRequest.ts` (orders become medicines);
  `lib/fhir/send/plan.ts` (`prescriptionIds` reported "not sent").
- Already in place for sending: the send sign-in asks for `user/Encounter.cud`,
  `user/Observation.cud`, `user/encounter.crus`, `user/vital.crus` (`lib/fhir/remote/types.ts`
  → `SEND_SCOPES_V2`), so existing connections need no new sign-in unless SOAP forms are added.
  Pull asks for `system/Encounter.rs`, `Observation.rs`, `DocumentReference.rs`, `Binary.read`.
- The 8.6.0 fixture (`lib/fhir/__fixtures__/openemr-8.6.0/`) has 2 Encounters (class AMB, reason
  text, no participant), 32 vitals Observations (2 readings × 15 codes, most with
  `dataAbsentReason`; values in `[lb_av]`, `[in_i]`, `[degF]`; BP 85354-9 with components; 2
  average-BP rows without an encounter), and 2 DocumentReferences, both Firstline-sent notes. No
  lab results, no OpenEMR clinical notes.

OpenEMR facts this phase relies on (read from source at `~/ws/openemr` e2066ce, 8.7.0-dev;
**verify on 8.6.0** in P4-C unless a V-row says otherwise):

| # | Fact | Source |
|---|---|---|
| E1 | Encounter create needs `class.code` from list `_ActEncounterCode` (`AMB`, `VR` virtual, `HH`, `FLD`, …) and a full `period.start`; category defaults to office visit. `reasonCode[0].text` → reason. A participant without `individual.reference` is skipped; one with a reference must be an existing Practitioner. With no participant the provider is the signed-in OpenEMR user. Reads always answer `status: finished`. V1 proved create/update on 8.6.0 | `src/Services/FHIR/FhirEncounterService.php`, `src/Validators/EncounterValidator.php`, `sql/database.sql` (`_ActEncounterCode`) |
| E2 | Vitals: one Observation per vital, LOINC only, category `vital-signs`, `encounter` and full `effectiveDateTime` required. Writable: 8867-4, 9279-1, 8310-5, 8302-2, 9843-4, 29463-7, 85354-9 (components 8480-6, 8462-4), 59408-5 / 2708-6, three pediatric percentiles. Refused: 85353-1 panel, 39156-5 BMI, 96607-7 average BP, 8327-9. Units converted (kg→lb, cm→in; °C **verify**); zero or negative refused. Vitals with the same encounter and time share one OpenEMR vitals form; a second POST of a code already stored there is refused (update with PUT). V1 proved a heart-rate create/update and the 400 without an encounter | `src/Services/FHIR/Observation/FhirObservationVitalsService.php` (`VITALS_WRITE_COLUMNS`, `VITALS_UNWRITABLE_CODES`, `insertOpenEMRRecord`), `src/Services/VitalsStorageUnits.php` |
| E3 | MedicationRequest accepts an optional `encounter`; an encounter it names must exist. Category community is the default | `src/Services/FHIR/FhirMedicationRequestService.php` |
| E4 | Document upload takes an optional numeric `eid` (the Encounter create answers `eid`, V1); the document then reads back over FHIR with `context.encounter` | `apis/routes/_rest_routes_standard.inc.php`, `src/Services/DocumentService.php`, `src/Services/FHIR/DocumentReference/FhirPatientDocumentReferenceService.php` |
| E5 | OpenEMR clinical notes come out as DocumentReference category `clinical-note` with the text inline (`attachment.data`); uploaded documents come out with a `url` to `Binary` only | `src/Services/FHIR/DocumentReference/FhirClinicalNotesService.php`, V16 |
| E6 | SOAP notes inside a visit: `POST /api/patient/:pid/encounter/:eid/soap_note`, scope `soap_note` (not in today's send sign-in) | `apis/routes/_rest_routes_standard.inc.php`, `src/Common/Auth/OpenIDConnect/Entities/ServerScopeListEntity.php` |

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P4-0 | Contract: tables, migration, shared types, mapper and service signatures | lead | first | schema, migration, baseline, `columnMaps.ts`, `sync-rules.yaml`, `powerSyncSchema.ts`, `support.ts`, `packages/shared/src/visits/**`, `apps/web/lib/visits/types.ts`, stubs named below |
| P4-A | Visits service, routes, video-call and prescription hooks, backup, seed | server | after 0 | `apps/web/lib/visits/**` (not `types.ts`), `apps/web/lib/rx/items.ts`, `app/api/patient/[id]/encounters/**`, `app/api/patient/[id]/observations/**`, `app/api/patient/[id]/medications/rx-order/route.ts`, `app/api/patient/[id]/notes/**`, `app/api/video-call/start/route.ts`, `app/api/video-call/webhook/route.ts`, `lib/server/videoCall.ts`, `lib/backup/restoreService.ts`, `lib/backup/backupGenerator.ts`, `scripts/seed-demo.ts` |
| P4-B | Export and import: Encounter, Observation, prescription rows, notes | exchange | after 0 | `apps/web/lib/fhir/mappers/**`, `lib/fhir/export/**`, `lib/fhir/import/**`, `lib/fhir/notes/**`, `lib/fhir/__fixtures__/firstline/**` |
| P4-C | Send and pull; new V-checks on the test OpenEMR | exchange | after 0 | `apps/web/lib/fhir/send/**`, `lib/fhir/pull/**`, `lib/fhir/remote/**`, `scripts/openemr-test/verify.ts`, `seed.ts`, `lib.ts`, `lib/fhir/__fixtures__/openemr-8.6.0/**` |
| P4-D | Web chart: Visits, Vitals, Labs; notes and calls point at visits; PDF | web UI | after 0 | `apps/web/components/patient-chart/visits/**` (new), `PatientViewModel.tsx`, `PatientViewModelContext.tsx`, `PatientNotes/**`, `videocall/CallHistoryList.tsx`, `export/**` |
| P4-E | Phone: visits and vitals | phone | after A, and after the Phase 5 check | `apps/mobile/src/components/patient-chart/visits/**` (new), `hooks/usePatientEncounters.ts`, `hooks/usePatientObservations.ts` (new), `services/powersync/uploadRoutes.ts`, `services/powersync/visitUpload.ts` (new), `services/powersync/__tests__/**`, `PatientChartDashboardView.tsx`, `hooks/useSectionSummaries.ts` |
| P4-F | LOINC and RxNorm code lists | server | after 0 | `apps/web/lib/codes/**`, `apps/web/scripts/load-codes.ts`, `apps/web/data/codes/**`, `app/api/codes/**` (new) |
| P4-G | End-to-end and phone checks | test infra | after A–E | `scripts/openemr-test/e2e/phase-4.ts`, `phase-4-test-install.sh`; reports for `testing.md` |
| P4-H | Docs | docs | after D, E | pages named in `docs-section.md` → Phase 4 |

Four workers at a time: A, B, C and D first. When one finishes, E (once A is merged and the
Phase 5 check has passed), F, then G and H. B, C and D code against the P4-0 stubs and switch
when A merges. C calls B's mappers through the signatures P4-0 pins; until B merges it uses the
stubs' fixtures.

### P4-0 · Contract (lead)

Schema decision: **new tables, as D14 says** (Q70 lists the alternatives).

- [ ] `apps/web/db/schema/encounters.ts`:
  - `patient_encounters`: `id`, `patient_id` (cascade), `class` (`AMB` in person, `VR` video,
    `HH` home, `FLD` field; FHIR v3 ActCode values), `status` (`planned`, `in_progress`,
    `finished`, `cancelled`, `entered_in_error`), `start_at`, `end_at`, `reason_text`,
    `mission_id` (set null), `video_call_session_id` (unique, set null), `source` (`clinician`,
    `video_call`, `import`, `legacy_visits`), `recorded_by_id`, `recorded_by_name`, `note`,
    `created_at`, `updated_at`. Indexes (`patient_id`, `start_at`), `updated_at`.
  - `patient_observations`: `id`, `patient_id` (cascade), `encounter_id` (cascade; nullable for
    imported labs without a visit), `category` (`vital_signs`, `laboratory`), `code_system`,
    `code`, `code_display`, `text` (label as shown), `value_num` (numeric), `unit` (UCUM code),
    `value_text` (qualitative results: type and screen, COVID, urinalysis), `components` (jsonb:
    blood pressure as `[{code, value, unit}]`, D14), `reference_range_text`, `effective_at`,
    `status` (`final`, `amended`, `entered_in_error`), `note`, `source`, `recorded_by_id`,
    `recorded_by_name`, `created_at`, `updated_at`. Indexes (`patient_id`, `category`,
    `effective_at`), (`encounter_id`), `updated_at`.
  - `rx_order_items`: `id`, `rx_order_id` (cascade), `patient_id`, `position`,
    `medication_text`, `code_system`, `code`, `code_display`, `dosage`, `frequency`,
    `diagnosis_text`, `created_at`, `updated_at`. Status comes from the order (cancelled,
    completed, else active), not a column.
  - `notes.encounter_id` (set null), `rx_orders.encounter_id` (set null), both nullable.
- [ ] `packages/shared/src/visits/`: `types.ts` (rows, inputs, `EncounterClass`,
  `EncounterStatus`, `ObservationCategory`), `vitals.ts` (the vital-sign LOINC constants with
  display, UCUM unit choices and allowed ranges; the pre-op lab constants that replace the
  `visits` columns, each LOINC code marked **verify** until P4-F checks it against the LOINC
  file), `bmi.ts` (BMI from the latest height and weight of one visit; pure, tested), `api.ts`
  (route shapes and small validators, no zod, as in `clinical/api.ts`), `index.ts`. Add
  `./visits` to `packages/shared/package.json` → `exports`.
- [ ] `apps/web/lib/rx/items.ts` contract: `rxItemId(rxOrderId, index)` = uuid v5 of
  `<rx order id>:<index>`, **the same id `rxLineId` in `lib/fhir/ids.ts` already gives exported
  lines**, so files exported before Phase 4 keep matching. `writeRxItems(tx, order)` is the only
  writer: it rewrites the rows from the JSON in the same transaction as every write to
  `rx_orders.prescriptions`.
- [ ] One migration:
  1. the three tables and two columns;
  2. `rx_order_items` from every `rx_orders.prescriptions` line (`position` = index, id by
     `rxItemId`);
  3. a `patient_encounters` row (`VR`, `source = video_call`) for every `video_call_sessions`
     row, status from the call (`completed` → finished, `active` → in_progress, `pending` →
     planned, `missed`/`expired` → cancelled), `start_at` = `started_at` or `created_at`;
  4. `notes.encounter_id` for `patient_call` notes from `content->>'videoCallSessionId'`
     (`-- gate: allow-auto-apply — fills a new nullable column`; it re-sends those note rows to
     phones once);
  5. each `visits` row (expected 0 everywhere; count it in the log) → one `AMB` encounter
     (`source = legacy_visits`) plus one observation per non-empty column; blood pressure text
     `120/80` → components, anything else → `value_text`;
  6. `DROP TABLE visits` and `DROP TYPE covid_test` with the gate marker (no release reads them);
  7. guarded `ALTER PUBLICATION powersync_publication ADD TABLE patient_encounters,
     patient_observations`, copied from `0057_publish_patient_list_items.sql`, run against the
     three publication states. `rx_order_items` was left out here; Kyle's Q71 answer (sync it to
     phones, read-only) added it in P4-E and migration 0063.
  Steps 2–5 use the same TypeScript planners restore uses (`lib/visits/legacy.ts`,
  `lib/rx/items.ts`); the migration test computes its expectations with them (skill
  `firstline-web-verify`). Test from a DB built by `openemr`'s HEAD with seed data plus tricky
  rows (a prescription with three lines, one with an empty line, a missed call, a transcript
  note, one `visits` row with every column).
- [ ] Baseline; `db:check`; journal. Don't hard-code the migration number (Q60 renumbering).
- [ ] Backups (F12): `patient_encounters`, `patient_observations` in `CLINICAL_BACKUP_TABLES`
  (shared list; the phone backs them up once it has them) with column maps (`components` in
  `jsonTextColumns`) and restore-order slots after `patients` and `missions`, observations after
  encounters, `notes` after encounters. `rx_order_items` is server-only: add it to
  `SERVER_ONLY_BACKUP_TABLES`, and restore rebuilds it from the JSON when a backup lacks it.
  `video_call_sessions` stays out of backups (Q83).
- [ ] Sync rules (D13, Q88): `patient_encounters` and `patient_observations` added to the
  `clinical_lists` bucket with every column listed, `status != 'entered_in_error'` (Q43). If the
  Q51 fix has landed, the bucket's parameter query also gets `AND authorized = true` (Q61).
  `powerSyncSchema.ts`: both tables (no `id` column, text dates, `components` as text), indexes
  on `patient_id` and `encounter_id`; `notes.encounter_id`. Measure the bucket on the seed and on
  1,000 made-up patients with two visits and five vitals each; numbers in the log.
- [ ] `support.ts` and `fhir-mapping.md` → "What moves" in one commit (the test compares them):
  `visit` and `vitals` → export/import yes, send yes (vitals: "inside their visit, no BMI");
  `labs` → export/import yes, send per Q76; `prescription` → import "becomes a medicine"
  (Q78), send yes; `note` → import yes ("clinical notes; documents on pull only").
- [ ] Stubs workers code against: `lib/fhir/mappers/encounter.ts`, `observation.ts` and the new
  `prescription.ts` input (signatures, one fixture each in `__fixtures__/firstline/`);
  `lib/visits/types.ts` (service interface); the route contract below.
- **Done when:** merged; a scratch DB from baseline has the tables; a DB migrated from
  `openemr` HEAD has one item row per old prescription line, one visit per call, transcripts
  linked, and no `visits` table; web types at baseline; shared tests pass.

Route contract:

| Route | Does | Notes |
|---|---|---|
| `GET /api/patient/{id}/encounters` | Visits with their observation counts and linked note ids; `&all=1` adds removed ones | Same access check as `GET /api/patient/{id}` |
| `POST /api/patient/{id}/encounters` | Create; accepts a client-made `id` (retry-safe) | |
| `PATCH /api/patient/{id}/encounters/{encId}` | Edit fields or status | `entered_in_error` = remove |
| `GET /api/patient/{id}/observations?category=&encounter=` | Observations | |
| `POST /api/patient/{id}/observations` | Create one or many (`items: []`), client ids accepted. A vital without `encounterId` goes into the patient's open visit of that day, or a new `AMB` one (Q73) | Returns rows and the visit used |
| `PATCH` / `DELETE /api/patient/{id}/observations/{obsId}` | Edit; DELETE sets `entered_in_error` | No hard delete |

`POST`/`PATCH` of notes accept an optional `encounterId`; the rx-order route accepts an optional
`encounterId` and writes items through `writeRxItems`.

### P4-A · Visits service, routes, video-call and prescription hooks, backup, seed

- [ ] `lib/visits/service.ts`: the one place that reads and writes visits and observations
  (routes, import and the phone's uploads all call it). Unit conversion only for display; the
  stored unit is what was entered.
- [ ] The routes above, with 401 without a session and the chart's access rule.
- [ ] Video calls (Kyle: one visit per call; Q72): `start` creates the call and its `VR`
  visit in one transaction (`planned`); the webhook moves it to `in_progress` and then
  `finished` or `cancelled`, with `end_at`. A `patient_call` note saved for a call gets that
  call's `encounter_id`.
- [ ] Prescriptions: the rx-order route's create and update (and the cancel route if it touches
  the JSON) call `writeRxItems` in the same transaction. Patient link, pharmacy page and QR
  code unchanged; `shared-types.contract.ts` passes.
- [ ] Notes: the notes routes and the phone's note upload path keep a note's `encounter_id`;
  a note created without one stays without one (no guessing).
- [ ] Restore: backups from before Phase 4 rebuild `rx_order_items` from the JSON and leave
  visits empty; a backup whose encounters name a call that isn't there keeps the visit with
  `video_call_session_id` null.
- [ ] `seed-demo.ts`: two in-person visits with vitals (one with BP, height, weight so BMI
  shows) and one with pre-op labs; one finished video call with a transcript note tied to it; a
  prescription with three drugs.
- [ ] Tests: retry-safe create, the day's-visit rule (client's `localDate`; there is no
  organization time zone) across midnight in two time zones, call
  status changes, `writeRxItems` on edit (3 lines → 2 lines), restore of a pre-Phase 4 backup.
- **Done when:** a prescription with three drugs makes three rows and the patient link still
  opens it; a video call ending makes a finished `VR` visit; web tests and types at baseline.

### P4-B · Export and import: Encounter, Observation, prescription rows, notes

- [ ] `mappers/encounter.ts`: Encounter with `class` (v3 ActCode), `status`, `period`,
  `reasonCode[0].text`, `participant[0].individual.display` = recorded-by name (no
  Practitioner reference, D9), `location` = the mission's Location when set, `subject`.
- [ ] `mappers/observation.ts`: vitals per `fhir-mapping.md` (new section written by the lead
  in P4-0): category `vital-signs`, LOINC coding plus `code.text`, `valueQuantity` with UCUM
  system, BP 85354-9 with 8480-6 and 8462-4 components, `encounter`, `effectiveDateTime`; BMI
  computed from the visit's height and weight is exported as 39156-5 in files only. Labs:
  category `laboratory`, LOINC when known, else `code.text`; `valueQuantity` or `valueString`.
- [ ] `mappers/prescription.ts`: from `rx_order_items` rows (ids unchanged, see P4-0), plus
  `encounter` when the order has one. Remove the "files only" note.
- [ ] `mappers/note.ts`: `context.encounter` when the note has a visit.
- [ ] Export bundle and export-all: the new types in `patientBundle.ts` order and
  `exportAll.ts`; PDF is P4-D's.
- [ ] Import (`mapResource.ts`, `import/mappers/`): Encounter → visit (`source = import`,
  class kept, reason text, participant names to `recorded_by_name`). Observation vital-signs →
  one row per measured value: skip `dataAbsentReason` rows, the 85353-1 panel, average BP and
  BMI (computed here); keep UCUM codes as sent (`[lb_av]`, `[in_i]`, `[degF]`). Laboratory →
  `laboratory` rows. Other Observation categories stay "not taken". An Observation whose
  Encounter isn't in the file keeps no visit and is counted.
- [ ] Notes import (Q79): DocumentReference with inline text (`attachment.data`,
  `text/plain`; OpenEMR clinical notes) → a finished `blank` note with the text, date, author
  name and visit from `context.encounter`. Documents with only a `url` → "not taken: the file
  doesn't hold the text" (P4-C fetches them on pull). Firstline's own documents stay skipped
  (V16). Undo removes imported notes like other rows.
- [ ] Condition with category encounter-diagnosis: still a problem (no change), with the visit
  date in the note.
- [ ] Update the 8.6.0 import test: the fixture now gives 2 visits and 10 vitals (4 measured
  values plus one BP per reading); write the real numbers if they differ.
- [ ] HL7 validator over the new fixture outputs: 0 errors.
- **Done when:** a seeded chart's FHIR export has its visits, vitals, labs and three
  prescription lines; re-importing the Phase 0 fixture brings in its visits and vitals; a second
  import adds nothing; undo removes them.

### P4-C · Send and pull; new V-checks on the test OpenEMR

- [ ] V-checks first (`verify.ts`, new rows V19–V25 in `fhir-mapping.md` → "Checked against the
  test server", written by the lead from the worker's report): V19 Encounter with class `VR`
  and a display-only participant; V20 BP with components and temperature in `Cel`, read back
  converted; V21 a second vital at the same visit and time (one vitals form?) and the same vital
  POSTed twice (refused?); V22 BMI refused; V23 a document uploaded with `eid` reads back with
  `context.encounter` and shows inside the visit; V24 a vitals PUT with status
  `entered-in-error` (kept, refused, or ignored?); V25 a MedicationRequest with `encounter`.
  Extend `seed.ts` with one OpenEMR clinical note and, if the API allows, one lab result. Stop
  and tell the lead if a result contradicts E1–E6.
- [ ] `send/plan.ts`, order per patient: Patient → conditions → allergies → medicines → medicine
  orders → **visits** (status finished or in progress; created, then their `eid` and `euuid`
  kept in `external_identifiers`) → **vitals** per sent visit (one Observation per value, BP
  with components, never BMI; a changed value is a PUT) → **prescriptions** (one
  MedicationRequest order per item, category community, `encounter` when its visit was sent;
  cancelled or completed set after create, as for medicine orders) → surgeries → notes →
  summary. Planned and cancelled visits aren't sent; a removed visit that was sent gets its
  reason prefixed "Removed in Firstline (entered in error):" (Q38: never delete).
- [ ] `send/notes.ts`: upload with `eid` when the note's visit has been sent; otherwise without,
  reported "visit not sent". File names unchanged (the pattern is fixed). Notes already sent
  without `eid` are not uploaded again just to tie them (Q81).
- [ ] Labs per Q76 (default: one text document per visit with lab results, `Firstline labs
  <date> <first 8 of visit id> v<n>.txt`, `eid` set, content-hash versioned like the summary).
- [ ] Ownership and changes (D10): visits and vitals Firstline created are updated after the
  `lastUpdated` check, as in Phase 3; records that came from OpenEMR are never written.
- [ ] Readiness: a vital outside OpenEMR's ranges (E2: zero, negative, above the maximum) skips
  that value with the reason, not the visit.
- [ ] Pull: Encounter and Observation lines go through the Phase 2 import (P4-B). For each
  DocumentReference with only a `url` and `text/plain`, fetch `Binary` and hand the text to the
  notes import; PDFs and images are counted "not taken". The 8.6.0 export carries Encounter and
  Observation (fixture), so no per-patient search is needed; check 7.0.0 with
  `v8-old-image.sh`.
- [ ] A pull after a send doesn't bring back visits, vitals, prescriptions or notes Firstline
  sent (`sentHere` join, skill `firstline-web-verify`).
- [ ] Tests with the stub server: visit create fails (vitals and notes of it skipped or sent
  untied, with reasons), interrupted visit create (pending link, recover by date and reason), a
  vital refused, prescription with a cancelled order.
- **Done when:** sending a seeded patient puts its finished visits, their vitals (BP shown as
  one reading), three prescription lines and the visit-tied notes into the test OpenEMR;
  sending again creates nothing; a pull afterwards marks them "Sent from Firstline".

### P4-D · Web chart: Visits, Vitals, Labs; notes and calls point at visits; PDF

- [ ] One "Visits" section (View + ViewModel, chart `CLAUDE.md` pattern): list newest first
  (date, in person / video, reason, who, vitals summary, labs count, notes count). Open a visit:
  its vitals, labs, notes and prescriptions. New visit, edit, remove with confirmation
  (`entered_in_error`).
- [ ] Vitals form: temperature, pulse, respiration, BP, SpO2, height, weight, with a unit choice
  per field (Q74); BMI shown when height and weight exist (`bmi.ts`); out-of-range values
  warned, not blocked. Saving without a visit uses the day's visit (Q73).
- [ ] Labs form: the pre-op set from `vitals.ts` (HbA1c … urinalysis), plus "other" with a name,
  value and unit. Code search (P4-F) optional on "other".
- [ ] Dashboard card: latest vitals and the last visit date.
- [ ] Notes: a visit picker on the note form (default: the day's visit if one exists, or none);
  the note list shows the visit. Call history (`CallHistoryList.tsx`) links each call to its
  visit.
- [ ] Patient Info keeps the typed BMI field (D3); the Vitals block shows the computed one
  beside it (Q75).
- [ ] PDF export (`ExportPatientChartView.tsx`, `exportOptions.ts`): a Visits part with vitals
  and labs, in Full and Anonymous (dates only, no names of staff in Anonymous, as other parts).
- [ ] Browser pass in light and dark with demo data (quirks: `flex gap-*`, `{" "}`), as a doctor,
  a nurse and a non-member of the care team.
- **Done when:** a clinician enters vitals and labs, sees them on the chart and in the PDF, and
  a note and a call show their visit.

### P4-E · Phone: visits and vitals

Starts after P4-A merges and the Phase 5 check has passed.

- [ ] Visits on the Info tab (or the tab Q80 settles) and a dashboard card, read from local
  SQLite through `usePatientEncounters` / `usePatientObservations`; four states.
- [ ] Add vitals offline (Q80): local insert of the visit (client uuid, `AMB`, today, if no
  open visit of the day) and the observations; uploaded through `visitUpload.ts` to the P4-0
  routes, visit first. 400/409 dropped and undone at next sync (Q49); 401/404/5xx retried.
- [ ] `uploadRoutes.ts`: `patient_encounters` and `patient_observations` as `special`; the guard
  test passes.
- [ ] Labs and prescriptions stay read-only on the phone; prescriptions unchanged (JSON).
- [ ] Simulator pass (light, dark, airplane mode) and Pixel pass with Kyle's phone rules
  (`phase-5-phone-lists.md` → P5-E): unlock with `hermes-android`, install only if no Firstline
  package is present, restore settings, uninstall after.
- [ ] Old build from `main` against this server: runs normally although the new rows reach it
  with no local table (Q50).
- **Done when:** vitals added offline on the simulator show on web after reconnect; a visit
  added on web shows on the phone; mobile types 0, jest at baseline plus new tests.

### P4-F · LOINC and RxNorm code lists

- [ ] Check each licence first and write source URL, edition and terms in the log (D16): LOINC
  (free with a licence to accept; redistribution terms **verify**); RxNorm "current prescribable
  content" (said to need no UMLS licence: **verify**). Bundle only what the terms allow;
  otherwise `load-codes.ts loinc|rxnorm <file>` for a file the admin downloads.
- [ ] Vital-sign and pre-op lab codes work with nothing loaded (constants in P4-0); check each
  lab constant against the LOINC file and report mismatches to the lead.
- [ ] `GET /api/codes/search?system=&q=` on `code_concepts` (the ICD-10 route keeps its shape).
- [ ] Tests as in P1-G (prefix, two words, speed on the full list).
- **Done when:** on a scratch stack with the lists loaded, "metformin" finds RxNorm codes and
  "hemoglobin a1c" finds LOINC 4548-4 (**verify** the code), and with nothing loaded the vitals
  still carry their LOINC codes.

### P4-G · End-to-end and phone checks

- [ ] `scripts/openemr-test/e2e/phase-4.ts` against a scratch stack and the local OpenEMR
  8.6.0: create a visit with vitals and labs through the routes; a vital without a visit lands
  in the day's visit; a prescription with three drugs → three rows, the patient link opens; a
  simulated call (webhook calls signed with the test secret) → finished `VR` visit with its
  transcript tied; export the chart (Encounter, Observations, three MedicationRequests);
  re-import the 8.6.0 fixture (2 visits, 10 vitals) and undo; connect, send the seeded patient
  (visits, vitals, prescriptions, notes with `eid`, labs document), send again (nothing new),
  pull (sent records matched, the OpenEMR clinical note imported), remove a sent visit and send
  (renamed, not deleted).
- [ ] Rerun `phase-1.ts`, `phase-2.ts`, `phase-3.ts`, `phase-5.ts`.
- [ ] `phase-4-test-install.sh`, like `phase-3-test-install.sh`: the same against the test
  install and the OpenEMR on the test server over HTTPS (database checks through the SSH tunnel).
- [ ] Simulator and Pixel lists from P4-E, run against the local stack and against the test
  install (it runs a sync service now).
- **Done when:** `phase-4.ts` passes twice in a row locally and once on the test install; each
  phone item is pass or fail with a screenshot path; nothing is left installed on the Pixel.

### P4-H · Docs

- [ ] Pages in `docs-section.md` → Phase 4: `what-moves`, `export`, `import`, `send` (visits,
  vitals, prescriptions, notes in their visit; what OpenEMR doesn't keep: BMI, lab results
  except as a document, the author of a visit); `clinicians/patient-chart` (Visits, Vitals,
  Labs); `clinicians/mobile-app/…` (vitals on the phone); `clinicians/prescriptions` only if
  the form changed.
- [ ] Draft in `questions.md` the change to the "What leaves your server" row (visits, vitals,
  lab results, prescriptions) for Kyle (Q85). Don't edit the page until he approves.
- [ ] Proposed `CLAUDE.md` edits (chart guides, PowerSync guide: new tables in
  `clinical_lists`) to the lead.
- [ ] Screenshots from the seeded stack and the simulator; shot list.
- **Done when:** code-refs, shots and docs build pass; the privacy draft is in `questions.md`.

## Phase check (lead)

- [x] Web types at baseline (1 old error), web tests, shared tests, DB suites on a scratch DB,
  mobile types 0 and jest at baseline (4 old failures) plus new tests; `db:check`,
  `db:baseline:check`; commitlint.
- [x] Migration from `openemr` HEAD with seed and tricky rows: every prescription line has a row
  with the same text in the same order; one visit per call; every transcript linked; `visits`
  gone. Old-backup restore gives the same items.
- [x] `phase-4.ts` twice in a row locally against OpenEMR 8.6.0, then `phase-1`, `phase-2`,
  `phase-3`, `phase-5` in sequence.
- [x] Deploy the branch to the test install (`run.sh install --name t2 --keep -- --branch openemr;
  session.sh end`), `SOURCE_COMMIT` equal to HEAD, seed it (`seed-test-install.sh t2`; add any
  new seed import to its tar list). `phase-4-test-install.sh` once against the remote OpenEMR
  over HTTPS.
- [x] Browser pass on the test install, light and dark, as a doctor, a nurse, a non-member, an
  admin and signed out: Visits, Vitals, Labs, a note with its visit, a call's visit, a
  prescription with three drugs (patient link and pharmacy page still open), PDF Full and
  Anonymous, send to the remote OpenEMR and the visit with vitals and the tied note inside it in
  OpenEMR (screenshots for Kyle), 401 on the new routes without a session.
- [ ] Simulator and Pixel against the test install: visits and vitals show; vitals added offline
  reach web; old build still runs. (Simulator visits, vitals and old build done in P4-G; offline
  add needs a real phone; the phone pass of units, Undo and the larger code list is queued.)
- [x] No server log line holds a made-up patient name during a failing send (grep the dev log).
- [ ] Bucket size in the log; every Phase 4 edge case in the README has a test or a
  `testing.md` line; status rows on the docs overview flipped. (Bucket size and status row
  done; the edge-case coverage audit is queued with the Phase 4 follow-ups.)
- [x] Tell Kyle: the sync rules changed (phones download `clinical_lists` again once), and the
  privacy row draft waits for him.

## Done when

- A prescription with three drugs makes three rows and the patient link still works.
- Vitals entered on web show on the chart, in the PDF, in the FHIR export, on the phone, and in
  the test OpenEMR inside their visit after a send.
- Each video call makes a visit, and its transcript is tied to it.
- Notes sent from now on sit inside their visit in OpenEMR.
- Re-importing the Phase 0 fixture brings in its visits and vitals; a pull brings in OpenEMR
  clinical notes.

## Edge cases for the README (lead adds them in the commits that handle them)

| Case | Handling | Package |
|---|---|---|
| Vital entered with no visit | Goes into the patient's open visit of that day, else a new in-person visit. "That day" is the client's local date sent with the request: there is no organization time zone setting | A |
| Two clinicians add vitals for the same patient the same minute | Separate observations in the same day's visit; in OpenEMR the same time shares one vitals form (E2) | A, C |
| Same vital POSTed twice to OpenEMR (retry after a lost answer) | Pending link first; on retry look up the visit's vitals and link instead of POSTing (E2 refuses the second) | C |
| BMI | Never sent (E2); OpenEMR computes it from height and weight | C |
| Temperature in °C, weight in kg | Sent as entered with UCUM units; OpenEMR converts (V20) | C |
| Visit removed after it was sent | Reason renamed "Removed in Firstline (entered in error): …"; never deleted (Q38) | C |
| Vital removed after it was sent | Per V24: sent as entered-in-error if kept, else reported "can't be removed in OpenEMR" | C |
| Note sent in Phase 3, before visits existed | Stays untied in OpenEMR; not uploaded again (Q81) | C |
| Note's visit refused by OpenEMR | Note uploaded without `eid`, reported "visit not sent" | C |
| Missed or expired call | Cancelled visit; not sent | A, C |
| Backup restored without its calls (calls aren't backed up) | Visits kept, call link cleared | A |
| Prescription edited (3 lines → 2) | Items rewritten in the same transaction; the removed line's id disappears; a sent one gets status cancelled at the next send | A, C |
| OpenEMR document with only a link to its file | File import: "not taken"; pull fetches the text when `text/plain` | B, C |
| OpenEMR vitals with no value (`dataAbsentReason`) | Skipped, not counted as missing | B |
| OpenEMR prescription on import | Becomes a medicine list row, as today (Q78) | B |

## Open questions (Q70–Q88 in questions.md)

| # | Question | Default being used | Needed by |
|---|---|---|---|
| Q70 | Visits as new tables (`patient_encounters`, `patient_observations`), or widen `visits` / derive visits from calls and notes? | New tables (D14). Widening `visits` keeps one column per lab, which can't hold codes, units or BP as one reading; deriving visits has no home for in-person vitals | P4-0 |
| Q71 | `rx_order_items` synced to phones, or server-only? | Kyle: sync it too, read-only, so the phone schema matches the web (was: server-only). Both clients write prescriptions through the server route and read the JSON; syncing adds a table, bucket rows and an upload route for nothing the phone shows | P4-0 |
| Q72 | When does a call's visit appear? | When the call is started (`planned`); finished or cancelled by the webhook. Only finished visits are sent | P4-A |
| Q73 | Vitals saved without choosing a visit | Into the patient's open visit of that day, else a new in-person visit | P4-A |
| Q74 | Units on the vitals form | Metric first (°C, kg, cm), a per-field switch; stored as entered | P4-D |
| Q75 | The typed `patients.bmi` field | Keep it (D3); show the computed BMI beside it | P4-D |
| Q76 | Lab results to OpenEMR (refused as records, O6) | One text document per visit with its labs, tied to the visit (D11) | P4-C |
| Q77 | SOAP notes also as OpenEMR SOAP forms inside the visit? | No: documents tied to the visit only. Forms need a new scope (every connection signs in again), have no name to dedupe on, and would show the note twice | P4-C |
| Q78 | OpenEMR prescriptions on import | Medicine list rows, as today: a Firstline prescription needs a prescribing doctor, pharmacy fields and a patient link | P4-B |
| Q79 | Which OpenEMR documents become notes | Clinical notes and plain-text documents (pull fetches the text); PDFs and images counted, not imported; imported notes are finished `blank` notes | P4-B, P4-C |
| Q80 | What the phone does with visits | Shows visits, vitals and labs; adds vitals offline; no lab entry | P4-E |
| Q81 | Notes sent in Phase 3 (untied) | Leave them; don't upload a second copy just to tie it | P4-C |
| Q82 | A removed vital that was sent | Per V24; if OpenEMR can't mark it, report "can't be removed in OpenEMR" | P4-C |
| Q83 | Calls aren't in backups, so a restored visit loses its call link | Accept; the visit stays (class video). Adding calls to backups is separate | P4-0 |
| Q84 | `visits.file_upload_urls` (lab report scans) | Not carried (the table has no rows anywhere we can see); photos stay in patient media | P4-0 |
| Q85 | "What leaves your server" row: add visits, vitals, lab results and prescriptions | Draft in `questions.md`; page unchanged until Kyle approves | P4-H |
| Q86 | A visit's author in OpenEMR | The OpenEMR user who signed in for sending becomes the visit's provider; Firstline's author name travels in the reason/notes only (D9) | P4-C |
| Q87 | Drop `visits` now | Yes, in the Phase 4 migration after copying any rows (gate marker) | P4-0 |
| Q88 | New synced tables: `clinical_lists` bucket (phones re-download lists once) or a new bucket | `clinical_lists` (D13); no real data yet (Q47) | P4-0 |

---
