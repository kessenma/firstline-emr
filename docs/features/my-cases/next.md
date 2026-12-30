# My cases, next round: faces, a calendar, and fewer steps for the planner

Status: decided 28 Dec 2026 (answers below), being built on `feat/my-cases`. Prototype: branch
`spike/my-cases-next` (not merged; its code is the starting point).

## Goal

Kyle, after reading the docs preview: show people's avatars more, add a calendar-style Month / Week /
Day view, and cut the clicks a planner needs, maybe with an "auto suggest" that fills days from the
case demand, without needing an LLM (a local MedGemma may come later, and not every install will
run one).

## What the app does today

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Avatars exist (photo, else initials) on web and phone, and `users.image` already syncs to phones | `apps/web/components/ui/avatar.tsx`, `apps/mobile/src/components/ui/Avatar.tsx`, `sync-rules.yaml` (users columns) | No new storage: faces are a client change plus one field in the case API |
| F2 | My cases and the Theatre list show no avatars; the Mission view shows no staff on a case at all, only patient initials and the operation | `components/my-cases/*`, docs shot `mycases-03-mission-view` | The planner can't see who is on what without opening each case |
| F3 | A case row's people come as `AssignmentRow` with `userId` and `name`, no image | `packages/shared/src/my-cases/api.ts` | Add `image` (or let clients look it up by `userId`) |
| F4 | Views are Day / Week / Mission on the web; Today / Tomorrow / Week / Mission on the phone. No month grid, no hours | `caseListView.ts` (`CaseView`) | The calendar is mostly a new layout over the same data and range code (`rangeFor`) |
| F5 | A case has `plannedMinutes`, `room`, `listPosition`, `standby`; a mission has `rooms`, dates and a time zone; patients have `dob`, weight, `doctorSpecialty`, `diagnosisCat` | migration `0102_my_cases.sql`, `db/schema/patients.ts` | Enough for a rule-based suggestion without new patient fields |
| F6 | No day start time, and no case start/end time is kept (only `signed_at` on the anesthesia record) | `0102_my_cases.sql`, `db/schema/anesthesia.ts` | Clock times in a Day view need a day start; learning how long operations take needs a start time recorded when a case starts |
| F7 | The operation is free text (`operation`) | `CaseListItem.operation` | Learning durations per operation needs a light normaliser (same words, lower case) or an operation list per mission |
| F8 | Drafts and Publish already exist: nothing a planner changes is seen until Publish | `case_list_drafts`, `draft.ts` | A suggestion can write into the draft and be thrown away: no new "suggestion" store |
| F9 | The plan lists "Suggesting who should take a case" as a non-goal | `docs/features/my-cases/README.md` → Non-goals | Suggesting people reverses it; Q36 asks |

## How others do it (short, cited)

- **Hospital OR scheduling without AI** is mostly bin packing: sort cases by priority, then longest
  first, and put each into the first room-day it fits ("priority first fit decreasing"), with case
  times taken from past cases per surgeon and operation.
  [Calgary, PFFD](https://haskayne.ucalgary.ca/sites/default/files/teams/100/Pubs%20LWV/Journal%20Articles/2011-2015/2015_Operating%20Room%20Scheduling_EMR.pdf);
  a bin-packing study cut OR days needed by a median 10% using durations from each surgeon's own
  history ([PMC13321381](https://pmc.ncbi.nlm.nih.gov/articles/PMC13321381/)).
- **Commercial tools** (LeanTaaS iQueue) add machine learning on top: predicting case length and
  unused time, "case packing". They need years of hospital data; a mission has days.
  ([LeanTaaS](https://leantaas.com/products/operating-rooms/), [COA slides](https://coa.org/docs/2023AnnualMeeting/19LeanTaaS.pdf))
- **Missions write their rules down**, and they are simple enough to code:
  - Alliance for Smiles scheduling guidelines: patients from farthest away on the earlier days;
    first and last days simple cases only; the first case in each room on day 1 a larger, older
    child (machines may not have run for a while); after day 1 youngest first, then by age; keep a
    patient available to fill a cancelled slot.
    ([AfS lead nurse protocol](https://www.allianceforsmiles.org/wp-content/uploads/2024/08/Lead-Nurse-Protocol-Checklist-Scheduling-Guidelines-mod-2023-Feb.pdf))
  - Guidelines for short-term pediatric surgery missions: low-risk cases first to test local
    capacity, complex cases early in the trip so the team is there for complications, infants early
    in the day, leave space for add-ons.
    ([J Pediatr Surg guidelines](https://medschool.cuanschutz.edu/docs/librariesprovider74/global-surgery-documents/articles/guidelines-and-checklists-for-short-term-missions-in-global-pediatric-surgery.pdf?sfvrsn=1b64a0bb_1))
  - Hospitals do the same for children: youngest first because of fasting.
    ([CUH list orders](https://www.cuh.nhs.uk/patient-information/paediatric-surgery-list-orders-information-for-parents-and-carers/))

So the "auto suggest" doesn't need an LLM: it is a short list of rules a mission already follows,
plus packing cases into room-days by minutes.

## Proposal

### 1. Faces (avatars)

- **Case rows**: a small stack of the people on the case (surgeon first, then anesthesia, then
  assistant), photo or initials, with a dashed empty circle for a missing role. Tap the stack for
  names.
- **Room headers** in Day and Week: the room's team for that day as faces.
- **People rail** for planners (web: a strip above the days; phone: a sheet): everyone on the
  mission with their face, role and case count for the shown day, greyed when they have none.
  Drag a face onto a case (web) or tap face then case (phone) to put them on it.
- **My cases header**: "Today with" and the faces of the people you operate with.
- **Calls**: the faces of who answered.
- **Patients never get photos here**: they stay initials and record number, as today.
- Offline phones: photos the phone has already shown stay cached; otherwise initials.

### 2. Calendar: Month / Week / Day

One segmented control on both screens: **Month · Week · Day** (phone: Month · Week · Day, with
Today as a button that jumps back). "Mission" becomes a quick jump that sets the range to the
mission's dates.

- **Month**: a grid like a calendar app. Each day shows the number of cases, the faces of who
  operates (up to three, then +n), and a dot for "draft not published" or "needs a surgeon". Days
  outside the mission are dimmed. Tap a day → Day view. On My cases it shows only your own cases.
- **Week**: today's Mission view, days as columns, rooms as rows inside each day, faces on each
  case; the Waiting pool stays on the left (web) or as a sheet (phone).
- **Day**: rooms side by side; with a day start time (Q33) cases are drawn as blocks down an hour
  scale using their planned minutes, marked "about 09:30"; without it, the order only, as today.

### 3. Fewer steps for the planner

| Tool | What it saves |
| --- | --- |
| **Suggest a plan** (below) | Placing a whole Waiting pool by hand |
| **Order this day** | Sorting a room's list by the mission's rules in one tap |
| **Room teams**: set a surgeon, anesthesia and assistant per room per day once; cases put in that room take that team. **Same team as yesterday** copies it | Putting three people on every case |
| **Select several** in the Waiting pool → "Put on Tue · Room 1" | One drag per patient |
| **Move what didn't happen to tomorrow**: at the end of a day, one button moves unstarted cases to the top of tomorrow's draft | Re-planning cancellations and overruns |
| **Drag a face** from the people rail onto a case | Opening the case and picking from a list |
| **Durations filled in**: a new case takes the usual minutes for that operation (learned) or the specialty's default | Typing minutes |

### 4. "Suggest a plan" without an LLM

A pure function in `packages/shared/src/my-cases/suggest.ts`, so web and phone (offline) run the
same code and tests pin it.

Inputs: the Waiting pool (cleared patients with no case), the mission's days and rooms, the day
length (start and end time), what's already planned, each patient's age, weight, specialty and
operation, each surgeon's specialty, and the minutes per case.

Steps:

1. **Hard limits**: a patient only goes to a surgeon of their specialty; a room-day is never filled
   past its length; nobody is in two rooms at once; days or rooms the planner locked are not
   touched; nothing already published moves.
2. **Pick the day** for each patient by the mission's rules (each a switch in the mission's Cases
   settings, defaults in Q35): complex cases early in the trip; far-away patients earlier (when an
   address/region is known); first and last days simple cases only; keep one standby slot per day.
3. **Pack** the room-days: priority first, then longest case first, first room-day it fits
   (first fit decreasing).
4. **Order each room's day**: day 1's first case an older, larger child; then youngest first.
5. **Balance**: spread cases across surgeons of the same specialty by planned minutes.

Output goes **into the planner's draft**, never published. Each suggested case carries a short
"why" ("youngest first", "Ortho → Dr Khalil, least booked") and the draft banner says "12 cases
suggested · Undo". Patients it couldn't place stay in the Waiting pool with the reason ("no
anesthesia on Thu", "days full").

**Durations**: record `started_at` and `ended_at` when a case starts and when it's signed (F6),
then use the median of the last cases of the same operation (and surgeon, once there are 3+), else
the specialty default the admin sets, else 60 minutes.

### 5. MedGemma later, optional

When an install runs a local model, it can help in two narrow places, and only as a suggestion the
planner sees: turn a free-text diagnosis into an operation name and a minutes guess, and explain a
plan in a sentence. The rules above still decide. Off and invisible when no model is installed.

## Non-goals

- Patient photos anywhere in My cases.
- Publishing a suggestion automatically, or moving anything already published.
- An optimiser that needs a solver library or a server; the rules run on the phone.
- Fairness scoring, rotas, on-call.

## Phases (proposed)

1. **Faces**: `image` on case people, avatar stacks on rows and room headers, people rail
   (web and phone), My cases header. No migration.
2. **Calendar**: Month / Week / Day on web and phone; Mission as a quick jump.
3. **Click savers**: select several, room teams (+ same as yesterday), move unstarted to tomorrow,
   drag a face. Room teams need a small table (`case_room_teams`) and draft support.
4. **Day times**: day start/end per mission, `started_at`/`ended_at` on cases, durations learned,
   Day view with an hour scale.
5. **Suggest a plan** and **Order this day**: `suggest.ts` with property tests (never overfills,
   never double-books, never touches published cases), rule switches in mission settings, draft
   write with reasons, Undo.
6. **MedGemma hook**: only if an install has a local model (separate plan).

1–2 need no migration and can ship first. 5 depends on 4 for good durations, but works with
planned minutes and defaults.

## Open questions

On the board `my-cases` (https://questions.testing.firstline.care/b/my-cases), Q31–Q39, each
with a recommended answer first.

| # | Question | Recommended |
| --- | --- | --- |
| Q31 | Where faces show | Case rows, room headers, people rail, My cases header |
| Q32 | Calendar shape | Month · Week · Day, Mission as a quick jump |
| Q33 | Clock times in the Day view | Yes, "about" times from a day start per mission |
| Q34 | Suggest a plan | Yes: rule-based, into the draft, with reasons and Undo |
| Q35 | Which rules on by default | The mission rules listed in 4 |
| Q36 | Suggest people too (reverses a non-goal) | Only through room teams |
| Q37 | Room teams | Yes, with "same team as yesterday" |
| Q38 | Durations | Learned from finished cases, then specialty default |
| Q39 | MedGemma | Later, optional, narrow |

## Decisions from Kyle (28 Dec 2026)

| # | Decision |
| --- | --- |
| Q24 | Move mission membership into its own table now (pre-prod, more security). The case list syncs to a mission's members only. Leave room for organisations that run in ongoing cycles rather than missions (a telehealth service): planned separately in `docs/features/programs/` |
| Q25 | No planner marked: nobody is told of an "asked for" pick; the pick shows on the lists and the mission's Cases settings warn that no planner is marked |
| Q26 | Status menu "In Surgery" starts today's case, or makes one. Add an (i) sheet that explains the order of steps to surgeons and planners |
| Q27 | Phone checks on the Android emulator (or the plugged-in Pixel through the Hermes skills) while Xcode is blocked |
| Q28 | An offline "I can take it" is queued and the person is told later if someone else took it first. Extract the phone's existing offline queue and conflict handling (two surgeons taking lead on a patient) into one shared function, used here and by later offline features |
| Q29 | Clashes write with warnings, as built. The import gets the same row-correction step as the patient spreadsheet upload (`components/create-patient/BulkPatientUploadCSV.tsx`) |
| Q30 | The CLI can publish, for test servers, so notifications are exercised: `firstline cases publish`, which sends the same notices as the app |
| Q31 | Faces in every place: case rows, room headers, people rail with drag, My cases "Today with", and on calls (who answered). Keep it light |
| Q32 | Month · Week · Day, Mission as a quick jump. Time off and sick days (people unavailable on the calendar, entered in user settings): planned separately in `docs/features/availability/` |
| Q33 | Clock times with a day start per mission and "about" times. Plus a user setting for how times show (12 or 24 hour; mission, device or home time zone). Editing a time in the Day view offers to save the choice as the person's default and says where to change it |
| Q34 | Suggest a plan and Order this day. MedGemma ideas go in `docs/features/medgemma/` (a folder of feature requests for when a local model exists) |
| Q35 | All five rules on by default, and a **Scheduling assistant** settings panel on the Theatre list where the planner sets which rules count and how much |
| Q36 | Both: people through room teams, or a surgeon picked per case by specialty and load; the scheduling assistant settings choose which |
| Q37 | Room teams, with "same team as yesterday" |
| Q38 | Minutes learned from finished cases, then a specialty default. Case statistics in the mission's Statistics section, and team results everyone on a mission can see: planned separately in `docs/features/mission-stats/` |
| Q39 | MedGemma later and optional. Without a model, its buttons show greyed out with a link to a docs page on what it does and what computer it needs |
| Q40 | Spread (each room-day to about 80%) or fill first days: a scheduling assistant setting, default spread |
| Q41 | Planned operation and minutes recorded when a patient is cleared; whether suggestions use them is a scheduling assistant setting |
| Q42 | Reasons travel with the draft (a short list on each new case) |
| Q43 | Age and weight in the case list for planners and admins only |
| IOS1 | Calls for help on places a room doesn't have to fill (an assistant) stay off the phone; it lists calls for empty required places only |
| IOS2 | Later: the phone's Theatre list numbers places as on screen, like the web, instead of the stored list number (for now a moved case goes to the end of its room) |
| IOS3 | Look into it: phone sync reconnects without a relaunch after the server comes back, and starts after "Sign out and remove data" and signing in as someone else |
| SYNC1 | Check the reconnect fix (PR #117) on the Android emulator too |
| SYNC2 | Upgrade PowerSync on the phone and the server to current versions, as its own change with new phone builds, and drop the SDK patch from #117 |

## Work order (round 2)

| Package | Branch | Owns | Starts |
| --- | --- | --- | --- |
| S2 server | `feat/my-cases-s2` | the one migration (membership table and backfill, assistant settings, room teams, day start and end, case start and end times, planned operation and minutes on the patient, time display settings), sync rules by membership, routes (room teams, In Surgery makes a case, late call answers, CLI publish, durations), DOB and weight for planners only, contract | now; types and contract pushed first |
| W2a web views | `feat/my-cases-w2a` | faces everywhere, Month · Week · Day, Day view with "about" times and time editing, time settings in user settings, (i) sheet, Day view clutter | now (display first; settings after S2) |
| W2b web planner tools | `feat/my-cases-w2b` | `suggest.ts` (from the spike), Suggest a plan, Order this day, scheduling assistant panel, room teams, select several, move unstarted to tomorrow, reasons in the draft, import row correction, planned operation and minutes at clearing, greyed MedGemma buttons | after S2's contract push |
| P2 phone | `feat/my-cases-p2` | the same on the phone, the shared offline queue (Q28), Android emulator checks | after S2 |
| C2 CLI | `feat/my-cases-c2` | `cases publish`, members and room teams in mission shapes | after S2 |
| D2 docs | `feat/my-cases-d2` | docs pages and shots for all of it | last |
| PL plans | `docs/my-cases-followups` | plans only: availability, programs, mission-stats, medgemma folder | now |

Only S2 writes a migration. W2a and W2b keep their edits in new files where they meet
(`TheatreListView.tsx` gets small mount points); the lead merges.
