# Anesthesia record, round 2: the contract

What round 2 stores, what sync sends to phones, what `@firstline/shared/anesthesia` exports for
it, and what the routes of Phase 5B will take and answer. Phases 5B to 13 and the drugs plan's
phases are built against this file. The plan is [README.md](./README.md) (the work order) and
[the drugs plan](../drugs-on-a-mission/README.md); the first contract, which this one adds to and
does not replace, is [../contract.md](../contract.md).

When this file and the code differ, the code is right and this file has a bug: fix it.

**Where things stand.** Phase 5 added the tables, the columns, the sync rules, the phone's schema
names and the shared types. **No route reads or writes any of it yet.** Every route below is
marked "Phase 5B" or with the phase that builds it; until then the new tables are empty on every
server, and nothing new can be done by anyone.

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
  `feature_off`, as in the first contract.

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

### `patient_media`: a paper page names its case

| Column | Type | Notes |
| --- | --- | --- |
| `case_id` | uuid | → `surgical_cases`, set null. Index where set |

- `source` (text, existing) gets one more value, `anesthesia_paper`
  (`PAPER_PAGE_SOURCE`). A paper page is a chart photo with that source and a `case_id`
  (plan D12). No row from before this round has either.
- The upload route accepts both in Phase 5B. Uploads stay blocked on a demo.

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
  whether `went_to` is on the mission's list is the route's to check.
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

Read and set by Phase 5B and 6C. Not sent to phones as a column: clients read the organization's
profile through `/api/org/profile`.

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

## Routes (Phase 5B and later)

None exists yet. All will be under `/api/anesthesia`, with the bodies, the answers, `camelKeys`
and the error body of the first contract. Each gets its rule in `apps/web/lib/demo/policy.ts` in
the phase that adds it.

| Route | Who | Body | Answer | Phase |
| --- | --- | --- | --- | --- |
| `POST /cases` with `kind` | As today | `SurgicalCaseInput` plus `kind`, `shortKind` (`validateCaseKind`) | `CaseWriteResponse`. A short case is made running, today as its day | 5B |
| `GET /infusion-steps?caseId=`, `POST /infusion-steps`, `PATCH /infusion-steps/{id}` | As the other entry routes | The entry fields plus `InfusionStepFields` | `EntriesResponse`, `EntryWriteResponse` | 5B |
| `GET /handoffs?caseId=`, `POST /handoffs`, `PATCH /handoffs/{id}` | As the other entry routes | The entry fields plus `HandoffFields` | `EntriesResponse`, `EntryWriteResponse` | 5B |
| `GET /cases/{caseId}` | As today | | `CaseRecordResponse` gains `infusionSteps` and `handoffs` | 5B |
| `GET /mission-settings?missionId=` | Any approved account | | `MissionAnesthesiaSettingsResponse`: `{ settings, row, canEdit }` | 5B |
| `PUT /mission-settings` | An admin, or that mission's anesthesia lead | `missionId` (or `org`) plus `MissionAnesthesiaSettingsInput` | `MissionAnesthesiaSettingsResponse` | 5B |
| `GET /requests?missionId=` or `?patientId=` | Whoever may see that queue or open that chart | | `AnesthesiaRequestsResponse`: `{ requests }`, open ones first | 5B |
| `POST /requests` | Whoever may write that patient's chart | `AnesthesiaRequestInput` (`validateAnesthesiaRequest`) | `AnesthesiaRequestResponse`: `{ request, events, told }`, 201 | 5B |
| `GET /requests/{id}` | As the list | | `AnesthesiaRequestResponse` | 5B |
| `PATCH /requests/{id}` | By action, below | `AnesthesiaRequestActionInput`: `{ action, toUserId? }` (`validateRequestAction`) | `AnesthesiaRequestResponse` | 5B |
| `POST /drug-list`, `POST /templates` | Admins; and a lead while the switch is on | As today | As today, and one line in `anesthesia_list_changes` | 5B |
| `GET /list-changes?list=` | Admins, and anesthesia leads | | `{ changes: AnesthesiaListChangeRow[] }`, newest first | 6C |
| `GET`, `PUT /drug-sheet` | The mission's people; keepers | The drugs plan, Phase DR2 | | DR2 |

- The two entry tables join `ENTRY_ROUTE_SEGMENTS` and `ANESTHESIA_TABLE_ORDER` with the segments
  `infusion-steps` and `handoffs`. The append-only, strike, replace and addendum rules of the
  first contract apply unchanged.
- **Request actions** (`REQUEST_ACTIONS`). `take`: a clinician on that mission who holds the
  Anesthesia specialty, the mission's anesthesia lead, or an admin who is a clinician.
  `give_back`: the holder. `give_to`: the lead and admins, to a named person who could take it.
  `withdraw`: the asker, the lead and admins. `close` (reason `done`): the holder, the lead and
  admins. Every action writes one line to `anesthesia_request_events`.
- **Paper pages** go through the existing upload route
  (`POST /api/patient/{id}/upload-photo`), which will accept `caseId` and the source
  `anesthesia_paper` (Phase 5B). No new upload route.

### Errors

`AnesthesiaErrorBody` as in the first contract, with its codes. The routes above add:

| Status | `code` | When |
| --- | --- | --- |
| 409 | `request_open` | The patient already has an open request. The answer carries it |
| 409 | `request_closed` | The request is closed; nothing more can be done with it |
| 409 | `already_taken` | Someone else holds the request |
| 403 | `lists_switch_off` | A lead saved a list while the admin's switch is off: "An admin has switched this off. Your change was not saved." |
| 409 | `changed_meanwhile` | A list row was changed by someone else since it was read; the answer says who and when |

An account that may not see a mission gets 404 for its settings, its queue and its requests,
the same answer as for an unknown mission.

## Notices (Phase 5B)

None is sent yet. All go through the notice service that exists (`sendCaseNotice`,
`sendToAdmins`); there is no new user setting.

| When | To whom | How often |
| --- | --- | --- |
| A `now` request is asked | The people `callRecipients` names for the anesthesia gap, and the anesthesia lead | Once. `recipient_count` keeps how many |
| A `now` request nobody took after `REQUEST_TOLD_AGAIN_MINUTES` (10, a draft) | The lead and the mission's planners; the asker is told it was passed up | Once, never a third time (`told_again_at`) |
| A request is taken, given back or closed | The asker | Each time |
| A request is given to a named person | That person | Each time |
| An anesthesia lead is marked on a mission | That person | Once per marking |
| A lead changes the drug list or a template | Admins | At most one per person and list in an hour |

A request on a mission whose anesthesia is given by local staff sends no notice.

## Sync

Changed in `apps/powersync-server/config/sync-rules.yaml` in Phase 5. **Any change to the rules
makes every phone download its data again once**, after the sync service is redeployed by hand.

| Table | Buckets | To whom |
| --- | --- | --- |
| `case_infusion_steps`, `case_handoffs` | `anesthesia_record`, `chart` | Exactly where `case_doses` goes: triage and admins every case; a doctor the charts they hold |
| `surgical_cases.kind`, `.short_kind` | `anesthesia_record`, `chart`; `case_list`, `case_list_mission`, `case_list_admin`, `demo_case_list` | With the full case row, and with the slim row of My cases' lists |
| `patient_media.case_id` | `chart_media`, `chart` | With the photo's row |
| `mission_anesthesia_settings` | `org_reference`; `demo_space` | Every approved account, every mission's row, as `mission_case_settings` |
| `anesthesia_requests` | `org_reference` (requests of no mission), `anesthesia_mission`, `anesthesia_mission_admin`; `demo_space` | As `case_calls`: a mission's requests to its members, planners and anesthesia leads, and to admins |
| `mission_drug_sheet_rows` | `org_reference` (a sheet of no mission), `anesthesia_mission`, `anesthesia_mission_admin`; `demo_space` | The mission's people and admins |
| `anesthesia_request_events`, `anesthesia_list_changes`, `mission_drug_sheet_changes` | None | Server only |

- **Two new buckets, each with the parameter queries of a My cases bucket, word for word:**
  `anesthesia_mission` as `case_list_mission`, `anesthesia_mission_admin` as `case_list_admin`.
  They send requests and the drugs sheet and nothing else. Rows of no mission, and every
  mission's settings, ride in `org_reference`, which asks who gets it as `case_list` does
  (every approved account). So each table reaches exactly the people the matching My cases
  table reaches. A test holds the parameter queries equal.
- **A marker counts only when it gives a right.** The query on `mission_roles` names the two
  markers that count, `planner` and `anesthesia_lead`
  (`AND (role = 'planner' OR role = 'anesthesia_lead')`). A marker that is only a label, or one
  added later, brings nothing to a phone until it is named there. The parentheses are needed:
  the sync service refuses the rules without them.
- **No new demo bucket.** A demo visitor's rows are in their own `demo_space` bucket, which
  goes to that visitor's accounts only. The rules for demo buckets allow no other
  (`apps/web/lib/demo/spaceSyncRules.test.ts`).
- **Every column but `demo_space`** of each table, listed by name, and the same list in every
  bucket that sends the table.
- **The slim list (`case_list` and its three siblings) carries `kind` and `short_kind` too,**
  so a phone that holds only the list row of a case can mark a short case on the Theatre
  list. The phone declares the two names on `case_list`; no screen, hook or type reads them
  yet. The slim list's other columns are My cases', held by that feature's own test.
- A request tells a mission's people that a patient wants anesthesia, with the reason: the same
  people who already get that patient's planned cases and calls. It carries no clinical data
  beyond the reason.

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
- **No row is seeded yet.** Each seed row comes with the phase that first shows it (plan D25).

## What `@firstline/shared/anesthesia` exports for round 2

| File | What |
| --- | --- |
| `shortCase.ts` | `CASE_KINDS`, `DEFAULT_CASE_KIND`, `SHORT_CASE_KINDS` and labels (draft), `caseKindOf`, `isShortCase`, `shortCaseKindOf`, `shortCaseKindLabel`, `validateCaseKind` |
| `infusions.ts` | `INFUSION_STEP_KINDS`, `INFUSION_TOTAL_SOURCES`, `CaseInfusionStep`, `CaseInfusionStepRow`, `validateInfusionStepFields`, `infusionsOf`, `runningInfusions` |
| `handoffs.ts` | `HANDOFF_DESTINATIONS` and labels (draft), `CaseHandoff`, `CaseHandoffRow`, `validateHandoffFields`, `currentHandoff`, `ROUND2_ENTRY_TABLES` |
| `requests.ts` | `REQUEST_REASONS` and labels (draft), `REQUEST_URGENCIES`, `REQUEST_CLOSE_REASONS`, `REQUEST_EVENT_KINDS`, `REQUEST_ACTIONS`, `REQUEST_TOLD_AGAIN_MINUTES` (draft), the row and response types, `validateAnesthesiaRequest`, `validateRequestAction`, `isOpenRequest`, `isUntakenRequest`, `caseClosesRequest`, `requestReasonLabel` |
| `missionSettings.ts` | `MissionAnesthesiaSettings`, `missionAnesthesiaDefaults`, `missionAnesthesiaSettingsOf`, `validateMissionAnesthesiaSettings`, `mergeMissionAnesthesiaSettings`, `destinationsInForce`, `SHEET_KEEPERS`, `RECOVERY_ROUND_MINUTES` (draft) |
| `listChanges.ts` | `LEAD_EDITABLE_LISTS`, `LIST_CHANGE_KINDS`, `LIST_CHANGE_BY_AS`, `AnesthesiaListChangeRow`, `listChangeKind`, `isLeadEditableList` |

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
  entry the other entry tables have, and adds their segments to the upload handler. They upload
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
