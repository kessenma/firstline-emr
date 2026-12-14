# FHIR mapping

The contract between mappers, import, send and the docs. Change it here first, then in code.
The code version of the summary table is `apps/web/lib/fhir/support.ts` (D11).

Marks used below:

- **verify** = recalled or read from source, not yet seen working. Phase 0 (P0-B) checks these
  against the test server and replaces the mark with the result and date.
- "OpenEMR" columns come from the source at `~/ws/openemr` (master `e2066ce`). Re-check on the
  8.6.0 release image; master may be ahead of the release.

## What moves

| Firstline record | FHIR resource | File export | Import | Send to OpenEMR | Phase |
|---|---|---|---|---|---|
| Patient (demographics, record number) | Patient | yes | yes | yes, if ready (see rules) | 2, 3 |
| Problem (`kind = problem`) | Condition | yes | yes | yes | 2, 3 |
| Diagnosis + ICD-10 on the patient row | Condition | yes | no (imports become problems) | yes | 2, 3 |
| Chief complaint on the patient row | Condition (health-concern) | yes | no (health concerns become problems) | yes, in the "Firstline summary" document (V10: OpenEMR would file a health concern as a problem; Q17) | 2, 3 |
| Allergy | AllergyIntolerance | yes | yes | yes | 2, 3 |
| Medicine the patient takes | MedicationRequest (reported) | yes | yes | yes, through OpenEMR's own medication list (O7, V3; Q19) | 2, 3 |
| Surgery | Procedure | yes | yes | yes, through OpenEMR's own API (O11) | 2, 3 |
| Family history | FamilyMemberHistory | yes | from other systems; OpenEMR has none | yes, in the "Firstline summary" document (O5: no family history record there; Q17) | 2, 3 |
| Smoking, drinking, other drugs | Observation (social-history, text value) | yes | no | yes, in the "Firstline summary" document (O6: refused as records; Q17) | 2, 3 |
| Note (finished) | DocumentReference (text) | yes | yes, clinical notes; documents on pull only | yes, as a document through OpenEMR's own API (O11, D6) | 2, 3, 4 |
| Call transcript | DocumentReference (text), marked as a transcript | yes | no | yes, as a document labelled "machine transcript, not reviewed" (D6) | 2, 3 |
| Care team | CareTeam (names and roles as text) | yes | no | no | 2 |
| Prescription | MedicationRequest (order), one per drug | yes, one order per drug | no (imported prescriptions become medicines; Q78) | yes, one per drug through OpenEMR's prescription API (Q109), tied to its visit when the visit was sent | 2, 4 |
| Visit | Encounter | yes | yes | yes, finished and in-progress visits | 4 |
| Vitals | Observation (vital-signs) | yes | yes | yes, inside their visit, no BMI (O6) | 4 |
| Labs | Observation (laboratory) | yes | yes | yes, as one text document per visit (O6: refused as records; Q76) | 4 |
| Organization, missions | Organization, Location | yes | no | no | 2 |
| Staff | Practitioner | yes (name only) | to `imported_practitioners` | never (D9) | 2 |
| Mission medicine order line (`med_orders`) | MedicationRequest (order, given at the clinic) | yes | no (imported orders become medicines) | yes | 2, 3 |
| Photos and other media | — | no | no | no | — |
| Telegram, video calls, staff chat | — | never | never | never | — |
| Status, priority, specialties, hospital, ambulation | — | no (Firstline-only) | mission picked by the admin; the rest default | no | — |

## Ids and identifiers

- Resource `id` = the Firstline row uuid. Resources built from a patient-row field use a
  stable derived id: uuid v5 of `<patient id>:<field>` (for example `:primary-diagnosis`,
  `:smoking`).
- Medicine-order lines use the line's `id` or `_id` when it is a uuid; otherwise uuid v5 of
  `<med_orders.id>:line:<index>` (the web writes `id`, the demo seed writes `_id` "1", "2", which
  repeat across orders). Care team: uuid v5 of `<patient id>:care-team`. Prescription lines
  have been rows since Phase 4 (`rx_order_items`); each row's id is uuid v5 of
  `<rx order id>:<index>`, the id files exported from the JSON array before Phase 4 already used,
  so those files keep matching. An edited prescription rewrites its rows: a removed line's id
  disappears (a sent one is cancelled at the next send).
- Visits and observations use their row uuid. Observations copied from the old `visits` table
  use uuid v5 of `<visit id>:legacy-visit:<column>`, and the visit keeps the old row's id.
- `Patient.identifier`: the record number, type `MR`, system `<server URL>/ns/mrn`. On import,
  OpenEMR's public id (`pubpid`) arrives the same way and is kept in `external_identifiers`.
- `meta.source` = the Firstline server URL. `meta.lastUpdated` = `updated_at`.
- References inside a Bundle are relative (`Patient/<id>`). When sending, they are rewritten to
  the other server's ids from `external_identifiers`.

A patient file from OpenEMR links through `external_identifiers` with resource type
DocumentReference; its local id (`patient_media.id`) is a uuid v5 of (job, DocumentReference, OpenEMR id).

## Field rules

### Patient

| Firstline | FHIR | Notes |
|---|---|---|
| `first_name`, `last_name` | `name[0].given[0]`, `.family`, `name[0].use` = `official` | Left out when empty. OpenEMR reads only the name with `use` official; without it a create is refused (V1) |
| `dob` | `birthDate` | Nearest UTC midnight of the stored timestamp (F6): recovers the date from both `YYYY-MM-DD` and a picker's local-midnight ISO (UTC-11 to UTC+12); unit tested in pinned time zones |
| `gender` | `gender` | `Male` → male, `Female` → female, other values → other, empty → unknown |
| `phone` | `telecom` (phone) | `countryCode` + `phoneNumber` joined |
| `email` | `telecom` (email) | |
| `city`, `country` | `address[0]` | |
| `language` | `communication[0].language.text` | Add a BCP-47 code only when the value is recognised |
| `mrn` | `identifier` | See above |
| Telegram ids, access hash | — | Never exported |

### List items

| Kind | Resource | Field rules |
|---|---|---|
| problem | Condition | `category` problem-list-item. `code.text` = text; `code.coding` when coded. `clinicalStatus`: active / inactive→resolved. `onsetDateTime` = `start_date`, `abatementDateTime` = `end_date`. `entered_in_error` → `verificationStatus` entered-in-error. `note` = note. |
| allergy | AllergyIntolerance | `code` as above. `reaction[0].manifestation[0].text` = reaction; `reaction[0].severity` = severity. "No known allergies" row → coding `http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips` `no-known-allergies` plus the text. HL7 owns that code and it is free. Many US systems expect SNOMED `716186003`: it is sent as the second coding, because the Global Patient Set holds every active International Edition concept free under CC BY-ND 4.0 since March 2026 (snomed.org/gps, checked 2026-12-13 by P2-A). Import recognises both. |
| medication | MedicationRequest | `intent` plan, `reportedBoolean` true, `medicationCodeableConcept` text + RxNorm when coded, `status` active / stopped, `dosageInstruction[0].text` = dose text, `authoredOn` = created date. |
| surgery | Procedure | `status` completed, `code` as above, `performedDateTime` = `start_date` when known. Sent to OpenEMR as a `surgery` list entry (title, optional date) instead, because it has no FHIR write for Procedure. |
| family_history | FamilyMemberHistory | `status` completed, `relationship.text` = relation (or "unknown"), `condition[0].code.text` = text. |

`recorded_by_name` goes in `recorder.display` (Condition, AllergyIntolerance),
`requester.display` (MedicationRequest) or `recorder.display` (Procedure: who recorded it, not
who operated, so not `performer`). No Practitioner
reference is required anywhere.

### From the patient row

| Field | Resource | Notes |
|---|---|---|
| `diagnosis`, `icd10` | Condition, problem-list-item | `code.text` = diagnosis; coding with system `http://hl7.org/fhir/sid/icd-10-cm` when `icd10` is set (O12) |
| `chief_complaint` | Condition, category health-concern | In files as a Condition. Sent as text in the Firstline summary, not as a Condition: OpenEMR stores a health-concern Condition as a medical problem (V10) |
| `smoke_count`, `drink_count`, `other_drugs` | Observation, category social-history | `code.text` names the field; `valueString` = the text. No LOINC code: the values aren't coded |
| `bmi` | — | The typed field stays out of exports (D3, Q75); a BMI computed from a visit's height and weight is exported (see Visits, vitals and labs) |

### Notes

DocumentReference, `status` current, `content[0].attachment` with `contentType` text/plain and
the note rendered as plain text (headings for SOAP parts), `date` = note date,
`author[0].display` = author name. Drafts are not exported. A LOINC document type code is
optional (**verify** the right ones before adding).

Sending a note to OpenEMR (Phase 3) uses the same plain-text rendering as a file:

- File name: `Firstline <note type> <date> <first 8 of the note id> v<n>.txt`. The name is how a
  later send knows the note is already there, so never change the pattern once shipped.
- First lines of the file: patient name and record number, note type, date, author, and
  "Sent from Firstline on <date>". Then the body.
- Category: "Medical Record" unless the admin names another existing one in the connection. The
  `path` is the category name lower-cased with spaces as underscores (`medical_record`); the name
  as shown (`Medical Record`) is answered `true` but the file is stored with no category and never
  shows (V13).
- Only notes with `draft = false`.
- `patient_call` transcripts are sent too. Their note type in the file name is `transcript`, and
  the line after the header reads "Machine transcript of a video call. Not reviewed by a
  clinician."

### Firstline summary (Q17)

What OpenEMR can't take as records goes in one text document per sent patient, uploaded like a
note (same category, same upload, V13/V14): the chief complaint (V10; Kyle, Q17 follow-up),
family history (O5) and `smoke_count`, `drink_count`, `other_drugs` (O6). Code:
`apps/web/lib/fhir/send/summary.ts`.

- File name: `Firstline summary <date sent> v<n>.txt`. A pull skips these by name, like notes.
- First lines: patient name and record number, "Firstline summary", "Sent from Firstline on
  <date>", one sentence saying what it holds. Then "Chief complaint" (as typed), "Family
  history" (one line per item, not removed ones: text, code, relative, since, inactive, note)
  and "Smoking, alcohol and other drugs" (the three fields as typed).
- external_identifiers: resource type DocumentReference, local id = uuid v5 of
  `<patient id>:firstline-summary`, external id = OpenEMR's document id, alt id = the file name,
  version = `s1:` + SHA-256 of the structured content (not the rendered text). The chief complaint
  is part of that content only when there is one, so summaries sent before it was added keep
  their hash.
- A new copy only when that hash differs from the link's; unchanged is reported without a request.
  Nothing for a patient with no such history; one last copy saying so when it was all removed.
- A pending link with the planned file name and hash is written before the upload; a later try
  that finds the file listed links it instead of uploading again.

### Visits, vitals and labs (Phase 4)

Rows: `patient_encounters`, `patient_observations` (README → Data model). Codes and units:
`packages/shared/src/visits/vitals.ts`. Mappers: `lib/fhir/mappers/encounter.ts`,
`observation.ts` (P4-B; stubs and input fixtures from P4-0).

| Firstline | FHIR | Notes |
|---|---|---|
| Visit | Encounter | `class` v3 ActCode (`AMB`, `VR`, `HH`, `FLD`); `status` planned / in-progress / finished / cancelled / entered-in-error; `period` from `start_at`, `end_at`; `reasonCode[0].text` = reason; `participant[0].individual.display` = recorded-by name (no Practitioner reference, D9); `location` = the mission's Location when set |
| Vital sign | Observation, category `vital-signs` | LOINC coding plus `code.text` = label; `valueQuantity` with the stored UCUM unit and system `http://unitsofmeasure.org`; `encounter`; `effectiveDateTime`; `status` final / amended / entered-in-error |
| Blood pressure | Observation 85354-9 | Components 8480-6 (systolic) and 8462-4 (diastolic), `mm[Hg]`; no top-level value |
| BMI | Observation 39156-5 | Computed from the visit's latest height and weight (`bmi.ts`); files only, never sent: OpenEMR computes its own and refuses it (E2) |
| Lab result | Observation, category `laboratory` | LOINC coding when known (pre-op set marked **verify** until P4-F), else `code.text` only; `valueQuantity` or `valueString`; `referenceRange[0].text` when set. Sent to OpenEMR as one text document per visit (Q76) |

Sending (P4-C): visits finished or in progress only; vitals one Observation per value inside a
sent visit, never BMI, a changed value is a PUT (a second POST of the same vital is refused, E2).

P4-B: an oxygen saturation reading (59408-5) also carries 2708-6, as the R4 vital-signs profile
requires. The chart download carries the visits' missions as Location resources, without
`managingOrganization`, so every reference resolves. An order without item rows yet exports its
JSON lines with the same ids.

### Prescriptions (Phase 4)

One MedicationRequest per `rx_order_items` row, as the JSON lines were before (intent order,
category community, `groupIdentifier` = the printed order id), plus `encounter` when the order
has a visit. Status from the order: cancelled, completed, else active. The patient link, pharmacy
QR code and access code are never read.

Sending prescriptions (Q109, V29): a new line goes through OpenEMR's own `POST /api/prescription`
with `drug` (cut at 150), `dosage` = dose and frequency as written (cut at 100; the card's
Details), `drug_dosage_instructions` = the whole text, `start_date` and `txDate` = prescribed date,
`encounter` = the visit number when the visit was sent, and `rxnorm_drugcode` when coded; then one
FHIR PUT sets the status and gives a steady version. One OpenEMR id per line in
`external_identifiers`, alt id = OpenEMR's row id. A changed line is a FHIR PUT on the same id,
unless the dose or frequency changed: OpenEMR can't change `dosage`, so the old one is stopped
(`DELETE`), stays linked under uuid v5 of `<line id>:replaced:<its id>` (a pull reads it as sent from
Firstline), and a new one is created. Needs `user/prescription.crds` in the sign-in; without it new
lines are "not sent: sign in again" and everything else still goes. FHIR MedicationRequest stays for
reading, the status PUT and cancelling removed lines.

Sending (P4-C): a visit's reason goes as `<reason> (recorded in Firstline by <name>)` (Q86); a
sent visit later removed or cancelled is renamed there with "Removed in Firstline (entered in
error): " or "Cancelled in Firstline: ", never deleted. Visit link: external id = OpenEMR's visit
id, alt id = visit number. Labs: one document per visit, `Firstline labs <date> <id8> v<n>.txt`,
local id = uuid v5 of `<visit id>:labs`, a new copy only when the results change. A removed
prescription line is set cancelled (reads back "stopped"). Vitals arrive in OpenEMR in °F, lb and
in, and pull back in those units.

### Medicine orders

One MedicationRequest per line of `med_orders.medications`: `id` = the line's `_id`, `intent`
order, `category` outpatient (given at the clinic; prescriptions use community),
`medicationCodeableConcept.text` = medication, `dosageInstruction[0].text` = dosage and
frequency, `dispenseRequest.quantity` when the quantity is a number (else in the dosage text),
`reasonCode[0].text` = diagnosis, `requester.display` = prescribing doctor, `authoredOn` = order
date, `status` active. OpenEMR keeps the dosage text, quantity, category, intent and status;
reason, requester name and `authoredOn` are dropped (V15).

## What OpenEMR accepts on write

| Resource | Create / update | Rules read from source |
|---|---|---|
| Patient | yes | Needs given name, family name of 2+ characters, gender, full birth date (O3), in a name with `use` official (V1) |
| Condition | yes | Title 2–255 chars from the first coding display, else `code.text`. Full `onsetDateTime` required on create; partial dates refused (O4) |
| AllergyIntolerance | yes | Title 2–255 chars; `onsetDateTime` refused in any form (400); reaction and severity not stored |
| MedicationRequest | yes | Becomes a `prescriptions` row, shown under Prescriptions. `medicationCodeableConcept` only; text is enough. `intent` defaults to order (O7). `reportedBoolean`, `reasonCode`, `requester.display` and `authoredOn` are not kept (V3, V15) |
| Procedure | refused | "not yet supported"; use the surgery list route below |
| Encounter | yes | `class` required; participants must already exist as practitioners |
| Observation, vitals | yes | Must reference an Encounter (O6) |
| Observation, labs / social history / others | refused | `WRITE_REJECTION_REASONS` |
| DocumentReference | refused | "not yet supported" (O5); use the document route below |
| FamilyMemberHistory | no routes | O5 |
| Practitioner | yes | Needs an NPI: we never create them (O8, D9) |
| DELETE, batch, transaction | none | O2 |

Creates answer with OpenEMR's own keys, not the resource and no `Location` header: the FHIR id
is `uuid` (Patient `{pid, uuid}`, Condition etc. `{id, uuid}`) or `euuid` (Encounter). There is
no versioning: `meta.versionId` stays 1 and `If-Match` is ignored; `meta.lastUpdated` changes on
update (V7).

OpenEMR's own API, used only where FHIR can't write (D20). Ids here are OpenEMR's numeric
patient id (`pid`), read once per patient with `GET /api/patient/:puuid` and kept in
`external_identifiers.external_alt_id`.

| Route | Used for | Rules read from source |
|---|---|---|
| `POST /api/patient/:pid/document?path=<category>[&eid=]` | Notes | Multipart, field `document`, numeric `pid`. `path=medical_record` (V13). Category must exist. Type must be on the allow-list (text and PDF are by default). Answers `true` with no id. No update, no delete |
| `GET /api/patient/:pid/document?path=<category>` | Finding what was already sent | Lists `id, filename, mimetype, docdate, hash`; an empty category answers 404 (V13) |
| `POST` / `PUT /api/patient/:pid/surgery[/:sid]` | Surgeries | Title 2–255 chars; `begdate` optional (`Y-m-d H:i:s`) |
| `POST /api/patient/:pid/encounter/:eid/soap_note` | Phase 4 option for SOAP notes | Four optional text fields; needs a visit |
| `POST /api/prescription`, `GET` / `DELETE /api/prescription/:uuid` | Prescription lines (Q109) | JSON with numeric `patient_id`; answers `{id, uuid}`; no update route; DELETE sets inactive (V29) |

Auth: pulling uses `client_credentials` with a signed JWT and `system/*.rs` plus the export
scopes. Sending uses the authorization-code flow with `offline_access`, `api:fhir` with
`user/<Resource>` write scopes, and `api:oemr` with `user/patient.rs`, `user/document.crs`,
`user/surgery.cruds` (O9, O11) and `user/prescription.crds` (Q109, V29).

## Readiness check before sending a patient

1. First name present; last name at least 2 characters; gender set; date of birth set.
2. Each problem has text of 2+ characters. A missing start date is filled with the recorded
   date and a note (Kyle). Seeded and phone-made problems usually have none, so this applies to
   most problems (P2-E).
3. Items with status `entered_in_error` that were never sent are skipped.
4. Anything in the "no" column of the table above is skipped and listed, not failed.

## Import rules

| Incoming | Becomes | Notes |
|---|---|---|
| Patient | `patients` row + `external_identifiers` | Matching rules in the README flows. Mission chosen by the admin for the run (or none); default status and priority |
| Condition (problem-list-item, or no category) | list item `problem` | Other categories (encounter-diagnosis, health-concern): kept as problems with the category in the note; an encounter-diagnosis also gets "Visit: <date>" in the note (P4-B) |
| AllergyIntolerance | list item `allergy` | Title from `code.text`, else the coding display, else the narrative (OpenEMR puts allergy titles only in `text.div`). The HL7 IPS code and SNOMED 716186003 both mean "no known allergies" |
| MedicationRequest / MedicationStatement | list item `medication` | `active` → active; anything else → inactive. Both resource types are read. This server's own prescription and medicine-order lines coming back are matched to their rows, never turned into medicines (Q78) |
| Procedure | list item `surgery` | OpenEMR sends surgeries without a title unless coded (V17): stored as "Surgery (name not in the file)" with the date. Phase 3 pull reads titles from OpenEMR's own surgery list |
| FamilyMemberHistory | list item `family_history` | |
| Practitioner | `imported_practitioners` | Never a user (D9) |
| Encounter | visit (`source = import`) | Class kept, reason text, participant names to `recorded_by_name` (P4-B) |
| Observation, vital-signs | one vitals row per measured value | `dataAbsentReason` rows, the 85353-1 panel, average BP and BMI skipped; systolic or diastolic sent alone (8480-6, 8462-4) skipped, as OpenEMR 7.0.0 sends both forms; UCUM units kept as sent (P4-B); an SpO2 (2708-6 / 59408-5) at the visit and second of an SpO2 Firstline sent is that reading (V27) |
| Observation, laboratory | lab row | Without a visit in the file: kept without one and counted (P4-B) |
| DocumentReference with inline text | finished `blank` note | OpenEMR clinical notes (Q79). With only a `url`: "not taken" from a file; a pull fetches `text/plain` (P4-C). PDFs and images become patient files (Kyle, Q79): PDF/JPEG/PNG/WebP/GIF up to 10 MB, type read from the bytes (HEIC/HEIF photos converted to JPEG first, Q104), stored as `patient_media` with `source = import`, on pull and on file import when the file carries them inline; report row "Patient files", reasons `file_too_large`, `file_type`, `file_not_in_file`, `file_not_read`, `file_heic_not_converted`. Call transcripts never imported |
| Other Observation categories, Immunization, everything else | skipped, counted in the report | A document whose name matches the Firstline note pattern is never imported back (V16) |

Every imported row: `source = import`, the original code system, code and display kept as sent,
author name copied to `recorded_by_name`. Entered-in-error, refuted and not-done records are
skipped. A problem with neither code nor text is skipped ("no name or code"). A file with no
`meta.source` takes its source system from its single Organization.

Pulling from OpenEMR (V8, V16, V18): the 8.6.0 bulk export has no MedicationRequest lines and
ignores `_type`, so medicines are read per patient with `GET MedicationRequest?patient=`. 8.6.0
Condition lines carry `code.text` only (no coding); 7.0.0 sends ICD-10 codings with the OID system
`2.16.840.1.113883.6.90` and no text. Import accepts that OID as ICD-10-CM.

## Checked against the test server

Answered by `scripts/openemr-test/verify.ts` (V8: `v8-old-image.sh`) against the release images
on a local test server with made-up data. Raw output of the last run: `.state/verify-results.md`
in that folder. Screenshots: `scripts/openemr-test/screenshots/`. Fixtures:
`apps/web/lib/fhir/__fixtures__/openemr-8.6.0/` and `openemr-7.0.x/`.

| # | Question | OpenEMR version | Result | Date |
|---|---|---|---|---|
| V1 | Does 8.6.0 accept create and update for Patient, Condition, AllergyIntolerance, MedicationRequest, Procedure, Encounter, vitals? | 8.6.0 | Create (201) and update (200) work for Patient, Condition, AllergyIntolerance, MedicationRequest, Encounter and a vitals Observation that references an Encounter. Procedure: 405 OperationOutcome `not-supported`. A vitals Observation without an encounter: 400. A Patient whose name has no `use: official` is refused ("First Name / Last Name must not be empty"): OpenEMR reads only the official name. Creates answer with OpenEMR's own keys, not a FHIR resource and no `Location` header: Patient `{pid, uuid}`, Condition/AllergyIntolerance/MedicationRequest `{id, uuid}`, Encounter `{eid, euuid, …}`, Observation `{uuid}`; the FHIR id is `uuid`/`euuid` | 2026-12-13 |
| V2 | Is a Condition without `onsetDateTime` refused? With a year-only date? | 8.6.0 | Both refused (400). No onset: `{"validationErrors":{"begdate":…"must be provided"}}`. `"2020"` and `"2020-05"`: OperationOutcome `invalid` with only "Invalid FHIR resource: see server logs" (no field named). A full date is accepted | 2026-12-13 |
| V3 | How does a reported MedicationRequest (`intent` plan, `reportedBoolean`) show in the OpenEMR chart? | 8.6.0 | Accepted (201), stored as a `prescriptions` row (`request_intent` plan, category community) and shown under **Prescriptions** with a "Filled" date and time, like a prescription. Reads back `intent` plan but `reportedBoolean` **false**. A medicine added to the medication list with `POST /api/patient/:pid/medication` shows under **Medications** and reads back over FHIR as MedicationRequest `intent` plan. Screenshot `v3-reported-medicine.png` | 2026-12-13 |
| V4 | Where does a written Procedure land, and what does it require? | 8.6.0 | Nowhere: `POST /fhir/Procedure` answers 405 "FHIR Procedure writes are not yet supported". Surgeries go through the surgery list route (V17) | 2026-12-13 |
| V5 | Do `system/` scopes allow any write? Does send work with an authorization-code token and `user/` scopes? | 8.6.0 | No system writes: asking `client_credentials` for `system/Patient.cud` returns 200 with an empty scope, and `POST /fhir/Patient` with it (or with the read/export token) is 401. An authorization-code token with `user/<Resource>.cud` writes Patient, Condition, AllergyIntolerance, MedicationRequest, Encounter and vitals | 2026-12-13 |
| V6 | How long does a refresh token last? What does a revoked one return? | 8.6.0 | 3 months (`api_refresh_token.expiry` 89–90 days after issue). Every refresh returns a new refresh token and revokes the old one. Reusing a replaced or revoked one: 401 `invalid_request`, "The refresh token is invalid." | 2026-12-13 |
| V7 | Does `meta.versionId` change on update, and is `If-Match` honoured, for Patient and Condition? | 8.6.0 | No versioning: `versionId` stays "1" after an update, no `ETag`, and a stale `If-Match` is ignored (200, the update is applied). `meta.lastUpdated` does change on update, so it is the only change signal | 2026-12-13 |
| V8 | Does bulk export work on the oldest image we can run (7.0.x)? Which resource types come out? | 7.0.0 (patch 2) | Yes. System-level `$export` with a JWT-assertion client returns AllergyIntolerance, Condition, DocumentReference, Encounter, MedicationRequest, Observation, Organization, Patient, Procedure (Group and Practitioner empty). Differences from 8.6.0: SMART v1 scopes only (`.read`/`.write`); no `private_key_jwt` method (register `jwks` without it); registration answers 200, not 201; the only FHIR write scope offered is `user/Patient.write`; list routes want `begdate` as `Y-m-d`; an empty list answers 404. Condition lines carry ICD-10 codings with the OID system `2.16.840.1.113883.6.90` and no `code.text`; uncoded problems come out with no code at all | 2026-12-13 |
| V9 | Is a Patient with a 1-letter last name, or without gender, refused, and with what message? | 8.6.0 | Both refused, 400 with OpenEMR's validation JSON: `{"lname":{"LengthBetween::TOO_SHORT":"Last Name must be 2 characters or longer"}}` and `{"sex":{"NotEmpty::EMPTY_VALUE":"Gender must not be empty"}}`. OpenEMR's own `POST /api/patient` gives the same `lname` message | 2026-12-13 |
| V10 | Is a Condition with category health-concern accepted on write? | 8.6.0 | Accepted (201) but stored as a medical problem: it reads back with category `problem-list-item` and shows under Medical Problems, not Health Concerns | 2026-12-13 |
| V11 | What do error bodies look like (OperationOutcome?) and do they echo patient text? | 8.6.0 | Validation refusals are OpenEMR JSON `{"validationErrors":{field:{rule:message}}}` (own API adds `internalErrors`, `data`, `links`); "not supported" and unparseable resources are OperationOutcome. In the refusals tested the submitted text was not echoed; messages name fields only. Treat bodies as possibly containing patient text anyway | 2026-12-13 |
| V12 | Can one sign-in carry both `api:fhir` and `api:oemr` scopes, with a refresh token? | 8.6.0 | Yes. One authorization-code sign-in with `offline_access` gives a token that works on `/fhir` and `/api`, also after refresh. The granted `scope` string lists the resource scopes but leaves out `api:fhir` and `api:oemr` | 2026-12-13 |
| V13 | Document upload: which field name and which patient id does 8.6.0 take (the guide and the code disagree)? Which `path` spelling reaches "Medical Record"? | 8.6.0 | Field `document`, numeric `pid` (a uuid or field `file`: 400). `path=medical_record` (also `/medical_record`, `Categories/medical_record`, `MedicalRecord`) files it under Medical Record. `path=Medical Record` (with the space) answers `true` but stores the file with no category: it never shows in the chart or in FHIR. Success body is `true`. `GET …/document?path=medical_record` lists `id, filename, mimetype, docdate, hash`; an empty category answers 404 with no body | 2026-12-13 |
| V14 | Does a UTF-8 `.txt` upload (Arabic, Ukrainian) pass the type check, and does it read correctly in the OpenEMR chart? Is PDF better received? | 8.6.0 | Passes; download returns the same bytes (`text/plain;charset=utf-8`); the chart viewer shows it as monospace text with Arabic (right to left) and Ukrainian readable. A PDF also passes and shows in an inline PDF viewer. A file with executable bytes is refused (404, empty body). Plain text is enough; PDF would need embedded fonts for Arabic. Screenshots `note-document.png`, `v14-utf8-note.png`, `v14-pdf-note.png` | 2026-12-13 |
| V15 | Which MedicationRequest fields survive a write and read back (dose text, quantity, reason, requester name, category, date)? | 8.6.0 | Kept: `dosageInstruction[0].text`, `dispenseRequest.quantity`, `category` (outpatient), `intent`, `status`. Lost: `reasonCode`, `requester.display`, `authoredOn` (not stored). A Practitioner `requester` reference was not tested: the server has no Practitioner (no NPI) | 2026-12-13 |
| V16 | Does an uploaded document come back through `GET /fhir/DocumentReference`, and in a bulk export? (It must not be re-imported as a new note.) | 8.6.0 | Yes, both, when it has a category: file name in `content[0].attachment.title`, category text "Medical Record", type `UNK`, content by `url` (`/fhir/Binary/…`). Bulk export from 8.6.0 has **no MedicationRequest lines** although `GET MedicationRequest?patient=` returns them (`GET MedicationRequest` without `patient` returns 0); `_type` is ignored; no Groups exist | 2026-12-13 |
| V17 | Surgery through `POST /api/patient/:pid/surgery`: does it show under the patient's surgeries, and come back as a FHIR Procedure? | 8.6.0 | Yes: 201, shows under Issues → Surgeries, and comes back from `GET /fhir/Procedure?patient=` and in the bulk export. `begdate` must be `Y-m-d H:i:s` (`Y-m-d` is 400) or left out. Screenshot `v17-surgery.png` | 2026-12-13 |
| V18 | A Condition written with system `icd-10-cm`: which system does it read back with? | 8.6.0 | Stored as `ICD10:J45.909`, title taken from the coding display. FHIR reads (GET and bulk) of problems carry `code.text` only, with no coding at all, so no system comes back; OpenEMR's own `GET /api/patient/:puuid/medical_problem/:muuid` returns it with system `http://hl7.org/fhir/sid/icd-10-cm`. 7.0.0 exports the OID `2.16.840.1.113883.6.90` (V8) | 2026-12-13 |
| V19 | Visit with class VR and a name-only participant: accepted, and what reads back? | 8.6.0 | Created (201, visit number returned); class VR (and AMB) kept. `period.end` and a name-only participant are dropped; the provider is the signed-in user; category "Office Visit"; status always reads back "finished". PUT can change the reason. A participant naming an unknown Practitioner: 400 | 2026-12-13 |
| V20 | Blood pressure as components; units | 8.6.0 | 128/82 as components stored in one form. Units converted and read back as stored: 37.2 °C → 98.96 °F, 70 kg → 154.32 lb, 175 cm → 68.90 in. BMI not stored. Blood pressure as one value: refused | 2026-12-13 |
| V21 | Vitals at the same visit and time; the same vital twice | 8.6.0 | Same visit and time share one form. The same vital again: 400 "already exists … (Observation/<id>)" naming the stored record. Same code at a later time: a second form | 2026-12-13 |
| V22 | BMI and the vital-signs panel on write | 8.6.0 | Both refused (400, "cannot be written"). Also refused: heart rate 0, temperature above 120 °F | 2026-12-13 |
| V23 | Document upload with a visit number (`eid`) | 8.6.0 | 200 `true`; the document's encounter is that visit, it reads back with `context.encounter`, and shows inside the visit (Visit History, encounter view) | 2026-12-13 |
| V24 | Marking a sent vital entered-in-error | 8.6.0 | PUT with that status answers 200 but changes nothing (still final, still listed). No delete route for vitals. A PUT with a new value works. So a removed vital is reported "can't be removed in OpenEMR" (Q82) | 2026-12-13 |
| V25 | Prescription tied to a visit; cancelling it | 8.6.0 | Created with the visit kept, category community. Unknown visit: 400. PUT status cancelled reads back "stopped", visit kept. Diagnosis, prescribed date and prescriber are not stored | 2026-12-13 |
| V26 | Can a pull read an uploaded PDF and image back? Is HEIC accepted on upload? | 8.6.0 | `GET /fhir/Binary/:id` returns an uploaded PDF and JPEG byte for byte. Upload with `image/heic`: 404 | 2026-12-14 |
| V27 | A sent SpO2 read back by search and bulk export; does any other vital have two ids? | 8.6.0 | One stored oxygen saturation shows as two Observations of the same visit and time, one per COLUMN_MAPPINGS entry (2708-6 and 59408-5), both coded 2708-6 + 59408-5. Only the 2708-6 one carries the value; the other, whose id the 59408-5 create answers with, has none (flow rate and concentration components with dataAbsentReason). So a pull after a send found the value unlinked and added it again. Every other vital has one id per vitals form (15 Observations per form, panel included). Times read back in whole seconds. Import now matches the valued one to the sent reading by visit, the code pair and the second (`lib/fhir/import/vitalSiblings.ts`) | 2026-12-14 |
| V28 | What a sent prescription shows on OpenEMR's Prescriptions card (Drug, Details, Qty, Refills, Filled) | 8.6.0 | Details is built from the `size`, `unit`, `dosage`, `form` and `interval` columns (`templates/prescription/general_fragment.html`, `library/classes/Prescription.class.php`). FHIR never writes those: `dosageInstruction[0].text` goes to `drug_dosage_instructions` (`FhirMedicationRequestService::parseFhirResource`), which the card doesn't show. So Details stays empty although the dose and frequency are stored and read back over FHIR as `dosageInstruction.text`. Filled is `date_added`, which neither FHIR nor OpenEMR's own API sets (`PrescriptionService`: left out on create, removed on update); for these rows the card prints the time the page was opened. The card lists active rows only; sent prescriptions read back `status: active`, `intent: order`. OpenEMR's own `POST /api/prescription` takes `dosage`, `size`, `unit`, `interval`, but needs a `user/prescription` write scope, which the send sign-in doesn't ask for, and has no update route. Seen on medicine-order lines sent by `phase-3.ts` | 2026-12-14 |
| V29 | OpenEMR's own prescription API (Q109): what it stores and shows, and what can change later | 8.6.0 | `POST /api/prescription` (scope `user/prescription.c`; route needs `patients/rx` write, `PrescriptionRestController`, `PrescriptionService::INSERTABLE_FIELDS`) answers 201 `{data: {id, uuid}}`; the uuid is the FHIR MedicationRequest id. `dosage` ("1 capsule, three times a day") shows as Details on the Prescriptions card; `drug_dosage_instructions` is what FHIR reads back; `start_date`, `txDate` (required, no default) and `encounter` (the visit number) are kept; `date_added` (Filled) can't be set. Such a row has no change time until written once, so its FHIR `meta.lastUpdated` is the time of each read: Firstline PUTs it right after the create. There is no update route (`GET`, `POST`, `DELETE` only; v2 scope `user/prescription.crds`): a FHIR PUT changes status, name and the dose text FHIR reads, never `dosage`. `DELETE /api/prescription/:uuid?patient_uuid=` sets it inactive (reads back stopped). An existing client registered without the scope doesn't get it by signing in again (`ScopeRepository::finalizeScopes` keeps the registered scopes only); 8.6.0 lets an admin add it under API Clients → Edit | 2026-12-14 |

## Round trip out (Phase 3 preview)

Two demo charts exported by Firstline (`GET /api/patient/{id}/export/fhir`), posted one resource at a
time into the local test OpenEMR 8.6.0 with the Phase 0 user client, and read back with
`GET /fhir/<type>/<uuid>`. Made-up data. 2026-12-13 (P2-E).

| Resource | Answer | Kept | Changed | Lost |
|---|---|---|---|---|
| Patient | 201 `{pid, uuid}` | official name, gender, birthDate, `address.city` | `communication.language` reads back as data-absent-reason "unknown" (not stored) | `telecom` phone without `use` (only `use` mobile/home/work is stored); `address.country`; the record number unless its identifier type is `PT` (then it becomes OpenEMR's pubpid). Adds US Core extensions (birth sex from gender; race, sex, interpreter "unknown") |
| Condition, problem | 400 without `onsetDateTime` (V2); 201 with `YYYY-MM-DD` | clinicalStatus, category, subject | `code.text` replaced by the coding display; onset and `recordedDate` read back at midnight | `code.coding` on read (stored as `ICD10:<code>`, V18); `recorder.display`. Adds verificationStatus "unconfirmed" |
| Condition, chief complaint | as above | `code.text` | category becomes problem-list-item (V10) | — |
| AllergyIntolerance | 201 | title (FHIR read gives it only in `text.div`), clinicalStatus | — | `reaction` text and severity, `recordedDate`, `recorder.display`. Any `onsetDateTime` is refused: 400 |
| AllergyIntolerance, no known allergies | 201 | stored as `no-known-allergies;SNOMED-CT:716186003` | reads back as two SNOMED 716186003 codings; the IPS system is lost | `code.text` (narrative only) |
| MedicationRequest, reported medicine | 201 (`prescriptions` row, V3) | text, intent plan, dose text | status `stopped` is created as **active**; a later PUT with `stopped` reads back stopped. `reportedBoolean` → false | `authoredOn`, `requester.display` |
| MedicationRequest, clinic order line | 201 | category outpatient, quantity, dose text, status, intent | — | `groupIdentifier`, `reasonCode`, `authoredOn`, `requester.display` (V15) |
| Procedure | 405 not-supported (V4) | — | — | — |
| FamilyMemberHistory | 404, no route (O5) | — | — | — |
| CareTeam | 401 (no CareTeam write scope; 8.6.0 has GET routes only) | — | — | — |

Send rules this adds for Phase 3 (in `send/plan.ts`, not in the export mappers): phone with
`use` mobile unless known; the record number as identifier type `PT`; no `onsetDateTime` on
AllergyIntolerance (start date, reaction and severity go in the note); a stopped order created,
then updated to stopped; reported medicines through OpenEMR's medication list (Q19).

Also applied by `send/plan.ts` (P3-C): a short title (under 2 characters) skips only that item,
not the patient; a reported medicine marked entered in error goes to OpenEMR's medication list as
an end date plus "Removed in Firstline (entered in error)" (that list has no status); a cleared
patient-row diagnosis is left as it is in OpenEMR.

## Client facts (P3-A, test server 8.6.0)

| Fact | Effect |
|---|---|
| `metadata` has no `software.version` | The version is read from `GET /api/version` after sign-in (needs `api:oemr`); before sign-in, writes listed for Patient, Condition and AllergyIntolerance mean 8.5 or newer |
| The export manifest's `transactionTime` is a PHP DateTime object, not a string | Converted to ISO text; used as the next pull's `_since` (the server's clock) |
| The export manifest has no `count` and no `Retry-After`; the first poll may already answer 200 | Polling backs off 2/5/15/30 s without `Retry-After` |
| A token without a resource's scope gets 401, not 403 | Mapped to the auth error |
| smart-configuration lists no registration endpoint | Derived from the token URL (`…/oauth2/default/registration`) |
| The id token carries no name, email or user name | "Signed in as" stays empty |
| JWT client authentication takes RSA keys only | Firstline makes an RSA 2048 key and signs RS384 |

## OpenEMR's own API (P3-G, test server 8.6.0)

| Call | What it does |
|---|---|
| `POST /api/patient/:pid/surgery`, `/medication` | Answers `{id}` only (the numeric row id); the row's uuid (its FHIR id) is read with a GET afterwards |
| `PUT` on those | Takes the numeric row id only; a uuid gets 404 |
| `comments` on surgery and medication entries | Never stored: notes such as the full title or "entered in error" are lost; only `enddate` survives |
| Document upload to a category that doesn't exist | Answers `true` and stores the file with no category (it never shows); listing that category answers 404 with no body, the same as an empty one, so a category can't be checked before the first send |
| Surgery change check | No FHIR read scope for Procedure in the send sign-in, so the version is OpenEMR's own `modifydate` (local time, no zone) |
| Transcript notice | The first line of the file, before the header |
