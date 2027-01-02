# Anesthesia record: the contract

What the server stores, what its routes take and answer, what sync sends to phones, and what
`@firstline/shared/anesthesia` exports. The phone's switch to synced tables and the web screens
are built against this file. The plan is [README.md](./README.md); the prototype it grew from is
[prototype.md](./prototype.md).

Types named here live in `packages/shared/src/anesthesia/api.ts` (rows, inputs, responses,
validators) and `packages/shared/src/anesthesia/rules.ts` (the write rules as pure functions).
When this file and the code differ, the code is right and this file has a bug: fix it.

Three things hold everywhere:

- **Nothing is removed.** No route deletes a row. A wrong entry is struck (`entered_in_error`)
  and stays on the record. Rows go only when their patient is deleted.
- **The server never works out or returns a dose.** It stores what was typed. The local
  anesthetic check runs on the client; the server stores only which limit table was picked.
- **Off by default.** With the beta feature `anesthesia_record` off, every write route below
  answers 403 `feature_off`, and nothing else in the product changes.

## Beta features (plan D21)

The list of beta features is `BETA_FEATURES` in `packages/shared/src/beta-features/index.ts`
(import `@firstline/shared/beta-features`). Each has a `key`, a `title` and a one-line
`description`. The first is `anesthesia_record` (`ANESTHESIA_RECORD_FEATURE`).

| Route | Who | Body | Answer |
| --- | --- | --- | --- |
| `GET /api/admin/GET/beta-features` | Admins | | `BetaFeaturesResponse`: `{ features: BetaFeatureState[] }` |
| `POST /api/admin/POST/beta-features` | Admins | `SetBetaFeatureRequest`: `{ key, enabled }` | `BetaFeaturesResponse` |
| `GET /api/org/profile` | Everyone, signed in or not | | The profile, with `betaFeatures: string[]`: the keys that are on |

- `BetaFeatureState` is the feature plus `enabled`, `changedAt`, `changedById`, `changedByName`
  (all three null while it was never switched).
- A non-admin or signed-out caller gets 403. An unknown `key`, or an `enabled` that is not
  `true` or `false`, gets 400 with `message`.
- Switching a feature to the state it already has changes nothing: who switched it last stays.
- `betaFeatures` is always present and is `[]` when all are off. A server from before this
  work sends no such field: read it with `isBetaFeatureOn(profile, key)`, which treats a
  missing list as off.
- A switch takes effect at once on the server. `/api/org/profile` may be cached for 60 seconds
  (`Cache-Control: public, max-age=60`, as before this work), so a client can show the old
  state for up to a minute. A write made in that minute is refused with `feature_off`.
- On a demo server the switch cannot be changed. The anesthesia record is always on there (see
  "Beta mark, and the record on a demo server").
- Switching a feature off hides it and stops writes. It removes nothing.

Web admin: **Beta Features** in the Organization group of the admin dashboard
(`apps/web/components/adminDashboard/sections/beta-features/`). The phone's admin section is
not built yet.

## Who may do what

| | Read the record | Write the record | Change templates, drug list, limit table |
| --- | --- | --- | --- |
| Signed out, or an account not approved | 401 | 401 | 401 |
| Feature off | Yes, by the rows below | 403 `feature_off` | 403 `feature_off` |
| Triage and other approved accounts that are not doctors | Yes | 403 `not_allowed` | Admins only |
| Doctor who may open the patient's chart | Yes | Yes | Admins only |
| Doctor who may not open the chart | 404 | 404 | Admins only |
| Doctor named on the case (see below) | That case | That case | Admins only |
| Admin | Yes | Only if also a Doctor | Yes |

- "May open the chart" is the chart rule every patient route uses (`checkChartAccess` in
  `apps/web/lib/patient/chartAccessDb.ts`).
- **Named on the case** means: the account started the case, is its charting user, or has a
  staff row on it that is not struck. Such an account may open and write that one case without
  chart access. It still can't list the patient's other cases or start a new one. This is how
  an anesthesia provider outside the patient's specialty works on a case (plan D11); whether
  anesthesia becomes its own account type is still open (plan Q7).
- A case or patient the account may not open answers 404, the same as one that doesn't exist.
- `canWriteAnesthesia(accountType)` in `rules.ts` is the doctor test, for clients that want to
  hide buttons.
- The order of checks on a write: signed in (401), feature on (403 `feature_off`), doctor
  (403 `not_allowed`), body valid (400 `invalid`), access (404), then the rules.

## Tables

Thirteen tables, in `apps/web/db/schema/anesthesia.ts`, added by one migration,
`0080_anesthesia_record`. Column names are the database's; routes use the same names in
camelCase. All times are `timestamp with time zone`.

**Ids.** Cases and entries carry ids made on the device (uuid, no database default). The
organization's lists and limit choices get an id from the database unless the client sends one.

**Deleting.** Every case table points at `patients` with `ON DELETE CASCADE`, and every entry
at its case the same way: deleting a patient (the patient delete routes, Clear Test Data, a
demo reset, a destructive restore) removes the record with them. Every link to `users` is
`ON DELETE SET NULL` with a name beside it: when an account is removed, its entries stay under
the name they were written with.

### `surgical_cases`

One row per operation.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key | Made on the device |
| `patient_id` | uuid, not null | → `patients`, cascade |
| `encounter_id` | uuid | → `patient_encounters`, set null. The visit, when one was chosen. The server never makes a visit for a case |
| `mission_id` | uuid | → `missions`, set null |
| `hospital` | varchar(255) | |
| `operation` | text, not null | As typed |
| `staffing_mode` | enum `case_staffing_mode`, not null | `provider`, `surgeon_led`, `local_only` |
| `technique` | text, not null, default `''` | |
| `template_key` | varchar(64), not null, default `''` | A built-in template's key or a `case_templates.key` |
| `monitors` | jsonb, not null | `{ <monitor>: { inUse, reason } }` for each of `pulse_oximeter`, `bp_cuff`, `ecg`, `capnography`, `temperature` |
| `skipped_steps` | jsonb, not null, default `[]` | Step kinds |
| `no_separate_watcher` | boolean, not null, default false | Mode 2 with the surgeon also watching |
| `status` | enum `surgical_case_status`, not null, default `running` | `planned`, `running`, `recovery`, `signed`. Forward only |
| `charting_user_id` | uuid | → `users`, set null. Who is charting now (plan D2) |
| `charting_user_name` | text | |
| `charting_device_id` | varchar(128) | |
| `charting_since` | timestamptz | |
| `created_at` | timestamptz, not null | When the case was made on the device |
| `created_by_id` | uuid | → `users`, set null |
| `created_by_name` | text, not null | |
| `device_id` | varchar(128), not null | The device it was made on |
| `signed_at` | timestamptz | The device's time of signing |
| `signed_by_id` | uuid | → `users`, set null |
| `signed_by_name` | text | |
| `received_at` | timestamptz, not null, default now | The server's time |
| `updated_at` | timestamptz, not null, default now | |

Indexes: (`patient_id`, `created_at`); `status`.

### Entry columns

`case_events`, `case_doses`, `case_fluids`, `case_readings`, `case_checklist` and
`case_controlled_drugs` all start with these seventeen columns (plan D8):

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key | Made on the device |
| `case_id` | uuid, not null | → `surgical_cases`, cascade |
| `patient_id` | uuid, not null | → `patients`, cascade. Set by the server from the case |
| `happened_at` | timestamptz, not null | When it happened |
| `entered_at` | timestamptz, not null | When it was typed, by the device's clock |
| `received_at` | timestamptz, not null, default now | When the server first stored it. Far from `entered_at` means it was charted offline, or the phone's clock is wrong |
| `author_id` | uuid | → `users`, set null. Who charted it |
| `author_name` | text, not null | The name as it was then |
| `device_id` | varchar(128), not null | |
| `uploaded_by_id` | uuid | → `users`, set null. The account that sent the row, when it is not the author |
| `status` | enum `case_entry_status`, not null, default `final` | `final`, `entered_in_error` |
| `struck_at` | timestamptz | |
| `struck_by_id` | uuid | → `users`, set null |
| `struck_by_name` | text | |
| `replaces` | uuid | The entry this one corrects: same table, same case. Unique where set |
| `addendum` | boolean, not null, default false | Entered after the case was signed |
| `updated_at` | timestamptz, not null, default now | Changes only when the entry is struck |

Each has an index on (`case_id`, `happened_at`) and a unique index on `replaces` where it is
set (one correction per entry).

| Table | Its own columns |
| --- | --- |
| `case_events` | `kind` varchar(40) not null; `detail` text |
| `case_doses` | `drug` text not null (as shown); `drug_key` varchar(64); `strength` text (as typed, never parsed); `dose` numeric not null; `unit` varchar(32) not null (as typed, never converted); `route` varchar(64); `called_out_by` text; `read_back` boolean not null default false; `with_epinephrine` boolean not null default false; `volume_ml` numeric; `mg_per_ml` numeric |
| `case_fluids` | `kind` varchar(32) not null (`fluid_in`, `blood_product`, `blood_loss`, `urine`); `label` text; `volume_ml` numeric not null |
| `case_readings` | `pulse`, `systolic`, `diastolic`, `spo2`, `etco2`, `respiration`, `temperature`: numeric, each may be null; `responds_to_voice` varchar(8) (`yes`, `no`) |
| `case_checklist` | `pause` varchar(32) not null (`checklist_1`, `checklist_2`, `checklist_3`); `answers` jsonb not null default `{}` (`{ <item>: 'done' or an answer }`) |
| `case_controlled_drugs` | `drug` text not null; `drug_key` varchar(64); `drawn_up` numeric; `wasted` numeric; `unit` varchar(32) not null; `witness_user_id` uuid → `users`, set null; `witness_name` text |

- **`case_events.kind`** is text: a step of the case (`StepKind`), `note`, `help_called`, or one
  of the two kinds the server writes itself, `charting_handover` and `charting_taken_over`
  (`CHARTING_EVENT_KINDS`). A client that sends one of those two gets 400.
- **`case_readings`** is one row per round (plan D10), not one per number. The code and unit of
  each number are fixed in `ROUND_READING_CODES` (`api.ts`): the LOINC codes and UCUM units
  `patient_observations` uses, plus `19891-1` in `mm[Hg]` for end-tidal CO2. Temperature is °C.
  Rounds are not copied into `patient_observations`: they stay out of the Visits screens and
  out of what is sent to OpenEMR.
- **`case_controlled_drugs`** (plan D18): the amount given is added up from `case_doses`, never
  typed twice. A line needs `drawn_up` or `wasted`.

### `case_staff`

Who is on the case. A handover closes one row (`until_at`) and a new row opens.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key | Made on the device |
| `case_id` | uuid, not null | → `surgical_cases`, cascade |
| `patient_id` | uuid, not null | → `patients`, cascade. Set by the server |
| `user_id` | uuid | → `users`, set null. Null for a typed name |
| `name` | text, not null | |
| `role` | varchar(32), not null | `surgeon`, `anesthesia_provider`, `watcher`, `supervisor`, `nurse` (`CASE_STAFF_ROLES`) |
| `provider_type` | varchar(32) | `anesthesiologist`, `nurse_anesthetist`, `anesthetic_officer`, `other_doctor`, `surgeon` (`PROVIDER_TYPES`) |
| `from_at` | timestamptz, not null | |
| `until_at` | timestamptz | Set once |
| `created_at` | timestamptz, not null | When the row was made on the device |
| `author_id`, `author_name`, `device_id`, `uploaded_by_id` | | As for entries |
| `status`, `struck_at`, `struck_by_id`, `struck_by_name` | | As for entries |
| `received_at`, `updated_at` | timestamptz, not null, default now | |

Index: `case_id`. No `replaces` and no `addendum`: a wrong staff row is struck and a new one
added.

### `anesthesia_assessments`

The assessment before. It belongs to the patient; `case_id` is null until a case is opened for
it. A changed assessment is a new row whose `replaces` points at the old one.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key | Made on the device |
| `patient_id` | uuid, not null | → `patients`, cascade |
| `case_id` | uuid | → `surgical_cases`, set null |
| `happened_at`, `entered_at`, `received_at`, `author_id`, `author_name`, `device_id`, `uploaded_by_id`, `status`, `struck_at`, `struck_by_id`, `struck_by_name`, `replaces`, `updated_at` | | As for entries (no `addendum`) |
| `asa_class` | smallint | 1 to 6 |
| `asa_emergency` | boolean, not null, default false | |
| `airway` | jsonb, not null, default `{}` | Findings as the screen keeps them (item → answer) |
| `last_solids_at`, `last_clear_fluids_at` | timestamptz | |
| `history` | jsonb, not null, default `{}` | Plus/minus items (item → answer) |
| `plan` | text | |
| `consent_noted` | boolean, not null, default false | |
| `ready` | boolean, not null, default false | "Anesthesia: ready" |
| `note` | text | |

Indexes: (`patient_id`, `happened_at`); `case_id`; unique `replaces` where set. Allergies and
weight are read from the chart, never copied here. The item keys inside `airway` and `history`
are the assessment screens' to define; the server stores the object as sent.

One key inside `airway` is a person's own verdict and not a finding: `expected_difficult`
(`AIRWAY_EXPECTED_DIFFICULT_KEY`), answered `yes` or `no` to "Airway expected to be difficult".
It is the only source of an airway mark anywhere. Nothing works it out from another finding, and
an assessment without the key says nothing about it: read it with `expectedDifficultAirway()`,
which answers null then, never `no`.

### `case_templates`, `drug_list`, `la_limit_tables`

The organization's own lists. All three are empty on a new server.

| Table | Columns |
| --- | --- |
| `case_templates` | `id` uuid primary key, default random; `key` varchar(64) not null, unique; `name` text not null; `technique` text; `steps` jsonb not null default `[]`; `drug_buttons` jsonb not null default `[]` (drug keys); `reminders` jsonb not null default `[]`; `active` boolean not null default true; `position` integer not null default 0; `updated_by_id` uuid → `users`, set null; `updated_by_name` text; `created_at`, `updated_at` timestamptz not null default now |
| `drug_list` | `id` uuid primary key, default random; `key` varchar(64) not null, unique; `name` text not null; `strengths` jsonb not null default `[]` (as typed); `unit` varchar(32) not null; `route` varchar(64) not null; `drug_class` varchar(64); `controlled` boolean not null default false; `antibiotic` boolean not null default false; `active` boolean not null default true; `position` integer not null default 0; `updated_by_id`, `updated_by_name`, `created_at`, `updated_at` as above |
| `la_limit_tables` | `id` uuid primary key, default random; `table_id` varchar(32) (`load_calc`, `statpearls`, `own`, or null for "no table"); `own_rows` jsonb not null default `[]`; `picked_by_id` uuid → `users`, set null; `picked_by_name` text; `picked_at` timestamptz not null default now. Index on `picked_at` |

- **Empty means built in.** While `case_templates` has no rows, clients use `TEMPLATES` from
  `catalog.ts`; while `drug_list` has none, `DRUG_LIST`. Both built-in lists are still marked
  "Draft, not yet checked by a clinician", which is why the server ships no rows of its own.
  Once an organization has rows, its active rows are the list.
- **`drug_list` is a pick list.** It has no dose, no range and no limit column, and none may be
  added.
- **`la_limit_tables` holds the choice, not the numbers** (plan D22). Every choice is a new
  row, so who picked what and when is kept; the row with the newest `picked_at` is in use. No
  row, or `table_id` null, means the check is off. `own_rows` holds the organization's own rows
  as typed (`OwnRowDraft`: `name`, `plainMgPerKg`, `plainMaxMg`, `epiMgPerKg`, `epiMaxMg`, all
  text) and is used only when `table_id` is `own`. The two published tables' numbers stay in
  `localAnestheticLimits.ts`, each pinned to its source by tests; the server holds none of them.

### `org_feature_flags`

| Column | Type | Notes |
| --- | --- | --- |
| `key` | varchar(64), primary key | A `BETA_FEATURES` key |
| `enabled` | boolean, not null, default false | |
| `changed_by_id` | uuid | → `users`, set null |
| `changed_by_name` | text | |
| `changed_at` | timestamptz, not null, default now | |
| `created_at` | timestamptz, not null, default now | |

No row means off. Not synced and not in backups: a restore never switches a feature on.

## Routes

All under `/api/anesthesia`. Bodies are JSON. Field names may be camelCase (`happenedAt`) or
the column name (`happened_at`); true and false may be sent as `1` and `0`; a JSON column may
be sent as JSON text. So a phone can send a local row as it is (`camelKeys` in `api.ts`).

| Route | Body | Answer |
| --- | --- | --- |
| `GET /cases?patientId=` | | `CasesResponse`: `{ cases: SurgicalCaseRow[] }`, newest first |
| `POST /cases` | `SurgicalCaseInput` | `CaseWriteResponse`: `{ case, created }`. 201 when made, 200 when the id was already there |
| `GET /cases/{caseId}` | | `CaseRecordResponse`: `{ case, staff, events, doses, fluids, readings, checklists, controlledDrugs, assessments }` |
| `PATCH /cases/{caseId}` | `SurgicalCasePatch` | `CaseWriteResponse`: `{ case }` |
| `GET /{entries}?caseId=` | | `EntriesResponse`: `{ entries }`, oldest first by `happenedAt`, struck ones included |
| `GET /assessments?patientId=` | | `EntriesResponse`: every assessment of the patient |
| `GET /given?patientId=` | | `GivenInTheatreResponse`: `{ cases: [{ case: { id, operation, createdAt }, doses }] }`. Per case, the doses that are not struck, each with `id`, `happenedAt`, `enteredAt`, `status`, `drug`, `dose`, `unit`, `route`. A case with no such dose is left out. See "Given in theatre" below |
| `POST /{entries}` | The table's input type | `EntryWriteResponse`: `{ entry, created }`. 201 or 200 as for cases |
| `PATCH /{entries}/{id}` | `EntryPatch` | `EntryWriteResponse`: `{ entry }` |
| `GET /templates` | | `TemplatesResponse`: `{ templates: CaseTemplateRow[] }` |
| `POST /templates` | `CaseTemplateInput` | `{ template: CaseTemplateRow }` |
| `GET /drug-list` | | `DrugListResponse`: `{ drugs: DrugListRow[] }` |
| `POST /drug-list` | `DrugListInput` | `{ drug: DrugListRow }` |
| `GET /limit-table` | | `LimitTableResponse`: `{ current: LimitTableChoiceRow or null }` |
| `POST /limit-table` | `LimitTableChoiceInput` | `LimitTableResponse` |

`{entries}` is one of these (`ENTRY_ROUTE_SEGMENTS`):

| Segment | Table | Input type | Row type |
| --- | --- | --- | --- |
| `staff` | `case_staff` | `CaseStaffInput` | `CaseStaffRow` |
| `events` | `case_events` | `CaseEventInput` | `CaseEventRow` |
| `doses` | `case_doses` | `CaseDoseInput` | `CaseDoseRow` |
| `fluids` | `case_fluids` | `CaseFluidInput` | `CaseFluidRow` |
| `readings` | `case_readings` | `CaseReadingInput` | `CaseReadingRow` |
| `checklist` | `case_checklist` | `CaseChecklistInput` | `CaseChecklistRow` |
| `controlled-drugs` | `case_controlled_drugs` | `CaseControlledDrugInput` | `CaseControlledDrugRow` |
| `assessments` | `anesthesia_assessments` | `AssessmentInput` | `AnesthesiaAssessmentRow` |

There is no `PUT` and no `DELETE` on any of them.

### Given in theatre

`GET /given` is the read behind the "Given in theatre" list in the chart's Medications. It copies
nothing into prescriptions or medication orders, adds nothing up and converts no unit; the screen
words the rows with `givenInTheatre()` on the reader's own clock.

It is answered to a signed-in, approved account that may open the patient's chart today, while
the feature is on. The chart rule decides (`denyUnlessChartAccess`); the route has no rule of its
own, and being named on a case opens nothing here. With the feature off it answers 403
`feature_off` to everyone, unlike the other reads. A patient the account may not open answers 404
with the same body as a patient that does not exist. An answer is written to the record of chart
access as an open.

### Errors

Every refusal is `AnesthesiaErrorBody`: `{ error, code, details? }`. `error` is a sentence a
person can read; `details` lists what is wrong with a body.

| Status | `code` | When |
| --- | --- | --- |
| 401 | (none) | Signed out, or the account is not approved. Body `{ error: "Unauthorized" }` |
| 403 | `feature_off` | The beta feature is off. Every write route, before anything else is looked at |
| 403 | `not_allowed` | The account may read but not write (not a doctor; for the lists, not an admin) |
| 404 | `not_found` | No such case, entry or patient, or no access to it |
| 400 | `invalid` | The body is wrong |
| 409 | `id_conflict` | The id belongs to another case or patient |
| 409 | `case_signed` | A signed case takes addenda only |
| 409 | `append_only` | An entry can't be changed, only struck |
| 409 | `already_replaced` | Another entry already corrects that one |
| 409 | `status_order` | A case never goes back to an earlier status |

A 409 never clears by sending the same thing again.

### Starting and changing a case

`SurgicalCaseInput`: `id`, `patientId`, `operation`, `staffingMode`, `monitors` (all five, each
with `inUse`), `createdAt` and `deviceId` are needed. `encounterId`, `missionId`, `hospital`,
`technique`, `templateKey`, `skippedSteps`, `noSeparateWatcher`, `createdByName` are optional.
`status` may be `planned` or `running` (the default).

- The account that sends it becomes `createdById`. For a `running` case it is also the first
  charting user, on `deviceId`, since `createdAt`.
- A visit or mission the server doesn't have is left out, not refused. A visit of another
  patient is refused.
- A case started from a patient's chart is sent with the mission its start form settled on
  (`missionChoiceForNewCase`, `packages/shared/src/anesthesia/caseMission.ts`): the mission the
  patient is planned on, or with none or several the person's pick. The mission is set at the
  start; the anesthesia routes have no way to change it afterwards.
- A `missionId` is stored only when the patient has a case on that mission (in any state) or
  the caller is on that mission now (`missionAcceptedForNewCase` of the same file; the route
  asks it in `apps/web/lib/anesthesia/caseMission.ts`). Otherwise it is left out, not refused:
  the case is kept with no mission.
- The same `id` again answers the stored case unchanged, whatever the body says.

`SurgicalCasePatch` may carry only: `skippedSteps`, `status`, `signedAt`, `signedByName`,
`encounterId`, `deviceId`, and the charting fields `chartingUserId`, `chartingUserName`,
`chartingDeviceId`, `chartingSince`. Any other field is refused (400), so nothing changes
quietly. `id`, `updatedAt`, `signedById` and `receivedAt` are ignored if sent.

- `status` moves forward only: `planned` → `running` → `recovery` → `signed`. Steps may be
  skipped (a phone signs a `running` case directly).
- `status: 'signed'` needs `signedAt`. The server records the signed-in account as the signer.
- A signed case stays as it is: any later PATCH answers 200 with the case unchanged. This is
  what makes a signature safe to send twice and a late change from another phone harmless.

### Entries are append-only

- **Stored once.** `POST` with an id the server already has on that case answers the stored row
  with `created: false`. Nothing in the body is applied.
- **Never edited.** `PATCH /{entries}/{id}` takes a strike and nothing else:
  `{ status: 'entered_in_error', struckAt, struckByName? }`. Any other field is 409
  `append_only`. A staff row also takes `untilAt`, once.
- **A struck entry stays struck.** Striking it again answers it unchanged; `status: 'final'` is
  409.
- **A correction is a new entry** whose `replaces` names the old one. The server marks the old
  one `entered_in_error` (struck at the correction's `enteredAt`, by its author) and keeps it.
  Only one entry may replace another (409 `already_replaced`), and both must be on the same
  case. If the correction reaches the server before the entry it corrects, that entry is marked
  when it arrives.
- **Who charted it.** `authorId` left out means the signed-in account. A row charted by another
  account on the same device keeps that author, and `uploadedById` records who sent it. An
  author the server has no account for is kept by name with `authorId` null.
- `status: 'entered_in_error'` on a `POST` is for an entry struck before it ever reached the
  server; send `struckAt` with it.
- `receivedAt`, `patientId`, `updatedAt` and `struckById` are the server's. A client can't set
  them.
- One `GET` answers at most 5,000 rows per table (`ANESTHESIA_LIMITS.rowsMax`). A two-hour case
  has about 24 rounds.

### A signed case

Rules in `signedCaseRefusal` and `signedStrikeRefusal` (`rules.ts`):

- A normal entry is refused: 409 `case_signed`, "This record is signed. A new entry must be
  marked as an addendum."
- An entry with `addendum: true` is accepted. It may carry `replaces`, which is how a signed
  record is corrected: the old entry is marked and kept.
- A strike on its own is refused after signing.
- An entry whose `enteredAt` is at or before the case's `signedAt` is accepted without the
  flag: it was typed before the signature and only arrived late. (A phone uploads a case's
  changes before that case's entries.) The same holds for a strike made before the signature.
- Staff rows can't be added or ended after signing. Assessments are not bound by the case's
  signature.

### Who is charting (plan D2)

A case has one charting user and device at a time: `chartingUserId`, `chartingUserName`,
`chartingDeviceId`, `chartingSince`. Rules in `chartingEffectOfEntry` and
`chartingEffectOfPatch` (`rules.ts`):

- **A handover** is a PATCH of the charting fields by the charting user on the charting device.
  `chartingSince` is needed and says when. The server writes one `case_events` row of kind
  `charting_handover` ("A handed charting to B"). The same PATCH again writes nothing more.
- **A take-over is recorded, never refused.** An entry from another account or device is
  stored, the case's charting fields move to that account and device, and the server writes one
  `charting_taken_over` event ("B took over charting from A"). A PATCH of the charting fields
  by someone who is not charting does the same.
- These are not take-overs: a surgical step from a second phone (`SURGICAL_STEP_KINDS`:
  incision, tourniquet up and down, surgery end); a staff row or an assessment; an entry typed
  before the current holder took over that only arrived late; anything on a signed case.
- The two event kinds are the server's. Phones get them through sync.
- A charting change dated at or before the current `chartingSince` is stale and does nothing.

### The organization's lists

- Reading them: any approved account. Changing them: an admin, with the feature on.
- `POST /templates` and `POST /drug-list` add a row or change the one with that `key`. A row is
  retired with `active: false`, never removed.
- `POST /limit-table` with `{ tableId }` (`load_calc`, `statpearls`, `own`, or null for none)
  and, for `own`, `ownRows`. It adds a row unless the choice is the one already in use.
  An empty choice is never stored: `own` without one complete row is refused, 400 `invalid` with
  the detail "Your own table needs at least one complete row."; null while no table is in use
  (nobody has chosen, or the newest choice is already null) answers 200 with the state as it
  is (`current` is null when nobody has chosen) and adds nothing. Null after a table was in
  use adds a row: that is how the check is switched off again. The body must carry `tableId`:
  one without it (an empty body, or `ownRows` alone) is refused, 400 `invalid`, and is never
  read as "none". A template's `drugButtons` are checked on save
  ([round 2's contract](round-2/contract.md#routes)).
- No answer of any route carries a suggested dose, a limit in mg, or a percent of a limit.

## Sync

One new bucket, **`anesthesia_record`**, in `apps/powersync-server/config/sync-rules.yaml`.

- **To whom:** every approved account (`users.authorized = true`), the same rule as
  `reference_data` and `clinical_lists`.
- **What:** every row of twelve tables: `surgical_cases`, `case_staff`, `case_events`,
  `case_doses`, `case_fluids`, `case_readings`, `case_checklist`, `case_controlled_drugs`,
  `anesthesia_assessments`, `case_templates`, `drug_list`, `la_limit_tables`. Every column,
  listed by name.
- **Struck entries are sent.** Unlike visits, a correction stays visible on the record.
- **Not sent:** `org_feature_flags`. Clients read the switch from `/api/org/profile`.
- No other bucket changed, so phones keep what they have and download only this bucket. The
  sync service must be redeployed by hand after the web deploy for the bucket to exist.
- Every phone gets every case, as it gets every patient. Who may open a case is decided by the
  app's screens and the server's routes.
- With the feature off the tables are simply empty (or hold what was recorded while it was on).

In the publication: a fresh install publishes all tables. An upgraded server whose publication
lists tables gets the twelve added by the migration, one guarded block per table.

A test (`apps/web/lib/anesthesia/syncRules.test.ts`) fails if the bucket's columns and the
schema's differ.

## Backup, export, delete, demo

| Where | What happens |
| --- | --- |
| Server backup and restore | The twelve tables are in every backup (`ANESTHESIA_BACKUP_TABLES` in `apps/web/lib/backup/tables.ts`, column maps and restore order in `columnMaps.ts`). They are server-side only for now: the phone's own backup lists don't name them. A restore keeps a row whose account, visit or mission is not on the server and clears only that link |
| `org_feature_flags` | Not backed up. After a restore an admin switches the feature on |
| Patient export | `GET /api/patient/{id}/export` adds `anesthesia`: one `CaseRecordResponse` per operation, oldest first, struck entries included. Anonymous leaves out staff, authors, who struck, signed or charted, account and device ids, who called a dose out, a witness, the hospital, and the text of charting events. The printable page is not built yet |
| Patient delete, Clear Test Data | The record goes with the patient (cascade) |
| Account removed | Entries stay, under the name they were written with |
| Demo reset | All thirteen tables are wiped (`WIPE_TABLES`); the seed then puts the switch and the sample case back |
| Demo seed | The switch for the anesthesia record, on, and one signed sample case |
| OpenEMR exchange | Nothing is sent. No anesthesia table is watched by auto-send |

## What `@firstline/shared/anesthesia` exports

Everything below comes from the one entry point (`packages/shared/src/anesthesia/index.ts`).
It is pure TypeScript: no React, no database, no device storage.

| File | What it holds | Main exports |
| --- | --- | --- |
| `types.ts` | The record's shapes as the screens use them | `AnesCase`, `CaseStaff`, `EntryBase`, `CaseEvent`, `CaseDose`, `CaseFluid`, `CaseReading`, `CaseChecklist`, `CaseRecord`, `EMPTY_RECORD`, `Author`, `StaffingMode`, `MonitorKey`, `Monitors`, `StepKind`, `EventKind`, `PauseKey`, `ReminderKey`, `FluidKind`, `EntryStatus`, `RoundNumberKey` |
| `api.ts` | The server contract | Names: `ANESTHESIA_TABLES`, `ANESTHESIA_TABLE_ORDER`, `ENTRY_ROUTE_SEGMENTS`, `entrySegmentFor`, `isEntrySegment`. Value lists: `STAFFING_MODE_VALUES`, `SURGICAL_CASE_STATUSES`, `ENTRY_STATUSES`, `CASE_STAFF_ROLES`, `PROVIDER_TYPES`, `FLUID_KIND_VALUES`, `PAUSE_KEYS`, `MONITOR_KEYS`, `ROUND_NUMBER_KEYS`, `LIMIT_TABLE_IDS`, `CHARTING_EVENT_KINDS`, `SURGICAL_STEP_KINDS`, `ROUND_READING_CODES`, `ANESTHESIA_LIMITS`. Rows, inputs and responses as named above. Validators: `validateCaseInput`, `validateCasePatch`, `validateEntryInput`, `validateEntryPatch`, `validateTemplateInput`, `validateDrugInput`, `validateLimitTableChoice`, `camelKeys`, `isUuid` |
| `rules.ts` | The write rules | `canWriteAnesthesia`, `signedCaseRefusal`, `signedStrikeRefusal`, `caseStatusRefusal`, `holdsCharting`, `chartingEffectOfEntry`, `chartingEffectOfPatch`, `ChartingHolder`, `ChartingEffect`, and the refusal sentences |
| `catalog.ts` | Labels and the built-in lists | `STAFFING_MODES`, `MONITORS`, `TECHNIQUES`, `STEP_LABELS`, `UNITS`, `ROUTES`, `DRUG_LIST`, `TEMPLATES`, `FLUID_KINDS`, `ROUND_INTERVAL_MIN`, `DRAFT_LABEL` |
| `steps.ts` | Step order | `nextStep`, `openSteps`, `stepTimes`, `isStepDone`, `withSkipped`, `tourniquetIsUp` |
| `totals.ts` | Totals and mg per kg of a typed dose | `doseTotals`, `totalText`, `totalForDrug`, `perKgText`, `fluidTotals`, `formatAmount` |
| `missing.ts` | The Missing list | `missingList`, `roundGaps` |
| `grid.ts` | The page: 5-minute columns | `buildPage`, `pageColumns`, `columnIndex`, `graphY`, `trendPoints` |
| `entries.ts` | Corrections | `isStruck`, `active`, `byHappened`, `latest`, `strikePatch`, `activeRecord` |
| `summary.ts` | One line per entry | `recordLines`, `doseLine`, `eventLine`, `fluidLine`, `readingLine`, `checklistLine` |
| `rounds.ts` | The round form | `roundFields`, `readRound`, `roundWarnings`, `roundHints`, `pressPad` |
| `forms.ts` | The dose, fluid and note forms | `readDose`, `readFluid`, `readNote`, `DoseValue`, `DoseDraft` |
| `setup.ts` | Starting a case | `validateStart`, `emptyStartDraft`, `filterStaff` |
| `checklist.ts` | The three pauses | `CHECKLIST_PAUSES`, `CHECKLIST_CREDIT`, `CHECKLIST_INFO`, `pauseSummary` |
| `timers.ts`, `reminders.ts`, `clock.ts` | Timers, reminders, times | `caseTimers`, `reminders`, `toMs`, `formatClock`, `entryTimeLabel` |
| `caseShape.ts` | What a reader reads of a case's staffing mode and monitors while both are still null (a case the list planned) | `caseShape`, `monitorsOrNone`, `staffingLabelOfCase`, `staffingLineOfCase` |
| `facts.ts` | Facts other screens read from the record. It compares no value with a limit or a range | `keyFacts`, `assessmentOfCase`, `givenInTheatre`, `givenInTheatreRows`, `listFacts`, `procedureNoteFill`, `caseDay` |
| `localAnestheticLimits.ts` | The limit tables and the check (plan D22) | `LOAD_CALC_TABLE`, `STATPEARLS_TABLE`, `PUBLISHED_TABLES`, `activeTable`, `checkLimits`, `checkCase`, `previewCheck`, `overLimitQuestion`, `volumeDose`, `readOwnRows`, `LimitSettings`, `OwnRowDraft` |

`@firstline/shared/anesthesia/testing` exports the test fixtures (`record`, `dose`, `reading`,
`anesCase`, …). `@firstline/shared/beta-features` exports the feature list and its helpers.

**The limit check.** `localAnestheticLimits.ts` moved from the phone unchanged: no number, no
rounding rule and no sentence differs, and every test that pins a number to its source moved
with it (`limits.test.ts`). These rulings are part of the contract, and the code already
follows them:

- Spinal (heavy) bupivacaine counts as bupivacaine.
- Doses of one drug with and without epinephrine each count against their own limit, and the
  two shares are added.
- The "Save anyway?" question is also asked when only the combined total passes 100%.
- The LoAD Calc table is applied to the chart weight as recorded, with its on-screen note.

To use the server's choice, build `LimitSettings` from `GET /limit-table`:
`{ tableId: current?.tableId ?? null, ownRows: current?.ownRows ?? [] }`, then
`activeTable(settings)`.

**Two shapes of one row.** `types.ts` has the shapes the prototype's screens were built on;
`api.ts` has the server's rows, which are those plus the server's columns
(`ServerEntryFields`). A `CaseDoseRow` is a `CaseDose`, so the totals, the page and the limit
check take server rows as they are. Two value lists are wider on the server: a case's status
(`SurgicalCaseStatus` has `planned` and `recovery`; the prototype's `CaseStatus` has only
`running` and `signed`) and staff roles (`CaseStaffRole` adds `supervisor` and `nurse` to
`StaffRole`). Screens that read server rows must handle the wider lists.

## What the phone changes

Nothing in `apps/mobile` syncs these tables yet. The phone keeps the prototype's local-only
`proto_*` tables until the next package. That package does the following.

### 1. Tables

Replace each local-only table with a synced one of the server's name, in
`apps/mobile/src/db/powerSyncSchema.ts`. Declare jsonb columns as text (JSON), booleans as
integers (0/1), times as text, and numeric columns as `column.real`, the way
`patient_observations.value_num` is declared today.

| Local-only table | Synced table | Columns to add |
| --- | --- | --- |
| `proto_surgical_cases` | `surgical_cases` | `encounter_id`, `mission_id`, `hospital`, `charting_user_id`, `charting_user_name`, `charting_device_id`, `charting_since`, `received_at` |
| `proto_case_staff` | `case_staff` | `patient_id`, `provider_type`, `author_id`, `author_name`, `device_id`, `uploaded_by_id`, `status`, `struck_at`, `struck_by_id`, `struck_by_name`, `received_at`, `updated_at` |
| `proto_case_events` | `case_events` | The seven entry columns below |
| `proto_case_doses` | `case_doses` | The seven entry columns below |
| `proto_case_fluids` | `case_fluids` | The seven entry columns below |
| `proto_case_readings` | `case_readings` | The seven entry columns below |
| `proto_case_checklist` | `case_checklist` | The seven entry columns below |
| (none) | `case_controlled_drugs` | New: the entry columns plus its own |
| (none) | `anesthesia_assessments` | New |
| (none) | `case_templates`, `drug_list`, `la_limit_tables` | New, read-only on the phone |

The seven entry columns the prototype's tables lack: `patient_id`, `received_at`,
`uploaded_by_id`, `struck_by_id`, `replaces`, `addendum`, `updated_at`. Every other column
keeps its name and meaning.

- `surgical_cases.status` may now be `planned` or `recovery` as well.
- The limit table setting moves from device storage (`LIMIT_SETTINGS_KEY`) to the newest
  `la_limit_tables` row. Only an admin changes it, through `POST /limit-table`.
- Rows already in `proto_*` tables on testers' phones are prototype data ("Not for real
  patients"). Whether to upload or drop them is the phone package's call; the routes accept
  them as they are if uploaded.
- Then remove the twelve names from `SYNCED_AHEAD_OF_THE_PHONE` in
  `apps/mobile/src/services/powersync/__tests__/uploadRoutes.test.ts`. That list exists only
  because the server side landed first; its test fails once the phone declares a table that is
  still on it.

### 2. Uploads

Add each synced table to `UPLOAD_ROUTES`
(`apps/mobile/src/services/powersync/uploadRoutes.ts`):

| Table | A new local row | A changed local row |
| --- | --- | --- |
| `surgical_cases` | `POST /api/anesthesia/cases`, the row as it is | `PATCH /api/anesthesia/cases/{id}` with only the changed fields from the patch list |
| `case_staff` | `POST /api/anesthesia/staff` | `PATCH /api/anesthesia/staff/{id}` with `until_at`, or the strike |
| `case_events`, `case_doses`, `case_fluids`, `case_readings`, `case_checklist`, `case_controlled_drugs` | `POST /api/anesthesia/{segment}` | `PATCH /api/anesthesia/{segment}/{id}` with `status`, `struck_at`, `struck_by_name` |
| `anesthesia_assessments` | `POST /api/anesthesia/assessments` | The strike, as above |
| `case_templates`, `drug_list`, `la_limit_tables` | Read-only on the phone (`serverWrittenOnly`): admins change them through the routes | |

- **Order:** `patients` → `patient_encounters` → `surgical_cases` → `case_staff` → the entry
  tables → `anesthesia_assessments` (it may point at a case). Use `uploadsAfter`.
  `ANESTHESIA_TABLE_ORDER` is the same order.
- **Never send a delete.** The phone must not delete these rows locally; there is no route for
  it and the row would come back.
- **A correction** is two local writes in one transaction: insert the new entry with
  `replaces`, and mark the old one struck. Upload the insert; the PATCH for the old one is then
  a strike of a struck entry and answers 200.
- **Signing** uploads as a PATCH of the case before that batch's entries. The server accepts
  the entries because they were typed before `signed_at`. After signing, every new entry needs
  `addendum = 1`.
- **A handover** is a local update of the four charting columns; send them together with
  `device_id`. Don't write `charting_handover` or `charting_taken_over` events locally: they
  come back through sync.
- **Answers.** 200 and 201 are done. 401, 5xx and network errors: try again
  (`UploadRetryError`). 404 for a row whose case or patient is in the same batch: try again.
  A 409 or a 400 will never pass: don't retry it; keep the row visible as "not saved on the
  server" and tell the user.
- **403 `feature_off`** needs a decision in the phone package. The phone hides the feature when
  the profile's `betaFeatures` lacks the key, so no new writes are made; but entries charted
  just before an admin switched it off are still queued, and a retry would hold every other
  upload behind them. Recommended: don't retry, keep those rows on the phone marked "not on the
  server", and upload them when the feature is on again.

### 3. Reading

- Sort entries in code with `byHappened` (`entries.ts`), not with SQL `ORDER BY` on the text
  column: a timestamp written on the phone and one delivered by sync are different text forms
  of the same moment. `toMs` (`clock.ts`) reads both.
- `received_at` is null on a row until the server has stored it. That is the "not yet on the
  server" mark.
- Show the feature only when `isBetaFeatureOn(profile, ANESTHESIA_RECORD_FEATURE)`. The
  prototype's own switch on the phone (plan D20) goes away then.
- Templates and drugs: the organization's active rows when there are any, else the built-in
  lists.

## Checking it

- Unit tests: `packages/shared/src/anesthesia/*.test.ts` (rules, validators, the moved logic),
  `packages/shared/src/beta-features/betaFeatures.test.ts`.
- Against a database: `apps/web/lib/anesthesia/anesthesia.db.test.ts`, run with
  `ANESTHESIA_TEST_DATABASE_URL` pointing at a migrated and seeded scratch database.
- End to end: `scripts/anesthesia/e2e.ts` against a local dev server (its header says how). It
  can be run again and again.

## The two clearances (plan D16)

Added by the web package. Rules and types: `packages/shared/src/anesthesia/webClearance.ts`.
Server side: `apps/web/lib/anesthesia/clearance.ts`, `apps/web/lib/org/surgeryClearance.ts`.

A chart shows two marks beside the patient's status:

- **Triage: cleared** keeps its meaning: the status is "Pre-Op / Cleared" or further along.
- **Anesthesia: ready** is read from the newest assessment that is not struck (`ready`). It is
  never set on its own.

### The setting

An organization chooses which of them a patient needs before the status can be set to
"Pre-Op / Cleared" (`SurgeryClearanceRule`):

| Value | Meaning |
| --- | --- |
| `triage` | The default. Setting the status is the clearance, as before this setting existed. Nothing below applies |
| `anesthesia` | The newest assessment must say Ready |
| `both` | The assessment must say Ready and triage must have given its mark by hand |

It is the column `organization_profile.surgery_clearance` (not synced). It is applied only
while the anesthesia beta feature is on: with the feature off every server behaves as with
`triage`, whatever is saved.

`GET /api/org/profile` carries `surgeryClearance` while the feature is on, and no such field
while it is off. Read it with `surgeryClearanceOf(profile)`: a profile without the field means
`triage`.

### Routes

Under `/api/anesthesia`, same errors as the other routes.

| Route | Body | Answer |
| --- | --- | --- |
| `GET /clearance-setting` | | `ClearanceSettingResponse`: `{ rule, applied }`. `rule` is the saved value, `applied` says whether the feature is on. Any approved account |
| `POST /clearance-setting` | `{ rule }` | `ClearanceSettingResponse`. An admin, with the feature on |
| `GET /clearance?patientId=` | | `PatientClearanceResponse`: `{ rule, needed, status, triage, anesthesia, missing, triageMarkByHand }`. An account that may open the chart; 404 otherwise |
| `POST /clearance` | `{ patientId, cleared }` | `PatientClearanceResponse`. Triage gives its mark by hand, or takes it back |

`POST /clearance` is for triage, coordinator and evacuation accounts and admins
(`canGiveTriageMark`), with the feature on, and only when the setting is `both` (400 `invalid`
otherwise: with any other setting the status says it). Every change is a new row in
`patient_clearances` (`patient_id`, `kind`, `cleared`, who, when); the newest row is the one in
use, and none is removed. Sending the state the mark already has adds nothing. The table is not
synced; it goes with the patient on delete and is in server backups.

In `PatientClearanceResponse`, `missing` lists the marks still needed before the status can be
set (empty with `triage`, and empty for a patient already cleared), and `triageMarkByHand` says
whether the hand mark is offered now.

### Setting the status

The routes that store a patient's status ask before a patient who is not cleared becomes
"Pre-Op / Cleared": `PATCH /api/patient/{id}`,
and for a new patient `POST /api/patient` and `POST /api/patient/drafts/publish`. Any other
status change, and a move back to cleared from a later status, is not asked about.

With `triage` (or the feature off) nothing changes: same requests, same answers.

With `anesthesia` or `both`, when a needed mark is missing:

- A client that sends the header `x-clearance-check: 1` gets **409** `ClearanceRefusal`:
  `{ code: 'clearance_missing', error, missing, rule }`. `error` is the sentence to show, for
  example `This patient can't be set to Pre-Op / Cleared yet. Missing: "Anesthesia: ready".`
  Nothing in the request is saved.
- A client that does not send it (a phone that has not been updated) gets its usual **200**:
  its other changes are saved, the status stays as it was, and the answer carries the same
  `ClearanceRefusal` under `clearance` beside the patient. So an old phone's upload queue never
  stalls on this, and its local status is put right by the next sync. A new patient sent as
  cleared is stored as "Pre-Op / Not Cleared".

`clearanceRefusalOf(body)` reads the refusal from either answer.

For the phone package: send the header on a status change the user makes by hand and show
`error`; show the two marks from `GET /clearance`; offer the hand mark when `triageMarkByHand`
is true and `canGiveTriageMark` says the account may.

Checks: `packages/shared/src/anesthesia/webClearance.test.ts`,
`apps/web/lib/anesthesia/clearance.db.test.ts` (run with `CLEARANCE_TEST_DATABASE_URL`), and the
clearance steps of `scripts/anesthesia/e2e.ts`.

## Beta mark, and the record on a demo server

Added 20 Dec 2026. Where this section and an earlier line of this file disagree about a demo
server ("every beta feature stays off there", "Demo reset", "Demo seed"), this section holds.

### The beta mark

Until an anesthesiologist has reviewed the record it is marked as beta wherever it shows. The
words are constants of `@firstline/shared/beta-features` (`betaNotes.ts`), for both clients:

| Constant | Text | Where the web shows it |
| --- | --- | --- |
| `BETA_BADGE_LABEL` | `Beta` | A small badge on the chart's Anesthesia section header, the case view's header, the assessment form and the admin settings |
| `ANESTHESIA_BETA_NOTE` | `Beta. Not yet reviewed by an anesthesiologist.` | The badge's hover and tap text, and a line under the case view's header |
| `ANESTHESIA_BETA_PRINT_NOTE` | `Recorded with Firstline's anesthesia record (beta).` | One small line at the foot of the printed page |

### On a demo server

A demo server (`await isDemo()`) has the anesthesia record **on for every visitor**.

- `BETA_FEATURES_ON_IN_DEMO` (same file) lists the features a demo has on; `isAlwaysOnInDemo(key)`
  asks about one. Today: `anesthesia_record`.
- The seed writes the switch row and one signed, made-up case when it is called with
  `anesthesiaRecord: true`, which the reset of a demo server does (`lib/demo/reset.ts`). The
  local script `pnpm db:seed-demo` does not: a database it fills has the feature off, like any
  organization's server.
- `org_feature_flags` and the case tables stay in `WIPE_TABLES`: every reset empties them and
  the seed writes the switch and the sample case again, with the same ids. What a visitor
  charted, assessed or picked is gone after the reset.
- `/api/org/profile` therefore lists `anesthesia_record` in `betaFeatures` on a demo, and carries
  `surgeryClearance: "triage"`.

What the demo policy (`lib/demo/policy.ts`) does with each route:

| Route | Read | Write |
| --- | --- | --- |
| `/api/admin/GET/beta-features` | allowed: the Beta features section shows | |
| `/api/admin/POST/beta-features` | | blocked: one visitor would switch a feature for everyone |
| `/api/anesthesia/cases`, `/cases/{id}`, `/{table}`, `/{table}/{id}`, `/clearance` | allowed | allowed: real, the reset undoes it |
| `/api/anesthesia/given` | allowed: a visitor reads it from their own copy of a chart | no write exists |
| `/api/anesthesia/limit-table` | allowed | allowed: real, back to "none picked" after the reset |
| `/api/anesthesia/clearance-setting`, `/drug-list`, `/templates` | allowed | blocked |

A blocked request gets the demo's usual 403 (`DEMO_BLOCKED_MESSAGE`, demo-mode contract). The
policy only decides whether a request reaches its route. The route's own rules still apply, so
on a demo too **only a Doctor account writes the record**, and only an admin picks the limit
table.

A visitor picks who they enter as, from closed lists on the server (`DEMO_ROLES` and `DEMO_KINDS`
in `lib/demo/info.ts`; decided by Kyle, 20 and 22 Dec 2026). With a role alone:

| Role | Account (`lib/demo/seed.ts`) | With the anesthesia record |
| --- | --- | --- |
| `admin`, the default | `DEMO_ADMIN_KEY`: a triage account with admin rights | Reads and prints the sample case and picks the limit table. Refused with "Only clinicians can add to an anesthesia record" when starting a case or writing an assessment |
| `doctor` | `DEMO_DOCTOR_KEY`: an approved Doctor account that is not an admin. She leads one patient, shares a specialty with others and has a care-team row on the sample case's patient | Writes an assessment (and so sets "Anesthesia: ready"), starts a case, charts and signs, on the charts a doctor may open. Cannot pick the limit table or open an admin page |

- A role alone is one word of that list: `POST /api/demo/session` takes
  `{ "role": "doctor" }` and the web card's **Enter as a doctor** sends the same word through
  `signIn("demo", { role })`. No id, e-mail or account type in a request picks the account; any
  other value answers 400 (`That role is not offered in the demo`), and a request without a
  role enters as the admin, as before.
- Since 22 Dec 2026 a request may instead carry the entry's choices
  ([demo contract](../demo-mode-contract.md), section 2): the kind of account, admin rights yes
  or no, and for orthopedics one specialty. What the record allows follows the account as
  always: a clinician writes, with or without admin rights; whoever has admin rights picks the
  limit table; a triage account reads and prints. A visitor can switch their own admin rights
  later (`POST /api/demo/me`).
- `/api/org/profile` lists both in `demo.roles`. A client shows a second entry only when
  `doctor` is listed.
- The entry changes who is signed in and nothing else. The policy below reads the method and
  the address, never the session, so every blocked route is blocked for every kind of account;
  the clinician's writes land in tables the reset wipes; and an entry without admin rights never
  signs anyone in with them: they are taken off the visitor's account first, and the entry is
  refused if they are still there (`demoAccountProblem` in `lib/demo/session.ts`).
- The phone app offers the doctor too: a second button on the demo panel of its sign-in screen,
  shown when the profile's `demo.roles` lists `doctor`, calls `authService.demoSession('doctor')`.
  "Try the demo" and "Enter the demo" send no role and come in as the admin, as before.
- The doctor opens charts by the usual rule: her specialty, or the care team. She is on the care
  team of the sample case's patient, so that chart and the sample case open for her directly.
  The chart screens (web and phone) read the care team copied onto the patient row; the seed
  writes that copy from the same list as its `patient_care_team` rows, for every seeded patient
  (`seed.test.ts` compares the two). This came with seed version `2026-12-20.2`: a demo server
  running an older seed resets to it when the next visitor enters after the deploy, or at the
  nightly reset, whichever is first.

On the web the Beta features section shows the anesthesia switch on and locked, with the line
`ALWAYS_ON_IN_DEMO_NOTE` (`Always on in the demo.`). The clearance setting is shown without its
choices; the drug list and the templates are shown without the controls that change them
(`DEMO_BLOCKED_ADMIN_PARTS` in `lib/demo/adminSections.ts`).

For the phone package: lock the switch the same way when the profile carries `demo`, and use
the three constants above for the badge, its text and nothing else.

### The sample case

`lib/demo/anesthesiaSample.ts`. One finished, signed case on the seeded patient who has a
weight on the chart (Mahmoud Qasem, 81.5 kg): a closed reduction under ketamine, surgeon-led
with a watcher named by typed text, three days before "now", from 07:00 UTC.

- 8 rounds, the steps of a case with nothing cut (incision and tourniquet skipped), checklist
  pauses 1 and 2, one bag of fluid first typed as 5000 ml, struck and replaced by 500 ml.
- The Missing list shows two lines: checklist pause 3 not done, and one stretch of 10 minutes
  without a round.
- **One dose line**: ketamine, `KETAMINE_IV_MG_PER_KG` (2 mg/kg IV, MSF Essential drugs, the
  line cited in `research/01-clinical.md` section 5) times the weight on the seeded chart,
  163 mg. No other dose is seeded because that file cites no other number that is a dose to
  give. A new seeded dose needs a number cited there, with the source in a comment beside it.
- No limit-table choice, no drug list, no templates, no controlled-drug line.
- **One assessment before** (`anesthesiaSampleAssessment`), on the same patient, written an
  hour before the case by the surgeon who charted it: ASA class II, Mallampati II, teeth
  missing, mouth opening and neck movement normal, "Airway expected to be difficult" answered
  no, asthma or lung disease and smoking answered yes, two history items answered no, plan
  General, consent noted, Ready. Every answer is an option of the form. It carries no dose and
  no fasting time. It belongs to the patient (no case id), so the open case reads it as the
  patient's newest and shows its key facts.
  - **The reset** writes the same row again: it has a seed id.
  - **A visitor's own copy** of the chart carries its own copy of the row (the copy id of the
    seeded row in that visitor's space), kept as one row by every later reset.
  - **A copy made before this row was seeded does not get it**, at the next reset or any later
    one: the reset puts a copy back as it was. That visitor sees the case with "No assessment"
    until their copy is made again: by starting fresh, or after a day without using the demo
    (the next reset then removes the copy, and entering again makes a new one from the seed).

Checks: `packages/shared/src/beta-features/betaNotes.test.ts`,
`apps/web/lib/demo/anesthesiaSample.test.ts`, `seed.test.ts`, `policy.test.ts`,
`adminSections.test.ts`, the render tests beside the chart and admin components, and
`apps/web/lib/demo/resetAnesthesia.db.test.ts` (run with `DEMO_RESET_TEST_DATABASE_URL` on a
throwaway database: it resets all of it).
