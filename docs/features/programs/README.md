# Programs: organisations that run all year, not in missions

Status: plan only, nothing built. Written 28 Dec 2026 on `docs/my-cases-followups`, read on
`origin/feat/my-cases` at 82a15dd6. Paths are from the repository root.

## Goal

Kyle (round 2 of My cases, note on Q24):

> I am also thinking more critically about a client that has shown interest in the app who is not
> necessarily running the app the same exact way as anesthesia + ortho are. they are a tele health
> platform providing prescriptions and rx to patients in Gaza. right now they are using Notion and
> WhatsApp and it is a bit too chaotic for them, so they are especially interested in my app, but
> since it is not exactly a one and done mission but more so a company / business operating in
> business quarters and cycles... I am wanting to leave room for those types of hospital systems
> too. Which.. may not be related at all to missions, and I know it complicates the whole system,
> but it has been on my mind lately.

So: leave room in Firstline for an organisation that works continuously (telehealth,
prescriptions, quarters), without building it all now and without making missions harder.

## Why this is needed

Firstline is built around the mission: a trip with a place, dates and a team. The pieces below
assume that shape. Most of them still work for an ongoing service, some only by accident.

| # | What assumes a mission | Where | Works for an ongoing service? |
| --- | --- | --- | --- |
| A1 | A mission has start and end dates and a status `planned` / `active` / `completed` | `apps/web/db/schema/missions.ts` | Yes: both dates are optional. The admin forms and mission sheets show "TBD" or "?" when a date is missing (`apps/mobile/src/screens/user-profile/components/MissionInfoSheet.tsx`, `apps/mobile/src/components/admin/sections/missions/MissionsView.tsx`) |
| A2 | Only one mission takes new patients at a time (`is_active_intake`) | `apps/web/lib/missions/getActiveIntakeMission.ts`, `apps/web/app/api/admin/POST/set-active-intake-mission/route.ts` | Yes, if the program is that mission. An organisation with a program and a trip at the same time has to switch by hand |
| A3 | Staff belong to missions through `users.missions` (a list of ids) | `apps/web/db/schema/users.ts`; readers listed in `docs/features/mission-scoping-spike.md` | Moving to a table now (package S2, Q24). Nothing removes members when a mission ends, which suits an ongoing service |
| A4 | My cases reminders stop when the mission is completed or past its end date | `apps/web/lib/my-cases/sweep.ts` (`live`) | Yes: no end date means always live |
| A5 | A before-arrival mission hides the list until its start date | `apps/web/lib/my-cases/list.ts` | Not relevant: a program has no arrival |
| A6 | The Theatre list's **Mission** view and the CLI print the mission's date range | `apps/web/components/my-cases/TheatreListView.tsx` (`rangeFor`), `apps/cli/src/commands/testAccounts.ts` | No: an open-ended range. A program needs "this cycle" instead |
| A7 | My cases already has a mode for "an organisation that uses no missions": one list and one set of settings, `scope_key = 'org'` | `apps/web/db/schema/myCases.ts`, `packages/shared/src/my-cases/api.ts` (`ORG_SCOPE`), `docs/features/my-cases/contract.md` | Yes, and it is the closest thing to a program today |
| A8 | Per-mission settings: case settings, planner markers, local staff, patient portal | `mission_case_settings`, `mission_roles`, `mission_local_staff` (`apps/web/db/schema/myCases.ts`), `portal_mission_settings` (`apps/web/db/schema/patientPortal.ts`) | Yes, if a program is a row in `missions` |
| A9 | Patients, visits and cases carry an optional mission | `patients.mission_id`, `patient_encounters.mission_id`, `surgical_cases.mission_id` | Yes |
| A10 | A mission has a group chat, files and FHIR scopes | `missions.group_chat_thread_id`, `apps/web/db/schema/missionAttachments.ts`, `fhir_api_clients.mission_ids` (`apps/web/db/schema/dataExchange.ts`) | Yes |
| A11 | Admin Statistics count every patient ever, with no mission or date filter | `apps/docs/content/docs/admin/analytics.mdx` | No quarter view. See `docs/features/mission-stats/` |
| A12 | The word "mission" is everywhere | 245 files in `apps/web` (components, app, lib), 101 in `apps/mobile/src`, 70 docs pages, 10 site files (count of files containing the word, tests and notes left out) | Readable but odd for a telehealth service |

What a telehealth and prescription service needs that Firstline already has:

- Triage picks a specialty and that notifies the clinicians of it
  (`apps/docs/content/docs/clinicians/triage.mdx`).
- Care teams, charts, notes, offline phones.
- Prescriptions with a patient link and a pharmacy code (`rx_orders` in
  `apps/web/db/schema/patients.ts`, `apps/docs/content/docs/clinicians/prescriptions.mdx`).
- Video calls (`apps/docs/content/docs/clinicians/video-calls.mdx`) and Telegram messaging.
- The patient portal plan (`docs/features/patient-portal/`).

What it lacks: a **queue** of consultations waiting with how long each has waited, a
turnaround target, and clinician working hours. Those are a separate plan (Phase 3).

## How telehealth and prescription services organise teams (short, cited)

- **A coordinator allocates each case to a specialist.** MSF's telemedicine service has run since
  2010: a referrer posts a case, a clinical case coordinator reads it and allocates it to the right
  specialist, and re-allocates it when the specialist doesn't answer (on holiday, for example).
  ([MSF, seven years of telemedicine](https://pmc.ncbi.nlm.nih.gov/articles/PMC6292825/))
- **Turnaround is the measure, not dates.** MSF aims for an answer within 24 hours; in 2023 the
  median first answer came in 9 hours, from about 300 volunteer specialists.
  ([MSF annual report 2023](https://www.aerzte-ohne-grenzen.de/sites/default/files/2024-05/MSF_AnnualReport2023_EN_FINAL.pdf))
- **One shared queue, routed.** Asynchronous telehealth services keep one queue, routed by who may
  treat the patient (licence, region), then urgency, with red flags jumping the queue; separate
  queues per clinician leave one idle while another backs up. Clinicians set when they work.
  ([Lithos Health, capacity planning](https://www.lithoshealth.com/journal/clinician-capacity-planning-async-telehealth);
  [Fuse Health, async workflow](https://www.fusehealth.com/blogs/asynchronous-telehealth-state-rules-and-workflow))
- **In Gaza, telemedicine runs at volume over WhatsApp today.** UNRWA reports 55 remote medical
  officers doing about 43 consultations each per day in 2025, 65% ending in a prescription,
  coordinated over WhatsApp.
  ([UNRWA Department of Health annual report 2025](https://www.un.org/unispal/sites/default/files/2026/07/signed-hd_annual_report_2025_final_version-compressed.pdf))
  A volunteer surgeon's follow-up clinics in Gaza paired an international team with local junior
  doctors, over video, with prescriptions coordinated locally.
  ([BMC Health Services Research, 2026](https://link.springer.com/article/10.1186/s12913-026-15308-1))

In short: an ongoing service is organised by **team, queue and time window** (a day's shift, a
quarter for reporting), where a mission is organised by **place and dates**. Both still need
members, settings per team, patients that belong to the team, and statistics per period.

## Outcome we want

- An admin can create a **program**: a team with members and settings like a mission, but with no
  end date, and nobody is nagged about it "ending".
- Reports and lists can show **this quarter** (or another cycle) where a mission shows its dates.
- Nothing about missions changes for organisations that run missions.
- The membership table S2 is building now fits programs without a second migration.

## Non-goals (for this plan)

- A consultation queue, turnaround targets, licence or region routing (Phase 3, its own plan).
- Partner pharmacies, stock, delivery, billing.
- Renaming "mission" across the app.
- More than one organisation per server.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Mission dates are already optional and status has no "ongoing" meaning | `apps/web/db/schema/missions.ts` | A program can be a mission row with no end date and a kind; no new table |
| F2 | Every per-team table keys on `mission_id` (and `scope_key`) | A8, A9, A10 above | A separate `programs` table would need a twin column in each; reusing `missions` costs nothing there |
| F3 | My cases has an organisation-wide mode (`scope_key = 'org'`) | `packages/shared/src/my-cases/api.ts` | An organisation with one ongoing service can use it today; a program is for organisations with more than one team, or programs beside trips |
| F4 | S2 is making mission membership a table now and says to shape it for programs | `docs/features/my-cases/next.md` → Work order; brief for S2 | The shape rules are in [Data model](#data-model) below, for S2 to check against |
| F5 | The mission-scoping spike lists every reader of `users.missions` and asks whether memberships are kept current | `docs/features/mission-scoping-spike.md` | Membership with `joined_at` / `left_at` answers part of it; programs make "kept current" matter more |
| F6 | Triage choosing a specialty is how patients reach clinicians today | `apps/docs/content/docs/clinicians/triage.mdx` | The telehealth intake path exists; MedGemma's triage suggestion (`docs/features/medgemma/triage-specialty.md`) helps it |

## Architecture decisions

**D1. A program is a mission with `kind = 'program'`.** One new column on `missions`
(`mission`, the default, or `program`). Programs have a start date, no end date, and stay
`active`. Every per-mission table, setting, membership and filter works unchanged. *Rejected:* a
`programs` table (F2: every key doubled); using only the organisation-wide mode (F3: one team only,
and no program beside a trip).

**D2. Labels follow the kind.** Screens that name the mission say "Program" for a program. The
mission forms hide the end date for a program. One helper returns the word, so a later
organisation-wide word setting (PRG3) changes one place.

**D3. Cycles are worked out, not stored, at first.** An organisation setting says how its cycles
run: calendar quarters (default), or quarters starting in a chosen month. "This cycle" and "last
cycle" are date ranges computed from it, used by the Theatre list quick jump, statistics and
exports. Named cycles in a table wait until someone needs a cycle that isn't a quarter. *Rejected
for now:* a `program_cycles` table (rows to keep up to date every quarter, for a label).

**D4. Membership has no end tied to the mission.** Members join and leave; a program's members
stay until they leave or an admin removes them. A mission's members stay members of the past
mission (history), as today.

**D5. The consultation queue is a separate plan.** It needs its own research with the client
(how they triage on WhatsApp today, who answers, how fast) before design. It builds on the triage
specialty, care teams, prescriptions, availability (`docs/features/availability/`) and
statistics per cycle.

## Data model

### What S2's membership table should allow (Phase 0, in S2 now)

Proposed name `mission_members` (S2 decides the name; it stays generic enough for programs):

| Column | Note |
| --- | --- |
| `id` | uuid primary key (sync and restore match on `id`) |
| `mission_id` | → `missions`, cascade. A program is a mission row (D1), so no second key |
| `scope_key` | Only if S2 needs it for sync buckets, as in `apps/web/db/schema/myCases.ts` |
| `user_id` | → `users`, cascade |
| `joined_at` | Not null |
| `left_at` | Null while a member. **Not** filled when a mission ends or completes (D4) |
| `added_by_id`, `removed_by_id` | Who did it, nullable |
| `demo_space` | As every mission-keyed table |

Rules the shape should allow:

- **Rejoining**: one open row per mission and person (unique where `left_at` is null), not unique
  on (mission, person), so leaving and coming back keeps history.
- **No dates needed**: nothing in the table or its seam reads the mission's start or end.
- **No role column needed now**: planner and anesthesia lead stay in `mission_roles`. A later
  "team role" (for example consulting physician, pharmacist) can be a nullable column added then.
- **Membership "on date X"**: `joined_at <= X and (left_at is null or left_at > X)` gives who was
  on a program in a past quarter, for statistics.

### Phases 1 and 2 (later)

- `missions.kind` varchar(16) not null default `mission` (`mission` | `program`) (Phase 1).
- Organisation setting `cycle_start_month` (1 to 12, default 1) (Phase 2) beside the existing organisation
  settings (`apps/web/db/schema/organization.ts`, where `mission_file_access` lives), read by one
  shared helper `cycleFor(date, startMonth)` in `packages/shared`.

Side lists for `missions.kind`: baseline, sync rules (`missions` reaches every approved account in
`reference_data`: the phone's local schema gets the column), backups column map
(`apps/web/lib/backup/columnMaps.ts`), demo seed (one demo program), the CLI mission shapes
(`apps/web/lib/testAccounts/missionShape.ts`), check-migrations.

## Flows

```
Admin → Missions → New → "This is an ongoing program" (tick)
  → no end date field; status stays Active
  → members, planners, case settings, portal settings as for a mission

Theatre list / My cases on a program
  → quick jump "This quarter" instead of "Mission"
  → no "tomorrow has no list" reminder unless the program uses a planner (as today's rules)

Statistics on a program (see mission-stats plan)
  → this quarter / last quarter / a custom range, instead of "the mission"
```

## Admin and user experience

- **Missions list**: programs show "Ongoing" where missions show dates, and a small "Program"
  label. A filter: All · Missions · Programs.
- **Mission sheet (profile)**: for a program, "Since <start date>" instead of a date range.
- **Patient create**: unchanged; the active intake mission can be a program.
- What it deliberately can't do: a program can't be "completed" by a date passing; an admin
  completes it by hand.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| A program and a trip take patients at the same time | Today one active intake mission at a time (A2). Keep it; staff pick the mission at create. Revisit if the client asks | 1 |
| An admin turns a mission into a program, or back | Allowed; the end date is kept but hidden for a program, shown again when it becomes a mission | 1 |
| Program with no start date | Statistics' "since" uses the first patient's date; the sheet says "Ongoing" | 1 |
| Cycle setting changed mid-year | Ranges are computed, so past quarters move with it; exports print the range they used | 2 |
| A member leaves and rejoins | New membership row; statistics by date use both rows | 0 |
| Older phone builds without `kind` | They show the program as a mission with no end date ("TBD"). Accepted (pre-production) | 1 |
| Demo visitors | One seeded program in the demo, copied per visitor like other mission rows | 1 |

## Phases

### Phase 0: membership shape (inside S2, now)

- [ ] S2's membership table follows [the rules above](#what-s2s-membership-table-should-allow-phase-0-in-s2-now)
- [ ] Nothing in the membership seam reads mission dates

**Done when:** S2's contract shows the table with `joined_at`, `left_at` and an open-row unique
rule. Safe to start now (it is S2's work; this plan only checks it).

### Phase 1: programs as a kind of mission (waits for S2 to merge)

- [ ] `missions.kind` (migration), side lists above
- [ ] Admin forms on web and phone: the "ongoing program" tick, end date hidden
- [ ] One label helper for "Mission" / "Program"; mission sheets, lists, filters use it
- [ ] Theatre list and My cases: "This quarter" quick jump for programs
- [ ] Demo seed: one program
- [ ] Docs: `apps/docs/content/docs/admin/missions.mdx` (programs section)

**Done when:** an admin makes a program on a local stack, adds members, and My cases and the
Theatre list work on it with no end-date text anywhere.

### Phase 2: cycles

- [ ] Organisation setting for the cycle's start month, `cycleFor` helper with tests
- [ ] Statistics and exports take "this cycle" / "last cycle" (with `docs/features/mission-stats/`)

**Done when:** a program's statistics show this quarter and last quarter side by side.

### Phase 3: consultation queue (separate plan)

- [ ] Research with the client: how they work today on WhatsApp and Notion, roles, volumes
- [ ] Plan in `docs/features/programs/consult-queue.md`

## Coordinating with

- **S2** (`feat/my-cases-s2`): owns the membership table and the one migration of round 2.
  Phase 0 is a checklist for it, not a second migration.
- **Mission scoping spike** (`docs/features/mission-scoping-spike.md`): its open questions on
  keeping memberships current get easier with `joined_at` / `left_at`.
- **Availability** (`docs/features/availability/`): clinician working hours for a queue would
  extend time off, not a new system.
- **Mission statistics** (`docs/features/mission-stats/`): counts by date range, so a cycle is just
  another range.
- **MedGemma** (`docs/features/medgemma/`): triage specialty suggestion helps telehealth intake.
- **Clinician roles** (`docs/features/clinician-roles/`): who may prescribe applies unchanged.

## Open questions

For the board **programs** (https://questions.testing.firstline.care/b/programs, once the lead
adds it), each with the recommended answer first.

| # | Question | Recommended |
| --- | --- | --- |
| PRG1 | How should an ongoing organisation appear? | A mission marked "ongoing program" (D1) |
| PRG2 | How are cycles set? | Calendar quarters with a start month setting, worked out, not stored (D3) |
| PRG3 | Which word shows for a program? | "Program" for programs, "Mission" for missions (D2) |
| PRG4 | When to plan the consultation queue? | After the client has tried what exists; a separate plan (D5) |
| PRG5 | How long does program membership last? | Until the person leaves or an admin removes them (D4) |

## Rules for agents working on this

- One phase per branch, off the branch named in Tracking; rebase on it before each phase.
- Only one package writes a migration at a time; check `apps/web/db/migrations/` on the base
  before numbering.
- No new behaviour for missions: every change keys on `kind = 'program'`.
- Add new edge cases to the table in the same PR. Public repo: plain, humble wording.

## Tracking

| Phase | Status |
| --- | --- |
| 0 membership shape | In S2 |
| 1 programs as a kind | Not started (waits for S2) |
| 2 cycles | Not started |
| 3 consultation queue | Not planned |

Next task: check S2's membership table against Phase 0 when its contract is pushed.
