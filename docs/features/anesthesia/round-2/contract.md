# Anesthesia record, round 2: the contract

What round 2 stores, what sync sends to phones, what `@firstline/shared/anesthesia` exports for
it, and what the routes of Phase 5B take and answer. Phases 6 to 13 and the drugs plan's
phases are built against this file. The plan is [README.md](./README.md) (the work order) and
[the drugs plan](../drugs-on-a-mission/README.md); the first contract, which this one adds to and
does not replace, is [../contract.md](../contract.md).

When this file and the code differ, the code is right and this file has a bug: fix it.

**Where things stand.** Phase 5 added the tables, the columns, the sync rules, the phone's schema
names and the shared types. Phase 5B added the routes marked "5B" below, the rights and the
notices. **No screen calls them yet,** and the phone uploads none of the new tables: the tables
stay empty on every server until the phases that show them. A route marked with a later phase
does not exist yet.

Four things hold everywhere, as in the first contract:

- **Nothing is removed, and everything is added.** No column, table or rule of the first contract
  changed its meaning. A phone build from before this round keeps working: it does not show
  drips, handoffs, requests or paper marks, and shows a short case as an ordinary case.
- **The server never works out or returns a dose, a rate or a total.** It stores what was typed.
  Nothing here holds a preset dose, a proposed rate or a limit, and no unit is converted.
- **Draft clinical lists are stored as text.** Short-case kinds, request reasons and
  destinations are checked in shared code, not by the database, so a clinician's correction
  needs no database change. Each is marked `DRAFT_LABEL` ("Draft, not yet checked by a
  clinician") in its file.
- **Off with the Beta feature.** With `anesthesia_record` off every write route answers 403
  `feature_off`, as in the first contract, and so do the requests routes on read and write. The
  record's reads stay as the first contract has them, drips and handoffs included: what was
  charted can still be read. The settings read answers the defaults.

## Tables

Eight new tables and five new columns, added by one migration (generated in Phase 5; it only
adds). The record's own tables are in `apps/web/db/schema/anesthesiaRound2.ts`; the new columns
are in `anesthesia.ts`, `patients.ts` and `organization.ts` of the same folder. Column names are
the database's; routes use the same names in camelCase. All times are `timestamp with time zone`.

| Table | Reaches phones | What it is |
| --- | --- | --- |
| `surgical_cases` (2 new columns) | Yes | The kind of a case |
| `patient_media` (1 new column) | Yes | The case a paper page belongs to |
| `case_infusion_steps` (new) | Yes | Drips: an entry table |
| `case_handoffs` (new) | Yes | After the case: an entry table |
| `anesthesia_requests` (new) | Yes | Asking for anesthesia |
| `anesthesia_request_events` (new) | No | A request's history |
| `mission_anesthesia_settings` (new) | Yes | A mission's Anesthesia settings |
| `organization_profile` (1 new column) | No | The switch that lets leads edit two lists |
| `anesthesia_list_changes` (new) | No | The history of those two lists |
| `mission_drug_sheet_rows` (new) | Yes | The drugs sheet of a mission |
| `mission_drug_sheet_changes` (new) | No | The sheet's history |

Every new table has an `id` primary key: the `powersync` publication is made `FOR ALL TABLES`
(`apps/powersync-server/setup-database.sh`), so a new table is published the moment it exists,
and a published table without a primary key cannot be updated.

**Deleting.** As in the first contract. Rows that belong to a patient go with the patient
(cascade). Every link to `users` is `ON DELETE SET NULL` with a name beside it. A mission's
settings and its drugs sheet go with the mission (cascade); a request keeps its row when its
mission is deleted (`mission_id` set null, `scope_key` unchanged).

**Mission-keyed rows** carry `mission_id` (nullable, for the foreign key) and `scope_key`
(`varchar(40)`, never null: the mission id as text, or `org` for an organization without
missions, `ORG_SCOPE`), as My cases' tables do: a null key never lands in a sync bucket.

**`demo_space`** (uuid, null on every server that is not a demo) is on every new table but
`anesthesia_list_changes`. It is never sent to phones. See [Demo](#demo).

### `surgical_cases`: the kind of a case

| Column | Type | Notes |
| --- | --- | --- |
| `kind` | varchar(16), not null, default `operation` | `operation` or `short` (`CASE_KINDS`). Set when the case is made, never changed |
| `short_kind` | varchar(32) | Only on a short case. Draft list `SHORT_CASE_KINDS`: `airway_help`, `nerve_block`, `line`, `sedation_elsewhere`, `epidural_or_pain`, `other` |

- Every case from before this round is an `operation`: the column's default says so without a
  row being rewritten.
- Read a stored row with `caseKindOf(row.kind)`: a missing column (an older phone row) and a
  value a build does not know both read as `operation`. An older build therefore shows a short
  case as an ordinary case, never the other way round.
- A short case is anesthesia work outside an operation (plan D9). It is always started now, and
  it never moves the patient's status.

#### The short Missing list

Draft, not yet checked by a clinician (`SHORT_CASE_MISSING`, `SHORT_KINDS_THAT_NEED_A_DOSE` in
`packages/shared/src/anesthesia/shortCase.ts`; read by `shortMissingList` in `missing.ts`). A
short case is asked these four things and nothing else of the full list:

| Line | Listed when |
| --- | --- |
| No start time | The step "Anesthesia start" is not charted |
| No end time | The step "Anesthesia end" is not charted |
| No dose charted | The kind is `nerve_block` or `sedation_elsewhere`, and the case has no dose and no drip that counts |
| No note | No note with text is charted |

A struck entry does not count. A line placed with no dose is not a gap. Like the full list, it
lists gaps and judges no value.

One more line is shared with the full list (`dripsWithNoStop` in `missing.ts`): once a case is
over (its end is charted, or the record is signed), each drip with no stop that counts is listed
as "{drug} drip: no stop charted, started {time}". While the case runs a drip with no stop is no
gap. The line holds nothing back, and no stop or total is ever written by the app.

### `patient_media`: a paper page names its case

| Column | Type | Notes |
| --- | --- | --- |
| `case_id` | uuid | → `surgical_cases`, set null. Index where set |

- `source` (text, existing) gets one more value, `anesthesia_paper`
  (`PAPER_PAGE_SOURCE`). A paper page is a chart photo with that source and a `case_id`
  (plan D12). No row from before this round has either.
- The upload route accepts both (Phase 5B, [below](#routes)). Uploads stay blocked on a demo.

### `case_infusion_steps`: drips

An entry table: the seventeen [entry columns of the first contract](../contract.md#entry-columns)
(`id` made on the device, `case_id`, `patient_id`, the times, the author, `status`, the strike
columns, `replaces`, `addendum`, `updated_at`), with the same two indexes, plus:

| Column | Type | Notes |
| --- | --- | --- |
| `infusion_id` | uuid, not null | The id of the drip's `start` entry. A start carries its own id. No foreign key: a stop may reach the server before its start |
| `step` | varchar(8), not null | `start`, `rate`, `stop` (`INFUSION_STEP_KINDS`) |
| `drug` | text, not null | As shown: a list name or free text. On every step, so one entry reads alone |
| `drug_key` | varchar(64) | Key in the drug list, when it came from there |
| `strength` | text | As typed. Never parsed |
| `route` | varchar(64) | |
| `rate` | numeric | On `start` and `rate`: above 0, as typed. Null on `stop` |
| `rate_unit` | varchar(32) | As typed (`ml/h`, `mcg/kg/min`). Never converted |
| `total` | numeric | On `stop` only, optional: 0 or more, filled in by a person |
| `total_unit` | varchar(32) | Needed with `total`. Never converted |
| `total_source` | varchar(8) | Needed with `total`: `typed`, or `taken` when the person took the figure the screen showed (`INFUSION_TOTAL_SOURCES`) |

Index on `infusion_id` too.

- Append-only like every entry. Each change of rate is its own entry; a wrong one is struck and
  replaced.
- `validateInfusionStepFields` holds the rules above. `infusionsOf(steps)` puts a case's entries
  together as drips (struck ones left out): a drip with no stop that counts is `running`; two
  stops that count are both kept and the drip says `stoppedTwice`.
- **The server proposes no rate and no total.** A worked-out figure beside the total field is
  the charting screen's, shown only when the mission's `drip_figure` setting is on and only for a
  plain amount per hour or per minute (plan D7).
- A drip never feeds the local anesthetic check (plan D19).

### `case_handoffs`: after the case

An entry table: the seventeen entry columns and the two indexes, plus:

| Column | Type | Notes |
| --- | --- | --- |
| `went_to` | varchar(64), not null | A destination key: a built-in one (draft list `HANDOFF_DESTINATIONS`: `recovery_area`, `ward`, `intensive_care`, `home`, `another_hospital`, `other`) or one the mission's list added |
| `went_to_label` | varchar(80), not null | The destination as it was shown when this was charted, so the entry reads the same after the mission's list changes |
| `went_to_note` | text | At most 500 characters |
| `receiver_user_id` | uuid | → `users`, set null. The account that took over |
| `receiver_name` | text | Their name as it was then, or a typed name. Needed with `receiver_user_id` |
| `receiver_role` | varchar(64) | As typed. A label, never a right |

- A receiver is optional (a patient who went home). `validateHandoffFields` holds the rules;
  whether `went_to` is on the mission's list is the route's to check
  (`handoffDestinationProblem`): a built-in place always passes; any other key must be on the
  list of the case's mission (its patient's mission when the case names none). A key on neither
  is still taken when the mission's list was changed after the entry was typed, so an entry
  charted offline is never lost to a later change of the list.
- `currentHandoff(handoffs)` is the newest one that is not struck. A wrong handoff is struck and
  replaced; after signing it is an addendum.

### `anesthesia_requests`: asking for anesthesia

A changeable row like `case_calls`, not an entry of the record.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `patient_id` | uuid, not null | → `patients`, cascade |
| `mission_id` | uuid | → `missions`, set null. The patient's mission when it was asked |
| `scope_key` | varchar(40), not null | |
| `reason` | varchar(32), not null | Draft list `REQUEST_REASONS`: `operation`, `assessment`, `airway_help`, `nerve_block`, `line`, `sedation_elsewhere`, `epidural_or_pain`, `other` |
| `reason_other` | varchar(80) | Only with `other`, and needed there |
| `urgency` | varchar(8), not null | `now`, `later` |
| `wanted_on` | date | Only with `later`, optional |
| `asked_by_id`, `asked_by_name`, `asked_at` | uuid → `users` set null; text not null; timestamptz not null default now | Who asked |
| `held_by_id`, `held_by_name`, `held_since` | uuid → `users` set null; text; timestamptz | Who took it. All null until taken, and again after it is given back |
| `told_again_at` | timestamptz | When an untaken `now` request was passed up. Set once |
| `closed_at`, `closed_by_id`, `closed_by_name` | timestamptz; uuid → `users` set null; text | |
| `close_reason` | varchar(16) | `case_made`, `done`, `withdrawn` (`REQUEST_CLOSE_REASONS`) |
| `case_id` | uuid | → `surgical_cases`, set null. The case that closed it |
| `recipient_count` | integer, not null, default 0 | How many people were told when it was asked |
| `created_at`, `updated_at` | timestamptz, not null, default now | |

Indexes: unique on `patient_id` where `closed_at` is null (**one open request per patient**);
(`scope_key`) where `closed_at` is null.

- **A case closes it, in the database.** The trigger `anesthesia_request_closed_by_case` on
  `surgical_cases` (after insert) closes the patient's open request with `case_made`, the new
  case's id and its maker, when the new case is a short case, or when it is an operation and the
  request's reason was `operation` (`caseClosesRequest` says the same in code). It leaves a
  request alone that was asked after the server received the case, so a restore that puts an old
  case back closes nothing. It writes only `anesthesia_requests`.
- **A request opens no chart** (Kyle, Q71). Taking it puts the taker on the patient's care team,
  as being put on a case does; the chart then opens by the rule that exists.

### `anesthesia_request_events`: a request's history (server only)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `request_id` | uuid, not null | → `anesthesia_requests`, cascade |
| `what` | varchar(16), not null | `asked`, `told`, `told_again`, `taken`, `given_back`, `given_to`, `withdrawn`, `closed` (`REQUEST_EVENT_KINDS`) |
| `by_id`, `by_name` | uuid → `users` set null; text | Who did it. Null for the server's own lines (`told`, `told_again`) |
| `to_id`, `to_name` | uuid → `users` set null; text | With `given_to`: who it was given to |
| `at` | timestamptz, not null, default now | |

Append-only. Index on (`request_id`, `at`). In no sync rule: read through the request's route.

### `mission_anesthesia_settings`

One row per mission key; no row means the defaults (`missionAnesthesiaDefaults()`).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `mission_id` | uuid | → `missions`, cascade |
| `scope_key` | varchar(40), not null | Unique with `demo_space` (nulls not distinct) |
| `drip_figure` | boolean, not null, default false | Show a worked-out figure beside a drip's total field |
| `list_last_round` | boolean, not null, default true | Show the last round, with its age, on the Theatre list |
| `recovery_round_minutes` | integer, not null, default 15 | Minutes between rounds in recovery. A draft; 5 to 120 in shared code |
| `destinations` | jsonb, not null, default `[]` | The mission's own list of places, `[{ key, label }]`. Empty means the built-in draft list (`destinationsInForce`) |
| `sheet_keepers` | varchar(16), not null, default `lead` | Who keeps the drugs sheet: `lead` (the anesthesia lead and admins) or `anesthesia_staff` (everyone on the mission who holds Anesthesia) |
| `updated_by_id`, `updated_by_name` | uuid → `users` set null; text | |
| `updated_at`, `created_at` | timestamptz, not null, default now | |

- The organization's lists (drugs, templates, the limit table) and the clearance rule are not
  here: they stay one per organization.
- `validateMissionAnesthesiaSettings` refuses any field that is not one of the five settings, so
  nothing here can carry a dose, a rate or a limit.
- Read a stored row, the server's or a phone's, with `missionAnesthesiaSettingsOf(row)`.

### `organization_profile`: the switch for leads

| Column | Type | Notes |
| --- | --- | --- |
| `anesthesia_leads_edit_lists` | boolean, not null, default false | Plan D22. While on, an anesthesia lead of a mission that is not completed may change the drug list and the case templates. Never the limit table, the clearances or the Beta switch |

Read by Phase 5B (`listRights.ts`, straight from the table on every save). Set by Phase 6C: an
admin saves it as the field `anesthesiaLeadsEditLists` of `POST /api/admin/POST/org-profile`,
the route that saves the rest of the organization's profile, and reads it back as
`about.leadsMayChange` of `GET /list-changes`. It is not sent to phones and is not part of the
profile every client reads (`/api/org/profile`).

### `anesthesia_list_changes`: the lists' history (server only)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `list` | varchar(16), not null | `drug_list`, `case_templates` (`LEAD_EDITABLE_LISTS`) |
| `row_key` | varchar(64), not null | The drug's or the template's `key` |
| `change` | varchar(16), not null | `added`, `changed`, `switched_off`, `switched_on` (`listChangeKind`) |
| `before`, `after` | jsonb | The row before and after. `before` is null when it was added |
| `by_id`, `by_name` | uuid → `users` set null; text | |
| `by_as` | varchar(16), not null | `admin`, `anesthesia_lead` |
| `mission_id` | uuid | → `missions`, set null. The lead's mission |
| `at` | timestamptz, not null, default now | |

Append-only. Index on (`list`, `row_key`, `at`). Written for admins' changes too (plan D23). It
has no `demo_space`: the two lists cannot be saved on a demo, so it holds seeded lines only.

### `mission_drug_sheet_rows`: the drugs sheet

One row per drug and strength on a mission ([the drugs plan](../drugs-on-a-mission/README.md),
D1 and D2). The record never reads it: nothing about the sheet shows, warns or blocks while
charting.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `mission_id` | uuid | → `missions`, cascade |
| `scope_key` | varchar(40), not null | |
| `drug_key` | varchar(64) | Key in the drug list; null for a typed name |
| `name` | varchar(255), not null | As shown |
| `strength` | text | As typed. Never parsed |
| `amount_unit` | varchar(16) | **Optional.** The row's one count unit (ampoules, vials, a typed word). Both numbers of the row are in it |
| `on_site` | varchar(16), not null, default `not_known` | `yes`, `no`, `not_known` |
| `amount` | numeric(9, 2) | **Optional.** How many are on site, in `amount_unit` |
| `amount_note` | varchar(40) | **Optional.** A short note about what is on site, beside or instead of the number |
| `on_site_by_name`, `on_site_at` | text; timestamptz | Who last wrote the on-site part, and when they typed it |
| `needed` | boolean, not null, default false | A tick a person gives |
| `needed_amount` | numeric(9, 2) | **Optional.** How many are needed, in `amount_unit` |
| `needed_note` | varchar(40) | **Optional** |
| `needed_by_name`, `needed_at` | text; timestamptz | Who last wrote the needed part, and when they typed it |
| `note` | varchar(200) | The row's note |
| `source` | varchar(16), not null, default `team` | `team`, or `local_report` for a row that came from a report a lead took |
| `reported_by_name` | text | Who reported it, on a taken report line |
| `updated_by_id`, `updated_by_name` | uuid → `users` set null; text | |
| `updated_at`, `created_at` | timestamptz, not null, default now | |

Unique on (`scope_key`, `name`, `strength`, `demo_space`), nulls not distinct: one row per drug
and strength on a mission.

- **An amount is a number, a note, or both** (Kyle, Q72: "a number where the lead wants one, a
  note otherwise"). `amount` and `amount_unit` are real fields, optional beside `amount_note`;
  so are `needed_amount` and `needed_note`.
- The type leaves room; the rule is in shared code, written in the drugs plan's Phase DR2A
  (`packages/shared/src/anesthesia/drugSheet.ts`): a number is whole, from 1 to 999999 (a
  draft), and cannot be saved without the unit.
- **Stored fields only.** The server adds up and compares nothing in this phase, and no route
  writes the table yet. What the app may ever do with a number is one comparison on one row
  (the drugs plan, D13).

### `mission_drug_sheet_changes`: the sheet's history (server only)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `row_id` | uuid, not null | → `mission_drug_sheet_rows`, cascade |
| `mission_id` | uuid | → `missions`, cascade |
| `part` | varchar(8), not null | `on_site`, `needed`, `row`: the three parts of a row that change apart (the drugs plan, D11) |
| `before`, `after` | jsonb | That part before and after |
| `by_id`, `by_name` | uuid → `users` set null; text | |
| `typed_at` | timestamptz | When the person typed it, by their device |
| `at` | timestamptz, not null, default now | When the server stored it |
| `via` | varchar(8), not null | `web`, `phone`, `report` |
| `kept` | boolean, not null, default true | False for the side of a clash that was not kept |

Append-only. Index on (`row_id`, `at`). In no sync rule.

### Functions and triggers

In `apps/web/db/migrations/anesthesia_round2.sql`, run on a fresh database after the baseline
(`POST_BASELINE_FILES`) and carried word for word at the end of the migration.

| Name | On | What it does |
| --- | --- | --- |
| `space_from_patient` (the existing `demo_space_from_patient()`) | `case_infusion_steps`, `case_handoffs`, `anesthesia_requests` | Fills `demo_space` from the patient |
| `space_from_request` (`demo_space_from_anesthesia_request()`) | `anesthesia_request_events` | Fills `demo_space` from the request |
| `space_from_sheet_row` (`demo_space_from_drug_sheet_row()`) | `mission_drug_sheet_changes` | Fills `demo_space` from the sheet's row |
| `anesthesia_request_closed_by_case` (`anesthesia_request_close_for_case()`) | `surgical_cases`, after insert | Closes the patient's open request (above). Writes only `anesthesia_requests` |

No trigger writes a row of a table from before this round.

## Routes

All under `/api/anesthesia`, with the bodies, the answers, `camelKeys` and the error body of the
first contract. Each has its rule in `apps/web/lib/demo/policy.ts`. The routes marked 5B exist;
the others come with their phase.

| Route | Who | Body | Answer | Phase |
| --- | --- | --- | --- | --- |
| `POST /cases` with `kind` | As today | `SurgicalCaseInput` plus `kind`, `shortKind` (`validateCaseCreate`). A short case needs no `operation`, `templateKey`, `staffingMode` or `monitors` | `CaseWriteResponse`; the case carries `kind` and `shortKind`. A short case is made running, today as its day | 5B |
| `GET /infusion-steps?caseId=`, `POST /infusion-steps`, `PATCH /infusion-steps/{id}` | As the other entry routes | The entry fields plus `InfusionStepFields` (`validateServerEntryInput`) | `ServerEntriesResponse`, `ServerEntryWriteResponse`: the shapes of `EntriesResponse` and `EntryWriteResponse` | 5B |
| `GET /handoffs?caseId=`, `POST /handoffs`, `PATCH /handoffs/{id}` | As the other entry routes | The entry fields plus `HandoffFields` | As above | 5B |
| `GET /cases?patientId=`, `GET /cases/{caseId}`, `PATCH /cases/{caseId}` | As today | | Every case carries `kind` and `shortKind`; `CaseRecordResponse` gains `infusionSteps` and `handoffs` | 5B |
| `GET /mission-settings?missionId=` | The mission's current members and admins; the organization's own (`org`, or no `missionId`): any approved account | | `MissionAnesthesiaSettingsResponse`: `{ settings, row, canEdit }`. With the Beta feature off: the defaults, `row` null, `canEdit` false | 5B |
| `PUT /mission-settings` | An admin, or that mission's anesthesia lead | `missionId` (or `org`) plus `MissionAnesthesiaSettingsInput` | `MissionAnesthesiaSettingsResponse` | 5B |
| `GET /api/anesthesia-settings/team?missionId=` (outside `/api/anesthesia`: the settings page's own route) | The mission's current members and admins; anyone else gets 404. `org` or no `missionId`: an empty team | | `MissionTeamResponse`: `{ team, localStaff }`. A member: `id`, `name`, `image`, `specialties`, `markers` (the stored names) and `level`, which is words only ("Nurse anesthetist, in training", or "Not stated"). The anesthesia lead first, then people holding Anesthesia, then the rest. With the Beta feature off: 403 `feature_off` | 6 |
| `GET /requests?missionId=` or `?patientId=` | `missionId`: the mission's current members and admins. `patientId`: whoever may open that chart | | `AnesthesiaRequestsResponse`: `{ requests, about }`, open ones first, at most 200; with `patientId` also `mayAsk` and `localStaff` | 5B, 9 |
| `POST /requests` | Whoever may open that patient's chart | `AnesthesiaRequestInput` (`validateAnesthesiaRequest`) | `AnesthesiaRequestResponse`: `{ request, events, about, told }`, 201 | 5B, 9 |
| `GET /requests/{id}` | Whoever may see its mission's queue or open its patient's chart | `?people=1`: also `giveTo`, for a caller who may give it to someone | `AnesthesiaRequestResponse` | 5B, 9 |
| `PATCH /requests/{id}` | By action, below; first whoever may read it | `AnesthesiaRequestActionInput`: `{ action, toUserId? }` (`validateRequestAction`) | `AnesthesiaRequestResponse` | 5B |
| `POST /drug-list`, `POST /templates` | Admins; and a lead while the switch is on | As today, plus an optional `basedOnUpdatedAt`. A body with a field the list does not have is refused (400) | As today, and one line in `anesthesia_list_changes` when something changed | 5B |
| `GET /list-changes[?list=]` | Admins; and a lead while the switch is on (the rule of the two POSTs above). Anyone else: 404 | | `ListChangesResponse`: `{ changes: AnesthesiaListChangeRow[], about }`, newest first, at most 200 (`LIST_CHANGES_MAX`). `about`: `{ as, mayChange, leadsMayChange }`, what the caller may change, from the same rule as the POSTs. A read: nothing is stored or sent | 6C |
| `GET`, `PUT /drug-sheet` | The mission's people; keepers | The drugs plan, Phase DR2 | | DR2 |

- **The two entry tables are in `SERVER_ENTRY_ROUTE_SEGMENTS`**
  (`packages/shared/src/anesthesia/serverEntries.ts`) with the segments `infusion-steps` and
  `handoffs`, beside the first contract's eight. They are **not** in `ENTRY_ROUTE_SEGMENTS` or
  `ANESTHESIA_TABLE_ORDER` yet: the phone builds its upload list from those two, and it starts
  sending drips and handoffs in Phase 7, which moves them over. The append-only, strike, replace
  and addendum rules of the first contract apply unchanged; a step of a drip counts as charting
  for who holds the case, a handoff does not.
- **An anesthesia lead,** wherever this file gives the lead a right, is an account that holds the
  marker `anesthesia_lead` on that mission by name, is a current member of that mission, on a
  mission that is not completed (`leadsMission`, `packages/shared/src/anesthesia/leadRights.ts`).
  Any other marker gives nothing, and so does a marker left on someone who is no longer a
  member. For the two lists: a lead of any such mission. The organization's own list (`org`)
  has no membership and is never completed.
- **A short case** (`kind: short`) is made running, with the day it was made (in the time zone of
  its mission's case list) as `planned_on` and its patient's mission when the body names none.
  `operation` left out is the short kind's label. `staffing_mode` and `monitors` are stored
  null unless sent, as on a planned case. It changes no status of the patient. Its doses go
  through the same route and rules as any dose.
- **What an answer says the caller may do** (Phase 9). Every answer that carries a request
  carries `about` for it (`RequestAbout`, `packages/shared/src/anesthesia/requests.ts`), by the
  request's id on the two lists. A screen shows a button only for a move `about.moves` lists and
  decides nothing itself.
  - `moves` is worked out by `allowedRequestMoves` (`leadRights.ts`) from the same reading of
    the caller and the same rules `PATCH` decides by. A closed request lists nothing; `take` is
    listed only while nobody holds the request; `give_to` is listed by the giver's own right. A
    database test holds that the list and `PATCH` never disagree.
  - `patientInitials` and `recordNumber` are all a queue line says of the patient.
  - `canOpenChart` is the chart rule as it is, asked without writing a record of chart access:
    the queue offers a link to the chart only to someone who can already open it.
  - `askedByLeads`, `heldByLeads`: the lead markers those two carry on the request's mission,
    by name, for a label after the name.
  - `casePlannedOn`: the day of the patient's next planned operation on the request's list.
  - `localStaff`: the request's list gets its anesthesia from local staff, so no notice is sent.
  - `giveTo` (only with `?people=1`, only for a caller who may give the request to someone): the
    approved accounts who could take it, without its holder, each read and asked exactly as
    `PATCH` reads and asks the named person.
- **Request actions** (`REQUEST_ACTIONS`). `take`: always a clinician, since taking puts the
  person on a care team: a current member of that mission who holds the Anesthesia specialty,
  the mission's anesthesia lead, or an admin. A lead or an admin whose account is not a
  clinician takes nothing and can be given nothing. `give_back`: the holder. `give_to`: the lead and admins, to a named person who
  could take it (400 otherwise). `withdraw`: the asker, the lead and admins. `close` (reason
  `done`): the holder, the lead and admins. Every action writes one line to
  `anesthesia_request_events`. Taking a request one already holds changes nothing.
- **The care-team place.** `take` and `give_to` put the holder on the patient's care team as
  being put on a case does (`addCareTeamPlace`), and `held_since` is set to that row's
  `assigned_at`. `give_back`, and `give_to` for the holder it is taken from, remove the row
  again only when taking added it: a current row with exactly that time, still an assistant's
  and not the patient's lead, of a person who is on no case of the patient. A person who was on
  the care team before keeps their row. `withdraw` and `close` remove nothing.
- **A list save** takes the row's `updatedAt` as the editor read it (`basedOnUpdatedAt`,
  optional): when the stored row was changed since, 409 `changed_meanwhile`. A save that
  changes nothing writes no history line.
- **A template's drug buttons are drugs, by key** (`unknownDrugButtons`, `templateButtons.ts`):
  each is the key of a row of the organization's drug list, switched off or not, or of a
  built-in drug. Anything else is 400 with a sentence naming the button, for admins and leads
  alike, so a button cannot carry a dose. A template stored with such a button is still read;
  its next save is refused until the button is taken off.
- **Paper pages** go through the existing upload route
  (`POST /api/patient/{id}/upload-photo`), which takes the form fields `source` =
  `anesthesia_paper` and `caseId` together (`apps/web/lib/anesthesia/paperPage.ts`): the Beta
  feature on, an account that may write to the record, a case of that patient (404 otherwise).
  One field without the other is 400. Every rule the route had still applies, and an upload
  without the two fields is what it was. No new upload route.

### Errors

`AnesthesiaErrorBody` as in the first contract, with its codes. The routes above add:

| Status | `code` | When |
| --- | --- | --- |
| 409 | `request_open` | The patient already has an open request. The answer carries it |
| 409 | `request_closed` | The request is closed; nothing more can be done with it |
| 409 | `already_taken` | Someone else holds the request |
| 403 | `lists_switch_off` | A lead saved a list while the admin's switch is off: "An admin has switched this off. Your change was not saved." |
| 409 | `changed_meanwhile` | A list row was changed by someone else since it was read; the answer says who and when (`changedByName`, `changedAt`) |

`request_open` and `already_taken` carry the request as `request`. A refusal for lack of a right
is 403 `not_allowed`, as in the first contract.

An account that may not see a mission gets 404 for its settings, its queue and its requests,
the same answer as for an unknown mission. The same holds for a case, an entry and a paper page
of a patient whose chart the caller may not open: on every route, read and write, the answer is
the one an unknown id gets.

## Notices (Phase 5B)

All go through the notification service that exists (`notificationService.send`, in My cases'
category `case_list`, and `sendToAdmins`), so each person's switch for case-list notices and
their quiet hours apply; there is no new user setting. Every text is in
`apps/web/lib/anesthesia/round2Notices.ts`. No notice names a diagnosis or a drug: a patient is
named by initials, a reason by its label from the list, and what was typed under "Other" is
never sent.

| When | To whom | How often |
| --- | --- | --- |
| A `now` request is asked | The people `callRecipients` names for the anesthesia gap among the mission's current members, and the anesthesia lead | Once. `recipient_count` keeps how many |
| A `now` request could be told to nobody | Admins. The asker's answer says `told: 0` | Once |
| A `now` request nobody took after `REQUEST_TOLD_AGAIN_MINUTES` (10, a draft) | The lead and the mission's planners (current members); the asker is told it was passed up | Once, never a third time (`told_again_at`) |
| A request is taken, given back or closed, by a person or by a new case | The asker | Each time |
| A request is given to a named person | That person, and the asker | Each time |
| A request is withdrawn | The holder and the asker | Each time |
| An anesthesia lead is marked on a mission | That person, while the Beta feature is on | Once per marking (kept under the marker row's id). The notice opens the mission's Anesthesia settings page (`/anesthesia-settings/{missionId}`, or `/anesthesia-settings/org`), and its sentence carries that page's full address when the server knows its own, because the phone has no such page yet |
| A lead changes the drug list or a template | Admins | At most one per person and list in an hour. A save that changes nothing sends none |

- A request on a mission whose anesthesia is given by local staff sends no notice.
- The person who made a change is never told about it.
- **"Still not taken" and a request closed by a case made elsewhere** are found by
  `runAnesthesiaRequestSweep` (`apps/web/lib/anesthesia/requests.ts`), which My cases' sweep
  calls once a minute. A request closed by a case made through `POST /cases` gets its history
  line and its notice at once.
- **On a demo** a notice reaches only accounts of the patient's own space, or of the caller's
  own space when it is about no patient.

## Sync

Changed in `apps/powersync-server/config/sync-rules.yaml` in Phase 5. **Any change to the rules
makes every phone download its data again once**, after the sync service is redeployed by hand.

| Table | Buckets | To whom |
| --- | --- | --- |
| `case_infusion_steps`, `case_handoffs` | `anesthesia_record`, `chart` | Exactly where `case_doses` goes: triage and admins every case; a doctor the charts they hold |
| `surgical_cases.kind`, `.short_kind` | `anesthesia_record`, `chart`; `case_list`, `case_list_mission`, `case_list_admin`, `demo_case_list` | With the full case row, and with the slim row of My cases' lists |
| `patient_media.case_id` | `chart_media`, `chart` | With the photo's row |
| `mission_anesthesia_settings` | `org_reference`; `demo_space` | Every approved account, every mission's row, as `mission_case_settings` |
| `anesthesia_requests` | `org_reference` (requests of no mission), `anesthesia_mission`, `anesthesia_mission_admin`; `demo_space` | A mission's requests to its current members and to admins, nobody else |
| `mission_drug_sheet_rows` | `org_reference` (a sheet of no mission), `anesthesia_mission`, `anesthesia_mission_admin`; `demo_space` | The mission's current members and admins |
| `anesthesia_request_events`, `anesthesia_list_changes`, `mission_drug_sheet_changes` | None | Server only |

- **Two new buckets.** They send requests and the drugs sheet and nothing else.
  `anesthesia_mission` goes to a mission's **current members only** (`team_members`,
  `left_at IS NULL`): it has no parameter query over `mission_roles`, so someone who left
  gets nothing whatever marker row remains, as the routes answer them 404. A planner or an
  anesthesia lead gets it by being a member. `anesthesia_mission_admin` goes to admins, with
  the parameter query of `case_list_admin`. A test holds both, and fails if a query over
  `mission_roles` comes back.
- Rows of no mission, and every mission's settings, ride in `org_reference`, which asks who
  gets it as `case_list` does (every approved account).
- None of these tables is in a My cases bucket. `case_list_mission` and `case_drafts` still
  count a planner's or an anesthesia lead's marker row (`AND (role = 'planner' OR role =
  'anesthesia_lead')`), also after the person left: that brings My cases' rows, none of these.
- **No new demo bucket.** A demo visitor's rows are in their own `demo_space` bucket, which
  goes to that visitor's accounts only. The rules for demo buckets allow no other
  (`apps/web/lib/demo/spaceSyncRules.test.ts`).
- **Every column but `demo_space`** of each table, listed by name, and the same list in every
  bucket that sends the table.
- **The slim list (`case_list` and its three siblings) carries `kind` and `short_kind` too,**
  so a phone that holds only the list row of a case can mark a short case on the Theatre
  list. The phone declares the two names on `case_list`; no screen, hook or type reads them
  yet. The slim list's other columns are My cases', held by that feature's own test.
- A request tells a mission's current members that a patient wants anesthesia, with the
  reason. It carries no clinical data beyond the reason.

Tests: `apps/web/lib/anesthesia/syncRules.test.ts` (the record's buckets) and
`apps/web/lib/anesthesia/round2SyncRules.test.ts` (which table is in which bucket, the columns,
the parameter queries, and that the three server-only tables are in no rule).

## Backup, export, delete, demo

| Where | What happens |
| --- | --- |
| Server backup and restore | All eight tables are in every backup. The two entry tables are in `ANESTHESIA_BACKUP_TABLES`; the other six in `ANESTHESIA_ROUND2_BACKUP_TABLES` (`apps/web/lib/backup/tables.ts`), parents first. Column maps and restore order in `columnMaps.ts`, with the new columns of `surgical_cases`, `patient_media` and `organization_profile`. A restore keeps a row whose account, mission or case is not on the server and clears only that link |
| A backup from before this round | Restores as before: the new columns take their defaults |
| Patient export | `GET /api/patient/{id}/export`: each case of `anesthesia` gains `infusionSteps` and `handoffs`, and `anesthesiaRequests` sits beside the cases. Anonymous leaves out names and account ids, as it does for staff |
| Patient delete, Clear Test Data | Entries and requests go with the patient (cascade); a request's history with the request |
| Mission deleted | Its settings and its drugs sheet go. A request keeps its row |
| Account removed | Entries, requests and history lines keep the name they were written with |
| Test-account removal | A decision per table in `TABLE_DECISIONS` (`apps/web/lib/testAccounts/removalPlan.ts`); the two entry tables are in `AUTHORED_CASE_TABLES` |
| Chart access record | No new action |
| OpenEMR exchange | Nothing is sent |

### Demo

- Every new table but `anesthesia_list_changes` is in `SPACE_TABLES`
  (`apps/web/lib/demo/spaces.ts`): a visitor's own copy of the seeded clinic carries its own
  entries, requests, settings and sheet, with ids from `demo_copy_id`, so making the copy twice
  gives the same ids. Columns that point at accounts follow the visitor's copies.
- The nightly reset wipes all eight tables (`WIPE_TABLES`) and seeds again.
- Each seed row comes with the phase that first shows it (plan D25). Of `anesthesia_list_changes`
  the seed writes three sample lines (Phase 6C, `apps/web/lib/demo/anesthesiaListHistorySample.ts`):
  a name or a place in the list on made-up rows, one made as an admin and two as the seeded
  lead. Neither list gets a row, and the lines are the same for every visitor.

## What `@firstline/shared/anesthesia` exports for round 2

| File | What |
| --- | --- |
| `shortCase.ts` | `CASE_KINDS`, `DEFAULT_CASE_KIND`, `SHORT_CASE_KINDS` and labels (draft), `caseKindOf`, `isShortCase`, `shortCaseKindOf`, `shortCaseKindLabel`, `validateCaseKind`, `validateCaseCreate`, `CaseCreateInput` |
| `serverEntries.ts` (5B) | `SERVER_ENTRY_ROUTE_SEGMENTS`, `ROUND2_ENTRY_ROUTE_SEGMENTS`, `isServerEntrySegment`, `validateServerEntryInput`, `validateServerEntryPatch`, the input, row and response types of the ten entry tables |
| `leadRights.ts` (5B) | `ANESTHESIA_LEAD_MARKER`, `leadsMission`, `maySeeMissionAnesthesia`, `mayChangeMissionAnesthesia`, `GUARDED_LISTS`, `decideListWrite`, `mayTakeRequest`, `decideRequestMove`, `isToldAgain`, and the sentences of each refusal |
| `api.ts` (5B) | `SurgicalCaseRow` gains `kind`, `shortKind`; `CaseRecordResponse` gains `infusionSteps`, `handoffs`; five error codes; `TEMPLATE_INPUT_FIELDS`, `DRUG_INPUT_FIELDS`, and `basedOnUpdatedAt` on the two list inputs |
| `infusions.ts` | `INFUSION_STEP_KINDS`, `INFUSION_TOTAL_SOURCES`, `CaseInfusionStep`, `CaseInfusionStepRow`, `validateInfusionStepFields`, `infusionsOf`, `runningInfusions` |
| `handoffs.ts` | `HANDOFF_DESTINATIONS` and labels (draft), `CaseHandoff`, `CaseHandoffRow`, `validateHandoffFields`, `currentHandoff`, `ROUND2_ENTRY_TABLES` |
| `requests.ts` | `REQUEST_REASONS` and labels (draft), `REQUEST_URGENCIES`, `REQUEST_CLOSE_REASONS`, `REQUEST_EVENT_KINDS`, `REQUEST_ACTIONS`, `REQUEST_TOLD_AGAIN_MINUTES` (draft), the row and response types, `validateAnesthesiaRequest`, `validateRequestAction`, `isOpenRequest`, `isUntakenRequest`, `caseClosesRequest`, `requestReasonLabel`, `RequestAbout`, `RequestCandidate` |
| `requestViews.ts` (9) | The words of a request for the chart's card and the queue, for the web now and the phone later: the buttons' labels, `WHO_CAN_TAKE`, `TAKING_OPENS_THE_CHART`, `requestToldWords`, `requestLineWords`, `requestEventWords`, `requestQueueOrder`, `agoWords`, the asking form (`AskDraft`, `readAskDraft`) |
| `missionSettings.ts` | `MissionAnesthesiaSettings`, `missionAnesthesiaDefaults`, `missionAnesthesiaSettingsOf`, `validateMissionAnesthesiaSettings`, `mergeMissionAnesthesiaSettings`, `destinationsInForce`, `SHEET_KEEPERS`, `RECOVERY_ROUND_MINUTES` (draft) |
| `listChanges.ts` | `LEAD_EDITABLE_LISTS`, `LIST_CHANGE_KINDS`, `LIST_CHANGE_BY_AS`, `AnesthesiaListChangeRow`, `listChangeKind`, `isLeadEditableList` |
| `listHistory.ts` (6C) | The History and the admin's switch as a person reads them, for the web now and the phone later: `ListChangesResponse`, `LIST_CHANGES_MAX`, `listChangeWords`, `byAsWords`, `changesOfList`, `LEADS_SWITCH_TITLE`, `LEADS_SWITCH_LINES`, `staleSaveWords`, `LISTS_SWITCHED_OFF` |
| `settingsPage.ts` (6) | The settings page's words and form, for the web now and the phone later: `anesthesiaSettingsPath`, `SETTING_WORDS`, `settingsDraftOf`, `readSettingsDraft`, `addDestination`, `MissionTeamResponse`, `orderTeam`, `levelLine`, `TEAM_LEAD_LABELS` (until the labels file of the leads work is on `main`), `adminHeldLines` |

Each has a test file beside it. `bodyRead.ts` holds the small body readers these files share; it
is not exported from the folder's index. The drugs sheet's shared file
(`packages/shared/src/anesthesia/drugSheet.ts`) is written by the drugs plan's Phase DR2; until
then the table above is its shape.

## What the phone changes

Phase 5 wrote the names only: the phone declares the new tables and columns
(`apps/mobile/src/db/anesthesiaRound2Schema.ts`, and the new columns in `anesthesiaSchema.ts`
and `powerSyncSchema.ts`), so the rows arrive and are kept. No screen, hook or upload reads or
writes them yet. The phone phases do the following.

### 1. Tables

Declared as the first contract says: jsonb as text (JSON), booleans as integers (0 and 1), times
as text, numeric columns as `column.real`.

| Table | On the phone | First used by |
| --- | --- | --- |
| `surgical_cases.kind`, `.short_kind` | Declared | Phase 10 |
| `patient_media.case_id` | Declared | Phase 10 |
| `case_infusion_steps`, `case_handoffs` | Declared | Phase 7 |
| `anesthesia_requests` | Declared, read-only | Phase 10 |
| `mission_anesthesia_settings` | Declared, read-only | Phases 7 and 13 |
| `mission_drug_sheet_rows` | Declared, read-only at first | The drugs plan's Phase DR3 |

### 2. Uploads

All five tables are in `UPLOAD_ROUTES`
(`apps/mobile/src/services/powersync/uploadRoutes.ts`) as `serverWrittenOnly` today, because no
screen writes them and no route would take them.

- **Phase 7** changes `case_infusion_steps` and `case_handoffs` to `anesthesiaEntry()`, the
  entry the other entry tables have, and adds their segments to the upload handler (it moves
  the two from `ROUND2_ENTRY_ROUTE_SEGMENTS` into `ENTRY_ROUTE_SEGMENTS` and
  `ANESTHESIA_TABLE_ORDER`, with the phone's tests that count those lists). They upload
  after their case, like doses. A stop may be sent before its start; both are kept.
- **Requests and settings stay read-only on the phone.** They change through the routes, online;
  a request cannot be made without a connection in this round.
- **The drugs sheet** becomes writable on the phone in the drugs plan's Phase DR3.
- Never send a delete for any of them.

### 3. Reading

- Sort a case's drip and handoff entries in code with `byHappened`, as every entry.
- `caseKindOf(row.kind)` for the kind; never compare the column with `'operation'`.
- `missionAnesthesiaSettingsOf(row)` for the settings: a missing row is the defaults.
- A running drip is `runningInfusions(steps)`. A build from before Phase 7 does not show one:
  the Phase 7 build goes out before anyone charts a drip.

## Checking it

- Unit tests: the six test files beside the shared files above.
- The rules: `apps/web/lib/anesthesia/syncRules.test.ts`,
  `apps/web/lib/anesthesia/round2SyncRules.test.ts`, and the phone's guard
  (`apps/mobile/src/services/powersync/__tests__/uploadRoutes.test.ts`).
- Against a database: `apps/web/lib/anesthesia/round2Schema.db.test.ts` (the tables, the
  triggers, a visitor's copy made twice, the demo reset twice, a backup and a restore), run like the other database
  suites.
- The side lists: `apps/web/lib/anesthesia/round2SideLists.test.ts` (backup and restore, demo
  spaces and the reset, the removal plan) and `apps/web/lib/anesthesia/round2Export.test.ts`.
- The migration: `apps/web/lib/anesthesia/round2MigrationSql.test.ts` (it only adds, and it ends
  with the triggers' file).
- The routes and the rights (Phase 5B): `apps/web/lib/anesthesia/round2.db.test.ts`, the real
  handlers against a database, per kind of caller; and
  `apps/web/lib/anesthesia/leadRights.guard.test.ts`, which holds what the lead's marker gives
  and lists every file that names it. The shared rules: `leadRights.test.ts`,
  `serverEntries.test.ts`, `listFields.test.ts` and `shortCase.test.ts` beside their files.
