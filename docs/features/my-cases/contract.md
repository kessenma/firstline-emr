# My cases: the contract

What the server stores, what its routes take and answer, what sync sends to phones, which notices
go out, and what `@firstline/shared/my-cases` exports. Packages W (web), P (phone) and C (CLI)
build against this file. The plan is [README.md](./README.md) (decisions D1 to D18).

Types named here live in `packages/shared/src/my-cases/` (import `@firstline/shared/my-cases`):
`api.ts` (value lists, rows, inputs, responses, validators), `rules.ts` (who may do what, pure),
`draft.ts` (the draft's shape, merge and apply), `days.ts` (mission days and times), `dayList.ts`
(the printed and posted day list), `importRows.ts` (spreadsheet rows and matching). When this file
and the code differ, the code is right and this file has a bug: fix it and add a line under
[Changes](#changes).

Four things hold everywhere:

- **Not Beta** (D15). No switch, no Beta mark. A mission without settings behaves as
  **Pick your own** with no planner, which is today's behaviour plus the list.
- **Nothing here moves a patient's status, except Start** (D7). Planning, picking, assigning and
  publishing leave `patients.status` alone; `POST /cases/{id}/start` sets **Peri-Op / In Surgery**.
- **Only published, live assignments put a chart on a phone** (D4). An *asked* row, a draft and a
  removed row put nothing on a phone.
- **The case is the anesthesia record's case** (D1). One `surgical_cases` row per operation. The
  anesthesia contract ([../anesthesia/contract.md](../anesthesia/contract.md)) still holds for
  every column it names, with two columns relaxed (below).

## Words

| Word | Meaning |
| --- | --- |
| Mission key | A mission's id, or `org` for an organization that uses no missions (one list and one set of settings for the whole organization). Routes take `missionId` (a uuid, or `null`/absent for `org`); tables store both `mission_id` (nullable, for the foreign key) and `scope_key` (never null: the id as text, or `org`) |
| Day | A calendar date (`YYYY-MM-DD`) in the mission's time zone (D9) |
| Planner, anesthesia lead | Markers per mission (`mission_roles`, D5). Any approved account may hold them. Admins can always plan |
| Surgical lead | A third marker per mission, set where the other two are (anesthesia round 2, D21). A label: it is not one of the markers that plan (`PLANNING_MISSION_ROLES`), the only ones a rule of the web app or its server counts (`apps/web/lib/my-cases/markerRows.guard.test.ts`). Only a current member of the mission can be marked; the row stays until an admin takes it away |
| Draft mode | The mission plans through drafts: its style is not **Pick your own**, or a planner is marked (`planningMode` in `rules.ts`). Otherwise **live mode** |
| Live | A change written to the case tables at once, seen by everyone |
| On the case | An assignment of the account on that case with `state = 'on'`, `published_at` set and `removed_at` null |

## Tables

One migration (`0101_my_cases` or the next free number at merge), generated with drizzle-kit;
schema in `apps/web/db/schema/myCases.ts` (new tables) and `anesthesia.ts`, `userSettings.ts`
(new columns). Functions and triggers in `apps/web/db/migrations/my_cases.sql` (a post-baseline
file, appended to the migration). Times are `timestamp with time zone`. Every new table has a
primary key `id` (the `powersync` publication covers every table; restores match on `id`).

### `surgical_cases`: new columns

| Column | Type | Notes |
| --- | --- | --- |
| `planned_on` | date | The day, in mission time. Null for a case the anesthesia record started without a plan |
| `room` | varchar(64) | As typed or picked from the mission's rooms |
| `list_position` | integer | Order within the day and room, 1 first. Gaps allowed; clients sort by it, then `created_at` |
| `planned_minutes` | integer | 1 to 1440 |
| `standby` | boolean, not null, default false | Done if time allows; listed at the end |
| `confirmed_at` | timestamptz | D17. Null = **To confirm**. Set at creation on an **On the ground** mission, and by Start |
| `confirmed_by_id` | uuid → `users`, set null | |
| `confirmed_by_name` | text | |
| `cancelled_at` | timestamptz | A cancelled case stays on the list, struck |
| `cancelled_by_id` | uuid → `users`, set null | |
| `cancelled_by_name` | text | |
| `cancel_reason` | text | Up to 500 characters |
| `plan_changed_at` | timestamptz | Set by the server on every live change of the plan columns or of the case's assignments. The publish conflict check reads it |
| `plan_changed_by_name` | text | Who made that change |

**Relaxed:** `staffing_mode` and `monitors` are nullable. The anesthesia routes still require
both on `POST /api/anesthesia/cases` (their validator is unchanged). A case planned here has both
null until Start fills them (when sent) or the anesthesia record's screens ask for them. Readers
of a `surgical_cases` row must treat both as possibly null.

Index: (`mission_id`, `planned_on`).

### `case_assignments` (new): the plan's people (D3)

Changeable rows, separate from the append-only `case_staff`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | A client may send its own (offline drafts) |
| `demo_space` | uuid | Filled from the patient by trigger (demo servers only) |
| `case_id` | uuid, not null → `surgical_cases`, cascade | |
| `patient_id` | uuid, not null → `patients`, cascade | Set by the server from the case |
| `mission_id` | uuid → `missions`, set null | Set by the server from the case |
| `scope_key` | varchar(40), not null | Set by the server from the case |
| `user_id` | uuid → `users`, set null | Null for a typed or local staff name |
| `name` | text, not null | The person's name as it was then, or the typed name |
| `local_staff_id` | uuid → `mission_local_staff`, set null | When picked from the mission's list |
| `role` | varchar(32), not null | `surgeon`, `assistant`, `anesthesia_provider`, `supervisor`, `nurse` (`ASSIGNMENT_ROLES`) |
| `state` | varchar(8), not null, default `on` | `asked` (waits for a planner) or `on` |
| `via` | varchar(16), not null, default `planner` | `self` (own pick), `planner` (put on by someone else), `call` (answered a call) |
| `added_by_id` | uuid → `users`, set null | |
| `added_by_name` | text | |
| `published_at` | timestamptz | When the row became live on the list. Null for an *asked* row not yet accepted |
| `removed_at` | timestamptz | Taken off. The row stays, so lists can say "taken off by Amira" |
| `removed_by_id` | uuid → `users`, set null | |
| `removed_by_name` | text | |
| `created_at`, `updated_at` | timestamptz, not null, default now | |

Indexes: `case_id`; (`user_id`, `removed_at`); unique (`case_id`, `user_id`) where `removed_at`
is null and `user_id` is not null (one live row per person per case).

Trigger `chart_access_case_assignments` (in `my_cases.sql`, same shape as
`chart_access_on_case_staff`): on insert, update or delete, refresh `patient_access` for the old
and new (`user_id`, `patient_id`). `chart_access_wanted` gains one branch in its `case_rows`:
rows with `user_id` set, `state = 'on'`, `published_at` not null and `removed_at` null (reason
`case`).

### `case_list_drafts` (new): one draft per mission and day (D4)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `demo_space` | uuid | The editing visitor's space (demo servers only) |
| `mission_id` | uuid → `missions`, cascade | |
| `scope_key` | varchar(40), not null | |
| `day` | date, not null | |
| `data` | jsonb, not null | `DraftData` (see [The draft](#the-draft)) |
| `edited_by_id` | uuid → `users`, set null | Last saver |
| `edited_by_name` | text | |
| `edited_at` | timestamptz, not null, default now | |
| `edited_on` | varchar(8), not null, default `web` | `web` or `phone` (D10: who sends the 5-minute reminder) |
| `reminded_at` | timestamptz | When the web reminder went out for this editing session |
| `created_at` | timestamptz, not null, default now | |

Unique (`scope_key`, `day`, `demo_space`) with nulls not distinct.

### `case_list_publications` (new, append-only)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `demo_space` | uuid | |
| `mission_id` | uuid → `missions`, cascade | |
| `scope_key` | varchar(40), not null | |
| `day` | date, not null | One row per day published |
| `published_by_id` | uuid → `users`, set null | |
| `published_by_name` | text | |
| `published_at` | timestamptz, not null, default now | |
| `summary` | jsonb, not null, default `{}` | `PublicationSummary`: counts of new, moved, cancelled cases, people put on and taken off, ids of the people told |
| `sent_to_chat` | boolean, not null, default false | |

Index (`scope_key`, `day`, `published_at`). No route changes or removes a row.

### `mission_case_settings` (new): one row per mission key (D2, D9, D10, D13, D17)

| Column | Type | Default | Values |
| --- | --- | --- | --- |
| `id` | uuid, primary key | random | |
| `demo_space` | uuid | | The visitor's copy (demo servers only; see [Demo spaces](#demo-spaces)) |
| `mission_id` | uuid → `missions`, cascade | | |
| `scope_key` | varchar(40), not null | | Unique with `demo_space` (nulls not distinct) |
| `style` | varchar(16), not null | `pick_own` | `pick_own`, `picks_need_ok`, `planner_assigns` (`CASE_STYLES`) |
| `itinerary` | varchar(16), not null | `on_ground` | `before_arrival`, `on_ground` (`ITINERARIES`) |
| `day_arranged_by` | varchar(8), not null | `on_case` | `on_case`, `anyone` (missions without a planner) |
| `anesthesia_source` | varchar(16), not null | `visiting` | `visiting`, `local_staff` |
| `time_zone` | varchar(64) | null | IANA name. Null: days are UTC and `timeZoneSet` is false, so the web fills it from the admin's browser |
| `rooms` | jsonb, not null | `[]` | Room names, at most 30, each up to 64 characters |
| `reminder_time` | varchar(5), not null | `17:00` | `HH:MM`, mission time |
| `reminder_push` | boolean, not null | true | The 17:00 push; the banner shows either way |
| `no_list_reminded_on` | date | | Sweep bookkeeping: the mission day the push last went out |
| `pre_arrival_reminded_at` | timestamptz | | Sweep bookkeeping (D17) |
| `updated_by_id` | uuid → `users`, set null | | |
| `updated_at`, `created_at` | timestamptz, not null | now | |

No row = the defaults (`DEFAULT_CASE_SETTINGS`). The routes answer the defaults for a mission
without a row and write a row on the first change.

### `mission_roles` (new)

`id` uuid primary key default random; `demo_space` uuid (the caller's space, set by the route
or the visitor's copy); `mission_id` → `missions` cascade; `scope_key`
varchar(40) not null; `user_id` uuid not null → `users` cascade; `role` varchar(16) not null
(`planner`, `anesthesia_lead`, `surgical_lead`; `MISSION_ROLES`); `added_by_id` → `users` set null; `created_at`.
Unique (`scope_key`, `user_id`, `role`, `demo_space`), nulls not distinct.

### `mission_local_staff` (new, D13)

`id` uuid primary key default random; `demo_space` uuid; `mission_id` → `missions` cascade;
`scope_key` varchar(40) not null; `name` text not null (up to 120); `role` varchar(64) (free text such as "Nurse
anesthetist", a label, never a right); `active` boolean not null default true;
`created_by_id` → `users` set null; `created_at`, `updated_at`. No account, no My cases. Retired
with `active: false`, never removed by a route.

### `case_calls` (new, D16)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `demo_space` | uuid | From the patient, by trigger |
| `case_id` | uuid, not null → `surgical_cases`, cascade | |
| `patient_id` | uuid, not null → `patients`, cascade | |
| `mission_id` | uuid → `missions`, set null | |
| `scope_key` | varchar(40), not null | |
| `gap` | varchar(16), not null | `surgeon`, `assistant`, `anesthesia` (`CALL_GAPS`) |
| `sent_by_id` | uuid → `users`, set null | |
| `sent_by_name` | text | |
| `sent_at` | timestamptz, not null, default now | |
| `recipient_count` | integer, not null, default 0 | |
| `closed_at` | timestamptz | |
| `closed_by_id` | uuid → `users`, set null | |
| `closed_by_name` | text | |
| `close_reason` | varchar(16) | `filled`, `withdrawn`, `expired` |

Unique (`case_id`, `gap`) where `closed_at` is null: one open call per case and gap. Answers are
`case_assignments` rows with `via = 'call'`.

### `user_settings`: new columns

| Column | Type | Default | Values |
| --- | --- | --- | --- |
| `start_screen` | varchar(16), not null | `dashboard` | `dashboard`, `my_cases` (D14) |
| `notify_case_list` | boolean | true | The "Case list" switch (D6). Quiet hours apply |

### `patients.surgery_date`: retired, not dropped yet

The plan says drop it. It still has readers and writers (create-patient forms on web and phone,
the chart PDF, a Telegram helper, three sync-rule buckets, the backups column map), and a running
release selects it by name during a deploy. This package stops nothing reading it and drops
nothing; a later release removes the readers, then the column.

## Who may do what (`rules.ts`)

`decide(action, actor, context)` answers `{ allowed: true, via: 'live' | 'draft', state? }` or
`{ allowed: false, code: 'not_allowed' | 'use_draft', reason }`. Routes call it before writing;
clients call it to show or hide buttons. `via: 'draft'` means the change belongs in the day's
draft (`PUT /drafts`); a live route then answers 409 `use_draft`.

`actor` (`CaseActor`): `{ userId, isAdmin, isClinician, isPlanner, isAnesthesiaLead, onCase,
onCaseRoles }`. `context` (`RuleContext`): `{ settings, hasPlanner, role?, gap?, eligible?,
isSelf? }`.

| Action | Pick your own, no planner | Pick your own, planner marked | Picks need the planner's OK | Planner assigns |
| --- | --- | --- | --- | --- |
| `plan_case` (new case) | Clinicians (live, with themselves on); with **Who arranges the day** = anyone, also any approved account (no one put on); admins live | Clinicians live, with themselves on; planners, admins: draft | Clinicians live, their own row *asked*; planners, admins: draft | Planners, admins: draft |
| `put_me_on` | Clinicians: live, `on` | Clinicians: live, `on` | Clinicians: live, `asked` | Refused |
| `assign_other` | Admins, the anesthesia lead (anesthesia roles), and those who may `arrange`: live | Planners, admins; the lead for anesthesia roles: draft | Same: draft | Same: draft |
| `arrange` (day, room, order, minutes, standby, operation) | `on_case`: anyone on the case, admins; `anyone`: any approved account: live | Planners, admins: draft | Planners, admins: draft | Planners, admins: draft |
| `cancel` | As `arrange` | As `arrange` | As `arrange` | As `arrange` |
| `remove_self` | Everyone, live | Everyone, live (planners are told) | Everyone, live | Everyone, live |
| `remove_other` | As `assign_other` | draft | draft | draft |
| `accept` (an *asked* row) | — (no asks) | Planners, admins: draft | Planners, admins; the lead for anesthesia roles: draft | Same: draft |
| `edit_draft` | — | Planners, admins, the lead (anesthesia roles only) | Same | Same |
| `publish` | — | Planners, the anesthesia lead, admins | Same | Same |
| `call` (send) | Anyone on the case, planners, admins; the lead for `anesthesia` | Same | Planners, admins; the lead for `anesthesia` | Same |
| `answer_call` | An eligible clinician: live, `on` | Same: live, `on` | An eligible clinician: `asked` (an offer in the draft) | Same: `asked` |
| `close_call` | The sender, planners, admins; anyone on the case | Same | Same | Same |
| `confirm` | A surgeon on the case, planners, admins (live, always) | Same | Same | Same |
| `start` | Anyone on the case, planners, admins (live, always) | Same | Same | Same |
| `edit_settings`, `edit_roles` | Admins | Admins | Admins | Admins |
| `edit_local_staff` | Admins, planners | Same | Same | Same |
| `import` | Admins (live) | Planners, admins: draft | Same | Same |
| `chat_post` | Admins | Planners, admins | Same | Same |

- Not approved (`users.authorized` not true) or signed out: 401 before any rule.
- "Clinician" is `isClinician(accountType)` from `@firstline/shared/user`; provider kinds are never
  read (guard test). An admin who is also a clinician picks for themselves like a clinician.
- The anesthesia lead plans only `anesthesia_provider` and `supervisor` rows, and calls only
  `anesthesia`. With `anesthesia_source = 'local_staff'` no `anesthesia` call is sent
  (`local_staff` refusal) and nobody is asked to mark a lead.
- `eligible` for `answer_call`: an approved clinician account; for `surgeon` and `assistant` a
  specialty shared with the patient; for `anesthesia` the Anesthesia specialty. The server works
  it out; `callRecipients` in `rules.ts` is the same test over a list.
- Roles a person may take: `surgeon` and `assistant` need a clinician account or a typed name;
  any role may be a typed or local-staff name.

## The draft

`DraftData` (`draft.ts`), stored in `case_list_drafts.data`:

```ts
interface DraftData {
  version: 1;
  baseAt: string;                                   // server time the draft was started or rebased
  cases: Record<string, DraftCaseChange>;           // by case id
  assignments: Record<string, DraftAssignmentChange>; // by assignment id
}
interface DraftCaseChange {
  new?: { patientId: string; operation: string; hospital?: string | null; stamp: DraftStamp };
  fields: Partial<{ plannedOn: string; room: string | null; listPosition: number | null;
                    plannedMinutes: number | null; standby: boolean; operation: string }>;
  stamps: Partial<Record<keyof DraftCaseChange['fields'], DraftStamp>>;
  cancel?: { reason: string; stamp: DraftStamp } | null;
}
interface DraftAssignmentChange {
  op: 'add' | 'accept' | 'remove';
  caseId: string;
  userId?: string | null; name?: string; localStaffId?: string | null; role?: AssignmentRole;
  stamp: DraftStamp;
}
interface DraftStamp { by: string; byName: string; at: string }
```

- **Merge** (`mergeDrafts(stored, incoming, seenEditedAt)`): per case field, per cancel, per new
  case and per assignment key, the later `stamp.at` wins (D4: "the later save of a field wins").
  A key only in the stored draft is kept when its stamp is later than `seenEditedAt` (someone
  else added it after the saver last saw the draft), otherwise it was removed by the saver and
  goes. The answer carries `alsoEditing` (others who saved the same draft in the last 15
  minutes) for the "Amira is also editing tomorrow" line.
- **Changes count** (`draftChangeCount`) is what the Publish bar shows, counted as publish
  counts (`PublishResponse.changes`): a new case is 1 (its fields and a cancel included), a live
  case 1 per field set and 1 for a cancel, each person change 1.
- **Apply** (`applyDraft(liveCases, liveAssignments, draft)`) gives the day as it will look after
  Publish; clients show it while editing, the server uses the same function to publish.
- A draft holds no patient names or clinical text beyond the operation as typed.

## Routes

All under `/api/my-cases`. Bodies are JSON with camelCase names. Every route:
`verifySessionFromRequest` (401 `{ error: "Unauthorized" }`), then the body (400 `invalid`), then
the rule (403 `not_allowed`, 409 `use_draft`), then the demo space filter (`demoSpaceFilter`: a
case, patient or draft outside the visitor's space answers 404 like one that doesn't exist).

### Errors

Every refusal is `MyCasesErrorBody`: `{ error, code, details? }`. `error` is a sentence a person
can read.

| Status | `code` | When |
| --- | --- | --- |
| 401 | (none) | Signed out or not approved |
| 400 | `invalid` | The body or query is wrong; `details` lists what |
| 403 | `not_allowed` | The rule refuses this actor (sentence from `rules.ts`) |
| 404 | `not_found` | No such case, assignment, call, mission or patient, or outside the visitor's space |
| 409 | `use_draft` | This change belongs in the day's draft (draft mode) |
| 409 | `case_started` | The case is running, in recovery or signed: its plan no longer changes |
| 409 | `case_cancelled` | The case is cancelled |
| 409 | `publish_conflict` | Changes were published meanwhile; `conflicts` lists them |
| 409 | `call_open` | An open call for this case and gap is younger than 2 hours |
| 409 | `nobody_to_call` | Nobody on the mission holds the needed specialty ("Nobody on this mission holds Anesthesia") |
| 409 | `gap_filled` | The case already has that person (call or answer) |
| 409 | `taken` | Answer to a call whose gap was filled meanwhile ("Taken") |
| 409 | `local_staff` | Anesthesia calls are off: this mission's anesthesia is given by local staff |
| 409 | `no_chat` | The mission has no group chat |
| 409 | `already_on` | The account is already on this case |
| 409 | `two_roles` | A room team would name one person in two roles that day (S2d) |

### Settings, roles, local staff, copy (D2, D5, D11, D13)

| Route | Who | Body | Answer |
| --- | --- | --- | --- |
| `GET /settings?missionId=` | Approved | | `CaseSettingsResponse`: `{ missionId, settings, timeZoneSet, roles, localStaff, hasPlanner, mine: { isPlanner, isAnesthesiaLead } }` |
| `PUT /settings` | Admins | `CaseSettingsInput`: `{ missionId, style?, itinerary?, dayArrangedBy?, anesthesiaSource?, timeZone?, rooms?, reminderTime?, reminderPush? }` | `CaseSettingsResponse` |
| `POST /roles` | Admins | `MissionRoleInput`: `{ missionId, userId, role, on }`. `surgical_lead` with `on: true` for someone who is not a current member of the mission (or for `org`): 400 `invalid` | `CaseSettingsResponse` |
| `POST /local-staff` | Admins, planners | `LocalStaffInput`: `{ missionId, id?, name, role?, active? }` | `CaseSettingsResponse` |
| `GET /settings/copy?fromMissionId=&toMissionId=` | Admins | | `CopySettingsPreview`: `{ changes: [{ field, from, to }], localStaff: { count, names }, portal: { from, to } or null, lastTime: { planners: names, anesthesiaLeads: names, surgicalLeads: names } }` |
| `POST /settings/copy` | Admins | `CopySettingsInput`: `{ fromMissionId, toMissionId, includeLocalStaff }` | `CaseSettingsResponse` plus `copied: { settings, localStaff, portal }` |

- A style change to **Pick your own** turns every *asked* row of that mission into `on`
  (published now, `plan_changed_at` set), with notices as for a live put-on. Nothing else moves.
- An itinerary change keeps every case's confirmation as it is; new cases follow the new value.
- Copy takes: style, itinerary, who arranges the day, anesthesia source, time zone, rooms,
  reminder time and push, the local staff list (when `includeLocalStaff`), and the patient
  portal's mission settings (`portal_mission_settings`, not its notice texts). It never copies
  planners, anesthesia leads or surgical leads; the preview names last time's.
- `timeZone` must be a name `Intl.DateTimeFormat` accepts; `reminderTime` `HH:MM`; `rooms` as
  in the table.

### Cases

| Route | Who | Body | Answer |
| --- | --- | --- | --- |
| `GET /cases?missionId=&from=&to=&mine=` | Approved | | `CaseListResponse` |
| `POST /cases` | `plan_case` | `PlanCaseInput` | 201 `CaseWriteResponse`: `{ case: CaseListItem }` (200 with the stored case when the id exists) |
| `PATCH /cases/{caseId}` | `arrange` | `CasePlanPatch`: any of `plannedOn`, `room`, `listPosition`, `plannedMinutes`, `standby`, `operation`, `hospital` | `CaseWriteResponse` |
| `POST /cases/{caseId}/cancel` | `cancel` | `{ reason }` | `CaseWriteResponse` |
| `POST /cases/{caseId}/confirm` | `confirm` | `{}` | `CaseWriteResponse`. Confirming twice changes nothing |
| `POST /cases/{caseId}/start` | `start` | `StartCaseInput`: `{ staffingMode?, monitors?, deviceId?, startedAt? }` | `CaseWriteResponse` plus `staffAdded: number` |

`GET /cases`: `missionId` absent or `org` = the organization's list; `from`/`to` days, inclusive
(default: today and tomorrow in mission time; at most 62 days); `mine=1` = cases the account is
on, has asked for, or answered a call on, across every mission (then `missionId` is optional).

`CaseListResponse`: `{ missionId, today, timeZone, cases: CaseListItem[], waiting:
WaitingPatient[], reminder: 'no_list_tomorrow' | null, warnings: CaseWarning[] }`.

- `CaseListItem`: the case's plan columns (`id`, `patientId`, `missionId`, `operation`,
  `hospital`, `status`, `plannedOn`, `room`, `listPosition`, `plannedMinutes`, `standby`,
  `confirmedAt`, `confirmedByName`, `cancelledAt`, `cancelledByName`, `cancelReason`,
  `createdAt`, `updatedAt`), `patient: { id, firstName, lastName, initials, mrn, status }`,
  `assignments: AssignmentRow[]` (live, asked, and those removed on or after the case's day so
  "taken off by" can show), `openCalls: CallRow[]`, `gaps: CallGap[]` (what the case is missing),
  `toConfirm: boolean` (unconfirmed and its day is today or past).
- `waiting`: the mission's patients with status **Pre-Op / Cleared** and no case that isn't
  cancelled (the **Needs a surgeon** queue). Missions only; empty for `mine=1`.
- `reminder`: for planners and admins only, D10's "tomorrow has no list" banner, from the
  mission's reminder time.
- `warnings`: `two_surgeons_same_patient_day` (two cases of one patient on one day with
  different surgeons) and `person_double_booked` (one person on two cases of the same day and
  overlapping planned times). Warnings only, never refusals.

`PlanCaseInput`: `{ id?, patientId, missionId, plannedOn, operation, room?, listPosition?,
plannedMinutes?, standby?, hospital?, encounterId?, myRole? }`. A clinician planning live is put on
with `myRole` (default `surgeon`) in the state the rule gives. The case is made `planned`, with
`created_by_*` the caller, `device_id` `web` unless sent, `created_at` now, and `confirmed_at` now
on an **On the ground** mission.

Start: `planned` → `running`. Fills `case_staff` with one row per live assignment (role mapped:
`assistant` → `surgeon`, others as named; `from_at` = `startedAt` or now), confirms an
unconfirmed case, sets `staffing_mode`/`monitors` when sent, and sets the patient's status to
**Peri-Op / In Surgery** (D7). A case already started answers 200 unchanged.

### Assignments

| Route | Who | Body | Answer |
| --- | --- | --- | --- |
| `POST /cases/{caseId}/assignments` | `put_me_on` (own) or `assign_other` | `AssignInput`: `{ id?, userId?, name?, localStaffId?, role }` (no `userId`, `name` or `localStaffId` = me) | 201 `AssignmentWriteResponse`: `{ assignment }` |
| `POST /assignments/{id}/remove` | `remove_self` or `remove_other` | `{}` | `AssignmentWriteResponse` |

- Own pick under **Pick your own**: `state: on`, `via: self`, `published_at` now. Under **Picks
  need the planner's OK**: `state: asked`, `published_at` null, and the mission's planners are
  told. Accepting is a draft change.
- Being put on live (own pick or by someone else) adds a care-team row (D8): `surgeon` → role
  `surgeon`, lead only when the patient has no lead; every other role → `assistant`. Coming off
  leaves the care-team row. Typed and local staff names get no care-team row.
- Removing an *asked* row is withdrawing the ask.

### Drafts and Publish (D4, D17)

| Route | Who | Body | Answer |
| --- | --- | --- | --- |
| `GET /drafts?missionId=&from=&to=` | `edit_draft` | | `DraftsResponse`: `{ drafts: DraftRow[] }` |
| `PUT /drafts` | `edit_draft` | `SaveDraftInput`: `{ missionId, day, data, editedOn, seenEditedAt?, rebase? }` | `DraftWriteResponse`: `{ draft, alsoEditing }` |
| `POST /drafts/discard` | `edit_draft` | `{ missionId, day }` | `{ discarded: boolean }` |
| `POST /publish` | `publish` | `PublishInput`: `{ missionId, days, drafts?, override?, sendToChat? }` | `PublishResponse` or 409 `publish_conflict` |

- `PUT /drafts` merges (above). `rebase: true` sets `baseAt` to now (after settling conflicts).
  An anesthesia lead's draft keys for non-anesthesia roles are refused (400 `invalid`).
- `POST /publish` with `drafts` (a `{ [day]: DraftData }`) saves them first, in the same
  transaction: a phone offline for hours uploads draft and publish together.
- **Conflict check**: a case the draft touches whose `plan_changed_at` is later than the draft's
  `baseAt` is a conflict (`PublishConflict`: `{ day, caseId, changedAt, changedByName, what }`),
  unless its id is in `override` (publish anyway, the draft wins). Accepting an ask that was
  withdrawn meanwhile is a conflict that can't be overridden.
- Publish applies each day's draft in one transaction (`applyDraft`): new cases, field changes,
  cancels, assignment adds, accepts (`state: on`, `published_at` now) and removals; sets
  `plan_changed_at`; adds care-team rows (D8); writes one `case_list_publications` row per day;
  removes the drafts; then tells each affected person once (one notice across all days of the
  publish). `sendToChat` posts the day list (one message per day) to the mission chat.
- `PublishResponse`: `{ publications: PublicationRow[], told: number, changes: number, chat:
  { posted: number } | null }`.

### Calls (D16)

| Route | Who | Body | Answer |
| --- | --- | --- | --- |
| `POST /cases/{caseId}/calls` | `call` | `{ gap }` | 201 `CallWriteResponse`: `{ call, recipients }` |
| `POST /calls/{callId}/answer` | `answer_call` | `{}` | `CallAnswerResponse`: `{ outcome: 'on' or 'offered', assignment }` or 409 `taken` |
| `POST /calls/{callId}/close` | `close_call` | `{}` | `CallWriteResponse` |

- Recipients: approved clinicians who are mission members (`users.missions`; every approved
  clinician for `org`, and for a mission nobody in the caller's space is a member of), not
  already on the case, holding a specialty of the patient (`surgeon`,
  `assistant`) or Anesthesia (`anesthesia`). None: 409 `nobody_to_call`, nothing sent.
- An open call older than 2 hours is closed as `expired` by the next send.
- Under **Pick your own** the first answer takes the place (`on`) and closes the call
  (`filled`); a later answer gets 409 `taken`. Under the planner styles each answer is an
  *asked* row; the call closes when a planner's publish fills the gap.
- A gap filled any other way (a put-on, a publish, the room team filling an empty place on a
  publish, a live team set or copy, a live import or a case put in a room) closes the open call
  as `filled`, and its sender is told who took the place (`call_taken`), unless the sender made
  the fill themselves (S2d).

### Import, day list, chat (D12, D17)

| Route | Who | Body | Answer |
| --- | --- | --- | --- |
| `POST /import` | `import` | `ImportInput`: `{ missionId, rows: ImportRow[], dryRun }` | `ImportResponse` |
| `GET /day-list?missionId=&day=` | Approved | | `DayListResponse`: `{ day, title, rows: DayListRow[], text }` |
| `POST /chat-post` | `chat_post` | `{ missionId, day }` | `{ posted: true, messageId }` or 409 `no_chat` |

- `ImportRow`: `{ mrn?, firstName?, lastName?, dob?, plannedOn, operation, room?,
  listPosition?, plannedMinutes?, standby?, surgeonEmail?, anesthesiaName? }`. At most 500 rows.
- Matching (`matchImportRow`): by record number (`mrn`, exact, trimmed); else by first name,
  last name (case and outer spaces ignored) and date of birth together. No match or two matches:
  the row is listed in `unmatched` with a reason, and nothing is made for it. **Import never
  creates patients.**
- `dryRun: true` writes nothing and answers what would happen. `dryRun: false` writes the
  matched rows: into each day's draft in draft mode, live otherwise.
- `ImportResponse`: `{ dryRun, matched: ImportMatch[], unmatched: ImportUnmatched[], written:
  number, via: 'live' | 'draft' }`.
- The day list (`dayListRows`, `dayListText` in `dayList.ts`): room, order, planned time,
  patient initials, record number, operation, surgeon, assistant and anesthesia by name (each
  under its own label), standby at the end,
  cancelled cases left out. The chat post is the same text in the mission's group chat
  (`missions.group_chat_thread_id`), sent as the caller.

### Command line (package C)

`firstline cases list | export | import` take a command-line key, not a session, so they use two
routes of their own under `/api/cli` (the only paths a key reaches besides data exchange). Each
runs the functions above as the key's admin (`lib/my-cases/cliCases.ts`): the same rules decide
and the same rows come back. No new key scope.

| Route | Key scope | Query or body | Answer |
| --- | --- | --- | --- |
| `GET /api/cli/cases?missionId=&from=&to=&draft=1` | `export` | As `GET /cases`; `draft=1` adds the drafts (`GET /drafts`) of the same days | `CliCasesResponse`: `{ server, mission: { id, name } or null, list: CaseListResponse, drafts: DraftRow[] or null }` |
| `POST /api/cli/cases/import` | `import` | `ImportInput` (1 MB at most) | `CliImportResponse`: `ImportResponse` plus `clashes: ImportClash[]` |

- `ImportClash` (`importClashes` in `cliCases.ts`): `{ index, kind, text }` with `kind`
  `patient_has_case` (a live case of that patient that day, on any list), `same_patient_twice`
  (in the file) or `place_taken` (room and order already used that day, on the list or by an
  earlier row). Worked out before the import writes. Warnings, never refusals.
- Errors as `MyCasesErrorBody`; a missing or refused key as every `/api/cli` route (401, 403).
- Demo policy: both blocked (no key can be paired on a demo).
- Spreadsheets: `importCsv.ts` reads and writes the import's columns with the spellings the web's
  import dialog accepts; `cases export` writes the day, room, order, minutes, standby and record
  number columns under the import's own names, so an exported file imports again.

## Notices (D6, D10, D16, D17)

Through `notificationService.send` with `type: 'patient_update'`, `category: 'case_list'` (a new
`NotificationCategory`, gated by `user_settings.notify_case_list`, quiet hours as for every
category), and `pushData: { type: 'case_list', kind, missionId, day? }`. In-app always; push and
the staff bot by the person's settings. The person who made the change is never told about it.

| `kind` | To | When | Text (initials, never full names of patients) |
| --- | --- | --- | --- |
| `put_on` | The person | Put on live by someone else | "{actor} put you on a case: {day}, {room}, {operation} ({initials})." |
| `taken_off` | The person | Taken off live by someone else | "{actor} took you off a case: {day}, {operation} ({initials})." |
| `moved` | People on the case | Day, room or order changed live by someone else | "Your case {operation} ({initials}) moved to {day}, {room}." |
| `cancelled` | People on the case | Cancelled by someone else | "{actor} cancelled {operation} ({initials}), {day}: {reason}." |
| `published` | Each person whose cases changed in a publish | Once per publish | "{actor} published the list for {days}. Your cases: {lines}." (lines: put on, taken off, moved, cancelled; every day as `dayLabel`, "Tue 29 Dec") |
| `asked` | The mission's planners | A clinician asked, or answered a call as an offer | "{actor} asked to be on {operation} ({initials}), {day}." |
| `left` | The mission's planners | Someone took themselves off in draft mode | "{actor} took themselves off {operation} ({initials}), {day}." |
| `call` | Call recipients | A call is sent | "Can you take this? {gap} needed: {day}, {room}, {operation} ({initials})." |
| `call_taken` | The call's sender | An answer, or any other fill (S2d), filled the gap | "{actor} took the {gap} place on {operation} ({initials})." |
| `care_team_added` | The person | Someone else added them to a care team (`/api/patient/care-team`, F2) | "{actor} added you to the care team of {initials} as {role}." |
| `draft_unpublished` | The planner who last saved on the web | 5 minutes after a web save, once per editing session | "Your list for {day} isn't published yet." |
| `no_list_tomorrow` | The mission's planners | The mission's reminder time, at most once per mission day, when `reminder_push` | "Tomorrow ({day}) has no published list yet for {mission}." |
| `before_arrival` | The mission's planners | 3 days before the start date, once, when cleared patients have no case | "{mission} starts in 3 days and {n} cleared patients have no case." |

## Sweeps (D10, D17)

`lib/my-cases/sweep.ts`, started from `instrumentation.ts` beside the chart sync sweep, once a
minute, each step guarded so one failure never stops the others:

- **Web draft reminder**: drafts with `edited_on = 'web'`, `edited_at` 5+ minutes ago, at least
  one change, and `reminded_at` null or before `edited_at`.
- **Tomorrow has no list**: missions in draft mode with a planner marked; not completed, not
  past `end_date`; at or after `reminder_time` in mission time; `no_list_reminded_on` is not
  today; tomorrow has no published case; and either a patient is waiting or tomorrow has a draft.
  Sets `no_list_reminded_on` whether or not the push is on (the banner is computed per request).
  Before the start date of a **Before the team arrives** mission: skipped.
- **Before arrival**: **Before the team arrives** missions whose start date is 3 days ahead in
  mission time, `pre_arrival_reminded_at` null, with waiting patients.

## Sync

In `apps/powersync-server/config/sync-rules.yaml`:

| Bucket | To whom | What |
| --- | --- | --- |
| `case_list` | Every approved account without a demo space (as `org_reference`) | `surgical_cases AS case_list` (the slim columns: `id`, `patient_id`, `mission_id`, `operation`, `hospital`, `status`, `planned_on`, `room`, `list_position`, `planned_minutes`, `standby`, `confirmed_at`, `confirmed_by_name`, `cancelled_at`, `cancelled_by_name`, `cancel_reason`, `created_by_id`, `created_at`, `updated_at`; round 2 adds `started_at`, `ended_at`; the anesthesia record's second round adds `kind`, `short_kind`); every `case_assignments` row; every `case_calls` row; every `mission_case_settings`, `mission_roles` and `mission_local_staff` row. Rows with a demo space are left out of every table |
| `case_drafts` | Planners and anesthesia leads, per mission key (`mission_roles`) | `case_list_drafts` of that mission key |
| `case_drafts_admin` | Admins without a demo space | Every `case_list_drafts` row without a demo space |
| `demo_case_list` | A demo visitor's own accounts, per space | The same tables as `case_list` plus `case_list_drafts`, rows of their space only |

- Why every approved account and not mission members only: membership is the `users.missions`
  array, which a parameter query can't expand, and the slim list carries no more about a patient
  than `org_reference`'s patient list already gives every approved account. Who may change
  anything is still decided by the routes.
- `case_list` is a client table of its own (like `patient_list`), so it never competes with the
  anesthesia record's full `surgical_cases` rows (a row sent by two buckets keeps one copy whole).
- Phone schema (`apps/mobile/src/db/powerSyncSchema.ts`): tables `case_list`,
  `case_assignments`, `case_calls`, `case_list_drafts`, `mission_case_settings`,
  `mission_roles`, `mission_local_staff` (jsonb as text, booleans as integers, dates and times
  as text), and the two `user_settings` columns. Read-only on the phone except
  `case_list_drafts`, which the phone edits offline and uploads with `PUT /drafts` (package P
  wires the upload). Every other change goes through the routes.
- Sync service: redeploy by hand after the web deploy (new buckets).

## Backup, export, delete, demo

| Where | What happens |
| --- | --- |
| Server backup and restore | The seven new tables are server-only backup tables (`SERVER_ONLY_BACKUP_TABLES`, column maps, restore order after `surgical_cases`, `missions` and `users`) |
| Patient export | `GET /api/patient/{id}/export` adds `cases`: the patient's planned cases with day, room, operation, status and people (names and roles). Anonymous leaves the people out |
| Patient delete, Clear Test Data | Cases, assignments and calls go with the patient (cascade) |
| Account removed | Assignments, drafts and publications stay under the name they were written with (`set null`); `mission_roles` rows go with the account |
| Mission deleted | Settings, roles, local staff, drafts and publications go with it; cases keep their row with `mission_id` null (as before) |
| Demo reset | Every new table is wiped (`WIPE_TABLES`); the seed writes the two sample missions again with the same ids |
| Demo seed | Two made-up missions (see below) |
| Demo policy | Reads and writes allowed, on the visitor's own copy ([Demo spaces](#demo-spaces)); the reset undoes them. `POST /chat-post`: blocked (the mission chat is shared) |

**Demo seed** (`lib/demo/myCasesSample.ts`; the seed option `myCases`, set by the demo reset;
the local script with `--my-cases`): the two seeded missions get case lists, in the time zone
`Asia/Amman`. **Amman Orthopedic Mission** (on the ground, Pick your own with a planner): today's
list published (two cases), tomorrow in draft (two new cases), one cleared patient still needing
a surgeon, one local staff name. **Irbid Follow-up Clinic** (before arrival, Planner assigns,
anesthesia by local staff): five planned days from its start date, published, none confirmed.
The seeded doctor plans Amman, the seeded nurse (Huda) plans Irbid; the seeded admin plans as an
admin. The seeded clinicians are mission members (`users.missions`), so calls reach someone.

## Demo spaces

On a demo server each visitor works on their own copy of the made-up clinic
(`lib/demo/spaces.ts`, [../demo-per-visitor.md](../demo-per-visitor.md)). Every new table follows
the same rules as the chart tables, so two visitors never share a mission's settings, draft,
publications or calls, and nothing a visitor does reaches the seeded clinic or another visitor.
On any other server every `demo_space` is null and nothing here applies.

- **Every new table has `demo_space`.** Filled the way the chart tables fill it:
  `case_assignments` and `case_calls` from their patient (the `space_from_patient` trigger of
  `demo_spaces.sql`, added for them in `my_cases.sql`); the five mission-keyed tables
  (`mission_case_settings`, `mission_roles`, `mission_local_staff`, `case_list_drafts`,
  `case_list_publications`), which belong to no patient, from the caller's session
  (`session.demoSpace`) by the routes, and from the copy below. (`mission_roles` is not filled
  from its account: a marker on a seeded clinic account copied into a space keeps the space.)
- **All seven are in `SPACE_TABLES`.** A visitor's copy takes the seeded rows with new ids
  (`demo_copy_id`) and the role accounts swapped for the visitor's own copies, as for patient
  rows. The patient-keyed two are picked by their patient; the five mission-keyed ones by
  `demo_space IS NULL` (the seeded clinic's rows). A draft's `data` names cases, assignments and
  patients by id: the copy rewrites those ids through `my_cases_copy_draft(space, data)` (in
  `my_cases.sql`), so each visitor's draft points at their own copies and their own new-case ids.
- **Markers point at the visitor's own accounts.** The seeded doctor is a planner of the Amman
  Orthopedic Mission; the copy swaps the marker to the visitor's doctor copy, like every other reference to
  a role's seeded account. The visitor's admin plans as an admin (D5) and needs no marker.
  Markers on the rest of the seeded clinic's accounts are copied unchanged into the space.
- **Reads and writes keep to the space.** Every route reads and writes rows with
  `demoSpaceFilter(<table>.demo_space, session)`: a visitor sees only their space's settings,
  roles, staff, drafts, publications, cases and calls; the seeded clinic's accounts see none of a
  visitor's. Unique keys include `demo_space` (nulls not distinct).
- **Reset** sets aside the rows of spaces still in use and puts them back after the seed
  (`setAsideSpaces`, `putBackSpaces`), as for every space table.
- **Sync**: `case_list`, `case_drafts` and `case_drafts_admin` send rows with `demo_space IS NULL`
  only; `demo_case_list` sends a space's rows of all seven tables to that visitor's accounts
  (their admin and doctor copies, so both see the space's drafts).
- **Settings writes are allowed on a demo**: they change the visitor's own copy only. The demo
  policy blocks only `POST /chat-post` (it would post into a shared mission chat).

## What `@firstline/shared/my-cases` exports

| File | Main exports |
| --- | --- |
| `api.ts` | Value lists: `CASE_STYLES`, `ITINERARIES`, `DAY_ARRANGED_BY`, `ANESTHESIA_SOURCES`, `ASSIGNMENT_ROLES`, `ANESTHESIA_ROLES`, `ASSIGNMENT_STATES`, `ASSIGNMENT_VIA`, `MISSION_ROLES`, `CALL_GAPS`, `CALL_CLOSE_REASONS`, `START_SCREENS`, `CASE_NOTICE_KINDS`, `MY_CASES_ERROR_CODES`, `ORG_SCOPE`, `MY_CASES_LIMITS`, `DEFAULT_CASE_SETTINGS`. Types: `CaseSettings`, `CaseListItem`, `AssignmentRow`, `CallRow`, `DraftRow`, `PublicationRow`, `LocalStaffRow`, `MissionRoleRow`, `WaitingPatient`, `CaseWarning`, every `*Input` and `*Response` above, `MyCasesErrorBody`. Validators: `validateSettingsInput`, `validatePlanCaseInput`, `validatePlanPatch`, `validateAssignInput`, `validateSaveDraftInput`, `validatePublishInput`, `validateImportInput`, `validateStartInput`, `scopeKeyOf`, `missionIdOf` |
| `rules.ts` | `planningMode`, `decide`, `CaseActor`, `RuleContext`, `RuleAction`, `Decision`, `callRecipients`, `gapsOf`, `careTeamRoleFor`, `startStaffRole`, the refusal sentences |
| `draft.ts` | `DraftData`, `DraftCaseChange`, `DraftAssignmentChange`, `DraftStamp`, `emptyDraft`, `mergeDrafts`, `draftChangeCount`, `applyDraft`, `draftTouchedCases`, `isDraftEmpty` |
| `days.ts` | `dayInZone`, `addDays`, `todayIn`, `tomorrowIn`, `minutesOfDayIn`, `isValidTimeZone`, `isValidDay`, `dayLabel` |
| `dayList.ts` | `dayListRows`, `dayListText`, `initialsOf` |
| `importRows.ts` | `matchImportRow`, `ImportCandidate` |
| `importCsv.ts` | `IMPORT_COLUMNS`, `IMPORT_COLUMN_ALIASES`, `IMPORT_TEMPLATE_HEADER`, `parseImportCsv`, `importRowsCsv`, `csvCell`, `csvText` |
| `cliCases.ts` | `CLI_CASES_PATH`, `CLI_CASES_IMPORT_PATH`, `CliCasesResponse`, `CliImportResponse`, `ImportClash`, `importClashes`, `CaseLine`, `caseLineOf`, `publishedLines`, `draftDays`, `casesCsv`, `dayRange`; round 2: `CLI_CASES_PUBLISH_PATH`, `publishPreview`, `PublishPreview`, `ToldPerson` |
| `durations.ts` (round 2) | `normaliseOperation`, `medianMinutes`, `finishedCaseMinutes`, `durationStats`, `expectedMinutes`, `DURATION_MIN_CASES`, `DURATION_SAMPLE`, `DURATION_FALLBACK_MINUTES` |
| `roomTeams.ts` (round 2) | `teamFillFor`, `teamsFromSlots`, `TeamFillAdd` |

Round 2 in `api.ts`: `ASSISTANT_RULES`, `ASSISTANT_RULE_WEIGHT`, `DEFAULT_ASSISTANT_RULES`,
`PEOPLE_MODES`, `PACKING_MODES`, `assistantRulesOf`, `specialtyMinutesOf`, `mergeCaseSettings`,
`ROOM_TEAM_ROLES`, `ROOM_TEAM_ASSIGNMENT_ROLE`, `DayRoomTeam`, `RoomTeamMember`, every room team
input and response, `DurationStat`, `DurationsResponse`, `ExpectedMinutes`, `ClearingPlanInput`,
`StartTodayInput`, `StartTodayResponse`, `CallAnswerInput`, `MEMBER_HOW`, `MissionMemberRow`,
`TIME_FORMATS`, `TIME_ZONE_MODES`, `DEFAULT_TIME_DISPLAY`, `displayTimeZone`, and the validators
`validateRoomTeamInput`, `validateRoomTeamCopyInput`, `validateClearingPlanInput`,
`validateStartTodayInput`, `validateCallAnswerInput`, `validateTimeDisplayPatch`. In `draft.ts`:
`DraftRoomTeamChange`, `DraftTeamSlot`, `DRAFT_REASONS_LIMITS`, `PlanTeamSlot`, `applyDraftTeams`.
In `rules.ts`: actions `set_room_team`, `start_new`. (`DayRoomTeam`, not `RoomTeam`: the spike's
`suggest.ts` already exports a `RoomTeam`.)

## Round 2

Added 28 Dec 2026 (package S2, branch `feat/my-cases-s2`) for [next.md](./next.md) and Kyle's
answers Q24 to Q43. Everything above still holds unless a line here changes it. One migration,
`0103_my_cases_round2` (or the next free number at merge), plus `my_cases_round2.sql` (functions
and triggers, appended to it). Types are in `api.ts` unless named otherwise; `durations.ts` and
`roomTeams.ts` are new files, and `draft.ts` gains room teams and reasons.

### Mission membership (Q24)

Membership moves out of the `users.missions` array into its own table. Readers and writers go
through one module, `apps/web/lib/missions/membership.ts`; `users.missions` stays, written by a
trigger as a copy of the current rows, so older code, phones and backups keep working. A guard
test (`lib/missions/membership.guard.test.ts`) fails on a new read or write of `users.missions`
outside that module.

`team_members` (new). Named for a team of people in a parent, so a later "programs" plan
(`docs/features/programs/`) adds a `program_id` and a kind instead of a second table.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `demo_space` | uuid | The member's space (demo servers only) |
| `kind` | varchar(16), not null, default `mission` | Only `mission` today |
| `mission_id` | uuid → `missions`, cascade | Set when `kind = 'mission'` (check) |
| `user_id` | uuid, not null → `users`, cascade | |
| `joined_at` | timestamptz, not null, default now | |
| `left_at` | timestamptz | Null while a member. Leaving keeps the row. Not filled when a mission ends or completes |
| `added_by_id` | uuid → `users`, set null | |
| `added_by_name` | text | |
| `left_by_id` | uuid → `users`, set null | |
| `how` | varchar(16), not null, default `admin` | `MEMBER_HOW`: `backfill`, `admin`, `approval`, `request`, `self`, `seed`, `test_accounts`, `call` |
| `created_at`, `updated_at` | timestamptz, not null, default now | |

Unique (`kind`, `mission_id`, `user_id`) where `left_at` is null: one open membership per
person and mission; leaving and joining again adds a row, so history stays (membership on a
day X: `joined_at <= X and (left_at is null or left_at > X)`). Nothing reads the mission's dates. Index (`user_id`, `left_at`). The migration fills it from `users.missions`
(`how = 'backfill'`, ids that name no mission are left out). Trigger
`team_members_users_missions` sets `users.missions` to the person's current mission ids (by
`joined_at`) after every change. The profile's mission sheet ("Team Members") and
`GET /api/missions/{id}/members` read the table.

### Settings (Q33, Q35, Q36, Q40, Q41)

`mission_case_settings` new columns; `GET`/`PUT /settings` and `CaseSettings` carry them,
**Copy settings from** copies them all. `PUT` takes any of them (`CaseSettingsInput`);
`assistantRules` may name only some rules, and only `on` or `weight` of a rule: the rest stays.

| Column | `CaseSettings` field | Type | Default | Values |
| --- | --- | --- | --- | --- |
| `day_start` | `dayStart` | varchar(5), not null | `08:00` | `HH:MM`, mission time, before `dayEnd` |
| `day_end` | `dayEnd` | varchar(5), not null | `16:00` | `HH:MM` |
| `assistant_rules` | `assistantRules` | jsonb, not null | all five on, weight 3 | `{ complexEarly, keepStandby, day1OlderFirst, youngestFirst, balanceSurgeons }`, each `{ on, weight }`, weight 1 to 5 (`ASSISTANT_RULE_WEIGHT`) |
| `people_mode` | `peopleMode` | varchar(16), not null | `room_teams` | `room_teams`, `by_load` (`PEOPLE_MODES`) |
| `packing` | `packing` | varchar(8), not null | `spread` | `spread`, `fill` (`PACKING_MODES`) |
| `fill_target_percent` | `fillTargetPercent` | integer, not null | 80 | 50 to 100 |
| `use_clearing_plan` | `useClearingPlan` | boolean, not null | true | Suggestions use the operation and minutes set at clearing |
| `specialty_minutes` | `specialtyMinutes` | jsonb, not null | `{}` | Specialty name → minutes (1 to 1440), at most 100 |

Read stored jsonb with `assistantRulesOf` and `specialtyMinutesOf` (unknown keys dropped,
missing rules defaulted). `mergeCaseSettings(stored, input)` is the route's merge.

### Room teams (Q37)

`case_room_teams` (new): one row per mission key, day, room and role.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, primary key, default random | |
| `demo_space` | uuid | From the caller's session, or the visitor's copy |
| `mission_id` | uuid → `missions`, cascade | |
| `scope_key` | varchar(40), not null | |
| `day` | date, not null | |
| `room` | varchar(64), not null | |
| `role` | varchar(16), not null | `surgeon`, `anesthesia`, `assistant` (`ROOM_TEAM_ROLES`; assignment roles `ROOM_TEAM_ASSIGNMENT_ROLE`: `surgeon`, `anesthesia_provider`, `assistant`) |
| `user_id` | uuid → `users`, set null | |
| `local_staff_id` | uuid → `mission_local_staff`, set null | |
| `name` | text, not null | The person's name then, or the typed name |
| `published_at` | timestamptz, not null, default now | When it went live |
| `published_by_id` | uuid → `users`, set null | |
| `published_by_name` | text | |
| `created_at`, `updated_at` | timestamptz, not null, default now | |

Unique (`scope_key`, `day`, `room`, `role`, `demo_space`), nulls not distinct. Only published
teams are rows; a draft's team changes live in the draft (below). Clearing a role removes its row.

| Route | Who (`decide('set_room_team')`, `role` = the slot's assignment role) | Body | Answer |
| --- | --- | --- | --- |
| `GET /room-teams?missionId=&from=&to=` | Approved | | `RoomTeamsResponse`: `{ missionId, from, to, teams: DayRoomTeam[] }` (default today and tomorrow; at most 62 days) |
| `PUT /room-teams` | Live mode: admins, clinicians, any approved account when **Who arranges the day** = anyone, the anesthesia lead for anesthesia. Draft mode: 409 `use_draft` for planners, admins (the lead for anesthesia); others 403 | `RoomTeamInput`: `{ missionId, day, room, surgeon?, anesthesia?, assistant? }`, each `RoomTeamMemberInput` (`{ userId?, localStaffId?, name? }`) or `null` to clear; left out = unchanged | `RoomTeamWriteResponse`: `{ team, filled }` |
| `POST /room-teams/copy-previous` | As `PUT`, except draft mode writes the draft (planners, admins; the lead copies anesthesia only) | `RoomTeamCopyInput`: `{ missionId, day, rooms? }` | `RoomTeamCopyResponse`: `{ via, copiedFrom, teams, filled, draft }` |

- **A case put in a room takes the room's team for empty roles** (`teamFillFor` in
  `roomTeams.ts`): when a planned case gets a day and room (`POST /cases`, `PATCH /cases/{id}`
  changing `plannedOn` or `room`, an import, a publish), and when a team is set or copied live,
  every planned, not cancelled case of that room and day gets one assignment per team role it
  has nobody in (anesthesia counts `anesthesia_provider` and `supervisor`), never a person twice.
  Rows are `state: on`, `via: planner`, published now, added by the caller, with care-team rows
  (D8). Each person added is told once per request (`put_on`, "{actor} put you on the {room}
  team for {day}: {n} cases."). Started and cancelled cases never change.
- `copy-previous` copies from the nearest earlier day with a published team for the mission
  (any distance), the rooms asked or all of them. Nothing to copy: `copiedFrom: null`, nothing
  written. In draft mode it writes each copied role into the day's draft as the caller (stamp
  now) and answers the draft.
- **One person, one role** (S2d; `teamDuplicates`, `applyTeamChanges` in `roomTeams.ts`): a
  room's team names a person (the same account, the same local staff, or the same written name
  when neither) in one role per day. `PUT /room-teams` and Publish refuse a change that would
  name someone twice with 409 `two_roles` (nothing written); a team that already named someone
  twice can still be put right. `copy-previous` copies onto the day's team as it stands (live,
  plus the draft in draft mode) and skips a role whose person already holds another role of
  that room: `RoomTeamCopyResponse.skipped: RoomTeamSkip[]` (`{ room, role, heldAs, name }`);
  clients say "Omar is already the surgeon of OR 1: not copied as assistant."
- Publish applies the drafted team changes of each day (rows upserted or removed), then fills
  the day's cases from the team as published. `PublicationSummary` is unchanged; team changes
  count in `PublishResponse.changes` (one per role).
- The draft (`draft.ts`): `DraftData.roomTeams?: Record<room, DraftRoomTeamChange>`, each
  `{ slots: { surgeon?, anesthesia?, assistant? }, stamps }`, a slot `DraftTeamSlot`
  (`{ userId?, localStaffId?, name }`) or `null` (clear). Merged per room and role by stamp like
  case fields; `draftChangeCount` counts one per role; `applyDraftTeams(live, draft)` gives the
  day's teams after the draft. Drafts saved before round 2 have no `roomTeams` and stay valid.

### Case times and durations (Q38)

`surgical_cases` new columns: `started_at`, `ended_at` (timestamptz). Set once, never moved:
`started_at` by `POST /cases/{id}/start` (`startedAt` or now), `POST /patients/{id}/start`, and
the anesthesia record when a case is created running or moves `planned` → `running`;
`ended_at` when the case moves to `recovery` or is signed, whichever comes first (the time of
that change; `signedAt` for a signature).

| Route | Who | Answer |
| --- | --- | --- |
| `GET /durations?missionId=` | Approved | `DurationsResponse`: `{ missionId, minCases: 3, fallbackMinutes: 60, specialtyMinutes, operationSurgeon: DurationStat[], operation: DurationStat[] }` |

- From every finished case of the organization (in the caller's space) with both times, 1 to
  1440 minutes long, cancelled ones left out; per normalised operation (`normaliseOperation`:
  trimmed, inner spaces single, lower case) the latest 20; per operation and surgeon (live
  `surgeon` assignments) the latest 20, listed from 3 cases. `specialtyMinutes` is the
  mission's setting.
- `expectedMinutes({ plannedMinutes, operation, surgeonId, specialties }, table)`
  (`durations.ts`): planned minutes when set; else operation and surgeon (3 or more); else
  operation (1 or more); else the first of the patient's specialties with a default; else 60.
  Answers `{ minutes, source, basedOn }`.
- `CaseListItem` gains `startedAt`, `endedAt` and `expected` (`ExpectedMinutes`, worked out with
  the case's live surgeon). Optional in the type (rows built from sync), always sent.

### Clearing plan (Q41)

`patients` new columns `planned_operation` (text, at most 500) and `planned_minutes` (integer, 1
to 1440). Not synced to phones in this round (they come with the list API).

| Route | Who | Body | Answer |
| --- | --- | --- | --- |
| `PATCH /patients/{patientId}/clearing-plan` | Approved, with the chart rule (`denyUnlessChartAccess`), in the caller's space | `ClearingPlanInput`: `{ plannedOperation?, plannedMinutes? }` (`null` clears) | `ClearingPlanResponse` |

The web calls it where a patient is marked **Pre-Op / Cleared**. `WaitingPatient` gains
`plannedOperation`, `plannedMinutes` and `priority`.

### Reasons in the draft (Q42)

`DraftCaseChange.new.reasons?: string[]`: at most 5 lines of at most 120 characters
(`DRAFT_REASONS_LIMITS`), trimmed, blanks dropped (`readDraftData`). Merged with `new`, shown by
clients, dropped by Publish (the case row has no place for them).

### Date of birth and weight (Q43)

`CasePatientSummary.dob` (`YYYY-MM-DD`) and `weightKg` (pounds converted, other units left out),
and the same two on `WaitingPatient`, are sent only to admins and to the mission's planners
(for `mine=1`: per case, the planners of its mission). Everyone else gets neither key.

### Faces (Q31)

`AssignmentRow.image` and `RoomTeamMember.image`: the account's picture as a URL a browser or
phone can load (`lib/profile/imageUrl.ts`: the app's own `/assets/` files as they are, stored
uploads as signed URLs for a day, anything else null), or null. Staff only; patients never get
one. `GET /api/users/directory` answers `image` the same way.

### Who reads a mission's list (Q24)

Every read of a mission's case list answers only to the mission's current members
(`team_members`), its planners and anesthesia leads (`mission_roles`), and admins: `GET /cases`,
`GET /drafts`, `GET /room-teams`, `GET /durations`, `GET /day-list` and the command line's
`GET /api/cli/cases` (which runs as the key's admin). Anyone else gets 404 `not_found` "Mission
Not Found", the answer for a mission that doesn't exist. `GET /cases?mine=1` stays open: it lists
the caller's own cases only. The organization's own list (no mission) is open to every approved
account. `GET /settings` stays open (no patient in it; phones get the same rows).

### Who changes a mission's list (Q24)

Every write on a mission's list needs the same people: a current member, a planner or
anesthesia lead of that mission, or an admin. Anyone else gets the same 404 `not_found` "Mission
Not Found". The planning rule (`decide`) then says what each of them may do, as before. Covered:
planning a case, putting yourself or someone on (and asking), moving, confirming, cancelling,
starting, sending and closing calls, drafts (save, discard), publish, import, room teams (set,
same team as yesterday), local staff, roles, settings, the chat post, and "In Surgery" making a
case. The organization's own list (no mission) is open to every approved account.

Two exceptions:

- **Your own case**: someone on a case (a live assignment) may start it and take themselves off
  it without being a member (`POST /cases/{id}/start`, `POST /assignments/{id}/remove` for their
  own row, and `POST /patients/{id}/start` for a case they are on).
- **A call that reached you**: a call's notice names the call as its source
  (`notifications.source_id` = `case_calls.id`). Someone it reached may answer it, also when the
  mission had no members and the call went to everyone with the specialty. When the answer goes
  through (`on` or `offered`), they become a member: a `team_members` row with `how = 'call'`,
  `added_by_id` / `added_by_name` the call's sender. A late answer that finds the place taken
  adds no row. Anyone the call didn't reach gets the 404.

### Start or make today's case (Q26)

| Route | Who | Body | Answer |
| --- | --- | --- | --- |
| `POST /patients/{patientId}/start` | Existing case: `decide('start')`. New case: `decide('start_new')` (clinicians, admins) | `StartTodayInput`: `StartCaseInput` plus `{ missionId?, operation?, caseId?, myRole? }` | `StartTodayResponse`: `CaseWriteResponse` plus `made`, `laterCase` |

- Today is the mission's day (its time zone). The patient's planned, not cancelled cases of
  today on that mission (default: the patient's mission, else `org`): the one the caller is on,
  else the first by room and position, is started exactly as `POST /cases/{id}/start`. A case
  already running today answers 200 unchanged (`made: false`).
- None: a case is made live in every style (today, `operation` or the clearing plan's
  operation, else the patient's first specialty, else "Surgery"; `planned_minutes` from the
  clearing plan; the caller on it as `myRole`, default `surgeon`, when a clinician), then started.
  Room teams are not applied (no room). `made: true`, 201. A later planned case for the patient
  (same mission) stays as it is; `laterCase: { plannedOn }` names the nearest (S2d), so clients
  can say "Also planned Tue 29 Dec". `laterCase` is null otherwise.
- The status menu's **In Surgery** calls this route.

### Late call answers (Q28)

`POST /calls/{callId}/answer` takes `CallAnswerInput`: `{ answeredAt? }` (the time "I can take
it" was tapped, for an answer the phone queued offline). When the gap was filled meanwhile (the
call is closed, or the case has someone in that role) and `answeredAt` is sent, the answer is
200 `{ outcome: 'taken', assignment: null, takenByName }` and the person gets a
`call_already_taken` notice: "Someone else took the {gap} place on {operation} ({initials}),
{day}, before your answer arrived." Without `answeredAt`, 409 `taken` as before. A call answer
that is in time behaves as before whatever `answeredAt` says.

### Command line publish (Q30)

| Route | Key scope | Body | Answer |
| --- | --- | --- | --- |
| `POST /api/cli/cases/publish` (`CLI_CASES_PUBLISH_PATH`) | `import` | `PublishInput` | `PublishResponse` or 409 `publish_conflict` |

The same publish code as `POST /publish`, run as the key's admin: same drafts, conflict check,
notices and chat post. Demo policy: blocked like the other CLI routes.

`firstline cases publish` (package C2) reads the drafts first through `GET /api/cli/cases` with
`draft=1`, which in round 2 also answers `draftDays` (every day of the list, any date, whose draft
has changes, for `--all`), `roomTeams` (the published teams of the days asked for) and `you` (the
key's admin), all optional for older servers. It always answers `planning` (`live` or `draft`,
`planningMode`); a list that plans live answers no drafts instead of the drafts routes' refusal.
`publishPreview` in `cliCases.ts` works out from them who the publish will tell, the way
`publish` does; the route's `told` is the count that went out.

### How times show (Q33)

`user_settings` new columns, through `PATCH /api/user-settings/{id}` like every listed field
(checked with `validateTimeDisplayPatch`):

| Column | Field | Type | Default | Values |
| --- | --- | --- | --- | --- |
| `time_format` | `timeFormat` | varchar(8), not null | `auto` | `auto`, `12h`, `24h` (`TIME_FORMATS`) |
| `time_zone_mode` | `timeZoneMode` | varchar(8), not null | `mission` | `mission`, `device`, `home` (`TIME_ZONE_MODES`) |
| `home_time_zone` | `homeTimeZone` | varchar(64) | null | IANA name |

`displayTimeZone(prefs, missionZone, deviceZone)` picks the zone; `timeFormatOf`,
`timeZoneModeOf` read stored values.

### Sync (round 2)

| Bucket | To whom | What |
| --- | --- | --- |
| `case_list` (changed) | Every approved account without a demo space | Only the organization's own list now (`mission_id IS NULL` cases, assignments, calls and settings), plus every `mission_case_settings`, `mission_roles`, `mission_local_staff` and `team_members` row without a demo space |
| `case_list_mission` (new) | Per mission: its current members (`team_members`, `left_at IS NULL`) and its planners and anesthesia leads (`mission_roles`) | That mission's `case_list` rows, `case_assignments`, `case_calls` and `case_room_teams` |
| `case_list_admin` (new) | Admins without a demo space | Every mission's rows of the same four tables |
| `demo_case_list` | As before | Also `case_room_teams` and `team_members` of the space |

- New columns in the existing buckets: `case_list` gains `started_at`, `ended_at`;
  `mission_case_settings` gains the eight settings columns; `user_settings` gains the three time
  columns; `surgical_cases` in `anesthesia_record` and `chart` gains `started_at`, `ended_at`.
- Only the two markers that give rights count, in `case_list_mission` and in `case_drafts`:
  the query names them (`AND (role = 'planner' OR role = 'anesthesia_lead')`). A marker that
  is only a label, or one added later, brings nothing to a phone until it is named there. The
  marker rows themselves still go to every approved account in `case_list`.
- A person who leaves a mission (or stops being its planner) loses its case rows from the phone
  at the next sync; the read routes answer them 404 from then on
  ([Who reads a mission's list](#who-reads-a-missions-list-q24)).
- Phone schema names (package P2, `apps/mobile/src/db/powerSyncSchema.ts`): new tables
  `case_room_teams` (all columns above but `demo_space`) and `team_members` (all but
  `demo_space`); new columns `case_list.started_at`, `case_list.ended_at`;
  `mission_case_settings.day_start`, `day_end`, `assistant_rules` (text, JSON),
  `people_mode`, `packing`, `fill_target_percent` (integer), `use_clearing_plan` (integer 0/1),
  `specialty_minutes` (text, JSON); `user_settings.time_format`, `time_zone_mode`,
  `home_time_zone`; `surgical_cases.started_at`, `ended_at`. All read-only on the phone (writes
  go through the routes).
- Sync service: redeploy by hand after the web deploy (new buckets; phones download again).

### Backup, delete, demo (round 2)

| Where | What happens |
| --- | --- |
| Server backup and restore | `team_members` and `case_room_teams` are server-only backup tables (column maps, restore order after `users`, `missions`, `mission_local_staff`). A backup without `team_members` restores `users.missions` as before and the restore fills `team_members` from it (`team_members_backfill()`) |
| New columns | In the column maps of `surgical_cases`, `mission_case_settings`, `user_settings`, `patients` |
| Patient delete, Clear Test Data | Nothing new (no new patient-keyed table) |
| Account removed | Its `team_members` rows go (cascade); room team rows keep the name (`set null`) |
| Mission deleted | Its `team_members` and `case_room_teams` rows go (cascade) |
| Demo reset | Both tables in `WIPE_TABLES` |
| Demo spaces | Both in `SPACE_TABLES`: `team_members` picked by its member (the visitor's copies of seeded accounts), `case_room_teams` by `demo_space IS NULL` with accounts swapped like `mission_roles` |
| Demo seed (`myCases`) | Membership rows for the seeded clinicians (from `users.missions`), a room team for Amman today and tomorrow, day start 08:00, planned operation and minutes on cleared patients, four finished cases with times so durations show |

`check-migrations` refuses nothing new: the backfill is an `INSERT ... SELECT` and the
migration carries the gate note for its one trigger-driven copy.

## Changes

- 28 Dec 2026: first version (package S), with the demo-space rules for the mission-keyed tables.
- 28 Dec 2026: `mission_roles.demo_space` comes from the caller's session or the visitor's copy,
  like the other mission-keyed tables, not from its account (a seeded account's marker copied
  into a space keeps the space).
- 28 Dec 2026: the sync rules count a `mission_roles` row only when its `role` is `planner` or
  `anesthesia_lead` (`case_list_mission`, `case_drafts`). Nothing changes for either; a marker
  that is only a label brings no drafts and no case list.
- 28 Dec 2026: `startScreenOf(value)` added to `api.ts`; `PATCH /api/user-settings/{id}` stores
  `startScreen` and `notifyCaseList` like every listed field (no extra check; clients read an
  unknown start screen as `dashboard`).
- 28 Dec 2026: the migration is `0102_my_cases` (main's test accounts took 0101).
- 28 Dec 2026: chart rule: a case still on the list (`planned` with a `planned_on`) is not its
  maker's chart until it starts, so planning or publishing a list puts no chart on a planner's
  phone; `my_cases.sql` also carries `chart_access_on_cases` with a start or a new day refreshing
  the maker. Cases the anesthesia record makes (no day) keep their maker as before.
- 28 Dec 2026: demo seed: the two missions the seed already has (Amman, Irbid) instead of two new
  ones, written only with the seed option `myCases` (the demo reset sets it), plus mission
  members for the seeded clinicians.
- 28 Dec 2026: `asked` and `left` go to the mission's planners; with no planner marked nobody is
  told (admins see asks in the list).
- 28 Dec 2026 (fixes): calls to a mission nobody is a member of (`users.missions` empty) go to
  every approved clinician holding the specialty (Anesthesia for anesthesia), as for `org`.
- 28 Dec 2026 (fixes): `draftChangeCount` counts a new case once, as publish does (it counted
  each field); publish counts a cancel once (it counted four columns).
- 28 Dec 2026 (fixes): the `published` notice writes days as `dayLabel` ("Tue 29 Dec"), not
  "2026-12-29".
- 28 Dec 2026 (fixes): `DayListRow.assistants` added; the day list text writes "Assistant: …"
  apart from "Surgeon: …" (assistants were listed as surgeons).
- 28 Dec 2026 (package C): the command line's two routes (`/api/cli/cases`, `/api/cli/cases/import`),
  `importCsv.ts` and `cliCases.ts` in the shared package. `test-accounts create` takes
  `missionShape` (`before_arrival`, `on_ground`) and answers `mission` (`TestMissionView`).
- 28 Dec 2026 (package S2): [Round 2](#round-2): membership table, scheduling assistant
  settings, room teams, case times and durations, clearing plan, reasons in the draft, DOB and
  weight for planners only, faces, start or make today's case, late call answers, CLI publish,
  time display settings, sync by membership. `CallAnswerResponse` becomes a union (`taken`).
- 28 Dec 2026 (package S2b): [who reads a mission's list](#who-reads-a-missions-list-q24):
  members, planners, anesthesia leads and admins; others 404. Pictures: only `/assets/` files go
  out as they are; the directory signs uploads.
- 28 Dec 2026 (package S2c): [who changes a mission's list](#who-changes-a-missions-list-q24):
  members, planners, anesthesia leads and admins; others 404. A call that reached someone lets
  them answer and makes them a member (`how = 'call'`). `MEMBER_HOW` gains `call`.
- 28 Dec 2026 (package C2): `CliCasesResponse` gains optional `draftDays`, `roomTeams`, `you`
  and `planning` (a live list answers no drafts, not a refusal); `cliCases.ts` gains
  `publishPreview`, `ToldPerson`, `PublishPreview`.
  `TestMissionView` gains optional `members`, `dayStart`, `dayEnd`, `finishedCases`, `roomTeam`,
  `clearingPlans`: both mission shapes add every account of the set as a member, a room team on one
  day, a day start, clearing plans and three finished cases with times.
- 28 Dec 2026 (package S2d): any fill closes the call for that place and tells its sender
  (`call_taken`); a live import takes the room's team; [one person, one role](#room-teams-q37)
  of a room's team (409 `two_roles`, `RoomTeamCopyResponse.skipped`, `RoomTeamSkip`);
  `StartTodayResponse.laterCase`. Removing a test-account set also removes notices left with
  no recipient.
- 28 Dec 2026: the slim `case_list` select gains `kind` and `short_kind` in its four buckets
  (the anesthesia record's second round: a short case is marked on the list). The phone
  declares both on `case_list`; nothing reads them yet.
