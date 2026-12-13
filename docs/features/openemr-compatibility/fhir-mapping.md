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
| Allergy | AllergyIntolerance | yes | yes | yes | 2, 3 |
| Medicine the patient takes | MedicationRequest (reported) | yes | yes | **verify** (O7) | 2, 3 |
| Surgery | Procedure | yes | yes | yes, through OpenEMR's own API (O11) | 2, 3 |
| Family history | FamilyMemberHistory | yes | from other systems; OpenEMR has none | no (O5) | 2 |
| Smoking, drinking, other drugs | Observation (social-history, text value) | yes | no | no (O6) | 2 |
| Note (finished) | DocumentReference (text) | yes | Phase 4 | yes, as a document through OpenEMR's own API (O11, D6) | 2, 3 |
| Call transcript | DocumentReference (text), marked as a transcript | yes | no | yes, as a document labelled "machine transcript, not reviewed" (D6) | 2, 3 |
| Care team | CareTeam (names and roles as text) | yes | no | no | 2 |
| Prescription | MedicationRequest (order) | yes, from the JSON | Phase 4 | Phase 4 | 2, 4 |
| Visit | Encounter | Phase 4 | Phase 4 | Phase 4 | 4 |
| Vitals | Observation (vital-signs) | Phase 4 | Phase 4 | Phase 4, needs a visit (O6) | 4 |
| Labs | Observation (laboratory) | Phase 4 | Phase 4 | no (O6) | 4 |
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
- Medicine-order lines use the `_id` each line already has. Prescriptions exported from the
  JSON array before Phase 4 have none and use uuid v5 of `<rx order id>:<index>`. These ids change if the array is edited; say so in the export notes
  and don't send them anywhere.
- `Patient.identifier`: the record number, type `MR`, system `<server URL>/ns/mrn`. On import,
  OpenEMR's public id (`pubpid`) arrives the same way and is kept in `external_identifiers`.
- `meta.source` = the Firstline server URL. `meta.lastUpdated` = `updated_at`.
- References inside a Bundle are relative (`Patient/<id>`). When sending, they are rewritten to
  the other server's ids from `external_identifiers`.

## Field rules

### Patient

| Firstline | FHIR | Notes |
|---|---|---|
| `first_name`, `last_name` | `name[0].given[0]`, `.family` | Left out when empty |
| `dob` | `birthDate` | UTC date of the stored timestamp (F6); unit test both `YYYY-MM-DD` and ISO inputs |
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
| allergy | AllergyIntolerance | `code` as above. `reaction[0].manifestation[0].text` = reaction; `reaction[0].severity` = severity. "No known allergies" row → coding `http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips` `no-known-allergies` plus the text. HL7 owns that code and it is free. Many US systems expect SNOMED `716186003` instead: add it as a second coding only if P2-A confirms it is in SNOMED's free Global Patient Set. Import recognises both. |
| medication | MedicationRequest | `intent` plan, `reportedBoolean` true, `medicationCodeableConcept` text + RxNorm when coded, `status` active / stopped, `dosageInstruction[0].text` = dose text, `authoredOn` = created date. |
| surgery | Procedure | `status` completed, `code` as above, `performedDateTime` = `start_date` when known. Sent to OpenEMR as a `surgery` list entry (title, optional date) instead, because it has no FHIR write for Procedure. |
| family_history | FamilyMemberHistory | `status` completed, `relationship.text` = relation (or "unknown"), `condition[0].code.text` = text. |

`recorded_by_name` goes in `recorder.display` (Condition, AllergyIntolerance),
`requester.display` (MedicationRequest) or `performer` display (Procedure). No Practitioner
reference is required anywhere.

### From the patient row

| Field | Resource | Notes |
|---|---|---|
| `diagnosis`, `icd10` | Condition, problem-list-item | `code.text` = diagnosis; coding with system `http://hl7.org/fhir/sid/icd-10-cm` when `icd10` is set (O12) |
| `chief_complaint` | Condition, category health-concern | Export only. Not sent until checked against OpenEMR (**verify**) |
| `smoke_count`, `drink_count`, `other_drugs` | Observation, category social-history | `code.text` names the field; `valueString` = the text. No LOINC code: the values aren't coded |
| `bmi` | — | Left out until Phase 4 (it is text today) |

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
- Category: "Medical Record" unless the admin names another existing one in the connection.
- Only notes with `draft = false`.
- `patient_call` transcripts are sent too. Their note type in the file name is `transcript`, and
  the line after the header reads "Machine transcript of a video call. Not reviewed by a
  clinician."

### Medicine orders

One MedicationRequest per line of `med_orders.medications`: `id` = the line's `_id`, `intent`
order, `category` outpatient (given at the clinic; prescriptions use community),
`medicationCodeableConcept.text` = medication, `dosageInstruction[0].text` = dosage and
frequency, `dispenseRequest.quantity` when the quantity is a number (else in the dosage text),
`reasonCode[0].text` = diagnosis, `requester.display` = prescribing doctor, `authoredOn` = order
date, `status` active. Which of these OpenEMR keeps is V15.

## What OpenEMR accepts on write

| Resource | Create / update | Rules read from source |
|---|---|---|
| Patient | yes | Needs given name, family name of 2+ characters, gender, full birth date (O3) |
| Condition | yes | Title 2–255 chars from the first coding display, else `code.text`. Full `onsetDateTime` required on create; partial dates refused (O4) |
| AllergyIntolerance | yes | Title 2–255 chars; dates optional |
| MedicationRequest | yes | Becomes a `prescriptions` row. `medicationCodeableConcept` only; text is enough. `intent` defaults to order (O7) |
| Procedure | refused | "not yet supported"; use the surgery list route below |
| Encounter | yes | `class` required; participants must already exist as practitioners |
| Observation, vitals | yes | Must reference an Encounter (O6) |
| Observation, labs / social history / others | refused | `WRITE_REJECTION_REASONS` |
| DocumentReference | refused | "not yet supported" (O5); use the document route below |
| FamilyMemberHistory | no routes | O5 |
| Practitioner | yes | Needs an NPI: we never create them (O8, D9) |
| DELETE, batch, transaction | none | O2 |

OpenEMR's own API, used only where FHIR can't write (D20). Ids here are OpenEMR's numeric
patient id (`pid`), read once per patient with `GET /api/patient/:puuid` and kept in
`external_identifiers.external_alt_id`.

| Route | Used for | Rules read from source |
|---|---|---|
| `POST /api/patient/:pid/document?path=<category>[&eid=]` | Notes | Multipart, field `document`. Category must exist. Type must be on the allow-list (text and PDF are by default). Answers `true` with no id. No update, no delete |
| `GET /api/patient/:pid/document?path=<category>` | Finding what was already sent | Lists id, name, type, date, hash |
| `POST` / `PUT /api/patient/:pid/surgery[/:sid]` | Surgeries | Title 2–255 chars; `begdate` optional (`Y-m-d H:i:s`) |
| `POST /api/patient/:pid/encounter/:eid/soap_note` | Phase 4 option for SOAP notes | Four optional text fields; needs a visit |

Auth: pulling uses `client_credentials` with a signed JWT and `system/*.rs` plus the export
scopes. Sending uses the authorization-code flow with `offline_access`, `api:fhir` with
`user/<Resource>` write scopes, and `api:oemr` with `user/patient.rs`, `user/document.crs` and
`user/surgery.cruds` (O9, O11).

## Readiness check before sending a patient

1. First name present; last name at least 2 characters; gender set; date of birth set.
2. Each problem has text of 2+ characters. A missing start date is filled with the recorded
   date and a note (Kyle).
3. Items with status `entered_in_error` that were never sent are skipped.
4. Anything in the "no" column of the table above is skipped and listed, not failed.

## Import rules

| Incoming | Becomes | Notes |
|---|---|---|
| Patient | `patients` row + `external_identifiers` | Matching rules in the README flows. Mission chosen by the admin for the run (or none); default status and priority |
| Condition (problem-list-item, or no category) | list item `problem` | Other categories (encounter-diagnosis, health-concern): kept as problems with the category in the note; revisit in Phase 4 |
| AllergyIntolerance | list item `allergy` | |
| MedicationRequest / MedicationStatement | list item `medication` | `active` → active; anything else → inactive |
| Procedure | list item `surgery` | |
| FamilyMemberHistory | list item `family_history` | |
| Practitioner | `imported_practitioners` | Never a user (D9) |
| Encounter, Observation, DocumentReference, Immunization, everything else | skipped, counted in the report | Phase 4 widens this. A document whose name matches the Firstline note pattern is never imported back (V16) |

Every imported row: `source = import`, the original code system, code and display kept as sent,
author name copied to `recorded_by_name`.

## Checked against the test server

P0-B fills this in. One row per **verify** mark and per O-finding.

| # | Question | OpenEMR version | Result | Date |
|---|---|---|---|---|
| V1 | Does 8.6.0 accept create and update for Patient, Condition, AllergyIntolerance, MedicationRequest, Procedure, Encounter, vitals? | | | |
| V2 | Is a Condition without `onsetDateTime` refused? With a year-only date? | | | |
| V3 | How does a reported MedicationRequest (`intent` plan, `reportedBoolean`) show in the OpenEMR chart? | | | |
| V4 | Where does a written Procedure land, and what does it require? | | | |
| V5 | Do `system/` scopes allow any write? Does send work with an authorization-code token and `user/` scopes? | | | |
| V6 | How long does a refresh token last? What does a revoked one return? | | | |
| V7 | Does `meta.versionId` change on update, and is `If-Match` honoured, for Patient and Condition? | | | |
| V8 | Does bulk export work on the oldest image we can run (7.0.x)? Which resource types come out? | | | |
| V9 | Is a Patient with a 1-letter last name, or without gender, refused, and with what message? | | | |
| V10 | Is a Condition with category health-concern accepted on write? | | | |
| V11 | What do error bodies look like (OperationOutcome?) and do they echo patient text? | | | |
| V12 | Can one sign-in carry both `api:fhir` and `api:oemr` scopes, with a refresh token? | | | |
| V13 | Document upload: which field name and which patient id does 8.6.0 take (the guide and the code disagree)? Which `path` spelling reaches "Medical Record"? | | | |
| V14 | Does a UTF-8 `.txt` upload (Arabic, Ukrainian) pass the type check, and does it read correctly in the OpenEMR chart? Is PDF better received? | | | |
| V15 | Which MedicationRequest fields survive a write and read back (dose text, quantity, reason, requester name, category, date)? | | | |
| V16 | Does an uploaded document come back through `GET /fhir/DocumentReference`, and in a bulk export? (It must not be re-imported as a new note.) | | | |
| V17 | Surgery through `POST /api/patient/:pid/surgery`: does it show under the patient's surgeries, and come back as a FHIR Procedure? | | | |
| V18 | A Condition written with system `icd-10-cm`: which system does it read back with? | | | |
