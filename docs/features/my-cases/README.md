# My cases for clinical staff: plan

Status: being built overnight on `feat/my-cases` (from 27 Dec 2026). Kyle answered both rounds
on 27 Dec 2026 (board **my-cases**); his answers are in [Decisions from Kyle](#decisions-from-kyle).
The work packages are in [phases/](phases/); the run's log is [log.md](log.md). Read on `origin/main` at 048d7ca3.

| File | What it holds |
| --- | --- |
| [research/00-app-today.md](research/00-app-today.md) | What Firstline has today, with paths |
| [research/01-hospital-software.md](research/01-hospital-software.md) | How Epic, Oracle Health (Cerner), anesthesia staffing tools and emergency departments decide who works on a case (cited) |
| [research/02-missions.md](research/02-missions.md) | How surgical missions screen, choose patients, build the day's list and match surgeons and anesthesia (cited) |
| [research/03-questions-for-a-team-leader.md](research/03-questions-for-a-team-leader.md) | Fifteen questions for a mission team leader, for whenever one has time |

## Goal

A **My cases** screen where a surgeon or anesthesia provider sees the operations they are on, and
a way for each mission to choose how cases get their people: lean (people pick their own) or
structured (a planner builds and publishes the list), set by an admin per mission.

## Why this is needed

From [00-app-today.md](research/00-app-today.md):

- "My Cases" today is a filter on the patient list (patients whose care team you're on). No day,
  no order, no room, no planned operation.
- Clinicians pick their own patients by joining the care team. Joining as **Surgeon (Lead)** also
  moves the patient to **Peri-Op / In Surgery**.
- Only the patient's lead and admins can put someone else on a patient, and that person isn't told.
  Triage can't, though the website says triage coordinators do "patient scheduling".
- The record of an operation exists (`surgical_cases`, `case_staff`) behind the anesthesia Beta
  switch, read one patient at a time. `case_staff` is append-only (entries are struck, never
  changed): it is the record of who was there, not a plan that moves.
- A doctor's phone holds only the charts they may open, including cases they're named on
  (`case_staff`, through the triggers in `apps/web/db/migrations/chart_sync_scope.sql`).

## What the research says, in short

Nobody in either briefing runs pure pick-your-own or pure assignment. Surgeons on missions usually
choose their patients at screening; a nurse coordinator or OR director with the lead surgeon sets
day, room and order the evening before; the anesthesia lead assigns anesthesia, and it moves
during the day (Mercy Ships, Operation Smile, Faith In Practice; [02](research/02-missions.md)).
Hospitals fill one list from both directions (Epic's **My Patients**: a nurse's own **Sign In** and
the charge nurse's assignments) and show a loud queue of unclaimed patients
([01](research/01-hospital-software.md)).

## Decisions from Kyle

27 Dec 2026, board **my-cases**, rounds 1 (Q1 to Q12) and 2 (Q13 to Q17).

| Q | Decision |
| --- | --- |
| Q1 | Nobody from a mission can look at it soon, and it doesn't need to be **Beta**: it is logistics, not a clinical workflow, and organizations can adjust it themselves. No Beta mark, no Beta switch |
| Q2 | Each mission chooses its style: "for larger missions they may want a more structured approach", smaller ones "want to be leaner and work with what they got" |
| Q3 | As much flexibility as possible; the admin sets the style, and who plans, for each mission |
| Q4 | Whether picks need the planner's OK is per mission, off by default. Also: a way in the admin UI to **copy a mission's settings from an earlier mission**, since these settings are getting long |
| Q5 | The planner or an anesthesia lead per mission puts anesthesia on cases; providers can put themselves on. Cover a mission with **no visiting anesthesia provider** that relies on local staff |
| Q6 | Joining as lead stops moving the patient to In Surgery; the status moves when the case starts |
| Q7 | Being on a case puts you on the care team, and you stay after the case |
| Q8 | **Draft, then Publish.** Publish loud and hard to miss; drafts kept offline; if the planner leaves the app mid-draft, a reminder after 5 minutes; some reminder to start tomorrow's list, not overbearing, and none once the mission is over or no patients are left |
| Q9 | Several views: today by default with tomorrow one tap away, a week, the whole mission; filters |
| Q10 | Its own screen, and the patient-list filter stays. A user setting for the start screen: patient dashboard or My cases |
| Q11 | A printable day list with initials and record number, and one tap to **send it to the mission chat**, which the planner may skip |
| Q12 | A phased build plan with a prototype as its first phase |
| Q13 | Confirmed: three styles per mission, **Pick your own** by default (D2) |
| Q14 | Who sets day, room and order on a mission without a planner is an admin setting per mission. Also: a way to **call for someone** when a case is missing a person, so others look at it and maybe take it ("unless that is overboard", since the planner styles are hierarchical). Kept, for every style (D16) |
| Q15 | Banner plus one push at 17:00 mission time; an admin can change the time or turn the push off (D10) |
| Q16 | The prototype runs on the phone, data kept on the device (Phase 1) |
| Q17 | Planners and admins may send the list to the mission chat (D12) |
| Night of 27 Dec | Build the plan to completion; update the docs site; support **two ways to set up the itinerary**: missions that do intake and assign cases before the team lands, and missions that plan as patients come in on the ground (D17). Enhance the CLI where testing needs it. Write a handoff doc for interactive demos ([../interactive-demos/handoff.md](../interactive-demos/handoff.md)) |

## Outcome we want

- An admin opens a mission, picks its case style, marks its planners and anesthesia lead, and can
  copy all of this from last year's mission in one step.
- A surgeon opens the phone in the morning and sees today's cases in order, with the charts already
  on the phone.
- On a structured mission, the planner builds tomorrow in the evening (offline if need be),
  publishes, and everyone affected is told once. Forgetting to publish is hard.
- A mission whose anesthesia is given by local staff without accounts still gets a complete list.

## Non-goals

- Booking OR time against blocks or calendars, shift rotas, on-call.
- Suggesting who should take a case, or refusing a save because of a clash (phones plan offline).
- Accounts for local staff (they are names on a list, as `case_staff` already allows).
- A new account type. Planner and anesthesia lead are markers per mission.
- Changing who may open a chart beyond what being on a published case already gives.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Self-select is the only way onto a patient today; joining as lead sets **Peri-Op / In Surgery** on web and phone | `apps/web/app/api/patient/[id]/take-case/route.ts`; `apps/mobile/src/screens/patient-dashboard/usePatientDashboardViewModel.ts` | D7 removes the status change on both |
| F2 | Adding someone else to a care team notifies nobody | `apps/web/app/api/patient/care-team/route.ts` | D6 notices also cover care-team adds |
| F3 | `surgical_cases` has a `planned` status, but `staffing_mode` and `monitors` are required | `apps/web/db/schema/anesthesia.ts` | A planned case needs both relaxed or defaulted (Phase 2) |
| F4 | `case_staff` is append-only, with struck entries | same, `apps/web/lib/anesthesia/http.ts` (`append_only`) | The plan's people go in a new, changeable table (D3); `case_staff` stays the record |
| F5 | `case_staff` changes put charts on phones through triggers | `apps/web/db/migrations/chart_sync_scope.sql` (`chart_access_on_case_staff`) | The new table needs the same trigger, for published rows only (D4) |
| F6 | Cases sync to triage and admins in `anesthesia_record`, and per chart to doctors | `apps/powersync-server/config/sync-rules.yaml` | The slim case list needs its own bucket for every mission member (Phase 2) |
| F7 | `local_only` in the anesthesia record means local anesthetic by the surgeon, not local staff | `case_staffing_mode`, `docs/features/anesthesia/README.md` (Mode 3) | Name the new setting "Anesthesia given by local staff", never "local only" |
| F8 | Per-mission settings already exist for the patient portal | `portal_mission_settings` (migration `0094_patient_portal.sql`) | "Copy settings from a mission" copies that table and the new ones (D11) |
| F9 | Missions have a group chat thread | `missions.group_chat_thread_id` | "Send to mission chat" posts there (D12) |
| F10 | Patients have a record number | `patients.mrn` | The printed list uses initials and MRN (D12) |
| F11 | The server runs a once-a-minute sweep from `instrumentation.ts` | `apps/web/instrumentation.ts`, `lib/patient/chartSyncSweep.ts` | Server reminders hang off a sweep of the same kind (D10) |
| F12 | The phone has Notifee, which schedules local notifications | `apps/mobile/package.json` (`@notifee/react-native`) | The 5-minute draft reminder works offline on the phone (D10) |
| F13 | Users have quiet hours and per-kind notification switches | `apps/web/db/schema/userSettings.ts` | Case notices get their own switch and respect quiet hours |
| F14 | Missions have no time zone | `apps/web/db/schema/missions.ts` | "Today", "tomorrow" and the evening reminder need one (D9) |
| F15 | `patients.surgery_date` has no reader or writer | `apps/web/db/schema/patients.ts` | Retired; the case's day replaces it |
| F16 | Provider kinds are labels and never rights (guard test) | `apps/web/lib/providerKinds/label.guard.test.ts` | Planner and anesthesia lead are markers, not kinds |

## Architecture decisions

**D1. The case is the planned operation.** One `surgical_cases` row per operation, made when
someone plans it (status `planned`), and the same row the anesthesia record charts on when it
starts. New columns: day, room, place in the day's order, planned minutes, standby, cancelled
(when, by whom, why). A second planning table would be two records of one operation that drift
apart. The case list works with the anesthesia record off: cases then have a plan and people, no
record. *Rejected:* a separate `planned_operations` table.

**D2. One setting per mission: the case style.**

| Style | Who puts people on cases | Day, room, order |
| --- | --- | --- |
| **Pick your own** (default) | Clinicians put themselves on; planners, the anesthesia lead and admins put anyone on | With a planner marked: the planner's Draft and Publish. Without one: the mission's **Who arranges the day** setting, **whoever is on the case** (default) or **anyone on the mission**, shown at once |
| **Picks need the planner's OK** | Clinicians ask; the ask shows as *asked for* until a planner accepts it | Planner's Draft and Publish |
| **Planner assigns** | Planners, the anesthesia lead and admins only | Planner's Draft and Publish |

A mission without the setting behaves as **Pick your own** with no planner, which is today's
behaviour plus the list. *Rejected:* one organization-wide switch (Kyle: per mission).

**D3. The plan's people live in `case_assignments`, separate from `case_staff`.** Changeable rows:
case, patient, account or typed name, role (`surgeon`, `assistant`, `anesthesia_provider`,
`supervisor`, `nurse`), state (`asked`, `on`), who added it, published or not. When the case starts,
its assignments fill in `case_staff` as the first entries of the record. A supervisor can be on
several cases at once and sees all of them. *Rejected:* planning inside `case_staff` (append-only,
F4: every move would be a struck entry in the medical record).

**D4. Draft and Publish.** A planner's changes to a mission's day (new cases, order, rooms, people,
standby, cancellations) are kept in that day's draft, one draft per mission and day, synced only to
that mission's planners and admins. **Publish** applies the draft to the live rows in one
transaction, records who published and when, and tells each person whose cases changed, once. Until
then, everyone else sees the last published list. Only published assignments put charts on phones
(F5), which is one more reason Publish is hard to miss. A clinician's own pick under **Pick your
own** is live at once (it is their own act) and shows in the planner's draft as "picked by". Two
planners editing the same day see "Amira is also editing tomorrow"; the later save of a field wins
and the draft shows who changed what last. *Rejected:* changes live at once (Kyle chose Draft and
Publish).

**D5. Planner and anesthesia lead are markers per mission.** An admin marks any approved account,
triage or clinician, as planner or anesthesia lead of a mission (`mission_roles`). The anesthesia
lead plans the anesthesia side only (people in the `anesthesia_provider` and `supervisor` roles).
Admins can always plan. *Rejected:* a Coordinator account type (every rule asks clinician or
triage, and an unknown type opens no chart).

**D6. People are told, once.** Put on, taken off or moved by someone else: one notice per person per
Publish (or at once, for changes outside a draft), in-app and push by their settings, under a new
"Case list" switch in their notification settings. An *asked for* pick notifies the mission's
planners. Adding someone else to a care team (F2) gets the same notice.

**D7. Joining no longer means "in surgery".** Picking a case or joining as lead no longer changes the
status, on web or phone; the status moves to **Peri-Op / In Surgery** when the case starts (the
anesthesia record's start, or **Start case** on the list) and by hand as today. Older phone builds
keep setting it until updated; accepted (pre-production).

**D8. A case puts you on the care team.** Being on a published case, or your own pick, adds you to the
patient's care team in the matching role (surgeon as lead only if the patient has no lead; else
assistant). Coming off the case leaves you on the care team.

**D9. Each mission has a time zone.** Set in the mission's case settings, filled from the admin's
browser the first time. "Today", "tomorrow", the reminder time and the printed list use it, wherever
the phone is.

**D10. Reminders, quiet by default.**

| Reminder | Who | When | Never |
| --- | --- | --- | --- |
| Unpublished draft, phone | The planner who edited | 5 minutes after the app goes to the background with unpublished changes (a local notification, works offline); cancelled on return or Publish | More than once per editing session |
| Unpublished draft, web | The planner who edited on the web | 5 minutes after the last edit, from the server sweep, if not published | For drafts last edited on a phone (the phone does it) |
| Tomorrow has no list | The mission's planners | A banner on the Theatre list and My cases from the mission's reminder time (default 17:00); one push at that time, which an admin can turn off | When the mission is completed or past its end date, when no patient is waiting (cleared, no case) and tomorrow has no draft, in quiet hours, more than once a day |

Missions in the **Pick your own** style with no planner get none of these.

**D11. Copy a mission's settings.** On a mission's admin page, **Copy settings from…** lists earlier
missions and copies, after a summary of what changes: the case style, rooms, reminder time and its
switch, anesthesia source, time zone, the local staff list (optional), and the patient portal
settings (`portal_mission_settings`). Planners and the anesthesia lead are not copied (people change
between missions); the summary names last time's so the admin can mark them again.

**D12. Sharing the day.** **Print** gives the day's list for the wall: room, order, time, initials,
record number (MRN), operation, surgeon and anesthesia by name, standby at the end. **Send to mission
chat** posts the same list as text to the mission's group chat (F9), from the Theatre list, by a
planner or admin. Publish has a "Also send to the mission chat" box, unticked by default.

**D13. Missions without visiting anesthesia.** A mission setting "Anesthesia on this mission":
**visiting providers** (default) or **given by local staff**. Each mission keeps a list of local
staff (name, role such as nurse anesthetist, no account) that planners pick from instead of typing.
With **given by local staff**, a typed name satisfies **Needs anesthesia**, the queue's wording says
"local staff", and nobody is asked to mark an anesthesia lead.

**D14. My cases is its own screen.** Web page and phone screen. The patient-list **My Cases**
filter stays. A user setting **Start screen** (patient dashboard or My cases) decides what the phone
and web open on.

**D15. Not Beta.** No Beta mark and no Beta switch (Kyle, Q1). The case style defaults to today's
behaviour, so nothing changes for a mission until an admin chooses a style or someone plans a case.

**D16. Call for someone.** A case missing a surgeon, an assistant or anesthesia gets **Ask who can
take this**. It sends one notice to the mission's members who could fill the gap (clinicians whose
specialty matches the patient's for a surgeon or assistant; anesthesia specialty holders for
anesthesia), with the day, room, operation and initials. Each can answer **I can take it**: under
Pick your own that puts them on the case; under the two planner styles it becomes an *asked for*
offer in the planner's draft, so the planner still decides. When the gap is filled, the call closes
and the others see "Taken". Who may send it: planners, the anesthesia lead (for anesthesia), admins,
and, under Pick your own, anyone on the case. One open call per case and gap; sending again is
refused until it closes or 2 hours pass. A mission that gives anesthesia by local staff sends no
anesthesia calls. *Rejected:* leaving it out as "too volunteer-like" (it works inside every style,
and the hospital equivalent is the unclaimed queue that the research found every self-pick system
needs).

**D17. Two ways to set up the itinerary.** A mission setting **How the list is built**:

| | **Before the team arrives** | **On the ground** (default) |
| --- | --- | --- |
| When patients come in | Intake and screening before the trip (local partners, photos, remote review) | Screening day on arrival, walk-ins all week |
| How the planner works | Builds the whole mission at once: the **Mission** view with a column per day, a **Waiting** pool of cleared patients, drag patients onto days and rooms, people onto cases; or imports a spreadsheet (web and CLI) | Day by day: tomorrow's draft each evening |
| Publish | **Publish the mission's list** (every day with changes, one notice per person listing their cases) | **Publish tomorrow's list** |
| What clinicians get | Their cases and the charts on their phones before they travel, to prepare offline | Tomorrow's cases the evening before |
| On arrival | Each case shows **To confirm** until a surgeon or planner marks it **Confirmed** after seeing the patient (screening day); unconfirmed cases are flagged on the day | Cases are confirmed when planned |
| Reminders | Before the start date: none daily; one note to planners 3 days before the start if cleared patients have no case. From the start date: as on the ground | D10 |

Either mission can do both: a pre-planned mission adds walk-ins day by day, and an on-the-ground
mission can plan days ahead. The setting only picks the defaults (which view opens, which Publish
button leads, whether cases start as **To confirm**). It is copied with the other settings (D11).

**D18. No separate device-only prototype.** The plan's Phase 1 was a prototype for Kyle to react to
before the server work. Built overnight with nobody to react, it would be thrown away by morning, so
the run builds the real thing in order (server, then web, phone and CLI side by side, then docs). The
web and phone screens ship as planned; the demo handoff covers the "try it" side. (Lead's call,
27 Dec; say if you wanted the prototype anyway.)

## Data model, in outline

| Table | Change | Notes |
| --- | --- | --- |
| `surgical_cases` | `planned_on` (date), `room`, `list_position`, `planned_minutes`, `standby`, `confirmed_at`, `confirmed_by` (D17), `cancelled_at`, `cancelled_by`, `cancel_reason`; `staffing_mode` and `monitors` nullable until the case starts | Synced; the slim list columns in a new bucket |
| `case_assignments` (new) | `case_id`, `patient_id`, `user_id` or `name`, `role`, `state` (`asked`/`on`), `added_by`, `published_at`, timestamps | Trigger into `patient_access` for published rows with an account |
| `case_list_drafts` (new) | `mission_id`, `day`, `data` (jsonb), `edited_by`, `edited_at`, `edited_on` (`web`/`phone`), `reminded_at` | Synced to that mission's planners and admins only |
| `case_list_publications` (new) | `mission_id`, `day`, `published_by`, `published_at`, `summary` | Append-only |
| `mission_case_settings` (new) | `mission_id`, `style`, `itinerary` (`before_arrival`/`on_ground`), `day_arranged_by` (`on_case`/`anyone`), `anesthesia_source`, `time_zone`, `rooms` (jsonb), `reminder_time`, `reminder_push` | One row per mission, like `portal_mission_settings` |
| `mission_roles` (new) | `mission_id`, `user_id`, `role` (`planner`/`anesthesia_lead`) | |
| `mission_local_staff` (new) | `mission_id`, `name`, `role` | Names only |
| `case_calls` (new) | `case_id`, `gap` (role), `sent_by`, `sent_at`, `closed_at`, `closed_by`; answers in `case_assignments` (`asked`) | One open call per case and gap |
| `user_settings` | `start_screen`, `notify_case_list` | |
| `patients.surgery_date` | Dropped | No reader or writer (F15) |

Side lists for every new table or column: `db/baseline/schema.sql`, backups
(`lib/backup/tables.ts`, `lib/backup/columnMaps.ts`), the demo reset (`lib/demo/resetPlan.ts`) and
seed (a mission with a planned day), sync rules and the phone schema
(`apps/mobile/src/db/powerSyncSchema.ts`), account removal, the chart export, and primary keys on
every new table (the sync publication covers all tables).

## Flows

```
Pick your own (lean)
  clinician: patient → Plan a case → day, room, operation, my role → saved, live
  → on the care team (D8), chart stays on the phone, list shows it to everyone

Planner (structured)
  evening: Theatre list → Tomorrow → Draft
  → drag from "Needs a surgeon" / "Needs anesthesia", order, rooms, people, standby
  → [Publish tomorrow's list] (sticky bar, count of unpublished changes)
  → one notice per person affected, charts move to the right phones, optional chat post
  left the app mid-draft → 5 min → "Tomorrow's list isn't published yet"

Call for someone
  case missing anesthesia → Ask who can take this → notice to anesthesia specialty holders
  → "I can take it" → on the case (Pick your own) or an offer in the planner's draft
  → gap filled → call closes, others see "Taken"

Before the team arrives
  weeks ahead: intake → triage clears patients → Waiting pool
  planner: Theatre list → Mission view → drag patients onto days and rooms, people onto cases
           (or import a spreadsheet) → [Publish the mission's list]
  → each person gets one notice with their cases; charts reach their phones before travel
  screening day: surgeon sees the patient → Confirm (or move back to Waiting, or cancel)

Picks need OK
  clinician: Ask to be on this case → asked for → planner sees it in the draft → accept → Publish

Day of surgery
  case moves (room, order) → planner edits today's draft → Publish → people told
  case starts → assignments fill in the record's staff → status In Surgery (D7)
```

## Screens

**My cases** (phone and web, everyone with cases). Default view: today, grouped by room, in order;
**Tomorrow** one tap away; **Week** and **Mission** views; filters for room, my role, status,
specialty, surgeon. Each row: order and time, room, patient (initials or name by the organization's
setting), operation, my role, others on it, status (planned, asked for, ready, running, recovery,
signed, cancelled), the two clearances. A case moved away shows "moved to Room 2" or "taken off by
Amira" for the rest of the day instead of vanishing. Done cases fold under **Done**. Empty state says
how to get on a case in this mission's style.

**Theatre list** (everyone on the mission; planners edit). Same views and filters, all rooms. For
planners: a **Draft** banner with the number of unpublished changes and a large **Publish** button
that stays in view; queues at the top, **Needs a surgeon** (cleared patients with no case, cases with
no surgeon) and **Needs anesthesia** (cases with no anesthesia provider; patients tagged "Anesthesia
wanted" once that tag exists); drag to order and between rooms; standby; cancel or postpone with a
reason; **Ask who can take this** on a case with a gap; **Print**; **Send to mission chat**.

**Mission admin page**: a **Cases** section: how the list is built (D17), style, planners, anesthesia lead, anesthesia source,
local staff list, rooms, time zone, reminder time and its push switch, **Who arranges the day**
(missions without a planner); **Copy settings from…**.

**Patient chart**: the patient's cases with their day and people; **Plan a case** / **Ask to be on
this case** / **Put me on**, by style.

**Settings**: Start screen; Case list notifications.

What it deliberately can't do: book OR time, staff rotas, suggest people, refuse a save for a clash,
give local staff accounts.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Two clinicians pick the same patient as surgeon the same day | Both saved; a warning on both and in the planner's view, as lead conflicts today | S |
| One person in two rooms at the same time | Warning only | S |
| The planner is scrubbed in or offline | Other planners and admins can publish; under Pick your own, people still pick | S |
| Two planners edit tomorrow at once | "Also editing" line; later save of a field wins; the draft shows who changed it | S |
| Planner closes the app mid-draft, offline | Draft stays on the phone; local reminder at 5 minutes; uploads with the next sync | P |
| Draft published from a phone that was offline for hours | Publish uploads draft and publish together; changes others published meanwhile show as a conflict to settle before Publish goes through | S, P |
| A surgeon leaves the mission early | Planner selects their open cases and moves them in one step | W |
| Local anesthetist with no account | Name from the mission's local staff list; no My cases for them | S, W |
| Mission over, patients left without a case | No reminders past the end date; the queue still shows them | S |
| Case planned for a patient outside the mission | Allowed, with a note (membership doesn't gate patients today) | W |
| Style changed mid-mission | Asked-for picks become *on* when the style becomes Pick your own; nothing else changes | S |
| Organization uses no missions | One list for the organization; settings and markers organization-wide | S |
| Old phone build without the case list | Keeps today's join and status behaviour; its user sees no My cases | P |
| Admin copies settings from a mission with a planner who has left | Summary names them; markers are not copied | W |
| Two people answer a call at once | Under Pick your own the first upload wins the place and the second is told "Taken"; under the planner styles both offers wait for the planner | S |
| A call goes out and nobody holds the matching specialty | Refused before sending, with "Nobody on this mission holds Anesthesia"; the planner can still type a local staff name | S |
| Call answered while the answering phone is offline | The phone answers only online (**I can take it** says there is no connection and sends nothing); if the gap was filled meanwhile, the server answers "Taken" | P |
| A phone's queued draft save reaches the server after that day was published | Publish removes the draft on the phone, which uploads as a discard after the queued save: no stale draft is left | P |
| **Peri-Op / In Surgery** picked on the phone dashboard | Starts the patient's nearest planned case (today first, within 7 days) through the start route; with no such case or no connection nothing changes and the phone says why | P |
| Before-arrival case still **To confirm** on its day | Flagged on the Theatre list and the surgeon's My cases; it can still start (starting confirms it) | S, W |
| Patient planned before arrival doesn't come | Cancel with the reason "did not come"; the room's later cases move up in the draft | W |
| Spreadsheet import names a patient the server doesn't have | Matched by record number, else by name and date of birth; unmatched rows are listed and nothing is created for them (intake creates patients, the import plans cases) | S, C |
| Spreadsheet row for a patient who already has a case that day, or a room and place already taken | Listed as a clash in the dry run; written anyway with `--apply` (a warning, never a refusal) | C |
| Spreadsheet from another program (other column names, day-first dates, a byte-order mark) | Common spellings of each column are read, `4/1/2027` is day first, a leading byte-order mark is dropped, unread columns are named | C |
| Itinerary switched from before arrival to on the ground mid-mission | Existing cases keep their confirmation state; new ones start confirmed | S |

Add new cases to this table in the same branch that handles them.

## Phases

Built as work packages on the integration branch `feat/my-cases`; each package has a file in
[phases/](phases/) with its paths, checks and Done-when.

| Package | What | Branch | Depends on |
| --- | --- | --- | --- |
| S | Server and contract: tables, migration, routes, the shared rule, sync buckets, notices, sweeps, demo seed, D7 on the server | `feat/my-cases-server` | — |
| W | Web: Theatre list (day, mission), My cases, chart section, mission admin **Cases**, copy settings, import, print, chat post, settings; web docs pages | `feat/my-cases-web` | S |
| P | Phone: My cases, Theatre list with offline drafts and Publish, local reminder, start screen, D7 on the phone; phone docs pages | `feat/my-cases-phone` | S |
| C | CLI: `cases list`, `cases export`, `cases import` for before-arrival planning, and a made-up mission generator for tests; CLI docs page | `feat/my-cases-cli` | S |
| D | Docs pass: shared pages (roles, roadmap, admin index, offline), screenshots of both itinerary ways, link check; a private preview | `feat/my-cases-docs` | W, P, C |

W, P and C run side by side after S merges into `feat/my-cases`. Nothing goes to `main` without
Kyle.

## Open questions

None open. Decided by the plan, say if you disagree: who may send a call and its 2-hour limit
(D16), surgeon as lead only when the patient has no lead (D8), the local reminder only for drafts
edited on a phone (D10), planners and anesthesia lead not copied between missions (D11).

## Coordinating with

- **Anesthesia** (`docs/features/anesthesia/`): the case row is shared (D1); its Theatre list
  sketch is carried by this plan's Theatre list; its D11 (anesthesia as a care-team role) is
  unchanged. Add a line to its Screens section pointing here when Phase 3 lands.
- **Specialties plan** (`docs/features/specialties-and-demo-entry/README.md`, "Anesthesia wanted"):
  the tag feeds **Needs anesthesia** once built.
- **Mission scoping spike** (`docs/features/mission-scoping-spike.md`): mission roles here gate
  planning only, never which patients are seen.
- **Patient portal**: its per-mission settings are copied by D11.
- Merge `origin/main` before each phase; take migration numbers at the time, not from this doc.

## Rules for agents working on this

- One phase per branch, off `origin/main`; `git branch --unset-upstream` after `wt new`.
- Read `CLAUDE.md` and the per-app guides first. pnpm, Drizzle migrations through the repo's own
  scripts, docs travel with the code.
- Greyscale default look, Inter only; status colours stay conventional.
- No commands the approval layer flags: no `-c`/`-e` one-liners, heredocs or `rm -rf`; scripts in
  files.
- Add new edge cases to the table in the same branch.

## Tracking

| Phase | Status |
| --- | --- |
| Research and proposal | Done, 27 Dec 2026 |
| Round 1 and 2 answers | Done, 27 Dec 2026 |
| S Server | Merged into `feat/my-cases`, 28 Dec 2026 (with `feat/my-cases-server-fixes`); contract.md |
| W Web | Merged, 28 Dec 2026 (browser pass on a local stack; polish on `feat/my-cases-polish`) |
| P Phone | Merged, 28 Dec 2026 (unit tests and route checks on a local stack); **simulator pass still to do** (Xcode first launch waits for an admin password) |
| C CLI | Merged, 28 Dec 2026 (`firstline cases list/export/import`, `test-accounts create --mission-shape`) |
| D Docs | Merged, 28 Dec 2026 (shared pages, 8 web shots; 3 phone shots owed) |
| W2a Web views (round 2) | On `feat/my-cases-w2a`, 28 Dec 2026: faces, Month · Week · Day, Day view "about" times with time editing, time display settings, (i) sheet; S2's contract and server merged (browser pass on a local stack) |
| C2 CLI (round 2) | On `feat/my-cases-c2`, 28 Dec 2026: `firstline cases publish` (preview of who is told, confirm, the app's notices), mission shapes with every account of the set a member, a room team, day start, clearing plans and finished cases; local end-to-end kit 40/40 after merging S2c (one gap: a live import doesn't take the room's team, server side) |
| D2 Docs (round 2) | On `feat/my-cases-d2`, 28 Dec 2026: My cases page (faces, Month · Week · Day, "about" times, who sees the list, offline I can take it, Time display), new Planner tools and MedGemma (planned) pages, triage clearing plan, missions membership, roadmap; 10 new web shots and 6 retaken; 2 new phone slots owed (iOS only); docs build and link check pass |
| On `main` | Not yet: waits for Kyle |

Checks on `feat/my-cases` at 36ed2dc0 (main a6d935cc merged in), 28 Dec 2026: web 4509 pass / 0 fail,
shared 1679 / 0, cli 343 / 0, web types only the known `migrate-license-keys` error, mobile types 0,
mobile jest 2436 pass / 3 fail (the known App and SharedComponents suites), baseline current, docs
code refs resolve; upgrade rehearsal from main's seeded database: 1 migration, no risky statements,
users and patients rows identical, every new table with a primary key and in the publication,
access snapshot differs only by the new `case_list` and `case_drafts_admin` buckets; web production
build passes; the CLI end-to-end kit 28/28 on the merged tree.

Next task: Kyle's go to merge into `main` (see "Going live" in [log.md](log.md)); the simulator pass.
