# Anesthesia record, round 2: the work order

> **Note, 1 Jan 2027 (Kyle, board questions Q81 and Q82).** Two words changed after this plan
> was written, on screens and in the docs only. Q81: a mission's "Anesthesia lead" and "Surgical
> lead" are now "Head of anesthesia" and "Head of surgery"; "lead" stays the word for a
> patient's care team. Q82: the record's badge reads "In review" in place of "Beta", with the
> sentence "Built from research. Not yet reviewed by an anesthesiologist."; the admin section
> is still called Beta Features. The plan below is a record of decisions and keeps the words
> it was written with; code names (`anesthesia_lead`, `surgical_lead`, `BETA_FEATURES`) are
> unchanged.

Status: a plan, 28 Dec 2026. Second pass the same day, after Kyle answered Q65 to Q70 and My
cases reached `main`; a third, small one that evening, after Q71 to Q73; and dated additions
late that night ([Added on the night of 28 Dec 2026](#added-on-the-night-of-28-dec-2026)).
`origin/main` is merged into this branch (`anesthesia-gaps-plan`), last at bd01a0b2, and every
path and name below was checked against the merged tree. Phases 0 and 1 are on `main`; Phases
5, 5B, 14 and 2A are built and wait their turn ([Tracking](#tracking)).

**Not clinical advice.** Written from public sources and from the code by people who are not
clinicians. Everything new in the record stays **Beta** ("Beta. Not yet reviewed by an
anesthesiologist."), and every clinical list drafted here carries "Draft, not yet checked by a
clinician".

| File | What it holds |
| --- | --- |
| [../README.md](../README.md) | The first plan: the record as built. Its decisions are written "plan D9" here |
| [../contract.md](../contract.md) | The first round's tables, routes and sync |
| [../research/05-five-more-sources.md](../research/05-five-more-sources.md) | The five sources Kyle sent, with links, and the gaps they show |
| [../research/04-questions-for-an-anesthetist.md](../research/04-questions-for-an-anesthetist.md) | Questions for a practitioner, with this round's additions |
| [phases/](phases/) | One file per phase: branch, files, tests, what is looked at, Done when |
| [../drugs-on-a-mission/README.md](../drugs-on-a-mission/README.md) | The second feature Kyle asked for in Q67, with its own phases |
| [../../my-cases/README.md](../../my-cases/README.md) | My cases, written "MC D16" here. It is on `main`, with its second round |

F and D numbers in this file are this file's own.

## Goal

Close the gaps the five sources showed, in the order that costs phones the least: first what can be
read from rows that already exist, then one database change for everything new, then the screens.
Give each mission's anesthesia lead a page for the choices that differ between missions, and make
a mission's leads visible. Every screen reaches Kyle on the demo, on the web, before its phone
twin is built.

## Why this is needed

- A dose is one moment. A drip (start, rate changes, stop) has no home (F4).
- Anesthesia work outside an operation has to be charted as a full operation with checklist
  pauses, or not at all (F5).
- The record ends at "Anesthesia end" plus a note. Where the patient went and who took over is
  not kept (F3).
- The ward cannot see what was given in theatre without opening the record (F7).
- The open case does not show the assessment (F1). The Theatre list says nothing about a running
  case beyond its status (F9).
- The surgeon types the procedure note from memory (F6).
- A team that charted on paper in an emergency cannot attach the page to the case (F8).
- Asking for anesthesia works only once a case exists (F10).
- Only admins can change anything about the record, for the whole organization (F11, F28).
- Nothing on screen says who leads a mission's anesthesia, and there is no lead for its surgeons
  at all (F27).

## Decisions from Kyle

The anesthesia board. All answered on 28 Dec 2026: Q56 to Q64 about 12:15 to 12:30, Q65 to Q70
about 18:04 to 18:10, Q71 to Q73 at 19:53 (EST). His words are in the lead's notes; quotes below are his.

| Q | Question | Decision | His note, where it changes the design |
| --- | --- | --- | --- |
| Q56 | Which gaps should the plan cover? | In: drips; a short kind of case; after the case; "Given in theatre"; key facts on the open case; anesthesia facts on the Theatre list; the procedure note filled from the case; a photo of a paper record. Not now: supervisor present, "seen again today, no change", rhythm, glucose, blood unit number and second checker | A lead for anesthesia who is not a full admin, who sets the toggles on a settings page the admin sends them; defaults when nothing is set; the mission's team in an accordion with each person's level. The five links go on the docs' sources page (D1 to D5, Phase 1) |
| Q57 | When does this start, next to My cases? | Plan against the My cases branch; build once My cases is on `main` | Done: it is on `main` (F26) |
| Q58 | The cutover that did not run? | Before 1.0.0, as one clean break, planned again once My cases is on `main`; a pull request that can be parked is fine | Not part of this work order |
| Q59 | Anesthesia work outside an operation? | A short kind of case on the same record: one screen, no checklist pauses, a shorter Missing list, shown on the Theatre list | Voice notes would be good; that was "shaky at best" and hard to test (D18, Phase 12) |
| Q60 | Asking with no case yet? | A request on the patient: a reason from a short list, now or later; it shows in Needs anesthesia; "now" sends one notice; who took it is kept | |
| Q61 | Drips: who works out the total? | The person types it; the app shows each rate and how long it ran | "maybe a combination" with a worked-out figure; unsure whose setting (D7: the mission's, set by the lead) |
| Q62 | Should the ward see what was given in theatre? | Yes: a read-only list on the chart | Drugs available, needed and used on a mission; the admin's medication orders; a secure page for local staff (now its own plan) |
| Q63 | What should the Theatre list say about a running case? | Time since the start, who is charting, how many things are missing, marks from the assessment, the last round with its age | "more is better" |
| Q64 | Emergency manual from an open case? | A row on the case's own screen that scrolls with the page | "I don't want it to be sticky" (D15, Phase 2A) |
| Q65 | The lead: a marker, or a new kind of account? | Keep the marker and give it the settings page as its one new right | "I want to work on the verbiage"; "it should be apparent who the 'leads' are for both anesthesia and surgeons on missions" (D20, D21, Phases 14 and 15) |
| Q66 | Who changes the drug list, the templates and the limit table? | Admins, for the whole organization; the lead reads them | "default it is as read only for the lead but then the admin can toggle if they want to give them edit access as well" (D22, D23, Phases 5B and 6C) |
| Q67 | Drugs on a mission: what after "used"? | No tick: "is all of the above an option? I want to go the distance here and make it a fully fledged feature" | All of it, as a second feature with its own folder (D27) |
| Q68 | The request, or the "Anesthesia wanted" tag? | The request takes over; the tag is not built | "as long as it is not the lazy way out" ([answered below](#is-the-request-the-lazy-way-out), D26) |
| Q69 | Who sees the facts on the Theatre list? | Only people who can already open that case's record | None (D13 as written) |
| Q70 | The lead's page on the phone? | Web now; the phone shows the settings read-only | "build for web now, deploy to the demo/testing site, send me a link to view, hone it, and then once looking good ship to mobile" (D24, D25; the phone page is Phase 13) |
| Q71 | Before someone takes a request, can anesthesia staff open that patient's chart? | "No: take it first, then read. Taking is one tap and can be given back" | No note. The request stays as written (D26); Phase 5B's guard test holds that an open request opens no chart |
| Q72 | Drug amounts: a typed note, or a number the app can add up? | "Both: a number where the lead wants one, a note otherwise" | No note. Not what the plan recommended. [The drugs plan](../drugs-on-a-mission/README.md) says what a number is and the one comparison the app makes. Six more columns join Phase 5's migration |
| Q73 | How to look at the screens that exist only on the phone? | "Screenshots and a short recording after each phone phase; a build when a group is ready" | No note. D29 names the groups |

## Outcome we want

- An anesthesia provider charts a drip in three taps and types its total at the end.
- A block on the ward or airway help in the emergency room gets a record on one screen.
- At the end of a case the record says where the patient went and who took over.
- A ward nurse opens the chart's Medications and sees what was given in theatre.
- Whoever opens a case sees the ASA class, the airway findings and the history that was ticked.
- The Theatre list shows, for a running case, how long it has run, who charts, how much is
  missing, and the last round with its age.
- A surgeon fills the procedure note from the case with one tap and edits it.
- A mission's anesthesia lead opens one page, sees the team, and sets four things. When an admin
  allows it, the lead also keeps the drug list and the case templates.
- Anyone looking at a mission's people sees who its anesthesia lead and its surgical lead are.
- Someone who asks for anesthesia sees who was told and who took it.

## Non-goals

- A new account type (MC non-goal: "A new account type. Planner and anesthesia lead are markers
  per mission."). A lead is a mark an admin puts on a person for one mission (D1, D21).
- A proposed dose, a proposed rate, a converted unit, an alarm, a sound, a colour that judges a
  value. Unchanged from plan D9.
- Any change to `packages/shared/src/anesthesia/localAnestheticLimits.ts`.
- Stock keeping. What a mission has, needs and used is [its own plan](#drugs-on-a-mission).
- A right for the surgical lead. In this round it is a label (D21).
- Drug lists or templates per mission. The lists stay one per organization (D22).
- The cutover (Q58), the kinds' screens (K2, K3), the items that wait for an anesthetist.
- Planning a short case for a later day. A request with "later" stands in for that (D9).

## Findings that shape the plan

Read first on `origin/feat/my-cases` at 82a15dd6, then again on `main` at d8128f7a after the
merge. The eleven commits `main` gained up to 117e1539 the same evening changed one thing here:
the availability plan's questions were answered (F27). Later that evening `main` reached 5c795250,
merged in for the third pass: the programs groundwork (F33), fixes to My cases on the phone, the
fix for held anesthesia changes on an account switch, and a rule that refuses an expired
prescription at the pharmacy. No file this plan names was renamed or removed. Every branch of My cases, its phone, command line and docs rounds included, is an ancestor
of that commit. Counts are from the merged tree.

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The open case's header shows initials, weight with its date, allergies, technique and elapsed time. Nothing from the assessment | `apps/mobile/src/components/patient-chart/anesthesia/CaseHeader.tsx`; web: `caseHeader` in `packages/shared/src/anesthesia/webRecord.ts` | Key facts are one more line, read from the newest assessment that is not struck (`newestAssessment`) |
| F2 | The assessment has no "difficult airway" field. It has 4 airway items (`AIRWAY_ITEMS`: Mallampati, mouth opening, neck movement, teeth), 13 history items (`HISTORY_ITEMS`) and an ASA class. The item keys inside `airway` are the screen's to define; the server stores the object as sent | `packages/shared/src/anesthesia/webAssessment.ts`; [../contract.md](../contract.md) | A "difficult airway" mark would have to be worked out from Mallampati, which is the app judging a finding. D6 adds a tick a person gives instead. No migration |
| F3 | After "Anesthesia end": a handover summary (`handoverSummary`), rounds every 15 minutes (`RECOVERY_ROUND_INTERVAL_MIN`, a draft), a note with "Any complication?" stored as an event of kind `recovery_note`. No destination, no receiver | `apps/mobile/src/components/patient-chart/anesthesia/AfterView.tsx`, `apps/mobile/src/utils/anesthesia/after.ts` | D8 |
| F4 | A dose (`CaseDose`) has drug, strength, dose, unit, route and one time. The first plan's sketch named "rate and stop time for a drip" on `case_doses`; neither was built. No file of the record names a drip or a rate | `packages/shared/src/anesthesia/types.ts`; `apps/web/db/schema/anesthesia.ts` | D7: drips get their own entry table |
| F5 | Every case has the three checklist pauses in its template and the full Missing rules (`missingList`). A case started by the record has no planned day (`planned_on` null) | `packages/shared/src/anesthesia/missing.ts`; [../../my-cases/contract.md](../../my-cases/contract.md) | D9: a `kind` on the case, a shorter Missing list, the day set at creation |
| F6 | A procedure note holds `attendingPhysician`, `procedureName`, `diagnosis`, code lists, `notes` and `plan` (`ProcedureNoteContent`), stored as JSON. Plan D14 (the note reads the case) was never built | `packages/shared/src/patient/note-types.ts`; `apps/web/components/patient-chart/PatientNotes/forms/ProcedureNoteView.tsx`; `apps/mobile/src/components/patient-chart/notes/forms/ProcedureNoteForm.tsx` | D11: text is filled into fields that exist. No new key, no migration |
| F7 | The chart's Medications area holds prescriptions and requests for unavailable medications, on web and phone. Doses of a case are sent to phones in 2 of the 23 sync buckets (`anesthesia_record` for triage and admins, `chart` for each chart a clinician holds) | `apps/web/components/patient-chart/Medications/MedicationsView.tsx`; `apps/mobile/src/components/patient-chart/medications/MedicationsView.tsx`; `apps/powersync-server/config/sync-rules.yaml` | "Given in theatre" is a read of rows a phone already has for the charts it holds. No copy (D10) |
| F8 | A chart's photos are `patient_media` rows with a `source` (`PATIENT_MEDIA_SOURCE`: `upload`, `video_call`, `import`). Uploads go through one service and one set of file rules; guard tests fail on an upload that goes around them. The phone queues photos taken offline. Uploads are blocked on a demo. Viewers exist on both sides | `apps/web/db/schema/patients.ts`; `apps/web/app/api/patient/[id]/upload-photo/route.ts`; `apps/web/lib/storage/fileRules.ts`; `apps/web/lib/demo/uploadGate.ts`; `apps/mobile/src/components/patient-chart/media-gallery/hooks/useQueuedPatientPhotos.ts`; `apps/web/components/ui/MediaViewer.tsx`; `apps/mobile/src/components/ui/FullScreenMediaViewer.tsx` | D12: one new column and one new source value. No new upload route, no new viewer |
| F9 | A Theatre list row shows order, patient initials and record number, operation, people, gaps and a status chip. The web row has one slot, `actions`, which is its menu; the phone's card takes `children`. The list's rows come slim, without the charting person or any entry | `apps/web/components/my-cases/CaseRow.tsx`; `CaseCard` in `apps/mobile/src/components/my-cases/parts.tsx`; `packages/shared/src/my-cases/api.ts` | D13: the facts come from a route of our own. On the web they need one new optional prop on the row (F26); on the phone they are the card's children |
| F10 | **Needs anesthesia** lists cases with no anesthesia provider (`anesthesiaQueueTitle`), drawn by `DayQueues`. MC's README expects patients tagged "Anesthesia wanted" there "once that tag exists". That tag (specialties plan, A1) is not built: one Start here line names it, a test ties that line to the specialties plan's text, and the docs' roadmap lists it as planned | `apps/web/components/my-cases/DayQueues.tsx`; `apps/web/components/my-cases/caseListView.ts`; `apps/web/components/start-here/startHere.ts`; `apps/web/components/start-here/startHere.test.ts`; `apps/docs/content/docs/about/roadmap.mdx`; [the specialties plan](../../specialties-and-demo-entry/README.md) | D14: the request is its own row and feeds the queue. Phase 9 rewords what still describes the tag |
| F11 | Planner and anesthesia lead are markers per mission (`mission_roles`, `MISSION_ROLES`), set by an admin (`POST /api/my-cases/roles`). The lead plans anesthesia people and nothing else. Mission case settings are admin-only and live in a dialog of the admin dashboard, on the web only | `apps/web/app/api/my-cases/roles/route.ts`; `packages/shared/src/my-cases/api.ts`; `apps/web/app/api/my-cases/settings/route.ts`; `apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx` | D1, D2, D4: the lead gets a page outside the admin dashboard and one table they may write |
| F12 | The record's lists (`drug_list`, `case_templates`, `la_limit_tables`), the clearance setting and the Beta switch are one per organization, changed by admins, blocked on a demo | [../contract.md](../contract.md); `apps/web/components/adminDashboard/sections/beta-features/anesthesia/AnesthesiaSettingsView.tsx` | D3, D22: one per organization still; an admin's switch lets leads edit two of them |
| F13 | **Kinds of care provider (K1) are on `main`, server only.** The catalogue has six kinds; accounts carry a kind and a training stage (`qualified`, `in_training`, `student`); sign-up, admin create-user and profile requests accept them. No screen asks for them or shows them (K2 web and K3 phone are not built), and no sync rule sends them to phones. On a real server everyone reads "Not stated"; on the demo, seeded staff carry a kind (doctors at three stages and a nurse; no anesthesia kind) | `apps/web/db/schema/providerKinds.ts`; `apps/web/lib/providerKinds/statement.ts`; `packages/shared/src/user/providerKinds.ts`; `apps/web/lib/providerKinds/label.guard.test.ts`; `apps/web/lib/demo/seed.ts` | The "level" line on the lead's page reads these on the server. It will say "Not stated" for most people until K2. A kind is a label, never a right: our route joins the guard's list as a display-only reader |
| F14 | Mission membership is a table, `team_members`, read through one module with a guard test against other readers | `apps/web/lib/missions/membership.ts`; `apps/web/lib/missions/membership.guard.test.ts` | The team list on the lead's page reads that module. Nothing is waited for |
| F15 | The case has `started_at` and `ended_at`; the record's own service sets them when a case begins to run and when it ends. Both are in the slim list rows. The list is synced by mission membership (`case_list_mission`). Six buckets select from `surgical_cases` | `apps/web/lib/anesthesia/service.ts`; `apps/web/db/schema/anesthesia.ts`; `apps/powersync-server/config/sync-rules.yaml` | "Time since the start" needs no column of ours. It is not read from `started_at`: see F32 for which start it is. Our sync lines name six selects, not four |
| F16 | Notices go out through one service; My cases adds the category `case_list` with its own user switch and quiet hours (`sendCaseNotice`). The same service can tell every admin (`sendToAdmins`) | `apps/web/lib/my-cases/notices.ts`; `apps/web/lib/NotificationService.ts` | The request's notices, the lead's notice and the admins' notice of a lead's list change use what exists. No new user setting |
| F17 | The phone's open case: a fixed frame (the Beta line, a header with initials and operation, tabs, strips), then one scrolling view per tab. On the Now tab the first scrolling row is the case header | `apps/mobile/src/screens/anesthesia/AnesthesiaCaseScreen.tsx`; `apps/mobile/src/screens/anesthesia/anesthesiaScreen.tsx`; `apps/mobile/src/components/patient-chart/anesthesia/NowView.tsx` | D15: the Emergency manual row is the first row inside the scrolling views, above the header. Seen on Now and After in the code; Watcher and Summary to confirm in the phase |
| F18 | The Emergency manual is a PDF inside the phone app, opened by one component. The web has no copy | `apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualEntry.tsx`; `apps/mobile/src/assets/stanford-emergency-manual/README.md` | Phone only |
| F19 | The printed page and the web's case view are drawn from one view model (`caseView`); the export sends whole records (`serializeAnesthesia`) | `apps/web/components/patient-chart/anesthesia/AnesthesiaPrintSheet.tsx`; `apps/web/lib/anesthesia/export.ts` | New entries join the view model once and reach screen, print and export together (Phase 8) |
| F20 | The lists that name tables one by one: backups (`ANESTHESIA_BACKUP_TABLES`, `SERVER_ONLY_BACKUP_TABLES`), demo spaces (`SPACE_TABLES`, 35 tables), the demo reset (`WIPE_TABLES`, `KEEP_TABLES`), the test-account removal plan (`TABLE_DECISIONS`, `AUTHORED_CASE_TABLES`, `FILE_COLUMNS`), the upload routes of the phone (`UPLOAD_ROUTES`) | `apps/web/lib/backup/tables.ts`; `apps/web/lib/demo/spaces.ts`; `apps/web/lib/demo/resetPlan.ts`; `apps/web/lib/testAccounts/removalPlan.ts`; `apps/mobile/src/services/powersync/uploadRoutes.ts` | The checklist under [Data model](#data-model) |
| F21 | The chart access record writes who opened which chart (`chart_access_log`: open, export, look, look-ended, delete). It does not record reads of single sections | `apps/web/db/schema/chartAccess.ts`; `apps/web/lib/patient/chartAccessRecord.ts` | Nothing new is recorded for "Given in theatre" (it is inside an opened chart). The list facts are read without opening a chart: D13 keeps them to people who could open the record anyway |
| F22 | The data shape is one number (`DATA_SHAPE`, 1) and the window around it (versions plan D3) is not built yet. A change to the sync rules makes every phone download again (its F7) | `packages/shared/src/user/dataShape.ts`; [the versions plan](../../versions-and-whats-new/plan.md) | One migration, one sync change, in one phase (D16) |
| F23 | Dictation on the phone: three ways on a note (Guided, Hands-Free, Smart). Speech comes from a native module: Apple's recognizer on the iPhone, nothing yet on Android. Hands-Free is a fixed flow over the four fields of a procedure note. Two test files touch dictation, neither the engine nor the flow | `apps/mobile/src/native/NativeSpeechRecognition.ts`; `apps/mobile/src/components/patient-chart/notes/voice-dictation/useHandsFreeDictation.ts` | Likely why it felt shaky and is hard to test (read in the code, not tried): one platform, a flow tied to one form, and nothing that can be run without a phone and a voice. Phase 12 is an experiment with a written result |
| F24 | A case planned on the list has no staffing mode and no monitors until it starts. The web's readers (`missingOfCase`, `monitorLines`, and two more that Phase 0's build found: `caseListLine` and `caseHeader`, which name the staffing) and the phone's row reader each fill in defaults their own way | `packages/shared/src/anesthesia/webRecord.ts`; `apps/mobile/src/utils/anesthesia/rows.ts`; `staffingLabel` in `packages/shared/src/anesthesia/catalog.ts` | Phase 0 moved the four shared readers onto one helper (`packages/shared/src/anesthesia/caseShape.ts`) and added a guard test over the shared and web folders (`apps/web/lib/anesthesia/caseShape.guard.test.ts`). The phone's reader is not covered yet. Phase 2 does three things in this order: moves the phone's reader onto the helper, adds the phone's folders to the guard test's roots, then drops the null branch `staffingLabel` still has |
| F25 | Requests for unavailable medicines are per patient, with each medicine as typed text; an admin view lists them all (the admin docs page: "for pharmacy and procurement"). The pharmacist's page is a page outside sign-in, behind a check; it reads one prescription and writes fixed columns of that order, the dispenser's name, contact and a note as typed among them | `apps/web/db/schema/medOrders.ts`; `apps/web/components/adminDashboard/sections/med-orders/MedOrdersView.tsx`; `apps/docs/content/docs/admin/clinical.mdx`; `apps/web/app/api/rx-order-qr-code/pharmacy/[uuid]/route.ts`; `apps/web/lib/rx-access-gate.ts` | The ground for [Drugs on a mission](#drugs-on-a-mission). The first pass of this plan said that page takes no typed input; that was wrong |
| F26 | **My cases, with its second round, is on `main`.** The boards take slots for a room, a day and the waiting list (`BoardSlots`), not for a case. The gaps and the Needs anesthesia line are in `DayQueues`, whose slots are the waiting list's | `apps/web/components/my-cases/WeekBoard.tsx`; `apps/web/components/my-cases/DayQueues.tsx`; `apps/web/components/my-cases/TheatreListView.tsx`; `apps/web/components/my-cases/MyCasesView.tsx` | Nothing waits for My cases any more. Our two web mounts are each one new optional prop, agreed with that thread: a line under a case's row (Phase 3) and a block under the anesthesia gap line (Phase 9) |
| F27 | There are two markers, `planner` and `anesthesia_lead`. The words "Planners" and "Anesthesia lead" are typed in the dialog where an admin sets them. The stored column is text of 16 characters with no list of allowed values. The availability plan has a third marker and calls it **Surgical lead**. Kyle answered its AV7 the same day: yes, per mission, and it "can be optional maybe"; that plan puts it beside the anesthesia lead in the mission's Cases settings and lets it reach only the mission's members in its field (its AV8). The app already says "lead surgeon" and "Surgeon (Lead)" for something else: the lead of one patient's care team. A phone build compares markers by name, so it ignores one it does not know | `MISSION_ROLES` in `packages/shared/src/my-cases/api.ts`; `apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx`; `apps/web/db/schema/myCases.ts`; [the availability plan](../../availability/README.md); `ROLE_LABELS` in `packages/shared/src/care-team/constants.ts` | D20, D21: one labels file; a third marker that needs no migration; the word "Surgical lead", not "Lead surgeon" |
| F28 | One function lets a write to the record's lists through (`listWriteGate`): signed in, the feature on, an admin. Four routes use it: the drug list, the templates, the limit table, the clearance setting. A list row keeps only who changed it last. A template is a name, a technique, steps, drug buttons and reminders: it has no dose (`validateTemplateInput`). Organization-wide switches are columns of the organization's profile; one already lets a care-team lead delete a patient | `apps/web/lib/anesthesia/http.ts`; `packages/shared/src/anesthesia/api.ts`; `apps/web/db/schema/anesthesia.ts`; `apps/web/db/schema/organization.ts` | D22, D23: the switch is one more such column; the gate takes the list's name; changes get a history table, because the rows cannot say what they were before |
| F29 | A planned case names no template until it starts: only the record's own create sets `template_key`. A medication order has no mission of its own; its patient has one | `apps/web/lib/anesthesia/service.ts`; `apps/web/db/schema/medOrders.ts`; `apps/web/db/schema/patients.ts` | In the drugs plan: "needed" is a name a person ticks, and "asked for" is read through the patient |
| F30 | The demo: seeded patients are a template; each visitor gets their own copy, with the seeded account they enter as replaced by their own. A nightly reset (03:00 UTC) seeds again and puts back the copies still in use. Markers, mission settings and membership are copied per visitor too. A visitor enters with or without admin rights, as triage or as a clinician | `apps/web/lib/demo/spaces.ts`; `apps/web/lib/demo/seed.ts` (`SEED_VERSION`); `apps/web/lib/demo/visitorRules.ts`; `apps/web/components/demo/demoEntry.ts` | D25: seed rows travel with the phase that first shows them; each phase says what the row does to the reset and to a visitor's copy |
| F31 | A "now" call for a case goes to the mission's clinicians who hold the patient's specialty or Anesthesia and are not on the case (`callRecipients`). My cases runs a sweep for reminders | `apps/web/lib/my-cases/calls.ts`; `apps/web/lib/my-cases/sweep.ts` | D26: the request reaches the same people, and its one second notice rides that sweep (how the sweep is started is confirmed in Phase 5B) |
| F32 | There are two starts. The record's own clock runs from the "Anesthesia start" step (the case header's "since start"). The case's `started_at` is set when its status becomes running. The two can differ: a case can run before the step is charted, and the step's time is one a person gave | `apps/mobile/src/components/patient-chart/anesthesia/CaseHeader.tsx`; `apps/web/lib/anesthesia/service.ts`; `listFacts` in `packages/shared/src/anesthesia/facts.ts` (Phase 0) | "Time since the start" is the charted step, on every screen of this round. Phase 0's facts module reads the step and never `started_at`. Only the list's line has a fallback: when the step is not charted it says "started … ago" from the case, in those other words, so the two clocks are never shown as one (D13, Phase 3) |
| F33 | Plans that reached `main` on 28 Dec 2026 and meet this one: mission statistics (drugs "by drug" for admins and planners, from the same doses), programs (a program is a mission that does not end; its groundwork reached `main` the same evening: dark columns on missions and on the organization's profile in a migration of its own, the phone's membership reads moved onto `team_members`, and the helper for the word "mission"), availability (the surgical lead, F27), the consultation queue (its own requests table, `consult_requests`, for another kind of work) | [mission-stats](../../mission-stats/README.md); [programs](../../programs/README.md); [availability](../../availability/README.md); [consultation-queue](../../consultation-queue/README.md) | [Coordinating with](#coordinating-with) |

## Architecture decisions

| # | Decision | Reason | Not chosen |
| --- | --- | --- | --- |
| D1 | **No new account type. The anesthesia lead marker gains one right:** to read and change the Anesthesia settings of the missions they lead. Admins may too. Nothing else changes for the lead: no admin page, no chart they could not open before. (D22 adds a second right that exists only while an admin's switch is on.) | Kyle, Q65; F11. Every rule in the code asks "clinician or not"; a third type would need an answer in each. A guard test holds what the marker gives | A "lead anesthesia" account type |
| D2 | **One new table, `mission_anesthesia_settings`,** one row per mission key, like `mission_case_settings`. No row means the defaults | The lead may write this table and must never write My cases' settings; two tables keep the two rights apart. The My cases lead asked for the same: its own file and table, not the case-settings form | Columns on `mission_case_settings` |
| D3 | **Four settings.** (1) Drip totals: show a worked-out figure, off. (2) Theatre list: show the last round, on. (3) Minutes between rounds in recovery, 15 (a draft). (4) Where patients go after a case: the built-in draft list, which the lead can shorten or add to. Everything else in this round is simply on with the Beta feature. The drug list, the templates, the limit table, the clearances and the Beta switch stay one per organization; the page shows them read-only with "Ask an admin of {organization} to change these", unless D22's switch is on | Q56 ("defaults if not set"); Q66. A setting only where missions differ | Lists per mission |
| D4 | **The settings page is built on the web first,** outside the admin dashboard, reached from a notice, from the Theatre list, and from the mission's row in the admin dashboard. It shows the four settings, what an admin holds, and the team in an accordion: the leads first with their labels, then people holding the Anesthesia specialty, each with a second line for their level (kind and stage, or "Not stated"). After Kyle has seen and honed it, it becomes a real page on the phone (Phase 13) | Kyle, Q70; F11; F13 (phones do not hold kinds) | The phone page in the same phase; a read-only phone screen for good |
| D5 | **Marking someone as anesthesia lead sends them one notice** that opens the page. Its words come from the labels file. Only while the Beta feature is on. Taking the marker away sends nothing | Q56 ("send the settings page to them"); F16 | A notice on every settings change |
| D6 | **Key facts are read, never worked out.** One line on the open case from the newest assessment that is not struck: the ASA class as recorded, each airway finding that is not "normal" or "nothing to note" in the form's own words, and the history items ticked yes. A new tick on the assessment form, "Airway expected to be difficult: yes / no", stored inside `airway`, is what the Theatre list's airway mark shows. No assessment: "No assessment". | Q56, Q63; F1, F2. The app shows what a person recorded and judges nothing | A mark worked out from the Mallampati class |
| D7 | **A drip is a set of entries in its own table, `case_infusion_steps`:** start (drug, rate and unit as typed), rate change, stop. At stop the total is a field the person fills. The screen always lists each rate and how long it ran. With the mission's setting on, a worked-out figure shows beside the field and one tap takes it; the entry keeps whether the total was `typed` or `taken`. A figure is shown only when the rate's unit is an amount per hour or per minute from the form's own list; for anything else (a rate per kg) the screen says it is not worked out. Nothing is converted, no rate and no total is proposed before a person types a rate | Q61; F4; entries are never edited, so a rate change must be its own entry | Columns on `case_doses`; a per-user setting (one record must read the same whoever charts it, and charting passes between people) |
| D8 | **After the case is an entry, `case_handoffs`:** where the patient went (from the mission's list), an optional note, who took over (an account or a typed name) and their role as typed. A wrong one is struck and replaced like any entry; after signing it is an addendum | Q56; F3; the sources' "disposition changed" case is our addendum | Columns on the case (a signed case does not change); an event with free text (cannot be counted or linked to a person) |
| D9 | **A short case is a `kind` on the case, set at creation and never changed.** It is made running, through the record's own route, with today as its day so it shows on the Theatre list. One screen: what kind, where, doses, drips, optional rounds, a note, finish, sign. No template, no checklist pauses, no monitors question. Its Missing list is short (draft): no start or end time, no dose for a block or a sedation, no note. It never moves the patient's status and never needs a surgeon. A block charted there goes through the limit check like any dose | Q59; F5. Made through the record's route, not the list's, so a provider is never stopped by a mission's planning style | A second record type; converting a planned operation into a short case |
| D10 | **"Given in theatre" is a read.** A list on the chart's Medications area, under prescriptions and medication orders: case day, drug, dose and unit as typed, route, time. A struck dose is not shown. Stopped drips show as "drip, {total} over {time}" once drips exist. Nothing is copied into prescriptions or orders, and nothing is sent to OpenEMR | Q62; F7 | Copying doses into a medication table |
| D11 | **"Fill from the case" writes text into the procedure note's own fields:** the operation into Procedure Name when that is empty, and a block of lines into Notes (day and times, technique, ASA class, surgeon and anesthesia by name, blood loss and fluids in, as charted). The surgeon edits it like any text. The note keeps no link to the case | Q56; F6. A signed note must not change when the record gets a late entry; old phones and exports read the note unchanged | A live link; new keys in the note's JSON |
| D12 | **A paper page is a chart photo that names its case:** `patient_media.case_id` and the source `anesthesia_paper`. It uses the upload, the offline queue and the viewers that exist. The record lists its pages with who added them and when; adding one after signing is allowed and shown with its time | Q56; F8 | A new upload route or a new files table |
| D13 | **Theatre list facts come from the record through one function and one route of ours.** Time since the start (the charted "Anesthesia start" step, the record's own clock, not the case's `started_at`; F32), who is charting (with a lead's label), the count of Missing lines, the ASA class when 4 or higher and the airway tick, and the last round with its age ("14:05 · 118/72 · 76 · SpO2 98 · 6 min ago"). The age is always beside the values, no colour judges a value, nothing alerts. A person sees the facts of a case only when they could open that case's record today; otherwise the row is as it is now. The phone works them out from the rows it holds and asks the route for the rest when online | Q63; Kyle confirmed who sees them in Q69; F9, F21 | Showing the facts to everyone on the mission; a new sync bucket for them |
| D14 | **The request is a row of its own, `anesthesia_requests`,** one open request per patient: a reason from a draft list, now or later (with a day), who asked, who holds it, how it closed. It feeds **Needs anesthesia**. Taking it puts the taker on the patient's care team, as being put on a case does (MC D8), so the chart opens by a rule that exists. A short case made for the patient closes it; an operation closes it only when the reason was the operation. D26 says what else it must do | Q60; Kyle chose it over the tag in Q68; F10 | The "Anesthesia wanted" specialty tag as the way to ask |
| D15 | **The Emergency manual row is the first row of the open case's scrolling content,** on the Now, Watcher, After and Summary tabs and on the short case's screen. It is the existing button. It scrolls away with the page | Q64 ("re enforced into memory"); F17, F18 | A fixed bar; a row on the sideways page view |
| D16 | **All new stored fields that reach phones land in one additive migration, in Phase 5,** with the sync rules and the phone's schema names, so phones download once. That includes the drugs plan's sheet. No phase before it changes a table or a rule. One later migration is planned, in the drugs plan: two tables that never reach phones, so no rule changes and nothing downloads again | F22; versions plan F7 | A migration per feature |
| D17 | **"Copy settings from" covers the new table.** My cases' copy takes `mission_anesthesia_settings` with the rest | Kyle, My cases Q4: a new per-mission settings table comes with copy | A second copy button |
| D18 | **Voice stays an experiment,** last, on the short case's note only: speak, read it on screen, tap to save. No dose, rate or reading by voice. A written result before anything ships | Q59 note; F23; first plan, Phase 5 | Building it into charting now |
| D19 | **Drips do not feed the local anesthetic check in this round.** The check's block says how many drips of a listed drug it left out, in a line of the screen's own. A stopped drip's total joins the drug's total and the controlled-drug log under its own unit, marked "drip" | The limit module may not change; whether a drip should count is a clinician's call (added to the questions) | Feeding drip totals into the check |
| D20 | **Leads are visible, and their words live in one file.** Wherever this plan shows a mission's people, a lead carries a label after the name. The labels, their plurals and one-line descriptions are in one shared file; no screen spells them itself, and a guard test fails when one does. The working pair is **Anesthesia lead** and **Surgical lead**. Kyle sees them on the page at Phase 14's review stop and picks the words then; a rename is one edit. Never "user type" or "account type" for a lead. [The places are listed below](#leads-on-a-mission) | Kyle, Q65; F27 | Asking him for words before he can see them; labels typed per screen |
| D21 | **A surgical lead is a third marker, and in this round it is only a label.** An admin sets it where planners and the anesthesia lead are set. Only a member of the mission can be marked. No rule reads it; a guard test shows an account holding only this marker gets the same answers as before everywhere. It is the marker Kyle said yes to in the availability plan (AV7), optional per mission; that plan gives it its one right (time off for the mission's surgical members) and owns that test | Kyle, Q65; F27. The smallest honest thing: no migration, no new right | A care-team role (that is per patient); a right now; "Lead surgeon" as the word (it already means the lead of one patient's care team) |
| D22 | **An admin can let anesthesia leads change the drug list and the case templates.** One switch for the organization, off until an admin turns it on, in the admin's Anesthesia record settings. With it on, a person who is anesthesia lead of a mission that is not completed may change those two lists. The limit table, the clearance rule and the Beta switch stay with admins whatever the switch says. A template still charts nothing and holds no dose; the server refuses a field that is not a name, a technique, steps, drug buttons or reminders | Kyle, Q66; F12, F28. The lists are one per organization, so the switch is too: a switch per mission would let two missions disagree about one shared list. The limit table holds numbers with sources and the clearance rule changes every patient's path: both are the organization's to answer for | Lists per mission; a switch per mission; naming single people who may edit |
| D23 | **Every change to those two lists is kept, and admins are told when a lead makes one.** A history table holds what changed, what it was before, who, when, and whether they acted as an admin or as a lead. Admins get one in-app notice for a lead's change, at most one per person and list in an hour. Both lists show a History | F28: a row keeps only who changed it last. A lead on one mission changes what every mission sees, so the admin must be able to see it | Trusting the "updated by" column |
| D24 | **Web first, then the demo, then honing, then the phone.** Each web phase with something to see ends with a review stop: it is on `main` and so on the demo, the lead sends Kyle the link and what to look at, and his notes become a short honing phase (the phase's letter B) before the phone phase for the same thing starts. Where a thing is done only on the phone (charting a drip, the short case's screen, the manual row), there is no web twin: the web shows the result (Phase 8) and the phone screens go to Kyle as screenshots and a short recording | Kyle, Q70 | Building both sides and asking afterwards |
| D25 | **Demo data travels with the phase that first shows it.** Each such phase adds its seed rows, raises the seed's version, and says what the rows do to the nightly reset and to a visitor's own copy. Phase 11 keeps only the docs pass | D24 needs something to look at on the day a phase lands; F30 | One seed change at the end |
| D26 | **The request has to be better than the tag, not cheaper.** The asker sees how many people were told, who took it and when, and is told when it is taken, given back or closed. A "now" request nobody took after ten minutes (a draft) tells the lead and the planners once more and tells the asker it was passed up; never a third time. The person who took it can give it back; the lead and admins can give it to a named person. Who may take one: a clinician on the mission who holds Anesthesia, the anesthesia lead, an admin who is a clinician. Every move is kept | Kyle, Q68: "as long as it is not the lazy way out"; F31 | One notice and silence |
| D27 | **Drugs on a mission is a second feature with its own folder and phases.** This work order carries three things for it: its sheet's tables in the one migration (D16), the lead's right and labels, and a link from the settings page. "Used on this mission" moves there (its Phase DR1), where it is first shown | Kyle, Q67: "a fully fledged feature" | Growing it inside this file |
| D28 | **Phase 5 is split.** Phase 5: the contract, the schema, the one migration, the sync rules, the side lists. Phase 5B: the routes and the rights. Each is pushed alone | The answers added four tables and a switch; one run could not check both a migration and three access changes properly | One phase |
| D29 | **Phone screens reach Kyle as screenshots and a short recording after each phone phase. A build goes to his phone when a group of phases is ready.** Three groups, in the order the phone lane works: (1) 2A, 15 and 2: the manual row, the labels, the read-only parts. (2) 7, 4 and 13: drips and After, the list's facts, the lead's page. (3) 10 and the drugs plan's DR3: the short case, the request, the paper photo, the drugs sheet. The lead may regroup. The second group's build is out before anyone charts a drip | Kyle, Q73. Each build is an upload and a wait; three are enough to try everything on a real phone | A build after every phone phase; one build at the end of the round |

## Added on the night of 28 Dec 2026

What the builds found and what was decided after the third pass. Nothing above is reworded.
Where a line here and a line above differ, the line here is the newer one.

| # | Decision | Reason | Not chosen |
| --- | --- | --- | --- |
| D30 | **A marker gives a right only where it is named.** The sync rules' parameter queries that read the markers, and the rule that lets a person read and change a mission's list (`canReadMission`), now name the two markers that plan: `planner` and `anesthesia_lead`. On the web these are one shared list, `PLANNING_MISSION_ROLES`; in the rules they are written out, `AND (role = 'planner' OR role = 'anesthesia_lead')`. `surgical_lead` is on neither: it is a label (D21). A marker added later gives nothing until someone names it. The rules' part is in Phase 5's branch, the web's in Phase 14's | Both used to ask whether a person held a marker, not which. With two markers that both plan, that was the same thing. A third that is only a label would have counted: measured by Phase 14's worker on a local stack before anything was merged | Leaving "any marker" in place and trusting the label |
| D31 | **Phase 5 reaches `main` and the sync service before Phase 14 reaches `main`.** Order: 5 alone, the sync service redeployed, then 14 alone, then 5B alone | Phase 5 carries the rules' filter. A label marker must not exist on a server whose sync rules still count any marker | Phase 14 first, as the first wave had it |
| D32 | **Every right Phase 5B adds asks for three things at once: the marker by name, current membership of that mission, and a mission that is not completed.** A marker row left over after someone has gone from the mission gives nothing new, and neither does a marker that is only a label. One function answers it (`leadsMission`), and a guard test holds that no rule of this round counts marker rows | D1 and D22 said "the anesthesia lead of a mission". The build had to say what that means for someone who has left | The marker alone |
| D33 | **The slim case lists carry `kind` and `short_kind`.** The four slim selects of My cases' lists send both columns, with Phase 5 | A phone that holds only a case's list row can then mark a short case on the Theatre list. Adding the two columns in the phase that shows the mark would have cost every phone one more download (D16) | Adding them with Phase 9 or 10 |
| D34 | **Left to the My cases thread:** in My cases a planner's or an anesthesia lead's marker is a grant of its own, separate from membership of the mission, and an admin takes it away. That is My cases' rule and that thread's to change. This round's new rights ask for current membership as well (D32), and Phase 5's own bucket for requests and the drugs sheet goes to current members | Not ours to change from here | Changing My cases' rule in this round's branches |
| D35 | **For the night of 28 Dec 2026, checked phases may go to `main` without a review stop each; one review in the morning takes their place.** Kyle asked, about 22:45, whether the work could go on "while I'm asleep and I can check in the morning". The lead read that as this clearance and told him so. The lead still reads every phase that changes rights line by line before it goes. Not covered: the page for local staff (the drugs plan's DR5), the cutover, anything on Kyle's own phone, testers outside the team | Kyle's message; the lead's reading of it | D24's stop after each web phase, for that one night. D24 stands for every later night |

Three small changes went into My cases' files for D30 and D33, each a commit that can be taken
out by itself: the filter in its two parameter queries, the web rule, and the two columns in its
slim selects. Its lead agreed to all three that night.

## Leads on a mission

Kyle, Q65: "it should be apparent who the 'leads' are for both anesthesia and surgeons on
missions, as I am imagining these situations are quite hierarchical anyways."

| Place | What shows | Phase |
| --- | --- | --- |
| The mission's Cases settings (admin) | Three blocks: planners, anesthesia lead, surgical lead | 14 |
| The mission sheet's Team Members (web, then phone) | The label after the name | 14, 15 |
| The Theatre list's people (web, then phone) | The label after the name | 14, 15 |
| The Anesthesia settings page's team | Leads first, with their labels | 6, 13 |
| The Theatre list's facts line | "Sara (Anesthesia lead) charting" | 3, 4 |
| A request | "3 people and the Anesthesia lead were told"; "Taken by Omar · Anesthesia lead" | 9, 10 |
| "Who took over" after a case | The label beside a name in the list, and on the record's line | 7, 8 |
| The History of the drug list and the templates | "as Anesthesia lead" or "as admin" | 6C |
| The drugs sheet | "Kept by" | The drugs plan |

- The words come from `packages/shared/src/my-cases/missionRoleLabels.ts` (made in Phase 14).
- The screens above that are My cases' are named to that thread before Phase 14 starts.
- One wording question goes to Kyle at Phase 14's review stop, with screenshots. None goes now.

## Is the request the lazy way out?

Kyle, Q68: "I'll go with your suggestion here as long as it is not the lazy way out." Plainly:

- **What the tag would have given that the request does not.** With the tag, every clinician who
  holds Anesthesia could open the patient's chart the moment the tag was set, and read it before
  deciding. With the request, until someone takes it, they see only the queue line: initials and
  record number, the reason, now or later, who asked and when.
- **How the request covers the need.** Everyone who sees the mission's Theatre list sees the
  queue. A "now" request tells the mission's anesthesia clinicians and the lead at once. Taking
  it is one tap; the chart then opens for that person, and their name is on the request. They
  can give it back in one tap.
- **What it had to gain to be the better design** (D26): the asker is never left guessing (who
  was told, who took it, when); a "now" request nobody takes goes to the lead and the planners a
  second time; the lead can hand it to a named person; every move is kept. The tag had none of
  these: it had no owner, no "nobody answered", and no history.
- **What it still does not do, by Kyle's choice.** Nobody can read the chart before taking the
  request. He was asked (Q71) and answered: "No: take it first, then read. Taking is one tap and
  can be given back". If that turns out to matter in practice, the way to add it is narrow:
  while a request is open, anesthesia staff on that mission may open that one chart, and every
  such open is recorded. It is not built.
- **Why it is not the cheaper one.** The tag was a specialty on a patient plus a chip. The
  request is a table, a history, three notices, five actions, a queue on two screens and a seed.
  It costs more to build. It was recommended because one named person answers for each request.

The tasks that reword the tag's description (the specialties plan's section and its rows A1 and
A2, the Start here step, the roadmap row) belong to Phase 9 and are listed in its file.

## Data model

One migration, generated in Phase 5, with the next free number on that day. Names may still
change there; the phase writes them into `docs/features/anesthesia/round-2/contract.md`.

| Table | Change | Notes |
| --- | --- | --- |
| `surgical_cases` | `kind` varchar, not null, default `operation` (`operation`, `short`); `short_kind` varchar, null | `short_kind` from a draft list: `airway_help`, `nerve_block`, `line`, `sedation_elsewhere`, `epidural_or_pain`, `other`. Set once |
| `case_infusion_steps` (new) | The entry columns of [../contract.md](../contract.md), plus `infusion_id` (the start entry's id), `step` (`start`, `rate`, `stop`), `drug`, `drug_key`, `strength`, `route`, `rate` numeric, `rate_unit` (as typed), `total` numeric, `total_unit`, `total_source` (`typed`, `taken`) | Append-only like every entry. `rate` on start and rate steps; the three `total` columns on stop only |
| `case_handoffs` (new) | The entry columns, plus `went_to`, `went_to_note`, `receiver_user_id` → `users` (set null), `receiver_name`, `receiver_role` (text, a label) | Draft list for `went_to`: `recovery_area`, `ward`, `intensive_care`, `home`, `another_hospital`, `other` |
| `anesthesia_requests` (new) | `id`, `demo_space`, `patient_id` (cascade), `mission_id` (set null), `scope_key`, `reason`, `reason_other` (80 characters, only with `other`), `urgency` (`now`, `later`), `wanted_on` date, asked by (id, name, when), held by (id, name, since), `told_again_at`, closed (when, by, `close_reason`: `case_made`, `done`, `withdrawn`), `case_id` → `surgical_cases` (set null), `recipient_count`, timestamps | A changeable row like `case_calls`, not an entry of the record. Unique open request per patient. Draft reasons: `operation`, `assessment`, `airway_help`, `nerve_block`, `line`, `sedation_elsewhere`, `epidural_or_pain`, `other` |
| `anesthesia_request_events` (new, server only) | `id`, `demo_space`, `request_id` (cascade), `what` (`asked`, `told`, `told_again`, `taken`, `given_back`, `given_to`, `withdrawn`, `closed`), by (id, name), to (id, name), `at` | Append-only. Read through the request's route |
| `mission_anesthesia_settings` (new) | `id`, `demo_space`, `mission_id` (cascade), `scope_key`, `drip_figure` boolean default false, `list_last_round` boolean default true, `recovery_round_minutes` integer default 15, `destinations` jsonb default `[]` (empty = the built-in draft list), `sheet_keepers` (for the drugs plan), updated by (id, name), timestamps | Unique per mission key and demo space |
| `organization_profile` | `anesthesia_leads_edit_lists` boolean, not null, default false | D22. Like the switch that lets a care-team lead delete a patient |
| `anesthesia_list_changes` (new, server only) | `id`, `list` (`drug_list`, `case_templates`), `row_key`, `change` (`added`, `changed`, `switched_off`, `switched_on`), `before` and `after` (jsonb), by (id, name), `by_as` (`admin`, `anesthesia_lead`), `mission_id` (the lead's mission, set null), `at` | Append-only. Written for admins' changes too |
| `mission_drug_sheet_rows`, `mission_drug_sheet_changes` (new) | See [the drugs plan](../drugs-on-a-mission/README.md), Data model | The first reaches phones; the second does not. The first holds the columns for Kyle's Q72 answer: a count unit, and a number, a note, who and when for on site and for needed |
| `patient_media` | `case_id` → `surgical_cases` (set null); new source value `anesthesia_paper` | The source is text; no enum changes |

Functions and triggers go in a post-baseline file of their own,
`apps/web/db/migrations/anesthesia_round2.sql`: the demo space of the two entry tables and of
requests from their patient (`space_from_patient`), and the trigger that closes a request when its
case is made. That trigger writes only `anesthesia_requests`.

Every new table and column is checked against each list, in Phase 5:

- [ ] Drizzle schema (`apps/web/db/schema/anesthesiaRound2.ts`), a generated migration, the journal
- [ ] Baseline (`apps/web/db/baseline/schema.sql`) and `POST_BASELINE_FILES`
- [ ] A primary key on every new table (the sync publication covers all tables)
- [ ] Sync rules: the two entry tables wherever `case_doses` goes (2 buckets today); requests
      wherever `case_calls` goes (4 buckets today); the settings wherever `mission_case_settings`
      goes (2 buckets today); `kind` and `short_kind` in every select of `surgical_cases` (6
      buckets today); `case_id` in every select of `patient_media` (2 buckets today); the drugs
      sheet's rows to the membership, admin and demo list buckets. The server-only tables are in
      no rule, and a test says so
- [ ] The phone's schema names (`apps/mobile/src/db/anesthesiaSchema.ts`,
      `apps/mobile/src/db/powerSyncSchema.ts`) and `UPLOAD_ROUTES`: entries upload like `case_doses`;
      requests and settings are read-only on the phone and go through the routes
- [ ] The sync rules test of the record (`apps/web/lib/anesthesia/syncRules.test.ts`)
- [ ] Backup and restore: the two entry tables in `ANESTHESIA_BACKUP_TABLES`; requests, their
      events, the settings, the list changes and the sheet's two tables in
      `SERVER_ONLY_BACKUP_TABLES` or the list that fits; column maps and restore order in
      `apps/web/lib/backup/columnMaps.ts`, with the new column of the organization's profile
- [ ] Demo spaces: every new table but the list changes in `SPACE_TABLES`; the settings and the
      sheet copied per visitor like `mission_case_settings`; the reset wipes them (`WIPE_TABLES`).
      The list changes hold seeded lines only (the lists are blocked on a demo)
- [ ] Demo policy (`apps/web/lib/demo/policy.ts`): a rule for every new route, written in the
      phase that adds the route. Settings writes are allowed (a visitor's own copy); the paper
      photo stays blocked with every other upload
- [ ] Patient export: drips and handoffs inside each case; requests beside the cases. Anonymous
      leaves out names, as it does for staff
- [ ] Printed page and handover summary (Phases 7 and 8)
- [ ] Test-account removal plan: a decision per new table in `TABLE_DECISIONS`; the two entry
      tables in `AUTHORED_CASE_TABLES`
- [ ] Account removed: entries, requests and history lines keep the name they were written with
      (set null)
- [ ] Patient delete, Clear Test Data: everything goes with the patient (cascade). Mission deleted:
      its settings and its sheet go, requests keep their row
- [ ] Chart access record: no new action (F21)
- [ ] OpenEMR: nothing is sent
- [ ] "Copy settings from" (D17)

### What a released build sees

| Stage | A phone build from before this round | A browser |
| --- | --- | --- |
| Phases 0, 1, 3, 14 and the drugs plan's first phase | No difference. No table or rule changes. It ignores the surgical lead marker (it compares markers by name) | New read-only lines; the leads' labels |
| Phase 5 is deployed and the sync service redeployed | Downloads its data again, once. Then works as before. It does not show drips, handoffs, requests or paper marks, and shows a short case as an ordinary case | Nothing new on screen yet |
| Phase 5B | No difference | The routes answer; nothing on screen until Phases 6, 8 and 9 |
| The phone phases (2A, 2, 4, 7, 10, 13, 15), JS-only, sent to Kyle's phone in three groups (D29) | An older build still cannot see a running drip. Until the versions plan's window exists there is no "update" banner | |
| The drugs plan's later migration | No download: its two tables reach no phone | |

- Everything is added; nothing is moved or removed (versions plan D4). We recommend the data shape
  number stays as it is; that number belongs to the versions plan.
- The one thing an older build can get wrong: someone takes over charting on it and does not see a
  running drip. While Kyle is the only tester this is handled by order: the Phase 7 build goes out
  before anyone charts a drip. It is the first line of [Risks](#risks).
- `CHANGELOG.md`: each phase with something to see adds its lines under `[Unreleased]`. Phase 5
  adds an upgrade note: "Sync rules changed: every phone downloads its data again once. Redeploy
  the sync service after the web deploy." The lines per phase are in the phase files.

## Flows

```
A drip
  Now → Dose → Drip → drug, rate, unit → Start                    (one entry)
  the Now view lists it: "Propofol · 20 ml/h · running 0:42"
  tap it → New rate → 15 → Save                                    (one entry)
  tap it → Stop → "20 ml/h for 0:42, 15 ml/h for 1:10" → Total [    ] ml
       setting on: "Worked out: 31.5 ml  [Use this]"                (one entry, typed or taken)

After the case
  After tab → Where did the patient go? → Who took over? → Save    (one entry)
  the handover summary and the printed page carry it

A short case
  chart → Anesthesia → Short case → kind, where → running, on the Theatre list
  one screen: doses · drips · round (optional) · note → Finish → Sign

A request
  chart → Ask for anesthesia → reason, now or later → "3 people and the Anesthesia lead were told"
  Needs anesthesia → "Asked for, no case yet" → I'll take it → on the care team → chart opens
  the asker is told who took it
  nobody takes a "now" request in ten minutes → the lead and the planners are told once more
  the lead → Give it to → a named person
  a short case (or the operation it asked for) is made → the request closes

The lead
  admin marks the lead → notice → Anesthesia settings → four choices, the team, what an admin holds

The lists, when an admin allows it
  admin → Beta Features → Anesthesia record: settings → the switch on
  lead → Anesthesia settings → drug list → change a drug → Save
       → a history line "Omar, as Anesthesia lead" → admins get one notice
  admin switches it off → the lead's next save is refused, the text stays on screen

A review stop
  a web phase is on main → the lead sends Kyle the demo link and what to look at
  → his notes → the phase's B → the phone phase starts
```

## Screens

**Open case, phone.** First scrolling row: Emergency manual (D15). Then the header with one more
line, for example "ASA III · Mallampati III · mouth opening limited · Diabetes" (D6). The Now view
lists running drips above the buttons. The After tab asks where the patient went and who took over.

**Open case, web.** The same key facts line in the case view's header and on the printed page.
Drips in the timeline and the totals; the handoff; the paper pages.

**Short case, phone.** One screen (D9), with the Beta line and the manual row.

**Chart, Medications (web and phone).** A "Given in theatre" list, read-only, with the Beta badge.

**Procedure note (web and phone).** A "Fill from the case" button when the patient has a case that
has started; when there are several, a pick list by day.

**Theatre list (web and phone).** On a running or recovering case, one more line (D13). One
sentence under the list's title when any row shows it: the Beta note. In **Needs anesthesia**, a
second group: "Asked for, no case yet", with the reason, now or later, who asked, how long ago,
and **I'll take it**. Leads carry their label among the list's people.

**Chart, Anesthesia section.** **Ask for anesthesia**; the open request with who was told, who
holds it, and **Withdraw**.

**Anesthesia settings (web, then phone).** D3 and D4. The team with its leads. A link to Drugs on
this mission. With the admin's switch on: the drug list and the templates as editors, each with a
History.

**Admin, Anesthesia record: settings.** One more card: the switch of D22, with what it gives and
what it does not.

**Admin, a mission's Cases settings.** A third block: the surgical lead.

**Assessment form (web).** One more airway item (D6).

What these screens deliberately cannot do: propose a rate, a dose or a total before a rate was
typed; convert a unit; colour or sort a row by a reading; alert; chart from a template; put a
dose into a template; let a lead change the limit table, the clearances or the Beta switch; give
the surgical lead anything but a label; count stock.

## Drugs on a mission

Kyle, Q67: "is all of the above an option? I want to go the distance here and make it a fully
fledged feature that empowers medical staff the best we can and gives them ultimate flexibility."

Yes. It is planned in full in [its own folder](../drugs-on-a-mission/README.md): a sheet per
mission (on site, needed, notes), what was asked for, what was used, the sheet on the phone, and
a page for local staff outside sign-in, built on the pharmacist's page's seam.

What it changes here:

- Its sheet's two tables and one settings column ride in Phase 5's migration, so phones download
  once.
- "Used on this mission" left Phase 6 and is its first phase (DR1), which can start now: on the
  web, for admins, with no table and no phone build.
- Its page for local staff is pushed alone, last, after a security read by the lead.
- The record never reads the sheet. Nothing about stock shows, warns or blocks while charting.

## Edge cases

### People and roles

| Case | Handling | Phase |
| --- | --- | --- |
| A mission without a lead | The defaults apply. Admins can open the page. The Theatre list and the record work the same | 6 |
| The lead is taken off | They lose the page at once. What they set stays, with their name and the time. No notice | 6 |
| Two leads on one mission | Both may change the settings; the page shows who changed what last | 6 |
| A lead who is also an admin | One page; nothing differs | 6 |
| The organization uses no missions | One settings row for the organization's own list (`ORG_SCOPE`, as My cases keys its settings); admins set it, and so does a lead marked for that list | 5B, 6 |
| The Beta feature is off | No page, no notice, no facts line, no "Given in theatre", no request button. Saved settings are kept and not applied | every |
| A person's level is not stated | "Not stated". Nobody is asked from this page | 6 |
| A triage account opens a chart's Medications | Sees "Given in theatre", as it can read the record today | 1, 2 |
| A clinician who cannot open a patient's chart looks at the Theatre list | Sees the row as today, without the facts line (D13) | 3, 4 |
| The receiver at handoff has no account | A typed name and a typed role | 7 |
| A request is made on a mission whose anesthesia is given by local staff | No notice (as My cases sends no anesthesia call there). It shows in the queue with "local staff" wording | 9 |
| Nobody on the mission holds Anesthesia | "Now" still tells the lead when one is marked; with no lead and nobody to tell, the request is saved, the asker is told that nobody was told, and admins get one notice | 5B, 9 |

### Leads, lists and the switch

| Case | Handling | Phase |
| --- | --- | --- |
| A lead with edit access changes the drug list while a case is running on another mission | Nothing charted changes: an entry keeps the drug's name and strength as typed. The running case's phone gets the new list at its next sync; a drug that was switched off loses its button there and stays readable on every entry | 5B, 6C |
| The switch is turned off while a lead has the editor open | The next save is refused: "An admin has switched this off. Your change was not saved." The form turns read-only and keeps what was typed, so it can be copied | 6C |
| A mission with two anesthesia leads | Both carry the label. Both may change the settings and, with the switch on, the two lists. A save based on a row the other changed meanwhile is refused with who changed it and when. The History shows both | 6, 6C |
| A lead's mission is completed | Their rights for that mission end. If they lead no other mission that is not completed, the lists turn read-only for them | 5B |
| A lead removes "controlled" from a drug | Allowed with the switch on. The history keeps it, admins are told, and cases charted before keep their controlled-drug log | 5B, 6C |
| Someone tries to put a dose into a template | There is no such field, and the server refuses a body that has one | 5B |
| An admin changes a list | Written to the same history, "as admin". No notice | 5B |
| A surgical lead who is also the planner | Two markers on one person. Both show. The planner's rights are the planner's; the surgical lead adds none | 14 |
| A surgical lead who is not on the mission | Cannot be marked: the server refuses it | 14 |
| A surgical lead leaves the mission | The marker should go with the membership. Whether My cases clears markers when a member leaves was not found out; Phase 14 asks that thread and adds the one call if it is missing | 14 |
| A mission has an anesthesia lead and no surgical lead | Nothing is shown for the surgical lead. No screen asks for one | 14 |
| A phone build from before Phase 15 meets a surgical lead | It ignores the marker and shows the person as before | 14, 15 |
| The words are renamed after the review stop | One edit in the labels file. The guard test's list shows the docs pages that carry the words | 14B |
| A lead is called a "user type" somewhere | A test over this round's folders and docs pages fails on "user type" and "account type" near the lead's words | 6, 11 |
| The drugs sheet is edited offline on two phones; the local staff link is opened late, twice, or by the wrong person | In [the drugs plan](../drugs-on-a-mission/README.md), Edge cases | DR3, DR5 |

### Offline and sync

| Case | Handling | Phase |
| --- | --- | --- |
| A drip is started offline | Saved on the phone like a dose; uploaded in order after its case | 7 |
| A stop reaches the server before its start | Both are kept; the drip shows whole once both are there (as corrections do today) | 5B |
| The same drip is stopped on two phones | Both stops are kept as entries; the later one is shown struck-through as a duplicate only if a person strikes it. The screen shows "stopped twice" on the drip | 7 |
| A phone that holds no record for a Theatre list row, offline | The row is as today. Online, the facts come from the route | 4 |
| The setting "show a worked-out figure" changes mid-case | The next Stop follows the new setting. Entries already saved keep their `typed` or `taken` mark | 7 |
| A request is made offline | Not in this round: the button says there is no connection. Listed under Decided by the plan | 10 |
| A paper photo is taken offline | Queued like any chart photo; the record lists it once it is uploaded, and shows "1 page waiting to upload" on the phone that took it | 10 |
| An older phone build after Phase 5 | Downloads once, then works as before; see [What a released build sees](#what-a-released-build-sees) | 5 |

### The record

| Case | Handling | Phase |
| --- | --- | --- |
| A drip is running at a charting handover | The hand-over screen's "what is running" lists it with its rate and time (`runningNow`). Nothing stops it | 7 |
| A drip is running at "Anesthesia end" | The step is charted. From then on the drip is not shown as running and no minutes count: the After tab and the Missing list (short case and operation, phone and web) say "{drug} drip: no stop charted, started {time}"; it can be stopped afterwards with its own time. Nothing is stopped by the app | 7 |
| A drip has no stop when the case is signed | Signing is allowed, as with every Missing line; the record says "not stopped in this record" | 7 |
| A drip's total was typed in a unit other than the rate's amount | Kept as typed. No figure is compared with it | 7 |
| A rate per kg | Listed with its times. No worked-out figure, with one sentence saying so | 7 |
| A drip of a local anesthetic, with a limit table picked | Not counted by the check; the check's block says how many drips it left out (D19) | 7 |
| A drip of a controlled drug | Its typed total joins "given" in the controlled-drug log, marked "drip" | 7 |
| A wrong handoff was saved | Struck and replaced; after signing, an addendum that replaces it | 7 |
| The patient's destination changes after signing | An addendum, as above | 7 |
| A block in a short case and local anesthetic in an operation the same day | Two cases, two checks. The short case's screen says the check counts this case only. Added to the questions for an anesthetist | 10 |
| "Fill from the case" on a note that already has text | It adds its block under what is there, once; a second tap asks first | 1, 2 |
| The record gets a late entry after a note was filled | The note does not change (D11) | 1 |
| A patient with three cases | "Given in theatre" groups by case day; "Fill from the case" asks which | 1, 2 |
| A paper page is added to a signed case | Allowed, listed with who and when | 8, 10 |
| No assessment, or only struck ones | "No assessment" on the facts line | 1, 2 |

### The list, the short case and the request

| Case | Handling | Phase |
| --- | --- | --- |
| A planned operation turns out to need only a block | The planned case is cancelled on the list with a reason, as today. A short case is started. A case's kind never changes | 9, 10 |
| A short case turns into an operation | The short case is finished and signed; an operation case is planned or started. Two records on the same day | 10 |
| A short case on a mission where the planner assigns everything | Allowed: it is made through the record's route (D9) and shows on the list as running | 5B |
| A short case and "Needs a surgeon" | A short case never has that gap | 5B, 9 |
| A request, then a short case for the patient | The request closes as `case_made` and points at the case | 5B |
| A request for a block, then the operation is planned for next week | The request stays open; its row says a case is planned for that day | 9 |
| A request with reason "operation", then the operation is planned | The request closes; the case's own gap ("Needs anesthesia") takes over | 5B, 9 |
| Two people tap "I'll take it" | The first is kept; the second is told who took it | 5B, 9 |
| The taker cannot do it after all | "Give it back": the request is open again and its history says who held it | 9 |
| A "now" request nobody takes | After ten minutes the lead and the planners are told once more and the asker is told it was passed up. The queue line shows "not taken" with its age. Nothing is sent a third time | 5B, 9 |
| The lead gives a request to someone who is away | The person can give it back. The availability plan, once built, can mark who is away in the "Give it to" list; nothing is built for that here | 9 |
| The asker withdraws a request someone already took | Allowed. The taker is told and stays on the care team until they leave it | 5B, 9 |
| A surgeon taps "I'll take it" | Refused: only anesthesia staff, the lead and clinician admins may take one | 5B |
| The last round on a row is 40 minutes old | Shown with "40 min ago". No colour, no mark, no sort | 3, 4 |
| The seeded running case on the demo by afternoon | Its last round is many hours old and says so. That is the age doing its job; the review note explains it | 3 |
| The lead switches "show the last round" off | Rows show the other facts | 3, 4, 6 |

Add new cases to these tables in the branch that handles them.

## Phases

One phase per branch, one worker run each. Details are in [phases/](phases/). Phase numbers from
the first pass keep their meaning; new work has a letter or the next free number.

### Review stops

Kyle, Q70: "we can build for web now, deploy to the demo/testing site, send me a link to view,
hone it, and then once looking good ship to mobile."

- A web phase with something to see ends with a **review stop**. It is on `main`, so on the demo.
  The worker hands the lead a note: which way to enter the demo, which patient or case, which
  clicks, and what to look at. Each phase file has those lines under "Review stop". The worker
  writes the exact clicks from a real run; the lines here are the intent.
- The lead sends Kyle the link and the note. Wording and layout questions go out then, with
  screenshots, never before.
- His notes become the phase's **B**: a short honing phase on the web, one worker run or less.
  It has no file of its own; its brief is his notes.
- The phone phase for the same thing starts after the B.
- A phase with nothing to see (0, 5, 5B) has no stop. A phase that exists only on the phone (2A,
  7, most of 10) is shown to Kyle as screenshots and a short recording.
- Every phone phase ends with screenshots and a short recording for Kyle. A build goes to his
  phone when a group is ready (Kyle, Q73; the groups are in D29).

### The phases

| # | Phase | Lane | Starts | Pushes alone | Kyle looks at |
| --- | --- | --- | --- | --- | --- |
| 0 | [Groundwork, nothing to see](phases/0-groundwork.md) | web | On `main` | No | Nothing to see |
| 14 | [Leads are visible: the labels file, the surgical lead, labels on the web](phases/14-leads-visible-web.md) | web | Built; after Phase 5 is live on the sync service (D31) | **Yes** (a marker an admin can set) | The demo, with the one wording question |
| 14B | Honing: the words Kyle picks | web | After his answer | No | |
| 15 | [Leads are visible on the phone](phases/15-leads-visible-phone.md) | phone | After 14B | No | Screenshots |
| 2A | [The Emergency manual row (phone only)](phases/2A-manual-row.md) | phone | Built; waits for its turn | No | Screenshots |
| 1 | [Read-only on the web: key facts, Given in theatre, Fill from the case](phases/1-web-read-only.md) | web | On `main` | No | The demo |
| 1B | Honing of 1 | web | After his notes | No | |
| 2 | [Read-only on the phone](phases/2-phone-read-only.md) | phone | After 1B | No | Screenshots, then a build |
| 3 | [Theatre list facts: route and web row](phases/3-list-facts-web.md) | web | After 0 and 14 | No | The demo |
| 3B | Honing of 3 | web | After his notes | No | |
| 4 | [Theatre list facts on the phone](phases/4-list-facts-phone.md) | phone | After 3B | No | Screenshots, then a build |
| 5 | [The one migration, sync, contract](phases/5-migration-and-server.md) | web | Built; first of the three that go alone (D31) | **Yes** (a migration and the sync rules) | Nothing to see |
| 5B | [Routes and rights](phases/5B-routes-and-rights.md) | web | Built; after 5 and 14 are on `main` | **Yes** (access) | Nothing to see |
| 6 | [The Anesthesia settings page and the lead's notice](phases/6-settings-page.md) | web | After 5B and 14 | No | The demo |
| 6C | [The admin's switch, and the lead's editors for the two lists](phases/6C-lists-editor.md) | web | After 6 | No | The demo |
| 6B | Honing of 6 and 6C | web | After his notes | No | |
| 13 | [The lead's settings page on the phone](phases/13-phone-settings-page.md) | phone | After 6B | No | Screenshots, then a build |
| 8 | [The web record: drips, After, short cases, paper pages, print, export](phases/8-web-record.md) | web | After 5B | No | The demo |
| 8B | Honing of 8 | web | After his notes | No | |
| 7 | [Drips and After the case on the phone](phases/7-phone-drips-and-after.md) | phone | After 5B, beside 8 | No | Screenshots and a recording |
| 9 | [The request and the short case on the web](phases/9-web-request-and-list.md) | web | After 5B | No | The demo |
| 9B | Honing of 9 | web | After his notes | No | |
| 10 | [Short case, request and paper photo on the phone](phases/10-phone-short-case.md) | phone | After 7 and 9B | No | Screenshots and a recording |
| 11 | [Docs pass](phases/11-docs-and-demo.md) | web | Last | No | |
| 12 | [Experiment: a spoken note on a short case](phases/12-voice-experiment.md) | phone | After 10 | No | Its written result |

Pushed alone: 5, 5B and 14, and the drugs plan's DR5. Every other phase can merge with its
neighbours.

### What can start now

My cases is on `main`. Four phases needed nothing that was not there on 28 Dec 2026. Three of
them are built since (14, 2A and 5; see [Tracking](#tracking)), and DR1 follows when a lane is
free:

| Phase | Lane | Branch | Brief |
| --- | --- | --- | --- |
| 14 | web | `feat/mission-leads-visible` | The My cases lead agreed on 28 Dec 2026: this phase builds the marker, and `MISSION_ROLES` and the Cases dialog are ours to change for it. Add the labels file and its guard test. Add `surgical_lead` to the markers; the server refuses it for a person who is not a member. One more block in the mission's Cases dialog. The label after a lead's name in the mission sheet's team and on the Theatre list's people. A guard test that the new marker opens nothing. Seed one surgical lead. Pushed alone. Review stop with three screenshots and the one wording question |
| 2A | phone | `feat/anes2-manual-row` | Put the existing Emergency manual button first in the scrolling content of the Now, Watcher, After and Summary views. Two screenshots per tab before any sentence about where it sits. Jest for its place; the manual's own tests unchanged. No web twin, no review stop: eight screenshots to Kyle |
| 5 | web | `feat/anes2-server` | Contract first, pushed alone. Then the schema, one additive migration with the next free number, the sync rules, the phone's schema names and every side list, for the record's new tables, the list-edit switch with its history, and the drugs sheet with its number columns (Q72). Prove no synced row is rewritten. No route and no right: those are 5B. Pushed alone, with the ordered deploy steps for the lead |
| DR1 | web | `feat/drugs-used` | The drugs plan's first phase: a read-only Drugs page for admins from a mission's row, with what the records say was used and what was asked for. No table, no new right, no phone build. Review stop on the demo |

Run at most two web workers and one phone worker at a time (the shared machine's memory).

### Which phases can run side by side

Three lanes. Phases in one row share no file, with four known exceptions where each adds lines of
its own: the shared anesthesia folder's index, the demo's table of rules
(`apps/web/lib/demo/policy.ts`), the seed with its version (the later merge takes the next
value), and, between 14 and 5B, My cases' shared file of types
(`packages/shared/src/my-cases/api.ts`).

| Wave | Web lane A | Web lane B | Phone lane |
| --- | --- | --- | --- |
| 1 | 0, then 1 (both on `main`) | 5 (built), pushed alone | 2A (built) |
| 2 | 14 (built), pushed alone after 5 (D31), then DR1 | 5B (built), pushed alone | 2 (after 1B) |
| 3 | 3 | 6, then 6C | 15 (after 14B) |
| 4 | 8 | 9 | 7; 4 (after 3B) |
| 5 | DR2, then DR2A | | 13 (after 6B) |
| 6 | DR4, then DR5 (pushed alone) | 11 | 10 (after 9B); DR3 |
| 7 | DR6 | | 12 |

Phone phases that do not wait for a review stop: 2A (no web twin) and 7 (charting has none). Every
other phone phase is the twin of a web phase and starts after that phase's B.

## Docs pages this touches

111 pages under `apps/docs/content/docs`. Each phase writes the pages of what it ships, in its own
merge. Shared pages are Phase 11's.

| Page | Change | Phase |
| --- | --- | --- |
| `apps/docs/content/docs/about/sources-and-credits.mdx` | A section "Research behind the anesthesia record" with the five links and what was taken from each. It says plainly that these are sources we read, not works Firstline ships | 1 |
| `apps/docs/content/docs/clinicians/anesthesia/before.mdx` | The airway tick | 1 |
| `apps/docs/content/docs/clinicians/anesthesia/during.mdx` | Key facts line; the Emergency manual row (its `#emergency-manual` anchor is linked from the sources page and must stay); drips; the list's facts | 1, 2A, 3, 7 |
| `apps/docs/content/docs/clinicians/anesthesia/after.mdx` | Where the patient went, who took over; paper pages; the printed page | 7, 8 |
| `apps/docs/content/docs/clinicians/anesthesia/index.mdx` | Links to the new pages; what is still Beta | 11 |
| `apps/docs/content/docs/clinicians/anesthesia/limit-check.mdx` | Drips are not counted; a short case is checked by itself | 7, 10 |
| `apps/docs/content/docs/clinicians/prescriptions.mdx`, `apps/docs/content/docs/clinicians/patient-chart.mdx` | "Given in theatre" in Medications | 1, 2 |
| `apps/docs/content/docs/clinicians/notes.mdx` | "Fill from the case" | 1, 2 |
| `apps/docs/content/docs/clinicians/my-cases.mdx` | The facts line; "Asked for, no case yet"; short cases on the list. Agreed with the My cases thread first | 3, 9 |
| `apps/docs/content/docs/clinicians/mobile-app/index.mdx` | What the phone shows of the above | 2, 4, 10, 13, 15 |
| `apps/docs/content/docs/clinicians/exporting.mdx` | The new entries in the patient export | 8 |
| New: `apps/docs/content/docs/clinicians/anesthesia/drips.mdx`, `apps/docs/content/docs/clinicians/anesthesia/short-cases.mdx`, `apps/docs/content/docs/clinicians/anesthesia/asking-for-anesthesia.mdx` | One page each, marked Beta, with shots | 7, 10, 9 |
| New: `apps/docs/content/docs/admin/mission-anesthesia-settings.mdx` | The lead's page: who may open it, the four settings, the team, the editors and their History, the phone | 6, 6C, 13 |
| `apps/docs/content/docs/admin/anesthesia-settings.mdx`, `apps/docs/content/docs/admin/beta-features.mdx` | A link to the lead's page; the switch that lets leads edit two lists | 6, 6C |
| `apps/docs/content/docs/admin/missions.mdx` | The surgical lead; marking an anesthesia lead sends a notice | 14, 6 |
| `apps/docs/content/docs/developers/access-control.mdx` | The third marker and that it opens nothing; the lead's rights as a table | 14, 5B |
| `apps/docs/content/docs/leadership/roles.mdx` | Leads on a mission, in one paragraph | 11 |
| `apps/docs/content/docs/developers/offline-sync.mdx`, `apps/docs/content/docs/self-hosting/updating.mdx` | The new tables in the buckets; the one download | 5 |
| `apps/docs/content/docs/about/roadmap.mdx` | The row for "Anesthesia wanted" becomes the request (Phase 9, that one row). The rest: single writer | 9, 11 |
| `apps/docs/content/docs/clinicians/anesthesia/meta.json`, `apps/docs/content/docs/admin/meta.json` | Single writer | 11 |
| `apps/docs/content/docs/clinicians/doctor.mdx`, `apps/docs/content/docs/clinicians/triage.mdx` | Link only. The doctor page's "lead surgeon" (a care team's) stays as it is | 11 |
| `apps/docs/content/docs/clinicians/mobile-app/notifications-calls-dictation.mdx` | Unchanged unless Phase 12's result says to build | 12 |

The drugs plan lists its own pages. Every docs-touching phase runs the docs checks the docs app
defines, `node apps/docs/scripts/code-refs.mjs` among them.

## Demo note

Each seed row is added by the phase that first shows it (D25). All rows are made-up, follow the
rules in the sample file's header (every dose a cited number, no limit table picked), and get
seed ids so the nightly reset writes the same rows again.

| Phase | Seed rows | The reset, and a visitor's own copy |
| --- | --- | --- |
| 1 | One assessment on the sample case's patient, with the airway tick answered | Belongs to the patient: each visitor's copy of the chart has its own |
| 3 | One running case on today's Amman list, with rounds and no dose | Its times are set when the seed runs, so the line ages through the day. A visitor can chart on their copy |
| 14 | A surgical lead on the Amman mission | A marker: copied per visitor |
| 6 | The seeded doctor a visitor enters as is marked anesthesia lead of Amman; one seeded clinician holds Anesthesia and the kind "Nurse anesthetist" | The marker points at the visitor's own copy of that account, as the planner marker does. Settings a visitor changes are their own; the reset puts the defaults back |
| 6C | Three history lines on the organization's lists | The lists are blocked on a demo: the lines are the same for every visitor |
| 8 | A handoff on the sample case; a signed short case with no dose; a drip only if a rate can be cited (else none, and screenshots) | Belong to patients: copied per visitor |
| 9 | One open request, "later" | Belongs to a patient: a visitor can take it; the reset puts it back |

- **Cannot be tried on a demo:** the paper photo (uploads are switched off there), and saving the
  organization's lists.
- **Charting** needs the clinician entry and the phone; a visitor with admin rights reads
  everything on the web.
- A copy made before a deploy may not show a new seed row until it is made again. Review notes
  tell Kyle to use a private window. Whether the reset adds new rows to a kept copy was not found
  out.

## Coordinating with

| Other work | Where | What meets | Who goes first |
| --- | --- | --- | --- |
| **My cases** (on `main`, second round included; its lead answered a note on 28 Dec 2026) | [../../my-cases/README.md](../../my-cases/README.md) | Our mounts in its files, each named to that thread before the phase starts: one optional prop on `CaseRow` for a line under the row (Phase 3); one optional prop on `DayQueues` for a block under the anesthesia line (Phase 9); the phone card's `children` (Phases 4, 10); `gapsOf` and `kind` on a list item, "Copy settings from", one call in the roles route (Phase 5B); a third value in `MISSION_ROLES`, one block in the Cases dialog, one field on a rail person (Phase 14); one more call in its sweep (Phase 5B). Its lead's words: add facts "via a slot", keep Anesthesia settings in "its own file/table", and stay out of its second-round migration and its planning helpers. We do all three | My cases is on `main`; we ask before each mount. Our own code lives in new folders: `apps/web/components/anesthesia-list/`, `apps/web/components/anesthesia-settings/`, `apps/mobile/src/components/anesthesia-list/` |
| **My cases, the night of 28 Dec 2026** | [../../my-cases/contract.md](../../my-cases/contract.md) | Three small commits in its files, for D30 and D33: the two markers named in its two parameter queries that read `mission_roles`; the same in `canReadMission`; `kind` and `short_kind` in its four slim selects and in the phone's names for the list. Its rule that a marker is its own grant (D34) is untouched | Its lead agreed to all three that night. Each commit can be taken out by itself; if one breaks something of that thread's, ours is reverted, its code is not patched |
| **The sync rules' rewrite** (a write-up, nothing built) | [../../sync-rules-rewrite/README.md](../../sync-rules-rewrite/README.md) | The sync service warns that the style our rules are written in goes away in its next major version. Everything this round adds to the rules is in that style, the OR in brackets of D30 included; that write-up counts it | Nothing to order now. The rewrite comes after this round (its question S1). Until then the image stays pinned |
| **Availability** (a plan, not built) | [../../availability/README.md](../../availability/README.md) | **The surgical lead.** Kyle answered its AV7 on 28 Dec 2026: yes, per mission, optional, set beside the anesthesia lead in the mission's Cases settings and copied by "Copy settings from". It would let the marker enter time off for the mission's surgical members (AV8: members of their mission in their field only). Kyle's Q65 note asks for the lead to be visible. One marker, not two | Settled on 28 Dec 2026 with the My cases lead: Phase 14 builds the marker (a label, no right, the block in the Cases dialog, the labels file), and `MISSION_ROLES` and that dialog are this plan's to change for it. The availability plan is not being built now. It will read the marker later; its right to enter time off comes with that plan, with its own test |
| **Mission statistics** (a plan, not built) | [../../mission-stats/README.md](../../mission-stats/README.md) | Its "drugs by drug" for admins and planners and the drugs plan's "used" are one count over the same doses | Whichever starts first writes the function in that plan's folder; the other calls it. Its Statistics tab and our Drugs and Anesthesia settings buttons sit on the same mission row |
| **Programs** (groundwork on `main` since 28 Dec 2026; its screens are not built) | [../../programs/README.md](../../programs/README.md) | A program is a mission that does not end: per-mission settings, leads and the sheet work unchanged, and "a mission that is not completed" is always true for one. The word "mission" comes from one helper (`missionWord` in `packages/shared/src/org/workStyle.ts`); our labels file and pages take the word from it. Its groundwork added dark columns to missions and to the organization's profile, and moved the phone's membership reads onto `team_members` (`apps/mobile/src/utils/missionMembership.ts`). Our switch for leads (D22) is one more column on that same profile table | Programs went first. Phase 5's migration comes after the programs groundwork migration and takes the next free number on the day. We keep out of what the My cases lead has in hand there: `apps/mobile/src/hooks/useMissions.ts`, `apps/mobile/src/screens/user-profile/components/MissionEnrollmentSheet.tsx` and the programs README |
| **Consultation queue** (a plan, not built) | [../../consultation-queue/README.md](../../consultation-queue/README.md) | Two queues with requests. Its table is `consult_requests`; ours is `anesthesia_requests`. Different work, different rules, no shared table | Nothing to order. If both are on one screen one day, they stay two groups |
| **Kinds of care provider** (K2 web, K3 phone screens) | [../../clinician-roles/README.md](../../clinician-roles/README.md) and [the specialties plan](../../specialties-and-demo-entry/README.md) | The level line reads what K1 stores. That proposal's later "who may do what" screen could one day name who charts the record; a lead is not a kind and no kind makes a lead | The level fills in as K2 and K3 let people state a kind. The page never says a person was checked |
| **"Anesthesia wanted"** (A1, A2) | [The specialties plan](../../specialties-and-demo-entry/README.md) | Kyle chose the request (Q68). Phase 9 rewords the section, the rows A1 and A2, the Start here step and the roadmap row, and must keep one heading's text for a test | Phase 9, after a note to that plan's lead |
| **The cutover** | The same plan; its own branch and a draft pull request, planned again now that My cases is on `main` (Q58) | The sync rules; `SPACE_TABLES` | Either order. This plan never spells a stored account word and never names the two old columns: it uses `isClinician()`, `account_is_clinician()` and the specialties module (`apps/web/lib/specialties/read.ts`). If the cutover is in review when Phase 5 is ready, the leads agree the order: two sync changes in one week are two downloads |
| **MedGemma** (a plan; greyed buttons on `main`) | [../../medgemma/README.md](../../medgemma/README.md) | Nothing. No part of this round asks a model for anything | Nothing to order |
| **MedEvac's audit trail** (an older document) | `docs/features/medevac/audit-trail.md` | Nothing shared. Our histories (list changes, request events) are tables of their own | Nothing to order |
| **Versions and What's new** | [plan.md](../../versions-and-whats-new/plan.md) | `CHANGELOG.md` | Lines under `[Unreleased]` only. Phase 5's upgrade note names the sync change (its F7). The data shape number is that plan's |
| **Sessions and real sign-out** | [plan.md](../../sessions/plan.md) | None | New routes use the session helpers that exist. The drugs plan's page outside sign-in uses none of them |
| **Design system and the typography sweeps** (on `main`) | [README.md](../../design-system/README.md) | New screens only | Use the `ui` components, type roles and theme colours that are on `main` the day a phase starts. Greyscale; status colours conventional; colour never the only carrier |
| **Interactive demos** | `docs/features/interactive-demos/handoff.md` | The seed | The demo note above is what that work can build on |

## Risks

| Risk | What limits it |
| --- | --- |
| An older phone build takes over a case with a running drip and does not show it | The Phase 7 build goes out before anyone charts a drip; the upgrade note says so. Look at this again before outside testers: by then the versions plan's window should make old builds say "update" |
| A worked-out drip figure reads as the app's advice | Off by default; shown only beside a field a person fills; one tap to take it; the entry says `taken`; no figure for a rate per kg |
| Readings on a list read as monitoring | Always with their age; no colour, no sort, no alert; only to people who can open the record; a lead can switch them off |
| Two threads in the same files | Our code in new folders; each mount in My cases' files is one prop, one block or one line, named to that thread before the phase starts |
| A draft clinical list is taken as checked | "Draft, not yet checked by a clinician" on every one: short-case kinds, request reasons, destinations, the short Missing list, minutes between recovery rounds, the ten minutes before a request is passed up |
| The lead's rights grow by accident | A guard test: the marker gives planning of anesthesia people (My cases), the settings of its missions, and two lists only while the admin's switch is on. Nothing else. The surgical lead gives nothing |
| A lead on one mission changes a list every mission uses | Off until an admin switches it on; every change kept with before and after; admins told; the limit table and clearances never included |
| A label reads as a rank the app enforces | A label says who an admin marked. The docs say it opens nothing for the surgical lead and exactly what for the anesthesia lead |
| Review stops slow the phone | Phases with no web twin do not wait. Honing phases are short and have no file |
| Before outside testers or a store submission | Look again at: the worked-out drip figure; readings on the Theatre list; the page for local staff in the drugs plan. Regulatory questions are not blockers while Kyle is the only tester |

## Decided by the plan, say if you disagree

- The lead's page is built on the web, honed, then built for the phone (D4, D24).
- Four settings, as listed in D3. Short cases, requests, paper photos, key facts and "Given in
  theatre" have no switch of their own.
- Minutes between recovery rounds is the lead's choice, default 15. It was on the list for an
  anesthetist; a lead is the nearest person to one a mission has.
- The airway mark on the list is a tick a person gives on the assessment, never worked out (D6).
- A figure for a drip is worked out only for a plain amount per hour or per minute (D7).
- Drips are not counted by the local anesthetic check in this round (D19).
- A short case is always started now. "Later" is a request (D9).
- A case's kind never changes after it is made. A short case never moves the patient's status.
- Taking a request puts the taker on the care team, in the role My cases gives an anesthesia
  provider (`careTeamRoleFor`).
- A request can be made only with a connection in this round.
- A "now" request is passed up after ten minutes, once (D26). The ten is a draft.
- "Fill from the case" writes plain text and keeps no link (D11).
- The Emergency manual row is on four tabs and the short case's screen, not on the sideways page
  view, and not on the web (the web has no copy of the manual).
- The working words are "Anesthesia lead" and "Surgical lead" until Kyle has seen them (D20).
- Builds reach Kyle's phone in three groups (D29). The lead may regroup.
- Only a member of a mission can be its surgical lead. The marker opens nothing (D21).
- The list-edit switch is one for the organization. It covers the drug list and the templates.
  With it on, any anesthesia lead of a mission that is not completed may edit (D22).
- An admin's change to those lists is written to the same history as a lead's (D23).
- The request's reason has no free note beyond 80 characters under "other", because the queue is
  seen by everyone on the mission's list.
- The five sources go on the docs' sources page as research we read, apart from the works the app
  ships. No picture of the Epic tip sheet is copied (it carries Epic's notice).
- No drip is seeded on the public demo without a cited rate.
- Phase 5 starts now, before Kyle has seen any of the screens its tables serve. If honing later
  needs a column, that is a second additive migration and a second download; while he is the only
  tester that is cheap.

## Where this plan reads Kyle's answers differently from the lead

The first pass's differences were settled by his answers: the airway tick, who sees the list's
facts (Q69), the request over the tag (Q68), the lead as a marker (Q65). This pass:

| Point | The lead's reading | This plan | Why |
| --- | --- | --- | --- |
| The surgeons' word | "Lead surgeon" unless the code or docs already use another | "Surgical lead" | The app and the docs already use "lead surgeon" for the lead of one patient's care team (F27). The availability plan already wrote "Surgical lead" for this very marker, and Kyle has answered that question under that word |
| "A label only" | A third marker that gives no right | The same, and only a member of the mission can hold it | Any marker row brings the mission's case list to that account's phone. Keeping it to members means the label truly opens nothing |
| The switch's phase | Its phase pushes alone, with the guard test | The right and its guard test go out alone in Phase 5B with the other rights; the switch's screens are Phase 6C | One push for everything that changes who may do what; the screens then have nothing to prove about access |
| What the admin sees after a lead's change | "who changed what, when; a notice … or a line in a history" | Both: a history table and one throttled notice | The list rows keep only the last changer, so without a table nobody could say what a drug was before |
| "Every web phase … before its phone twin" | Reorder so web comes first wherever both exist | Done where both exist. Charting a drip, the short case's screen and the manual row exist only on the phone: they do not wait, and Kyle sees them as screenshots and a recording | The record is charted on the phone and read on the web. The web's part of drips (Phase 8) does get a review stop |
| Seed for the review stops | Move each seed need to the phase that first shows it | Done, with two limits said plainly: no drip is seeded without a cited rate, and the running case ages through the day | A made-up rate on a public server would read as an example; the reset is nightly |
| "Needed" in the drugs plan | A list of names a person confirms, from planned cases and their templates | A list a person ticks; planned cases are not read at all | A planned case names no template until it starts (F29) |
| Phase 5 | One phase, larger | Split into 5 (migration) and 5B (routes and rights) | Four more tables and a switch arrived with the answers |
| "Used on this mission" | Already in Phase 6 | Moved to the drugs plan's first phase | It is first shown there, and that phase can start now |
| Numbers on the drugs sheet (Q72), third pass | "say exactly which sums and comparisons exist"; the question's own example was "needed 40, on site 20" and sorting by what is short | One comparison ("short by", on one row), a filter for it, no sum, and no sorting by a number | Rows are in different units, so ranking 20 ampoules above 3 bottles would compare what cannot be compared. "Used" is in the dose's unit and is never taken off what is on site |
| The sheet's columns, third pass | The Phase 5 worker was told the two amount columns are real fields now | Six more columns: a needed number and note, and who and when for each of the two parts | "Needed 40, on site 20" needs two numbers, and a number must show its age on a phone with no connection. The rows reach phones, so a column added later is a second download |
| The programs groundwork, third pass | In flight | On `main` already, with its migration | Seen in the merged tree |

Everything else in the lead's readings is taken as written.

## Open questions

None. Q71 to Q73 were answered on 28 Dec 2026; they are in [Decisions from Kyle](#decisions-from-kyle). Wording and
layout questions wait for the review stops, with screenshots.

## Could not find out

| What | Why it matters | How it gets answered |
| --- | --- | --- |
| The exact clicks on the demo for each review stop | The lines in the phase files are the intent, not a tested path | Each web phase's worker writes them from a real run |
| Whether a visitor's kept copy gets new seed rows at the reset | What Kyle sees in a browser that already has a demo account | The first seed-changing phase tries it; until then, a private window |
| Which address the demo is on for Kyle's link | The lead's review note | The lead |
| Whether My cases clears a person's markers when they leave a mission | A surgical lead who has left | Answered on the night of 28 Dec 2026: it does not; a marker row stays until an admin takes it away (D34). For a label that matters to nothing (D30) |
| How My cases' sweep is started | The request's one second notice rides it | Phase 5B reads it before building on it |
| A rate that can be cited for a seeded drip | Whether Kyle sees a drip on the demo or on screenshots | Phase 8 looks in the source the sample already uses |
| Whether the Watcher and Summary tabs scroll as one view | Where the manual row goes on them | Two screenshots per tab in Phase 2A |
| Why dictation felt shaky to Kyle | F23 is from the code, not from use | Phase 12 starts by asking him and trying it on an iPhone |
| Which phone builds are in use on each server | Who is affected by the one download | The lead, on the day (`push_devices.app_version`) |
| Whether another plan's migration (mission statistics, availability, the cutover) lands near Phase 5 | Two downloads. The programs groundwork migration is on `main` already; Phase 5 comes after it | The leads agree the order |

## Rules for agents working on this

- Read the root and per-app `CLAUDE.md` files first; never edit one. pnpm, generated Drizzle
  migrations, docs travel with the code.
- One phase per branch, off `origin/main` on the day, upstream unset, pushed by name.
- Never propose a dose, a rate or a total; never convert a unit; no alarm, no sound; a template
  charts nothing and holds no dose; entries are struck, never deleted; one device charts a case at
  a time.
- Do not change a number, a rounding rule or a sentence of
  `packages/shared/src/anesthesia/localAnestheticLimits.ts`.
- Everything new in the record carries the Beta words from `packages/shared/src/beta-features/betaNotes.ts`
  and shows only while the feature is on. Every clinical list is marked with `DRAFT_LABEL`.
- A kind of care provider is a label, never a right. No screen, notice or page says "licensed",
  "verified", "certified" or "qualified to" about a person.
- A lead is a mark on a person for one mission. Never write "user type" or "account type" for
  it. Never spell a lead's label in a screen: read the labels file.
- Never spell a stored account word or name the two old specialty columns: `isClinician()`,
  `account_is_clinician()`, the specialties modules.
- Only Phase 5 changes a table that reaches phones, a sync rule or the phone's schema. Never write
  a migration number in a plan or a commit.
- Only Phases 5B and 14 change who may do what. A phase that finds it needs a new right stops and
  tells the lead.
- A rule never asks whether a person holds a marker. It names the marker, and for this round's
  rights it also asks for current membership and a mission that is not completed (D30, D32).
- Before touching a file under `apps/web/components/my-cases/`, `apps/web/lib/my-cases/`,
  `apps/mobile/src/components/my-cases/` or `packages/shared/src/my-cases/`, tell the lead; keep
  the edit to the mount point named in the phase file.
- A new route under `/api/anesthesia` needs its demo policy rule. A seed change needs a new
  `SEED_VERSION` and a line on what it does to the reset and to a visitor's copy. A new table
  needs `demo_space` and a place in `SPACE_TABLES`, unless the phase file says why not.
- A web phase with something to see hands the lead a review note. A phone twin does not start
  before its web phase's B.
- English only. Made-up patients only. Greyscale, the existing `ui` components.
- No commands the approval layer flags; scripts in files; `git commit -F`.
- No string of 32 or more random-looking characters anywhere.
- New edge cases go into the tables above in the same branch.

## Tracking

As of 2 Jan 2027, read from `origin/main` (2ccb74bb) and its history. TestFlight 1.0.154 (155)
was cut from `main` on 1 Jan 2027, after Phase 13: the rows dated later than that are not in it.

| Phase | Status |
| --- | --- |
| Plan | Third pass written 28 Dec 2026, additions that night (D30 to D35). Questions Q56 to Q89 are answered |
| 0 Groundwork | **On `main`** since 28 Dec 2026, with Phase 1 |
| 1 Web read-only | **On `main`** since 28 Dec 2026 |
| 5 Migration, sync, contract | **On `main`** since 28 Dec 2026 |
| 14 Leads visible, web | **On `main`** since 29 Dec 2026 |
| 5B Routes and rights | **On `main`** since 29 Dec 2026 |
| 6 Settings page, web | **On `main`** since 29 Dec 2026 |
| 3 List facts, web | **On `main`** since 29 Dec 2026 |
| 2A Emergency manual row | **On `main`** since 29 Dec 2026 |
| 2 Phone read-only | **On `main`** since 29 Dec 2026 |
| 15 Leads visible, phone | **On `main`** since 29 Dec 2026 |
| 8 Web record | **On `main`** since 29 Dec 2026 |
| 4 List facts, phone | **On `main`** since 29 Dec 2026 |
| 9 Web request and list | **On `main`** since 29 Dec 2026 |
| 6C Switch and editors | **On `main`** since 29 Dec 2026 |
| 7 Phone drips and After | **On `main`** since 1 Jan 2027 |
| 10 Phone: requests | **On `main`** since 1 Jan 2027 |
| 10 Phone: photo of a paper record | **On `main`** since 1 Jan 2027 |
| 14B Honing: the words | **On `main`** since 1 Jan 2027: the badge reads "In review", and a mission's marks read "Head of anesthesia" and "Head of surgery" (Q81, Q82). Where a file of this plan says "(beta)", "the Beta line" or "anesthesia lead", it means these words |
| The assessment on the phone | **On `main`** since 1 Jan 2027. Not a phase of this plan as it was written; added on 1 Jan 2027. Its date and time wheels and the triage mark on the phone followed on 2 Jan 2027 |
| 13 Settings page, phone | **On `main`** since 1 Jan 2027 |
| The mission of a case started from a chart | **On `main`** since 1 Jan 2027; a short case asks the same since 2 Jan 2027. Not a phase of this plan as it was written: a case started from a chart had no mission, so no mission's settings reached it |
| 10 Phone: short case | **On `main`** since 2 Jan 2027 |
| 1B, 3B, 6B, 8B, 9B Honing | Not run as phases of their own |
| 11 Docs pass | **Written** on `feat/anes2-docs`, 2 Jan 2027: the docs pages, these tables, and three sentences in the app. Not on `main` until the lead merges it. Pictures that still showed the Beta badge and had no picture of today's screens to replace them are taken out and owed |
| 12 Voice experiment | Not built. Not started |

Beside this round: [Drugs on a mission](../drugs-on-a-mission/README.md), whose first phase
(DR1) is on `main` since 1 Jan 2027.

Next task: none is given out. Phase 12 is an experiment and waits for Kyle's word. The
pictures owed by Phase 11 need a local stack and a simulator.
