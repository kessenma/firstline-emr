# Mission statistics: per case for planners, a team summary for everyone, a recap for you

Status: plan, round 2, nothing built. Round 1 was written 28 Dec 2026 on
`docs/my-cases-followups`; this version folds in Kyle's answers to ST1–ST5 and is written on
`docs/mission-stats-round2` from `main` at 17308fb2. Paths are from the repository root.

## Goal

Kyle (round 2 of My cases, note on Q38):

> this may be good to track in the "statistics" section of the mission management too.. to see
> different statistics on a case by case basis? also.. it would be good to add in group viewable
> statistics to the mission view so everyone can see what the team accomplished on missions.

And on the board (ST2, ST4):

> would be nice to have a "what we did today/this week/this mission" view/filter. Also would be
> nice to show maybe some "fun" statistics, like which team member you had the most cases with,
> how many cases individuals took, etc. Almost like a "Spotify end of year" wrapped feature [...]
> to try to make it a bit lighthearted and stuff. For anesthesia could be interesting to show what
> drugs they used and how often, for surgeons specialized stats like the types of surgeries
> performed, which the most, idk... which ICD codes they used, idk... I'm ok with enabling
> exporting too as long as it is protecting patient info.

> I don't want to make this a competition, but I could see these type a medical types turning it
> into that.. so whatever you think is best to not make it into a competition and rather a group
> accomplishment?

So three views: **statistics per mission for admins and planners**, down to each case; **What we
did**, a team summary every member sees, today, this week or the whole mission, with the patient
target as shared progress; and **My mission**, a light personal recap that only the person sees.
No rankings anywhere.

## Decisions from Kyle

| # | Question | Kyle's answer | What it changes here |
| --- | --- | --- | --- |
| ST1 | Where do per-mission statistics go? | A Statistics tab per mission, plus a mission filter on Statistics | D2; Phase 1 |
| ST2 | What does every member see? | Team totals by specialty and top operations, no per-person numbers; add today / this week / this mission; "fun" stats like a Wrapped; exports if patient info is protected | D2, D6 (team filters), D7 (My mission), D8 (exports). "How many cases individuals took" is shown as your own number only (ST6) |
| ST3 | Small groups in the team view? | Groups under 5 fold into "Other" | D3, unchanged; also applies to exports |
| ST4 | Who sees each surgeon's own times? | The surgeon and admins; "whatever you think is best to not make it into a competition" | D4, and the no-competition rules in D9 |
| ST5 | A patient target per mission? | **Now, in the first phase** | `missions.patient_target` in Phase 1; shown as a team progress bar |
| ST6 | Who sees how many cases each person took? | Only that person, in My mission; admins in Statistics. "we can add that research in the sources section of the docs too, to explain the design." | D7, D9; the research goes on `about/sources-and-credits.mdx` (Phase 3 docs) |
| ST7 | What goes in My mission? | All the cards | D7 as written |
| ST8 | Who may export? | Summary for admins and planners; Case list for admins only | D8 as written |
| ST9 | A share button on My mission? | Not in the first version; maybe later an image with totals only | Non-goal for now |

## Why this is needed

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | **Statistics** is an admin dashboard section with three bar charts by specialty, for the whole organisation, "no filter by mission or date yet" | `apps/web/components/adminDashboard/sections/staistics/views/StatisticsView.tsx`, `apps/web/app/api/admin/GET/statistics/`, `apps/docs/content/docs/admin/analytics.mdx` | Add a mission filter there and a per-mission tab |
| F2 | The phone's admin Statistics reads synced rows, with an API fallback | `apps/mobile/src/components/admin/sections/statistics/StatisticsView.tsx`, `apps/mobile/src/viewModels/admin/useStatisticsViewModel.ts` | The phone can follow later |
| F3 | Mission management: a table of missions, an edit dialog and a **Cases** settings dialog | `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx`, `apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx` | The Statistics tab fits beside Cases; the target goes in the edit dialog |
| F4 | The mission view everyone sees is the profile's mission sheet: Details, Links, Attachments, Team Members | `apps/web/components/user-profile/MissionInfoSheet.tsx`, `apps/mobile/src/screens/user-profile/components/MissionInfoSheet.tsx` | What we did and My mission are new sections on this sheet |
| F5 | Cases carry mission, day, room, planned minutes, standby, cancelled (when, why), status, and now **started and ended times** | `apps/web/db/schema/anesthesia.ts` (`surgical_cases`, `started_at`, `ended_at`) | Planned vs actual minutes and time in theatre need no new data |
| F6 | Who was on a case: the plan's people (role, account or typed name) and the anesthesia record's staff | `case_assignments` (`apps/web/db/schema/myCases.ts`), `case_staff` (`apps/web/db/schema/anesthesia.ts`) | "Your cases" and "who you worked with most" are counts on these |
| F7 | Drugs given are recorded per dose, with a drug-list key when picked from the list, and the author | `case_doses` (`drug`, `drug_key`, `author_id`) in `apps/web/db/schema/anesthesia.ts` | "Drugs you used most" for anesthesia is a count on this |
| F8 | ICD-10 on the patient, and coded problems on the problem list | `patients.icd10` (`apps/web/db/schema/patients.ts`), `patient_list_items.code` (`apps/web/db/schema/patientListItems.ts`) | "Diagnoses you treated most" for surgeons, by code |
| F9 | Mission membership is a table with joined and left dates | `team_members` (`apps/web/db/schema/myCases.ts`) | Team size for a range; who may see the team view |
| F10 | Calls for someone to take a case are recorded | `case_calls` (`apps/web/db/schema/myCases.ts`) | Calls made and answered can be counted |
| F11 | `missions` rows sync to every approved account | `apps/powersync-server/config/sync-rules.yaml` (`reference_data`) | The target reaches phones without a sync change; the counts come from the server |

## Research

### What missions report

- Operation Smile reports per surgical program "patient numbers, screening and surgical outputs,
  number of surgical procedures performed by case, age and gender and the number of volunteers".
  ([Operation Smile UK trustees' report 2024](https://www.operationsmile.org.uk/wp-content/uploads/2025/01/2024-OS-Trustee-report.pdf))
- Operation Smile Thailand prints, for each mission: **patient target**, patients screened,
  patients treated, and procedures by type.
  ([Operation Smile Thailand annual report 2022](https://operationsmile.or.th/wp-content/uploads/2025/12/2022-Annual-Report.pdf))
- Small numbers: US Medicare's public data rule hides counts under 11
  ([CMS data use agreement](https://www.cms.gov/files/document/datauseagreementdsh2pdf)); Microsoft
  Viva Insights won't show group figures for groups under 5, and the admin can't set it lower
  ([Microsoft Learn](https://learn.microsoft.com/en-us/viva/insights/advanced/setup-maint/privacy-settings)).
  5 fits a mission of tens of patients (ST3).

### Recaps without competition

- **Spotify Wrapped** is about you: your top songs and artists ranked by your own plays. "Only you
  can see play counts", and they are removed when Wrapped ends.
  ([Spotify, how Wrapped is calculated](https://support.spotify.com/us/article/spotify-wrapped-calculation/?plain=))
- **Microsoft Viva Insights** personal insights: "only you can see your own data", it shows nothing
  about co-workers you couldn't already see, and it "is not designed to enable evaluation,
  tracking, automated decision making, profiling, or monitoring".
  ([Microsoft, privacy guide for personal insights](https://support.microsoft.com/en-au/viva/insights/privacy-guide-for-personal-insights))
- **GitHub** removed contribution streaks from profiles in 2016, so the graph "focuses on the work
  you're doing rather than the duration of your activity".
  ([GitHub blog](https://blog.github.com/news-insights/product-news/more-contributions-on-your-profile/))
- **In medicine, comparison changes behaviour.** After New York published surgeon-level mortality
  report cards, 67% of responding cardiac surgeons said they had refused at least one high-risk
  patient in the past year ([systematic review, citing Burack 1999](https://pmc.ncbi.nlm.nih.gov/articles/PMC6111901/)).
  A competitive quiz for medical students brought no learning gain and most students "disapproved
  the competitive concept"; the authors advise collaborative designs
  ([Kirsch and Spreckelsen 2023](https://link.springer.com/doi/10.1186/s12909-023-04258-5)).

So: a personal recap is about **you** and visible only to you; the group view is **one shared
total**; nothing puts two people's numbers side by side, and nothing rewards speed or volume.

## Outcome we want

- An admin or the mission's planner opens a mission's **Statistics**: per day and in total,
  patients registered, cleared, waiting, operated, against the target; operations done and
  cancelled (with reasons); a table of every case with planned and actual minutes; exports.
- Every member opens the mission sheet and sees **What we did**, for today, this week or this
  mission: operations done, patients cared for against the target, by specialty, top operations,
  hours in theatre, team size.
- Every member who was on cases sees **My mission**: their own cases, the people they worked with
  most, their top operations or drugs, the diagnoses they treated, their time in theatre. Only
  they see it.
- No patient names or details in any of it; no ranking anywhere.

## Non-goals

- Clinical outcomes (complications, follow-up): needs fields the app doesn't record yet.
- Leaderboards, badges, streaks, percentiles, "fastest", or anyone else's personal numbers.
- Donor-facing reports or a public page.
- Statistics across organisations.

## What to count

| Group | Measure | Source | Admin / planner | What we did (team) | My mission (you) |
| --- | --- | --- | --- | --- | --- |
| Patients | Registered; cleared; waiting; operated; discharged | `patients`, cases | Yes, by day | Operated, as "patients cared for" | No |
| | Against the target | `missions.patient_target` | Yes | Progress bar | No |
| | By specialty, by priority | `patients.specialties`, `patients.priority` | Yes | By specialty, grouped (D3) | No |
| Cases | Planned, done, cancelled with reasons, standby used | `surgical_cases` | Yes, by day and room | Done | Cases you were on |
| | By operation (normalised name) | `surgical_cases.operation` | Yes | Top operations, grouped (D3) | Your top operations |
| Diagnoses | By ICD-10 code | `patients.icd10`, problem list codes | Yes | No | Diagnoses of patients you operated on (surgeons) |
| Drugs | By drug (list key, else the name) | `case_doses` | Yes | No | Drugs you gave most (anesthesia) |
| Time | Planned vs actual minutes **per case** | `planned_minutes`, `started_at`, `ended_at` | Yes, case table | No | No |
| | Hours in theatre | same | Yes | Team total | Your total |
| | Median minutes per operation | same | Yes | No | No |
| | Per surgeon (own medians) | same, `case_assignments` | Admins only (D4) | No | Your own medians (ST4) |
| People | Staff on the mission; local staff on cases | `team_members`, `mission_local_staff`, `case_assignments` | Yes | Team size | People you shared most cases with (D7) |
| Calls | Calls made, answered, median time to answer | `case_calls` | Yes | No | No |
| Days | Days operated; busiest day | cases | Yes | Yes | Your first and last case |

## Architecture decisions

**D1. The server computes, clients show.** Functions per audience in `apps/web/lib/missionStats/`
(admin detail, team summary, my mission), each through its own route that checks the audience. No
stats table and no sync change: the phone keeps the last answer and shows "as of <time>" offline.
*Rejected:* computing on the phone (doctors' phones don't hold the mission's patients); a nightly
stats table (stale during the mission).

**D2. Three places, three audiences** (ST1, ST2). Admins and the mission's planners: a
**Statistics** tab on the mission and a mission and date filter on the existing Statistics
section. Members: **What we did** on the mission sheet. Each person: **My mission** on the same
sheet, under What we did. Numbers from one audience never appear in another.

**D3. Small groups fold into "Other"** (ST3). In What we did and in the summary export, any group
under 5 (a specialty, an operation) folds into "Other"; totals stay exact. Admins and planners
see exact numbers on screen. My mission isn't folded: it shows only the person's own cases, which
they were on.

**D4. Times per surgeon: the surgeon and admins** (ST4). Planners see minutes per operation, not
per surgeon. A surgeon's own medians appear in My mission, without any comparison line.

**D5. Ranges, not only missions.** Every query takes a mission and a date range, so What we did's
today / this week and a program's quarter (`docs/features/programs/`) use the same code.

**D6. What we did is one shared total.** Filters: **Today · This week · This mission** (mission days
in the mission's time zone, `packages/shared/src/my-cases/days.ts`). Wording is "we" and
"together". The target is a progress bar for the team ("61 of 80 patients"). A light line or two
of team facts: busiest day, hours in theatre together, the 100th operation when it happens.

**D7. My mission is only yours.** Computed from rows where you are the person (`case_assignments`,
`case_staff`, `case_doses.author_id`). Cards: your cases; time in theatre; your top operations
(surgeons) or drugs (anesthesia), by what you did on the case, not by account type; diagnoses of
your patients by code; the people you shared most cases with ("You and Amira: 9 cases together",
top 3, a fact you both already see in My cases, never their totals); your first case and your
longest day. No share button in the first version (ST9). Available any time; highlighted on the
mission sheet once the mission ends.

**D8. Exports protect patient info by default** (ST2). **Summary** (CSV of the aggregates, small
groups folded, no patient rows): admins and the mission's planners. **Case list** (one row per
case: day, room, operation, specialty, planned and actual minutes, status, a row number made for
the export; no names, record numbers, dates of birth or free text): admins only (ST8). Each export
is logged (who, which, when).

**D9. Nothing that makes a competition** (ST4). No ranking, leaderboard, badge, streak, percentile
or "fastest" anywhere; nobody's personal number is shown to anyone else, admins excepted for
times (D4); My mission never compares you with the team ("above average" and the like). A rule for
agents below, with a test that the team and recap responses carry no other person's counts.

## Data model

Phase 1 (ST5): `missions.patient_target` integer, nullable, at least 1. Set in the mission edit
dialog (web and phone). Side lists: baseline, backups column map
(`apps/web/lib/backup/columnMaps.ts`), sync (rides in `missions`; the phone's local schema
`apps/mobile/src/db/powerSyncSchema.ts`), demo seed (a target on the demo mission) and per-visitor
copies, the CLI mission shapes (`apps/web/lib/testAccounts/missionShape.ts`), check-migrations.

Phase 1 also adds a small export log (`mission_stats_exports`: who, mission, kind, range, at,
demo space) unless an existing audit table fits; checked in Phase 1.

## Flows

```
Admin or planner → Missions → a mission → Statistics
  → range: the mission's dates by default; any range
  → cards: patients (registered / cleared / waiting / operated / discharged, against the target),
    operations (planned / done / cancelled), days operated, calls answered
  → by day; by specialty; by operation; by diagnosis; cancellation reasons
  → case table: day, room, initials + record number, operation, planned, actual, difference, status
  → Export: Summary (admins, planners) · Case list (admins)

Member → Profile → a mission → What we did          [Today · This week · This mission]
  → "Together: 48 operations · 61 of 80 patients · 6 operating days · 23 people"
  → by specialty (grouped), top operations (grouped), "busiest day: Wed, 11 operations"
  → offline: "As of Tue 18:02"

Member → Profile → a mission → My mission (only you see this)
  → "You were on 17 cases · 31 hours in theatre"
  → "Most often with: Amira (9), Yusuf (7), Huda (6)"
  → surgeon: "Your top operations", "Diagnoses you treated"; anesthesia: "Drugs you gave most"
  → "First case: Mon 07:42 · Longest day: Thu, 5 cases"
```

## Admin and user experience

- **Statistics tab** follows the existing Statistics look (bar charts, Spread Out View) and the
  greyscale default; status colours only for done (green) and cancelled (red).
- **What we did** is short: a filter, one line of totals, the target bar, two small lists, one team
  fact. "No operations yet" before the first.
- **My mission** is a few cards, plain and warm, marked "Only you see this". Nothing on it about
  anyone else except the shared-cases line.
- The case table on screen shows initials and record number, as the printed day list does; the
  exports don't.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Cases from before started and ended times | Actual minutes "not recorded"; medians and hours skip them | 1 |
| Case cancelled, then re-planned | Counted once as done; the cancellation stays in its count | 1 |
| Patient with two specialties | Once in each specialty, once in totals | 1 |
| Patient moved to another mission | Counted where they are now; an operated case stays with its mission (`surgical_cases.mission_id`) | 1 |
| No target set | No progress bar; the count alone | 1 |
| Target reached | The bar shows the count past the target ("86 of 80"), no fanfare beyond that | 2 |
| Tiny mission (3 operations) | Team view shows totals; lists show "Other: 3" | 2 |
| Today with nothing yet | "Nothing yet today" and this week's line | 2 |
| Member leaves the mission | Loses What we did with the membership; keeps My mission for the cases they were on | 2 |
| Typed name on a case (no account) | Counted in team totals; never in My mission's people line | 3 |
| Person on few cases (1 or 2) | My mission shows them; no comparison so nothing to feel behind on | 3 |
| Dose entered by a watcher for the anesthetist | Counted for its author; the card says "drugs you entered" | 3 |
| Planner of one mission | Sees only that mission's Statistics tab and Summary export | 1 |
| Demo visitors | Read the visitor's own copies only | 1 |
| Program, no end date | "This mission" becomes "This quarter" (D5) | 4 |

## Phases

### Phase 1: admin and planner statistics, the target (web, one migration)

- [ ] `missions.patient_target` and its side lists; the field in the mission edit dialog (web and
  phone)
- [ ] `apps/web/lib/missionStats/` (admin detail) with database tests on a seeded mission
- [ ] Route for admins and the mission's planners; the Statistics tab; mission and date filter on
  the Statistics section
- [ ] Case table with planned vs actual minutes; Summary and Case list exports with the log
- [ ] Docs: `apps/docs/content/docs/admin/analytics.mdx`, `apps/docs/content/docs/admin/missions.mdx`

**Done when:** on a seeded local stack, a planner sees their mission's numbers against its target,
the Summary export matches the screen with small groups folded, the Case list has no names or
record numbers, and another mission's planner gets 403.

### Phase 2: What we did (web and phone)

- [ ] Team summary with Today · This week · This mission, the target bar, grouping under 5 (test)
- [ ] Members-only route (`GET /api/missions/<id>/summary`); both mission sheets; last answer kept
  on the phone
- [ ] Docs: the mission sheet in the clinicians' pages

**Done when:** a member sees the summary on web and phone with all three filters, offline shows
"as of", and a non-member gets 403.

### Phase 3: My mission (web and phone)

- [ ] Recap function and a route that only ever answers for the caller
- [ ] Cards on both mission sheets; highlighted after the mission ends
- [ ] Test: the response holds no other person's counts beyond the shared-cases line
- [ ] Docs: a short "My mission" section, and the research behind the no-competition design
  (Wrapped, Viva Insights, GitHub streaks, surgeon report cards) cited on
  `apps/docs/content/docs/about/sources-and-credits.mdx` with a line linking to it (ST6)

**Done when:** a surgeon and an anesthetist on the seeded mission each see their own cards, and
asking for someone else's recap is impossible by design (no user id in the route).

### Phase 4: phone admin statistics, programs

- [ ] Mission filter on the phone's admin Statistics
- [ ] Ranges by cycle for programs (with `docs/features/programs/` Phase 2)

## Coordinating with

- **Programs** (`docs/features/programs/`): same queries over a quarter.
- **Availability** (`docs/features/availability/`): time off is not counted here.
- **MedGemma** (`docs/features/medgemma/`): suggestion outcomes are its own record, not here.

## Open questions

None open: ST1-ST9 are answered (Decisions from Kyle above).

## Rules for agents working on this

- No patient names in any statistics response or export; the on-screen case table uses initials
  and record number; exports use neither.
- No ranking, leaderboard, badge, streak, percentile or comparison with others, anywhere (D9).
- Every route checks its audience on the server (admin, the mission's planner, member, or the
  caller only for My mission).
- Add new edge cases to the table in the same PR. Public repo: plain, humble wording.

## Tracking

| Phase | Status |
| --- | --- |
| 1 admin and planner statistics, target | Not started |
| 2 What we did | Not started |
| 3 My mission | Not started |
| 4 phone, programs | Not started |

Next task: answers to ST6–ST9, then Phase 1 on its own branch off `main`.
