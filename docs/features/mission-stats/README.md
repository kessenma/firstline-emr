# Mission statistics: per case for planners, a team summary for everyone

Status: plan only, nothing built. Written 28 Dec 2026 on `docs/my-cases-followups`, read on
`origin/feat/my-cases` at 82a15dd6. Paths are from the repository root.

## Goal

Kyle (round 2 of My cases, note on Q38, operation times learned from finished cases):

> this may be good to track in the "statistics" section of the mission management too.. to see
> different statistics on a case by case basis? also.. it would be good to add in group viewable
> statistics to the mission view so everyone can see what the team accomplished on missions.

So two things: **statistics per mission for admins and planners**, down to each case (planned vs
actual minutes and more), and **a team summary on the mission view** that every member sees.

## Why this is needed

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | **Statistics** is an admin dashboard section with three bar charts by specialty (clinicians vs patients, patients, clinicians), for the whole organisation. "There's no filter by mission or date yet" | `apps/web/components/adminDashboard/sections/staistics/views/StatisticsView.tsx`, `apps/web/app/api/admin/GET/statistics/`, `apps/docs/content/docs/admin/analytics.mdx` | Nothing per mission exists. Add a mission filter there and a per-mission view |
| F2 | The phone's admin Statistics adds account counts and reads synced rows, with an API fallback | `apps/mobile/src/components/admin/sections/statistics/StatisticsView.tsx`, `apps/mobile/src/viewModels/admin/useStatisticsViewModel.ts` | The phone can follow later, the same way |
| F3 | Mission management is a table of missions with an edit dialog and a **Cases** settings dialog; no statistics in it | `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx`, `apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx` | A **Statistics** tab or button per mission fits beside Cases |
| F4 | The mission view everyone sees is the profile's mission sheet: Details, Links, Attachments, Team Members | `apps/web/components/user-profile/MissionInfoSheet.tsx`, `apps/mobile/src/screens/user-profile/components/MissionInfoSheet.tsx` | The team summary is a new section on this sheet |
| F5 | Cases carry mission, day, room, planned minutes, standby, cancelled (when, why) and status `planned` / `running` / `recovery` / `signed` | `apps/web/db/schema/anesthesia.ts` (`surgical_cases`) | Most case statistics need no new data |
| F6 | Start and end times of a case are being added now, with medians per operation and surgeon | package S2, `docs/features/my-cases/next.md` → Decisions Q38 | "Planned vs actual minutes" per case comes from S2's columns |
| F7 | Patients carry mission, status (Pre-Op / Not Cleared to Post-Op / Discharged), priority and specialties | `apps/web/db/schema/patients.ts` | Patients seen, cleared, operated and discharged per mission are counts on existing columns |
| F8 | Calls for someone to take a case are recorded | `case_calls` (`apps/web/db/schema/myCases.ts`) | Calls made and answered can be counted |
| F9 | Doctors' phones hold only charts they may open; the case list goes to every approved account today and to mission members once S2 lands | `apps/powersync-server/config/sync-rules.yaml` (`chart`, `case_list`) | A doctor's phone can't count a mission's patients itself: the team summary comes from the server |

## What missions report (short, cited)

- Operation Smile reports per surgical program "patient numbers, screening and surgical outputs,
  number of surgical procedures performed by case, age and gender and the number of volunteers".
  ([Operation Smile UK trustees' report 2024](https://www.operationsmile.org.uk/wp-content/uploads/2025/01/2024-OS-Trustee-report.pdf))
- Operation Smile Thailand prints, for each mission: patient target, patients screened, patients
  treated, and procedures by type (cleft lip, cleft palate, repair, others, total).
  ([Operation Smile Thailand annual report 2022](https://operationsmile.or.th/wp-content/uploads/2025/12/2022-Annual-Report.pdf))
- Small numbers: US Medicare's public data rule hides any count under 11, and any percentage that
  would reveal one.
  ([CMS cell size suppression, data use agreement](https://www.cms.gov/files/document/datauseagreementdsh2pdf))
  A mission has tens of patients, so that rule would hide almost everything; the team view below
  groups small groups instead and shows no patient details at all.
- Individual sickness or performance numbers shown to everyone are a known problem (the UK
  regulator's example is a "league table" of absences).
  ([ICO, sickness records](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/employment/information-about-workers-health/how-do-we-handle-sickness-and-injury-records/))
  The team view has no per-person numbers.

## Outcome we want

- An admin or the mission's planner opens a mission's **Statistics** and sees, per day and in
  total: patients seen, cleared, operated, waiting; operations done and cancelled (with reasons);
  and a table of every case with planned and actual minutes.
- Every member opens the mission sheet and sees **What we did**: operations done, patients cared
  for, by specialty, days operated, team size, updated during the mission and kept after it.
- No patient names or details in either; no per-person ranking anywhere.

## Non-goals

- Clinical outcomes (complications, follow-up results): needs outcome fields the app doesn't
  record yet.
- Comparing surgeons with each other on screen.
- Donor-facing reports or a public page.
- Statistics across organisations.

## What to count

| Group | Measure | Source | Admin / planner | Team view |
| --- | --- | --- | --- | --- |
| Patients | Registered to the mission | `patients.mission_id` | Yes, by day | Yes ("patients cared for") |
| | Cleared, waiting (cleared, no case), operated, discharged | `patients.status`, cases | Yes | Operated only |
| | By specialty, by priority | `patients.specialties`, `patients.priority` | Yes | By specialty, grouped (D3) |
| Cases | Planned, done (`signed`), cancelled with reasons, standby used | `surgical_cases` | Yes, by day and room | Done only |
| | By operation (normalised name, as S2's durations) | `surgical_cases.operation` | Yes | Top operations, grouped (D3) |
| Time | Planned vs actual minutes **per case** | `planned_minutes`, S2's start and end | Yes, case table | No |
| | Median minutes per operation; room-day use (minutes done / day length) | same, S2's day start and end | Yes | No |
| | Per surgeon (own medians) | same, `case_assignments` | The surgeon and admins only (D4) | No |
| People | Staff on the mission by kind; local staff on cases | membership (S2), `mission_local_staff`, `case_assignments` | Yes | Team size only |
| Calls | Calls made, answered, median time to an answer | `case_calls` | Yes | No |
| Days | Days operated, first and last operating day | cases | Yes | Yes |

## Architecture decisions

**D1. The server computes, clients show.** One function per audience in
`apps/web/lib/missionStats/` (admin detail, team summary), read through two routes. No new table
and no sync change: the phone keeps the last answer and shows "as of <time>" offline (F9).
*Rejected:* computing on the phone (doctors' phones don't hold the mission's patients); a
nightly stats table (stale during the mission, one more table for backups and demo copies).

**D2. Two places, two audiences.** Admins and the mission's planners: a **Statistics** tab on the
mission in mission management, plus a mission and date filter on the existing Statistics section.
Members: a **What we did** section on the mission sheet. Admin numbers never appear on the sheet.

**D3. Small groups are grouped, in the team view only.** Any group under 5 (a specialty, an
operation) is folded into "Other"; totals stay exact. Admins see exact numbers. No patient ages,
sexes or places in the team view.

**D4. No per-person numbers for others.** Each person may see their own counts and medians (on My
cases, later). Admins see per-surgeon medians, because the planner's minutes guess uses them
(Q38). Planners see per operation, not per surgeon. The team view shows nobody's count.

**D5. Ranges, not only missions.** Every query takes a mission and a date range, so a program
(`docs/features/programs/`) asks for "this quarter" with the same code.

## Flows

```
Admin → Missions → a mission → Statistics
  → header: date range (the mission's dates by default; any range)
  → cards: patients (registered / cleared / waiting / operated / discharged), operations
    (planned / done / cancelled), days operated, calls answered
  → by day chart; by specialty; by operation; cancellation reasons
  → case table: day, room, initials + MRN, operation, planned min, actual min, difference, status
  → Export CSV (same columns)

Member → Profile → a mission → What we did
  → "48 operations · 61 patients cared for · 6 operating days · 23 people on the team"
  → by specialty (grouped), top operations (grouped)
  → "Updated 10 min ago" / offline: "As of Tue 18:02"
```

## Admin and user experience

- **Statistics tab** follows the existing Statistics look (bar charts, Spread Out View) and the
  greyscale default; status colours only for done (green) and cancelled (red).
- The case table shows initials and record number only, as the printed day list does (D12 of My
  cases).
- **What we did** is short: one line of totals and two small lists. It shows "No operations yet"
  before the first one.
- Deliberately not there: per-person counts for others, patient details, comparisons between
  missions in the team view (an admin can compare in the Statistics section).

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Cases before S2's start and end times | Actual minutes empty; "not recorded" in the table; medians skip them | 1 |
| Case cancelled, then re-planned | Counted once as done; the cancellation stays in the cancellation count | 1 |
| Patient with two specialties | Counts once in each specialty, once in totals (as the current charts do) | 1 |
| Patient moved to another mission | Counted where they are now; a moved-away case stays with the mission it was operated on (`surgical_cases.mission_id`) | 1 |
| Tiny mission (3 operations) | Team view shows totals; every group is under 5, so lists show "Other: 3" | 2 |
| Member leaves the mission | Loses the team view with the membership, like Team Members | 2 |
| Planner of one mission | Sees only that mission's Statistics tab | 1 |
| Demo visitors | Statistics read the visitor's own copies only | 1 |
| Program, no end date | Range defaults to this quarter (D5) | 3 |

## Phases

### Phase 1: admin and planner statistics (web, no migration)

- [ ] `apps/web/lib/missionStats/` (admin detail) with database tests on a seeded mission
- [ ] Route for admins and the mission's planners; the Statistics tab in mission management
- [ ] Mission and date filter on the existing Statistics section
- [ ] Case table with planned vs actual minutes (after S2), CSV export
- [ ] Docs: `apps/docs/content/docs/admin/analytics.mdx`, `apps/docs/content/docs/admin/missions.mdx`

**Done when:** on a seeded local stack, a planner sees their mission's numbers, the CSV matches the
table, and another mission's planner gets 403.

### Phase 2: team view on the mission sheet (web and phone)

- [ ] Team summary function and members-only route (`GET /api/missions/<id>/summary`), grouping
  under 5 with a test
- [ ] **What we did** on both mission sheets; last answer kept on the phone
- [ ] Docs: the mission sheet in the clinicians' pages

**Done when:** a member sees the summary on web and phone, offline shows "as of", and a non-member
gets 403.

### Phase 3: phone admin statistics, programs, targets

- [ ] Mission filter on the phone's admin Statistics
- [ ] Ranges by cycle for programs (with `docs/features/programs/` Phase 2)
- [ ] Optional "patient target" on a mission, shown beside patients treated (ST5)

## Coordinating with

- **S2** (`feat/my-cases-s2`): start and end times, durations, membership. Phase 1's time
  columns wait for it; the rest can start on `feat/my-cases` today.
- **Programs** (`docs/features/programs/`): same queries over a quarter.
- **Availability** (`docs/features/availability/`): time off is not counted here (no league
  tables).

## Open questions

For the board **mission-stats** (https://questions.testing.firstline.care/b/mission-stats, once the lead
adds it), each with the recommended answer first.

| # | Question | Recommended |
| --- | --- | --- |
| ST1 | Where do per-mission statistics go? | A Statistics tab on each mission, plus a mission filter on the Statistics section (D2) |
| ST2 | What does every member see on the mission view? | Totals, by specialty and top operations, no per-person numbers (D3, D4) |
| ST3 | Small groups in the team view? | Groups under 5 fold into "Other"; totals exact (D3) |
| ST4 | Who sees each surgeon's own times? | The surgeon and admins (D4) |
| ST5 | Add a patient target per mission, shown beside patients treated? | Later, optional (Phase 3) |

## Rules for agents working on this

- No patient names in any statistics response; the case table uses initials and record number.
- Every route checks the audience on the server (admin, the mission's planner, or member).
- Add new edge cases to the table in the same PR. Public repo: plain, humble wording.

## Tracking

| Phase | Status |
| --- | --- |
| 1 admin and planner statistics | Not started |
| 2 team view | Not started |
| 3 phone, programs, targets | Not started |

Next task: answers to ST1–ST5, then Phase 1 on its own branch off `feat/my-cases` (time columns
after S2 merges).
