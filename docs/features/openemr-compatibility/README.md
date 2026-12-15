# Plan: OpenEMR compatibility

Status lives in [Tracking](#tracking) at the bottom. This file is the design. The work itself is
split into files so an agent only has to read what it needs:

| File | What it is | Who reads it |
|---|---|---|
| `README.md` (this file) | Goal, findings, decisions, data model, edge cases, tracking | Everyone, once |
| [`agents.md`](agents.md) | How several agents work on this without colliding | Everyone, before any work |
| [`fhir-mapping.md`](fhir-mapping.md) | Field-by-field mapping and what OpenEMR accepts | Anyone writing a mapper, import or send code |
| [`phases/`](phases/) | One file per phase, split into work packages | The agents on that phase |
| [`docs-section.md`](docs-section.md) | The OpenEMR section of the docs app, page by page | Docs work packages |
| [`questions.md`](questions.md) | Open questions for Kyle, each with a default | Kyle; agents add to it |
| [`testing.md`](testing.md) | What was checked automatically, what a person must check | Kyle at the end; agents append |
| [`log.md`](log.md) | Short handoff notes between sessions | The next agent |

## Goal

Make Firstline "OpenEMR compatible": an organization that runs OpenEMR, or is choosing between
the two, can move its patients into Firstline, send Firstline patients to its OpenEMR server, and
read Firstline data from other systems, without a custom integration.

## Why this is needed

- Organizations considering Firstline ask what happens to their existing records and whether
  data can leave again. Today the only way out is the PDF export, and the only ways in are typing
  or the CSV patient upload.
- Firstline keeps medical history, allergies and medicines as free text on the patient row.
  OpenEMR, and every health-data standard, keeps one entry per problem, allergy or medicine with
  an optional code. Text blobs can't be exchanged in a useful shape.
- Firstline is pre-production. Changing how clinical data is stored is cheap now.

## What "compatible" means here

Not the same database. OpenEMR is MySQL with 298 tables, built around US billing. Firstline is
Postgres with 72 tables, built around missions, Telegram and video. Compatible means both sides
speak **FHIR R4**, the standard OpenEMR already offers. Four capabilities, all chosen by Kyle:

| # | Capability | Direction |
|---|---|---|
| C1 | Export one chart or every chart as FHIR | Firstline → file |
| C2 | Import patients from OpenEMR (file, or a live connection) | OpenEMR → Firstline |
| C3 | Send charts to an organization's OpenEMR server (by hand first, automatic later) | Firstline → OpenEMR |
| C4 | A read-only FHIR API other systems can query | others ← Firstline |

Kyle's priority: patients moving both ways (C1, C2, the first part of C3) comes first.

## Outcome we want

- A clinician sees problems, surgeries, family history, allergies and medicines as lists on the
  chart, each entry optionally coded. Vitals, labs and visits follow in a later phase.
- A clinician downloads a chart as a FHIR file next to **Export PDF**. An admin exports all charts.
- An admin imports patients from OpenEMR, sees a preview first, and can undo the run. Running it
  twice creates no duplicates.
- An admin connects an OpenEMR server, picks patients and clicks **Send to OpenEMR**. Later,
  changes are sent automatically. A status page shows what was sent, what failed, and what
  OpenEMR can't accept.
- Notes arrive in OpenEMR as documents on the patient's chart.
- Another system with a registered key reads Firstline data over a standard FHIR API.
- The docs app has an OpenEMR section that says plainly what works today and what is being built.

## Non-goals

- Billing, insurance, claims, scheduling, CCDA documents. Not needed (Kyle).
- Live two-way sync. OpenEMR → Firstline is an import an admin runs, not a stream.
- Matching OpenEMR's database schema, running on MySQL, or shipping an OpenEMR module.
- CPT and SNOMED code lists (licensing). Codes are never required.
- A FHIR write API, SMART app launch inside Firstline, patient-facing FHIR access.
- Exchanging Telegram messages, video calls, staff chat, photos or other media.
- Creating staff accounts on either side automatically (D9).
- Claiming conformance or certification (US Core, ONC). We test against real servers and say so.
- A mode that switches sign-in off for testing. Test accounts, made-up data and a throwaway
  database already cover it (`agents.md` → Where to test), without a switch that could be left
  on in the wrong place.

---

## Findings that shape the plan

### In Firstline

| # | Finding | Where | Consequence |
|---|---|---|---|
| F1 | Six history fields are free text on `patients`: `pmhx`, `pshx`, `famhx`, `allergies`, `current_meds`, `prev_meds`. They appear in 30 files in `apps/web` + `packages/shared` and 14 in `apps/mobile/src` (migrations excluded). | `apps/web/db/schema/patients.ts` | Phase 1 replaces them with list rows (D2). |
| F2 | `diagnosis`, `diagnosis_cat` and `icd10` appear in 50 web/shared files and 31 mobile files: dashboard columns, search results, patient cards sent in staff chat, prescriptions. Smoking, drinking and other drugs appear in 13 and 7. | same; `packages/shared/src/patient-share/types.ts`, `apps/web/app/api/patients/search/route.ts` | They stay on the patient row and are mapped on export (D3). Moving them would triple Phase 1 for no exchange benefit. |
| F3 | `visits` (vitals, 15 lab columns, blood pressure as text) is only referenced by its schema, `db/schema/index.ts`, `db/testSetup.ts` and the seed. No screen uses it; it isn't synced or backed up. | `apps/web/db/schema/visits.ts` | Free to redesign in Phase 4 (D14). |
| F4 | Prescriptions are a JSON array in `rx_orders.prescriptions`. `med_orders.medications` is a second JSON array with its own admin section. | `patients.ts`, `medOrders.ts` | One row per drug arrives in Phase 4 (D15). Until then file export reads the JSON. Medicine-order lines carry their own ids, so they can be sent from Phase 3; prescription lines don't, so they wait for Phase 4. |
| F5 | Note bodies are JSON per note type; ICD-10 and CPT picks live inside. `notes.email` is required. Notes have no visit. | `apps/web/db/schema/notes.ts` | Notes export as documents (D6). Importing notes waits for Phase 4. |
| F6 | `patients.dob` is a timestamp, written with `new Date(dob)`. `gender` in the database is `Male`/`Female`; the mobile type also lists `Other` and `Prefer not to say`. First name, last name, DOB and gender are all optional. | `patients.ts`, `apps/web/app/api/patient/route.ts`, `apps/mobile/src/types/enums/gender.ts` | Export rounds to the nearest UTC midnight: the phone stores local midnight as ISO, so the plain UTC date would lose a day east of Greenwich (P0-C). Phase 1 aligns the gender values. Patients missing required fields can be exported to a file but not sent to OpenEMR (O3). |
| F7 | Patients have only a uuid: no record number, no external id. | `patients.ts` | Add `patients.mrn` (Kyle: yes) and a server-only `external_identifiers` table (D4). |
| F8 | Every patient and note syncs to every phone through the `reference_data` bucket. Changing that bucket's definition makes every phone download everything again. | `apps/powersync-server/config/sync-rules.yaml` | New synced tables go in a new bucket (D13). A big import reaches every phone, so the preview warns (D8). |
| F9 | The phone uploads patient edits as `POST /api/patient` and `PATCH /api/patient/{id}`. The history fields are editable text there. Tables with no entry in `tableToEndpoint` are skipped with a console warning. | `apps/mobile/src/services/powersync/PowerSyncService.ts`, `.../patient-info/PatientInfoView.tsx` | Until the new app ships the server bridges the old fields (D5). Every new synced table needs an upload route. |
| F10 | Creating a patient through `POST /api/patient` notifies every Triage user. There are realtime triggers on patient rows. New patients default to status `Pre-Op / Not Cleared`. | `apps/web/app/api/patient/route.ts`, `apps/web/db/migrations/add_patient_realtime_trigger.sql` | Import must not go through that route (D8). Imported patients go to a mission the admin picks, or none. |
| F11 | Five places write the history fields: Telegram intake form, web create-patient, web CSV upload, phone create-patient and CSV, and patient drafts (`patient_drafts.allergies`, `current_meds`, published by `drafts/publish`). | `apps/web/app/api/telegram-intake-form/[token]/route.ts`, `components/create-patient/*`, `app/api/patient/drafts/publish/route.ts` | All move to list rows: web side in Phase 1, phone in Phase 5. Drafts keep text and convert on publish. |
| F12 | Backups include only tables listed in `TABLE_COLUMN_MAPS`. | `apps/web/lib/backup/columnMaps.ts` | Each phase adds its tables there, and restore converts old backups. |
| F13 | The web app has no background worker. The one queue that exists (`notification_deliveries`) is drained by the Go notifications server. Backups run inside admin requests. | `apps/web/lib/staff-bot/outbox.ts`, `apps/notifications-server/outbox.go` | Long jobs are rows advanced in steps (D7). Automatic sending needs a ticker (D17). |
| F14 | There is no audit table. The roadmap lists "Keep a history of admin actions" as being explored. | `apps/docs/content/docs/about/roadmap.mdx` | Exchange actions get their own small log (D19). |
| F15 | Admin dashboard sections are registered in `sectionRegistry.ts`, with ids and categories in `@firstline/shared/admin` (the phone's admin screen uses the same list). | `apps/web/components/adminDashboard/sectionRegistry.ts`, `packages/shared/src/admin/constants.ts` | The new **Data exchange** section adds an id there. The phone's admin screen keeps its own list (`AdminDashboardView.tsx`), so it isn't affected. |
| F16 | `oidc-provider` 9 is a dependency and configured for the Zitadel sign-in, but the `/api/oidc/*` endpoints are hand-written in one route (Phase 7 → RF1). Secrets at rest follow the pattern in `lib/totp.ts` (a key from an env var). | `apps/web/lib/oidc-provider.ts`, `apps/web/app/api/oidc/[...oidc]/route.ts`, `apps/web/lib/totp.ts` | The API (C4) gets its own token route beside the FHIR routes (D18). Connection secrets follow the TOTP pattern and the feature stays off when no key is set (D12). |
| F17 | Web tests run with `bun test` (16 test files under `apps/web/lib`), shared has tests, mobile uses jest. CI checks the migration journal, the baseline and the docs code references. Pushing to `main` deploys docs, site and web. | `apps/web/package.json`, `.github/workflows/` | Verification commands are in `agents.md`. Nothing goes to `main` without Kyle. |
| F18 | `icd10_codes` and `cpt_codes` exist (code + description) but nothing fills them except the demo seed: there is no loader and no admin screen. ICD-10 search is used only in the note forms. The roadmap promises code search without loading lists. | `apps/web/db/schema/medicalCodes.ts`, `apps/web/lib/medical-codes-helpers.ts` | Phase 1 replaces `icd10_codes` with one `code_concepts` table and ships ICD-10-CM with it (D16; Kyle: refactor freely). CPT can't be bundled (AMA licence): `cpt_codes` stays as is and the roadmap row is reworded. |

### In OpenEMR

Read from the OpenEMR source at `~/ws/openemr` (master `e2066ce`, version 8.7.0-dev, cloned
2026-12-12). Phase 0 checked each row against the 8.6.0 release image on 2026-12-13; results and
corrections are in `fhir-mapping.md` → "Checked against the test server" (V1–V18).

| # | Finding | Where (in `~/ws/openemr`) | Consequence |
|---|---|---|---|
| O1 | Reads about 35 FHIR R4 resources. Accepts create and update for Patient, Condition, AllergyIntolerance, MedicationRequest, Encounter, vitals Observations, CareTeam and more. Routes for Procedure, DocumentReference, DiagnosticReport, Location, Group, Provenance and MedicationDispense exist but answer "not yet supported". Write support widened in 8.5.0 (2026-10-26). Docs say US Core 8.0, with a setting to cap at 3.1 or 7.0. | `apis/routes/_rest_routes_fhir_r4_us_core_3_1_0.inc.php`, `CHANGELOG.md`, `Documentation/api/FHIR_API.md` | Sending needs OpenEMR 8.5+. Pulling works with older versions that have bulk export. Check `/fhir/metadata` at connect. |
| O2 | One resource per request. No batch or transaction endpoint, no FHIR `DELETE`, no screen for loading a FHIR file. | same routes file | Getting patients into OpenEMR needs a live connection, in dependency order. Corrections are status changes, never deletes. |
| O3 | Creating a Patient needs first name, last name of 2+ characters, sex and a full date of birth, in a name with `use` official (V1, V9). | `src/Validators/PatientValidator.php` | A "ready to send" check lists patients that can't go and why. |
| O4 | Creating a problem needs a title of 2–255 characters and a full start date; year-only dates are rejected. Allergies need only the title. Uncoded entries are fine: the title comes from `code.text`. | `src/Validators/ConditionValidator.php`, `src/Services/FHIR/FhirConditionService.php`, `FhirAllergyIntoleranceService.php` | Firstline often has no start date: send the date recorded, with a note (Kyle). Long text is cut to 255 with the rest in the note. |
| O5 | Notes and surgeries can't be written over FHIR (`DocumentReference` and `Procedure` answer "not yet supported"). There is no FamilyMemberHistory resource at all. | same routes file | Notes and surgeries go through OpenEMR's own API instead (O11, D20). Family history goes in the "Firstline summary" document (Q17). |
| O6 | Vitals must reference a visit. Lab, social-history and several other Observation types are refused on write. BMI (39156-5, derived from height and weight) is refused too, and a second POST of a vital already stored for the same visit and time is refused (read from source, **verify** on 8.6.0: V21, V22). | `src/Services/FHIR/Observation/FhirObservationVitalsService.php` (`VITALS_UNWRITABLE_CODES`, `insertOpenEMRRecord`), `src/Services/FHIR/FhirObservationService.php` (`WRITE_REJECTION_REASONS`) | Vitals go inside their visit from Phase 4, without BMI; a changed value is sent as an update. Labs go as one text document per visit (Q76); smoking/drinking go in the "Firstline summary" document (Q17). |
| O7 | A medicine written over FHIR becomes a row in OpenEMR's `prescriptions` table. Only `medicationCodeableConcept` is accepted; plain text is fine. | `src/Services/FHIR/FhirMedicationRequestService.php` | A medicine the patient merely reports would look like a prescription there. Checked (V3): it shows under Prescriptions with a "Filled" date and `reportedBoolean` is not kept; OpenEMR's own medication list (`POST /api/patient/:pid/medication`) shows it as a medicine. Don't send reported medicines over FHIR by default. |
| O8 | Creating a Practitioner needs a 10–15 digit NPI (a US provider number). | `src/Validators/PractitionerValidator.php` | Firstline never creates staff in OpenEMR (D9). |
| O9 | Tokens issued without a user (`client_credentials`, signed JWT) may only carry `system/` scopes, and those are read, search and export (plus Task). Writes use `user/` scopes. Bulk export is `GET /fhir/$export`, polled through `$bulkdata-status`; on 8.6.0 it carries no MedicationRequest lines (V16). System scopes need the "rest_system_scopes_api" setting. | `src/Common/Auth/OpenIDConnect/ClientGrantTypePolicy.php`, `.../Repositories/ScopeRepository.php`, `Documentation/api/AUTHORIZATION.md` | Pulling uses a key pair, no OpenEMR user. Sending needs an OpenEMR user to sign in once (authorization code with `offline_access`); the same sign-in asks for the scopes of OpenEMR's own API (D20). |
| O11 | OpenEMR's own (non-FHIR) API accepts a file upload to a patient's Documents (`POST /api/patient/:pid/document?path=<category>`, form field `document`, scope `user/document.crs`). Plain text and PDF are on the default allow-list. The category must already exist ("Medical Record" is a default). The answer carries no document id, and there is no update or delete. An optional `eid` ties the document to a visit. It also accepts surgeries (`POST /api/patient/:pid/surgery`, title required) and SOAP notes inside a visit (`.../encounter/:eid/soap_note`). These routes take OpenEMR's numeric patient id, not the FHIR id. The API guide's upload example disagrees with the code on the field name and id type (V13: field `document`, numeric `pid`, `path=medical_record`). | `apis/routes/_rest_routes_standard.inc.php`, `src/RestControllers/DocumentRestController.php`, `src/Services/DocumentService.php`, `src/Services/ListService.php`, `Documentation/api/STANDARD_API.md` | Each finished note is uploaded as a text document (D6). Duplicates are avoided by file name. Surgeries use the list route. |
| O12 | OpenEMR's diagnosis codes are ICD-10-CM, loaded from the US government's yearly files (a copy ships in its repo), with FHIR system `http://hl7.org/fhir/sid/icd-10-cm`. On 8.6.0 FHIR reads of problems carry no coding at all (V18); OpenEMR's own API returns `icd-10-cm`; 7.0.0 exports the ICD-10 OID (V8). | `contrib/icd10/`, `src/Services/FHIR/FhirCodeSystemConstants.php`, `src/Services/CodeTypesService.php` | Firstline uses the same edition and system (Kyle). Import accepts both system names and the OID. Codes don't come back from an 8.6.0 pull. |
| O10 | Release images exist on Docker Hub: `openemr/openemr:8.5.0`, `8.6.0` (checked 2026-12-12). `sql/example_patient_data.sql` holds very little. | Docker Hub; `sql/` | The test server uses 8.6.0 and a seed script of our own. |

## Architecture decisions

**D1. FHIR R4 is the contract. OpenEMR 8.6.0 and a second FHIR server are the test partners.**
Firstline maps its own tables to FHIR R4 resources. Nothing mirrors OpenEMR's tables. A second
server (HAPI, or the HL7 validator) keeps us honest that the output isn't only "what OpenEMR
tolerates". Rejected: copying OpenEMR's schema.

**D2. One list table with five kinds; the text is always kept.** `patient_list_items` holds
problems, surgeries, family history, allergies and medicines, told apart by `kind`. Each row has
the text the person typed and an optional code. OpenEMR does the same with its `lists` table.
Rejected: five tables. The columns are nearly the same, and each synced table costs a sync rule,
a phone schema entry, an upload route, a backup map and a restore path.

**D3. Diagnosis, ICD-10, smoking, drinking, other drugs and BMI stay on the patient row for
now** (F2). Export turns them into FHIR resources from the row. They can become rows later
without changing the exchange format.

**D4. One server-only `external_identifiers` table** links a Firstline row to its id on another
server. It tells import what it has seen before and tells send whether to create or update. It
never syncs to phones.

**D5. Old phone builds keep working, add-only.** Until the new app is the minimum version:
- The server keeps each old text column as a summary of the list (one active item per line), so
  the phone shows current history.
- When an old app saves a changed text field, lines the list doesn't have become new rows
  (`source = legacy_app`). Missing lines are ignored and come back on the next sync. Removing an
  item needs the web app until Phase 5.
- Rejected: treating a missing line as a delete. An offline phone holds stale text and would
  delete items added on the web since.

**D6. Notes stay notes, and they travel as documents.** In a file export a note is a
DocumentReference with a plain-text body. When sending, each finished note is uploaded to the
patient's Documents in OpenEMR as a text file (O11): readable there by anyone who opens the
chart, though not a typed OpenEMR note. Drafts are never sent. An edited note is uploaded again
as a new version; the earlier one stays, because OpenEMR's API can't replace or remove a
document. Call transcripts are sent too (Kyle), with a first line saying they are machine-written
and not reviewed, and "transcript" in the file name. ICD-10 codes picked in a note can be
added to the problem list by the clinician; nothing is copied automatically. Notes sent from
Phase 4 on are tied to their visit (upload with the visit's `eid`). Notes sent before stay untied:
OpenEMR can't move or replace a document (O11), and a second copy isn't uploaded just to tie it
(Q81). SOAP notes go as documents only, not also as OpenEMR SOAP forms (Q77).

**D7. Long work is a job row, advanced in steps.** Import, export-all, pull and send are rows in
`fhir_jobs` with a cursor. The admin page calls a "do the next step" route until the job is done.
Closing the tab pauses it; reopening resumes it; a deploy loses nothing. Rejected for now: a new
worker process (F13).

**D8. Import writes through one service, quietly.** No per-patient notifications (one summary at
the end), batched inserts, and every created row is tied to its job so the run can be undone.
Imported rows keep `source = import`.

**D9. Staff never cross automatically.** An imported doctor or nurse becomes an
`imported_practitioners` row; the name stays on the records they wrote; admins see them under
**People from OpenEMR** and may invite them later (prototype). Going the other way, Firstline
never creates practitioners or users in OpenEMR (O8); author names travel as text.

**D10. Sending is careful.**
- A patient is sent only if it passes the readiness check (O3).
- Firstline updates only records it created there. It never edits or deletes records that came
  from OpenEMR.
- Removing an item in Firstline marks it `entered_in_error`; that status is what gets sent (O2).
- If a record changed in OpenEMR since the last send, the admin is told before it is overwritten
  (confirm OpenEMR's version support per resource in Phase 0).

**D11. Send as much as possible, and write down once, in code, what moves.** Kyle's aim is that
as much data as possible reaches OpenEMR. So the default for any record type is to send it;
leaving one out needs a reason a reader can check (OpenEMR refuses it, or it has no home there). `apps/web/lib/fhir/support.ts` lists each
record type with its export, import and send status and the reason when it doesn't move. The
admin screen's "not sent" list and the docs page read from it.

**D12. Connection secrets are encrypted at rest, and the feature is off without setup.** Follow
`lib/totp.ts` (F16). No new env var may be required at boot. The server address an admin enters
must be HTTPS, with an explicit allowance for a private address (an OpenEMR behind a VPN is
normal), and metadata/link-local addresses refused. Tokens and keys show as a hint only.

**D13. New synced tables use a new `clinical_lists` bucket** with the same audience as
`reference_data` and default priority (F8). Rejected: adding to `reference_data`.

**D14. `visits` becomes `patient_encounters`; values move to `patient_observations`** (Phase 4).
Blood pressure is one row with two components. Each video call creates a virtual encounter
(Kyle: one per call).

**D15. One row per prescribed drug** in `rx_order_items`, hanging off `rx_orders` and rewritten
from its `prescriptions` JSON in the same transaction (`lib/rx/items.ts`). Server-only: web and
phone both write prescriptions through the server route and read the JSON, so phones don't need
the rows (Q71). Each row's id is the one files exported before Phase 4 gave the line. The patient
link, QR code and pharmacy flow keep using `rx_orders` (Phase 4).

**D16. One code table, starting with the ICD-10 OpenEMR uses.** Phase 1 replaces `icd10_codes`
with `code_concepts` (`system`, `code`, `display`) and ships ICD-10-CM, the edition OpenEMR
loads (O12), so code search works on a new install. The existing search route keeps its shape.
RxNorm and LOINC loaders are added to the same table in Phase 4, where they are first needed.
Imported codes are kept whatever their system. "No known allergies" uses HL7's own free code
(`no-known-allergies` in the IPS absent-unknown list) first, and SNOMED 716186003 from the free
Global Patient Set second (P2-A). Nothing here costs a licence
fee; confirm each list's terms in the package that ships it, and bundle nothing that needs one.

**D17. Automatic sending is a queue of changed patients** (Phase 6): a server-only table with
one row per changed patient, found by a scan of `updated_at` (not written by each write path),
sent after a quiet period through the same per-patient send code, with retries. The Go
notifications server calls a "tick" route on the web app every 15 seconds with its service key
(`phases/phase-6-auto-send.md` → AD1–AD3).

**D18. The FHIR API is read-only and server-to-server** (Phase 7): SMART Backend Services
(`client_credentials` with a signed JWT, 5-minute tokens, `system/<Type>.rs` scopes) on its own
token route next to the FHIR routes, not inside the admin sign-in route (F16, Q129). Admins
register a client with its public key set, pasted or as a URL (Q130), the record types it may read
and which patients (all, or chosen missions). It reads what the file export holds, through the
same mappers, for the whole server, one patient's records, or one mission as a FHIR Group (Q136).
Records deleted outright leave a content-free deletion record (type, id, patient, mission, time),
and "changes since" exports list them as deleted (Q134). Detail: `phases/phase-7-fhir-api.md` →
RD1–RD22.

**D20. FHIR first; OpenEMR's own API only where FHIR can't write.** Notes (as documents) and
surgeries use OpenEMR's standard API (O11). Everything else uses FHIR. The two paths sit behind
one client, share one sign-in (the token asks for both sets of scopes), and are listed
separately in `support.ts` so the status page can say which path a record took. When OpenEMR
adds FHIR writes for these, the path changes in one place.

**D21. A small command line for the same exchange work** (Phase 8): `firstline`, one JS file
served by each server and shipped in the web image, calls the data-exchange routes with
5-minute tokens from a key an admin pairs from the web (export, import, OpenEMR or API clients
scopes). No
database access, no new job logic; the preview, undo and log rows are the web's. OpenEMR's side is
a printed recipe (settings as Docker variables or SQL), not a script that changes OpenEMR.
Detail: `phases/phase-8-cli.md` → CD1–CD14.

**D19. Every exchange action is logged** in `data_exchange_log`: who, what (export, import,
undo, connect, send), which connection, counts, when. No patient content in the log.

## Data model

### Synced (clinical)

`patient_list_items` (Phase 1; synced to phones from Phase 5):

| Column | Notes |
|---|---|
| `id`, `patient_id` | uuid; cascade on patient delete |
| `kind` | `problem`, `surgery`, `family_history`, `allergy`, `medication` |
| `text` | required; what the person typed |
| `code_system`, `code`, `code_display` | optional; system is a FHIR URI |
| `status` | `active`, `inactive`, `entered_in_error` (inactive = resolved problem, stopped medicine) |
| `start_date`, `end_date` | optional dates: onset / done / started, and resolved / stopped |
| `reaction`, `severity` | allergies only |
| `dose_text` | medicines only |
| `relation` | family history only |
| `note` | optional |
| `source` | `clinician`, `patient`, `legacy_text`, `legacy_app`, `import` |
| `recorded_by_id`, `recorded_by_name` | user if known; name snapshot (imported authors live here) |
| `created_at`, `updated_at` | |

"No known allergies" is a row (`kind = allergy`, a reserved internal code), not an empty list.

`patient_encounters` (visits; Phase 4, D14; synced in `clinical_lists`, Q88):

| Column | Notes |
|---|---|
| `id`, `patient_id` | uuid; cascade on patient delete |
| `class` | `AMB` in person, `VR` video, `HH` home, `FLD` field (FHIR v3 ActCode) |
| `status` | `planned`, `in_progress`, `finished`, `cancelled`, `entered_in_error` |
| `start_at`, `end_at` | timestamps; `end_at` optional |
| `reason_text`, `note` | optional |
| `mission_id` | optional; set null when the mission goes |
| `video_call_session_id` | unique: one visit per call; set null when the call goes (calls aren't in backups, Q83) |
| `source` | `clinician`, `video_call`, `import`, `legacy_visits` |
| `recorded_by_id`, `recorded_by_name` | as on list items |
| `created_at`, `updated_at` | |

`patient_observations` (vitals and lab results; Phase 4; synced in `clinical_lists`):

| Column | Notes |
|---|---|
| `id`, `patient_id` | uuid; cascade on patient delete |
| `encounter_id` | the visit; cascade. Null only for imported labs without a visit |
| `category` | `vital_signs`, `laboratory` |
| `code_system`, `code`, `code_display` | LOINC when known (`packages/shared/src/visits/vitals.ts`) |
| `text` | required; the label as shown |
| `value_num`, `unit` | number and UCUM unit as entered (`Cel`, `[degF]`, `kg`, `[lb_av]`, …) |
| `value_text` | qualitative results (type and screen, COVID, urinalysis) |
| `components` | jsonb; blood pressure as `[{code, value, unit}]` (D14) |
| `reference_range_text` | optional |
| `effective_at` | when measured |
| `status` | `final`, `amended`, `entered_in_error` |
| `note`, `source` (`clinician`, `import`, `legacy_visits`), `recorded_by_id`, `recorded_by_name`, `created_at`, `updated_at` | |

`notes.encounter_id` and `rx_orders.encounter_id` (optional, set null) point at a visit. The old
`visits` table and its `covid_test` type are dropped by the Phase 4 migration after its rows (none
expected) are copied (Q87).

Changes to `patients`: `mrn` (unique, per-server sequence, filled for existing patients in
creation order; adding it re-sends each patient row to phones once), gender values aligned (F6).
The six old text columns stay until Phase 5b (D5).

### Server-only (never in sync rules)

| Table | Phase | Purpose |
|---|---|---|
| `external_identifiers` | 0 | `resource_type`, `local_id`, `system` (other server's base URL), `external_id`, `external_alt_id` (OpenEMR's numeric id, needed by its own API), `external_version`, `created_by_job_id`, `last_synced_at` |
| `data_exchange_log` | 0 | D19 |
| `fhir_jobs` | 2 | `kind` (export_all, import_file, pull, send), `status`, `cursor`, counts, `report` json, `file_key`, `connection_id`, `created_by` |
| `imported_practitioners` | 2 | `source_system`, `source_id`, `name`, `role`, `email`, `phone`, `record_count`, `linked_user_id` |
| `fhir_connections` | 3 | `base_url`, `client_id`, encrypted key and refresh token, `server_version`, `last_ok_at`, `last_error` |
| `code_concepts` | 1 | `system`, `code`, `display`, search index. Replaces `icd10_codes` (D16) |
| `rx_order_items` | 4 | One row per prescribed drug (D15): `rx_order_id`, `patient_id`, `position` (index in the JSON), `medication_text`, optional code, `dosage`, `frequency`, `diagnosis_text`. No status column: it comes from the order. In server backups; restore rebuilds it from the JSON when a backup lacks it (Q71) |
| `fhir_auto_send` | 6 | Automatic sending settings and state, one row per connection (cascade; no row = off): mode, missions, pause reason, quiet period, scan mark, lease, ticker last seen (D17) |
| `fhir_outbox` | 6 | One row per changed patient: state, first and last change, due time, patient lock, last result (content-free). Not backed up (D17) |
| `fhir_api_clients` | 7 | `name`, key set (pasted `jwks` or `jwks_url`), `resource_types`, `patient_scope` and `mission_ids`, `bulk_allowed`, rate bucket, `revoked_at`. Not backed up (Phase 7 → RD14) |
| `fhir_api_tokens`, `fhir_api_assertions`, `fhir_api_usage` | 7 | Hashed 5-minute tokens; used `jti`s; request counts per client and hour (no patient ids). Not backed up |
| `fhir_deleted_resources` | 7 | One row per record deleted outright that the API served: resource type, id, patient id, the patient's mission, time; no content. Written in the deleting transaction; kept 365 days; not backed up (Phase 7 → RD18, RD22) |
| `cli_keys`, `cli_tokens`, `cli_assertions` | 8 | Command-line keys (admin, name, scopes, public key, expiry, pairing code hash, revoked); hashed 5-minute tokens; used `jti`s. Not backed up (`phases/phase-8-cli.md` → Data model) |

### Checklist for every new table

Decide each of these in the phase that adds the table, and say so in the phase's log entry:
migration + `_journal.json`, baseline (`pnpm db:baseline`), `TABLE_COLUMN_MAPS` and restore
(F12), sync rules + `powerSyncSchema.ts` + upload route (synced tables only, F9), patient delete
cascade, `seed-demo.ts`, PDF export, FHIR mapper, `support.ts` (D11).

## Flows

**Export (C1)**

```
Chart → Export → FHIR → GET /api/patient/{id}/export/fhir     (same check as the PDF export route)
  → Bundle (type collection) → download .json
Admin → Data exchange → Export all → fhir_jobs(export_all) → NDJSON per resource type
  → object storage → signed link (1 h)
```

**Import (C2)**

```
Admin → Data exchange → Import
  (a) upload a Bundle, NDJSON or zip          (b) Pull from the connected OpenEMR ($export)
  → fhir_jobs → parse → preview: new / matched / possible duplicate / skipped, with reasons
  → admin confirms → write in batches (D8) → report → [Undo this import]
```

Matching: an `external_identifiers` hit wins. Otherwise same name and date of birth is a
"possible duplicate" the admin resolves; nothing merges on its own. A row edited in Firstline
since its last import is not overwritten (reported as "changed here, kept").

**Send (C3)**

```
Admin → Data exchange → Send to OpenEMR → pick patients or a mission
  → readiness check (O3) → fhir_jobs(send)
  → per patient, in order: Patient → problems, allergies, medicines, medicine orders (FHIR)
      → surgeries, then finished notes as documents (OpenEMR's own API, D20)
  → no external id: POST, store the returned id   |   has one: PUT
  → notes: skip when a document with that note's file name is already there
  → 4xx: record the reason, move on   |   5xx / network: retry with backoff
  → per-patient result list
Phase 6: the same path per patient, started by the queue of changed patients instead of a click.
```

**FHIR API (C4)**

```
Client → POST /api/fhir/auth/token (client_credentials + signed JWT) → 5-minute token (system/*.rs)
Client → GET /api/fhir/metadata | /api/fhir/{Resource}/{id} | /api/fhir/{Resource}?patient=…
       | /api/fhir/$export → poll /api/fhir/bulk/{job} → NDJSON files
```

## Admin and user experience

- **Chart (web, then phone):** sections Problems, Surgeries, Family history, Allergies,
  Medicines. Add = type text; optional code search under the field (ICD-10 on problems at
  first). Rows from old text carry a small "from old record" label. Removing a row asks for
  confirmation and keeps it as `entered_in_error`. The record number shows in the chart header.
- **Intake form (patients):** allergies and current medicines become "add another" lists of
  plain text. No codes for patients. New strings need translating into the form's languages.
- **Export dialog:** a FHIR option beside the PDF modes, with the same "treat as patient data"
  warning.
- **Admin → Data exchange** (new section):
  - Export all.
  - Import: file or pull, preview, report, undo.
  - OpenEMR connection: setup steps, status, last pull, last send, failures with reasons, and
    "not sent" read from `support.ts`.
  - People from OpenEMR: read-only list (name, role, email, record count).
  - API clients (Phase 7).
  - Command-line keys (Phase 8).
- **Deliberately not there:** bulk code editing, choosing fields to send, automatic patient
  merging, adding imported people as users, deleting anything in OpenEMR.

## Edge cases

**Identity and matching**

| Case | Handling | Phase |
|---|---|---|
| Same import run twice | `external_identifiers` match: update or skip, no new rows | 2 |
| Patient already typed into Firstline | Name + DOB match is flagged; admin picks merge or new | 2 |
| Imported row later edited in Firstline, then re-imported | Kept; reported as "changed here" | 2 |
| Same person in two imports | `imported_practitioners` matched on source id, then email | 2 |
| Imported person is invited and signs up | Row links to the new user; old records keep the stored name | later |
| Record changed in OpenEMR between two sends | Admin is told before overwrite (D10) | 3 |
| Patient deleted in Firstline after sending | Not deleted in OpenEMR; status page notes it | 3 |
| Two Firstline servers send to one OpenEMR | `system` in `external_identifiers` is per server; duplicates are possible; documented, not solved | 3 |

**Data fidelity**

| Case | Handling | Phase |
|---|---|---|
| Uncoded entry | `code.text` only; valid FHIR; OpenEMR stores the title (O4) | 2 |
| Old text field holds several items | Split one row per line at migration (confirm today's separators first); rows keep the "from old record" label | 1 |
| Text over 255 characters sent to OpenEMR | Title cut at 255, full text in the note | 3 |
| Problem with no start date sent to OpenEMR | Send the date it was recorded in Firstline, with the note "start date unknown; date recorded" (Kyle) | 3 |
| Patient missing name, sex or DOB, or a 1-letter last name | In file export; "not ready to send" with the reason | 3 |
| DOB timestamp near midnight | Export rounds to the nearest UTC midnight (the UTC date would lose a day east of Greenwich); unit tested with both writers' formats | 0 |
| Codes from systems we don't load (SNOMED) | Kept as system + code + display; shown as text | 2 |
| Gender `other` / `unknown` from OpenEMR | Stored after Phase 1 aligns the values; old app shows it blank (check) | 1 |
| OpenEMR data with no home yet (vitals, visits, labs, notes before Phase 4) | Skipped and counted in the report; a later re-import picks it up | 2 |
| Reported medicine would appear as a prescription in OpenEMR | Checked (V3): it would. Sent through OpenEMR's own medication list instead (Q19) | 3 |
| Backup made before Phase 1 restored | Text becomes `legacy_text` rows after restore by the same rule as the migration; record numbers drawn in creation order (F12) | 1 |
| Restored record number already used on this server | That patient gets the next number; the sequence moves past the highest | 1 |
| Phone backup (no list table until Phase 5) | Rows rebuilt from the summary text: codes, notes and entered-in-error rows are lost | 1 |
| The same line twice in an old field, differing only in case or spacing, or a medicine in both current and previous | One row (the first; current wins), at migration, restore and from old apps alike | 1 |
| Medicine-order line without a uuid id | Derived id from the order and line position; it changes if the order is edited, so Phase 3 treats such lines as new on change | 2 |
| Surgery from OpenEMR without a title (V17) | Kept as "Surgery (name not in the file)" with its date | 2 |
| Two incoming patients chosen to merge into the same Firstline patient | The second fails as a link conflict and is reported; nothing merges twice | 2 |
| Imported record already on the chart (merged patient) | Skipped as matching | 2 |
| Family history, labs, social history | Exported to files. Labs aren't sent (O6). Family history and smoking, drinking and other drugs go to OpenEMR in one "Firstline summary" text document per patient, in the notes' category (O5, O6; Kyle, Q17) | 2, 3 |
| Firstline summary unchanged since the last send | No upload; reported "unchanged". A change in any line sends a new dated copy (`Firstline summary <date> v<n>.txt`); earlier copies stay (O11). The content hash is the link's version | 3 |
| Patient with no family or social history | No summary document. One whose history was all removed after a summary went gets one last copy saying so | 3 |
| Summary upload interrupted after OpenEMR stored it | A pending link with the planned file name is written first; the next try finds the file by name and links it, so no second copy | 3 |
| Note edited after it was sent | Uploaded again as a new version (`… v2.txt`); the old document stays in OpenEMR (O11) | 3 |
| Draft note | Never sent or exported | 2, 3 |
| Call transcript (machine-written, unreviewed) | Exported and sent like other notes, labelled as an unreviewed machine transcript in the file name and first line, so nobody in OpenEMR reads it as a clinician's note | 2, 3 |
| The document category is missing in OpenEMR, or text uploads are switched off there | Setup check names the OpenEMR setting; notes show "not sent" with that reason | 3 |
| Note text in Arabic or another non-Latin script | Uploaded as UTF-8; check it reads correctly in OpenEMR (V14) | 3 |
| A mission medicine order would look like a pharmacy prescription in OpenEMR | It is a doctor's order, so that is accurate; the category marks it as given at the clinic | 3 |
| Rows in the old `visits` table (none expected) | The Phase 4 migration copies each into a finished in-person visit (same id) with one observation per filled column: blood pressure `120/80` becomes two components, other text stays text, no units (the old table stored none), the Hgb/Hct number stays uncoded, lab report file links aren't carried (Q84). Then the table is dropped (Q87). Tested with `lib/visits/legacy.ts` as the expectation | 4 |
| Prescription lines in files exported before Phase 4 | Each `rx_order_items` row keeps the id the line had (uuid v5 of `<order>:<index>`), so those files still match | 4 |
| Prescription line with every field empty, or not an object | No item row; the other lines keep their index and id | 4 |
| Call transcript note at migration | Tied to its call's visit when the call belongs to the same patient; otherwise left without a visit (never guessed) | 4 |
| Visit removed (`entered_in_error`) | Leaves phones with its row; the server keeps it. Its vitals and labs are removed with it; Undo within 20 minutes (Q95) brings back the visit and only the readings removed with it | 4 |

**Privacy and data leaving the server**

| Case | Handling | Phase |
|---|---|---|
| Sending health data to another server | Admin-only; explicit connect step naming the server; HTTPS; logged (D19) | 3 |
| Server address rules | D12 | 3 |
| Export file on disk | Same warning as PDF; bulk links expire after 1 h | 2 |
| Uploaded import file | Kept in object storage only while the job needs it; deleted at the end or after 7 days | 2 |
| Error messages from OpenEMR containing patient text | Stored on the job, shown to admins only, never in server logs | 3 |
| Telegram ids, access hashes, invite tokens | Never in any export | 2 |
| Privacy policy and "what leaves your server" page | New recipient: draft wording for Kyle; never edit legal text unasked | 3 |
| API client key leaked | Revoke in admin; tokens last 5 minutes | 7 |
| Who may register an API client from the command line | Only a key with the `api-clients` scope, never ticked by default; `--all-patients` and revoking ask first (`--yes` without a terminal); a private key file is refused before sending (Kyle, 2026-12-15) | 8 (follow-ups) |
| Automatic sending or disconnect from a script | Scope `openemr`; turning on, widening and disconnecting name the server and ask, as the web's confirm (`--yes` without a terminal); same checks and log rows as the web (Kyle, 2026-12-15) | 8 (follow-ups) |

**Import side effects**

| Case | Handling | Phase |
|---|---|---|
| Notifications | None per patient; one summary to admins (D8) | 2 |
| Thousands of patients reaching every phone | Preview shows the count and a measured size estimate; it warns, never blocks (Kyle). The real fix is the planned "which patients each phone keeps" work | 2 |
| Where imported patients land (mission, status) | The admin picks a mission for the run, or none; status and priority keep today's defaults (Kyle) | 2 |
| Where pulled patients land | The same choice and rule as a file import: patients the pull creates get the chosen mission (or none); matched patients keep theirs. The preview repeats it (Kyle, Q55) | 3 |
| Wrong file imported | Undo removes what the run created and nobody edited since | 2 |
| Job interrupted by a deploy | Resumes from its cursor (D7) | 2 |

**Connection and delivery**

| Case | Handling | Phase |
|---|---|---|
| OpenEMR older than 8.5 | Pull works; send is refused with the version it found | 3 |
| FHIR API or system scopes switched off in OpenEMR | Setup check names the OpenEMR setting to turn on | 3 |
| Refresh token revoked | Connection shows "sign in again"; sending pauses | 3 |
| Send interrupted after OpenEMR answered, before the id was stored | A pending link is written first; the next send looks the record up before creating, and leaves it "failed, check OpenEMR" when it can't tell | 3 |
| A token without a resource's scope | OpenEMR answers 401, the same as an expired sign-in; shown as "sign in again or check the client's scopes" | 3 |
| OpenEMR with a self-signed certificate on a private network | Refused, with a reason naming the switch below; only a localhost test server outside production skips the check (Q35) | 3 |
| OpenEMR with a certificate from the organization's own CA | The admin turns on "This server uses our own certificate authority" and pastes the CA certificate (PEM: CA:TRUE, not expired, at most 5, no keys). Stored on `fhir_connections.ca_certificate`; added to the default roots for that connection's requests only, never process-wide and never with verification off. For a self-signed server certificate use the trusted-certificate option (Q35). Admin only, logged (D19); disconnect clears it; not in backups (Kyle, Q54) | 3 |
| OpenEMR with a self-signed certificate on a private network | The admin turns on "Trust this server's certificate", presses Check certificate (TLS handshake only; the URL rules apply), compares the SHA-256 fingerprint and confirms (fetched again on save; refused if it changed). Every request needs an exact match, the host name and valid dates; otherwise nothing is sent and the reason reads "The server's certificate changed. Check it again." The status warns 14 days before expiry. Never together with an own CA; admin only; logged with the fingerprint only (D19); disconnect clears it (Kyle, Q35) | 3 |
| A row unchanged since its last send | Not sent again; reported "unchanged" | 3 |
| A later pull with nothing new in OpenEMR | The pull ends as done ("Nothing changed in OpenEMR since the last pull") | 3 |
| A pull undone | The last pull time goes back, so the next pull asks for that data again | 3 |
| Medicines on a later pull | OpenEMR's export carries none (V16): Firstline asks per patient, for new patients and for patients already linked, keeping only medicines changed since the last pull | 3 |
| The same OpenEMR's patients imported by file and then pulled | They don't match each other (a file has no server address), so they show as possible duplicates to merge (Q37) | 3 |
| A sent medicine or surgery later marked entered in error | Medicine: given an end date (OpenEMR's list doesn't store comments). Surgery: its title starts "Removed in Firstline (entered in error):". Neither is deleted (Q38) | 3 |
| A wrong document category | OpenEMR accepts the file but files it nowhere; the next send reports the category as missing | 3 |
| iPhone photo (HEIC/HEIF) among OpenEMR documents | Converted to JPEG when the import or pull is planned; stored as a JPEG patient file and counted in a report note. One that can't be decoded (or is over 50 MP) is left out with "An iPhone photo (HEIC) that couldn't be converted to JPEG" (Q104) | 4 |
| OpenEMR shows one SpO2 under two Observation ids (V27) | Import matches the valued one to the sent reading by visit, code pair and second, so a pull after a send doesn't add it again | 4 |

**Automatic sending (Phase 6)**

✓ after a package letter: built and tested in that package (log.md). D is the end-to-end test.

| Case | Handling | Phase |
|---|---|---|
| OpenEMR down for a day | Connection backoff 30 s doubling to 1 h; the scan keeps finding; on return the queue drains oldest first, each patient in its usual order | 6 (A ✓) |
| Edited twice before a send | One queue row per patient; the send reads the latest rows | 6 (A ✓) |
| Edited without a break for over an hour | Sent one hour after the first change anyway (Q113); later edits wait their own 15 minutes | 6 (A ✓) |
| Edited while being sent | Stays waiting with a new quiet period; sent again; what was already sent reads as unchanged | 6 (A ✓) |
| Note edited several times in a few minutes | One upload after the quiet period, not one per save | 6 (A ✓) |
| Changed in OpenEMR since the last send | Not overwritten; patient under "Needs attention"; an admin sends by hand, choosing overwrite there (Q114) | 6 (A ✓, C ✓) |
| Patient imported from a file, never sent | Not created automatically: listed "came from a file; send by hand after checking" (Q111) | 6 (A ✓) |
| Patient pulled from this OpenEMR, then changed here | Only the Firstline-made records are sent; the patient and its OpenEMR records are never written (D10) | 6 (A ✓) |
| Patient not ready (no sex or full birth date) | Waits as "not ready"; sent at its next change once ready | 6 (A ✓) |
| Turned on with existing patients never sent | The admin is asked: send them now as a normal send run, or only changes from now on (Q112, Q126) | 6 (C ✓) |
| Patient leaves a chosen mission | No longer sent; what was sent stays in OpenEMR | 6 (A ✓) |
| Patient deleted in Firstline | Queue row goes with it; OpenEMR keeps the patient | 6 (A ✓) |
| Note deleted outright after it was sent | Nothing in OpenEMR (Q119) | 6 (A ✓) |
| Call transcript saved after a call | Sent after the quiet period like other notes, labelled unreviewed (Q121) | 6 (A ✓) |
| Sign-in revoked or expired | Paused "sign in to OpenEMR again"; signing in clears it; nothing lost | 6 (A ✓) |
| Trusted certificate changed or expired | Paused with the Q35 / Q91 reason; checking it again clears it | 6 (A ✓) |
| Manual send and automatic sending on the same patient | One waits for the other (patient lock); no duplicate | 6 (A ✓) |
| Two web containers during a deploy | One tick at a time (lease) | 6 (A ✓) |
| New web, old notifications server (or none) | No ticks: the card says the background sender isn't running; the open page sends | 6 (B ✓, C ✓) |
| Old web, new notifications server | Tick route 404: the ticker waits 5 min, logs once | 6 (B ✓) |
| Backup restored while on | Paused "a backup was restored" until an admin resumes (Q117); resuming asks the Q112 question again, since restored rows keep their old times (Q128) | 6 (A ✓, C ✓) |
| Paused or unable to reach OpenEMR for 24 hours | One in-app notice to admins per episode (Q118) | 6 (A ✓) |
| Disconnect | Settings and queue removed; reconnecting starts with automatic sending off | 6 (A ✓) |
| Turned off with patients waiting | Waiting rows dropped; on again means changes from then on | 6 (A ✓, C ✓) |
| Pull or file import brings in 1,000 patients while on | Found by the scan; patients pulled from this OpenEMR send nothing back; file-imported ones aren't created | 6 (A ✓, D) |
| Phone edits made offline, uploaded hours later | Found when they reach the server; quiet period from then | 6 (A ✓) |
| A write that forgets to set `updated_at` | Missed, as by a manual send; P6-A audits the write paths and fixes them | 6 (A ✓) |

**Phone app and lifecycle**

| Case | Handling | Phase |
|---|---|---|
| Old app edits an old text field | New lines become rows; missing lines come back (D5) | 1 |
| Old app sends a patient with the old fields on create | Same bridge | 1 |
| Phone offline, edits a list item, reconnects after a web edit | Last write wins per row, as for notes | 5 |
| Restore from a backup taken before Phase 1 | Restore runs the same text → rows conversion | 1 |
| New synced table without an upload route | A test fails: every synced table must have one | 5 |
| A draft holds a surgery date or a family relation | Kept in the draft text as a tag at the end of the line ("Appendectomy [date: 2019-04-01]", "Diabetes [relation: Mother]"); drafts without tags load as before. Publish uses the same shared conversion as a direct create on web and phone | 5 (Q68) |
| An old phone build uploads "Unknown" allergies or "None" medicines | The server bridge applies the CSV rule: no row; "No allergies" stays the no-known-allergies row | 5 (Q46) |
| Visits and observations reach phones | In the `clinical_lists` bucket (Q88): phones download that bucket once more; older builds are expected to ignore tables they don't know (Q50; P4-E checks an old build). Read-only on the phone until P4-E | 4 |
| Visits in backups; video calls aren't (Q83) | Visits and observations are in clinical backups, item rows in server backups. A restored visit keeps class video; its call link is cleared when the call isn't there (P4-A) | 4 |
| Phone backup before the phone has the visit tables | Recorded as 0 rows, as for list items before Phase 5 | 4 |
| Organization published its own staff terms without the code list notices | The admin dashboard shows each admin a one-time reminder (closing it is kept in that browser); its text comes from the built-in terms (Q107) | 4 |

## Phases

Detail and work packages are in [`phases/`](phases/). Order for one agent working alone:
0, 1, 2, 3, 5, 4, 6, 7, 8. With several agents, lanes can overlap:

```
0 Groundwork ─► 1 Lists (server + web) ─► 2 File export/import ─► 3 Connect, pull, send ─► 6 Automatic sending
                        │                         └──────────────► 7 Read-only API ─► 8 Command line
                        ├─► 5 Phone app ─► 5b Drop old columns
                        └─► 4 Visits, vitals, labs, prescriptions as rows (phone part needs 5)
```

| Phase | Delivers | Needs Kyle |
|---|---|---|
| 0 | Test OpenEMR on this Mac, FHIR core library, checks of every OpenEMR finding, docs overview page | — |
| 1 | History, allergies and medicines as lists on web; record number; ICD-10 search that works on a new install; old phone builds still work | Wording of new intake strings in 8 languages |
| 2 | Chart and all-chart FHIR export; file import with preview and undo; People from OpenEMR | — |
| 3 | Connect an OpenEMR server; pull patients; send picked patients with their lists, medicine orders and notes | Privacy wording; a real OpenEMR to try, if one exists |
| 4 | Visits, vitals, labs and prescriptions as rows, and in export, import and send; notes tied to their visit | — |
| 5 | Lists on the phone; then the old columns are dropped | TestFlight build |
| 6 | Changes sent to OpenEMR automatically | — |
| 7 | Read-only FHIR API with registered clients | — |
| 8 | `firstline` command line: export, import, jobs, OpenEMR pull and send; the OpenEMR setup recipe | Q142–Q150 (defaults set) |
| Later | Inviting imported staff | Prototype with Kyle first |

## Coordinating with other work

- `main` deploys docs, site and web on push. This work lives on the `openemr` branch until Kyle
  merges a phase.
- `docs/features/on-demand-admin-tools/` in the main checkout is another thread's untracked plan.
  Leave it alone.
- `~/ws/firstline-emr-staff-bot` has an uncommitted edit to `apps/docs/CLAUDE.md`. Any change to
  that file here goes through `docs-section.md` → "Changes to agent guides" first.
- App invite links (`docs/features/app-invite-links-plan.md`) is the base for inviting imported
  staff later. Read it before prototyping.
- The roadmap already plans "choose which patients each phone keeps", and Kyle intends to do it
  (a doctor must still get a patient triage assigns to their specialty). If that lands first,
  the `clinical_lists` bucket (D13) follows its rules instead of syncing everything. This plan
  doesn't attempt it.
- Phase checks run on Kyle's test install (`agents.md` → Where to test). It is shared with other
  threads: say in `log.md` when you deploy a branch to it and when you are done.
- Don't hard-code migration numbers. The last one on `main` when this was written is 0052.

## Decisions from Kyle

| Question | Decision | Date |
|---|---|---|
| What should compatibility cover? | All four: export, import, send to OpenEMR, read API | 2026-12-12 |
| Replace the free-text history, allergy and medicine fields with lists? | Yes | 2026-12-12 |
| Code lists | ICD-10, RxNorm and LOINC only; codes optional | 2026-12-12 |
| Billing and insurance | Not needed | 2026-12-12 |
| Record number on patients | Yes, a short per-server number on the chart | 2026-12-12 |
| Imported doctors and nurses | Names stay on the charts they wrote; listed in the admin dashboard so an admin can choose to invite them; never added automatically; invite flow prototyped later | 2026-12-12 |
| Priority | Patients moving both ways between Firstline and OpenEMR first | 2026-12-12 |
| How to build it | Several agents, one step at a time, long runs overnight are fine | 2026-12-13 |
| Diagnosis, ICD-10, smoking, drinking on the patient row | Keep them there for now. The ICD-10 code tables can be reworked freely | 2026-12-13 |
| Problem with no start date, sent to OpenEMR | Send the date recorded, with a note that the real start is unknown | 2026-12-13 |
| Notes to OpenEMR | Notes matter: upload each one as a document | 2026-12-13 |
| Where imported patients land | Admin picks a mission (or none) per run; default status and priority; one summary notice | 2026-12-13 |
| Large imports and phones | Warn, don't block. Limiting which patients a phone holds is separate, later work | 2026-12-13 |
| Which ICD-10 | The same one OpenEMR uses (ICD-10-CM) | 2026-12-13 |
| OpenEMR versions | Older (7.x) for pulling; 8.5 or newer for sending | 2026-12-13 |
| Video calls | Each call creates a visit record | 2026-12-13 |
| Who may export one chart as FHIR | Whoever can export the PDF; everything else admin-only | 2026-12-13 |
| Publishing the docs overview page | Stays on the `openemr` branch until Kyle says | 2026-12-13 |
| Automatic sending | Off by default; admin chooses all patients or chosen missions | 2026-12-13 |
| Record number format | A counting number per server with leading zeros (`000123`) | 2026-12-13 |
| Mission medicine orders | Make them part of the exchange | 2026-12-13 |
| Standard codes | Use what other systems use wherever it costs nothing; no paid licences | 2026-12-13 |
| Where to test | The web app, the plugged-in Pixel, the iOS simulator, and the test install on Kyle's test server | 2026-12-13 |
| Merging | A phase is ready to merge when its checks pass on the test install; nothing is merged without Kyle | 2026-12-13 |
| Call transcripts | Send them to OpenEMR too. The aim is to send as much data as possible | 2026-12-13 |
| The test install's data | Nothing on it is real; redeploy and seed freely | 2026-12-13 |
| Docs | Add an OpenEMR compatibility section to the docs app, including what is being built | 2026-12-13 |
| Automatic sending: who and when | Never-sent patients are created when they change and are ready, never file-imported ones; sent after 15 quiet minutes, at most 1 hour after the first change; turning it on asks whether to send existing patients now or only changes (Q111–Q113) | 2026-12-14 |
| Automatic sending: safety | Never overwrites a change made in OpenEMR (Needs attention instead); paused after a backup restore until an admin resumes; one notice after 24 hours stuck; one log row per patient; the notifications server keeps it going (Q114–Q118) | 2026-12-14 |
| Automatic sending: what goes | Deleted notes leave nothing in OpenEMR; transcripts go labelled unreviewed; "What leaves your server" gains "or automatically after each change", published with the Phase 6 docs (Q119–Q121) | 2026-12-14 |
| Automatic sending: the "send existing" run and restores | The run takes patients in scope never sent to this server, ready, and not imported from a file; the automatic sender steps it too, after waiting changes; resuming after a restore asks the "send existing patients?" question again (Q126–Q128, defaults confirmed) | 2026-12-14 |
| FHIR API (Phase 7) | Its own token route; keys pasted or as a URL; new clients start at chosen missions, "All patients" asks to confirm; staff names and care teams unticked by default; counts only, no patient ids; files kept 24 hours; 300 requests a minute, 30 sign-ins, 1 export per client and 2 per server; a "What leaves your server" row Kyle reviews after (Q129–Q133, Q135, Q137, Q138, defaults confirmed) | 2026-12-14 |
| FHIR API: deletions and missions | "Changes since" exports list records deleted outright; a mission can be exported on its own as a FHIR Group (Q134, Q136) | 2026-12-14 |

## Tracking

| Phase | Status | Branch |
|---|---|---|
| 0 Groundwork | Done (2026-12-13) | `openemr` |
| 1 Clinical lists (server, web) | Done (2026-12-13); ready for Kyle to merge | `openemr` |
| 2 File export and import | Done (2026-12-13); ready for Kyle to merge | `openemr` |
| 3 Connect, pull, send | Done (2026-12-13), Q17 pending; ready for Kyle to merge | `openemr` |
| 4 Visits, vitals, labs, prescriptions | Done (2026-12-14); ready for Kyle to merge | `openemr` |
| 5 Phone app (+ 5b drop old columns) | Built and checked (2026-12-13); waits for Kyle's TestFlight build; 5b waits for Kyle | `openemr` |
| 6 Automatic sending | Done (2026-12-14): P6-0, A to E merged; phase-6.ts 20/20 twice locally, 18/18 on t2; checks green. Open: the person checks in testing.md (deploy overlap, card on t2) | `openemr` |
| 7 Read-only FHIR API | Done (2026-12-14): P7-0, A to F merged; phase-7.ts 19/19 twice on the lead server (20/20 twice with a key set URL on the integration stack), 19/19 on t2 over HTTPS; checks green. Open: an outside bulk client, two web containers sharing limits (testing.md) | `openemr` |
| 8 Command line (`firstline`) | Done (2026-12-15): P8-0, A to G and follow-ups merged; phase-8.ts 38/38 twice; phase-8-test-install.sh 11/11 on t2; CLI export across two t2 redeploys (11/11 complete); checks green | `openemr` |
| Later: inviting imported staff | Prototype | |

**Come back to** (parked on purpose; the lead raises each one at the point named):

| What | When | How |
|---|---|---|
| Q17: one "Firstline summary" document per sent patient for what OpenEMR can't take as records (family history, smoking, drinking, other drugs) | Phase 3 phase check, once note documents can be seen in OpenEMR | Show Kyle the screenshots and ask. Phase 3 stays "done, Q17 pending" until he has answered; later phases go on |

**Next task:** Phase 7: P7-0 merged; P7-A to P7-D run in parallel (`phases/phase-7-fhir-api.md`),
then P7-E/F and the Phase 7 check. Then Phase 8, P8-0 (`phases/phase-8-cli.md`), after the IT admin
guide. Phase 5 waits for Kyle's TestFlight build; 5b waits for Kyle.
