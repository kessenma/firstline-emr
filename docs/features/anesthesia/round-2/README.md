# Anesthesia record, round 2: the work order

Status: a plan, 28 Dec 2026. Nothing here is built. Written on `anesthesia-gaps-plan`, which starts
from `origin/feat/my-cases` at 82a15dd6, because My cases changes the ground this stands on and is
not on `main` yet (Kyle, Q57). Building starts once My cases is on `main`.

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
| [../../my-cases/README.md](../../my-cases/README.md) | My cases, written "MC D16" here. Its second round: [next.md](../../my-cases/next.md) |

F and D numbers in this file are this file's own.

## Goal

Close the gaps the five sources showed, in the order that costs phones the least: first what can be
read from rows that already exist, then one database change for everything new, then the screens.
Give each mission's anesthesia lead a page for the few choices that differ between missions.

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
- Only admins can change anything about the record, for the whole organization (F11).

## Decisions from Kyle

The anesthesia board, 28 Dec 2026. His words are in the lead's notes; this is the short form.

| Q | Decision |
| --- | --- |
| Q56 | In: drips; a short kind of case; after the case; "Given in theatre"; the assessment's key facts on the open case; anesthesia facts on the Theatre list; the procedure note filled from the case; a photo of a paper record. Not now: supervisor present, "seen again today, no change", rhythm, glucose, blood unit number and second checker. Also: a **lead for anesthesia who is not a full admin**, who sets the toggles on a settings page the admin sends them, with defaults when nothing is set, the mission's team in an accordion and each person's level as a second line. And: the five links go on the docs' sources page |
| Q57 | Plan now against the My cases branch; build once My cases is on `main` |
| Q58 | The cutover is done before 1.0.0 as one clean break, planned again once My cases is on `main`; a pull request that can be parked is fine. Not part of this work order |
| Q59 | A short kind of case on the same record: one screen, no checklist pauses, a shorter Missing list, shown on the Theatre list. Note: voice notes like the patient notes on the phone would be good; that was "shaky at best" and hard to test |
| Q60 | A request on the patient: a reason from a short list, now or later; it shows in Needs anesthesia; "now" sends one notice; who took it is kept |
| Q61 | The person types the total at stop; the app shows each rate and how long it ran. Note: "maybe a combination" with the option where the app works the total out; unsure whether that is a personal setting or the lead's |
| Q62 | Yes: a read-only "Given in theatre" list on the chart. Note: he is thinking about which drugs are available, needed and used on a mission, the admin's medication orders, and a secure page for local staff to report what the clinic has |
| Q63 | Time since the start, who is charting, how many things are missing, marks from the assessment, and the last charted round with its age. "More is better" |
| Q64 | A row on the open case's own screen that scrolls with the page. Never fixed |

## Outcome we want

- An anesthesia provider charts a drip in three taps and types its total at the end.
- A block on the ward or airway help in the emergency room gets a record on one screen.
- At the end of a case the record says where the patient went and who took over.
- A ward nurse opens the chart's Medications and sees what was given in theatre.
- Whoever opens a case sees the ASA class, the airway findings and the history that was ticked.
- The Theatre list shows, for a running case, how long it has run, who charts, how much is
  missing, and the last round with its age.
- A surgeon fills the procedure note from the case with one tap and edits it.
- A mission's anesthesia lead opens one page, sees the team, and sets four things.

## Non-goals

- A new account type (MC non-goal: "A new account type. Planner and anesthesia lead are markers
  per mission."). The lead is that marker with one more right (D1).
- A proposed dose, a proposed rate, a converted unit, an alarm, a sound, a colour that judges a
  value. Unchanged from plan D9.
- Any change to `packages/shared/src/anesthesia/localAnestheticLimits.ts`.
- Stock keeping. What a mission has, needs and used is described in
  [Drugs on a mission](#drugs-on-a-mission-what-is-there-what-is-needed-what-was-used); only its
  read-only "used" part is built here.
- The cutover (Q58), the kinds' screens (K2, K3), the items that wait for an anesthetist.
- Planning a short case for a later day. A request with "later" stands in for that (D9).
- A phone version of the lead's settings page (D4; Q70 asks).

## Findings that shape the plan

Read on the base, 82a15dd6. "MC round 2" means `origin/feat/my-cases-s2` at 3a72cd7f (its contract)
and the two web branches beside it.

What moved on 28 Dec 2026 while this was written (fetched before the push):

- `origin/feat/my-cases` did not move.
- `origin/main` went from a6d935cc to fa8dae88: 37 commits, the typography sweeps. They restyle
  12 phone files under the chart's medications and notes folders that this plan names. None was
  renamed, and every path named here that is on `main` is still there.
- My cases round 2 went on: its server branch is at 20d847f8 with its migration, `team_members`,
  `started_at` and `ended_at`, and the `case_list_mission` bucket; the web branch has the queues
  in a file of their own (DayQueues.tsx). The names F14 and F15 quote still hold there.

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The open case's header shows initials, weight with its date, allergies, technique and elapsed time. Nothing from the assessment | `apps/mobile/src/components/patient-chart/anesthesia/CaseHeader.tsx`; web: `caseHeader` in `packages/shared/src/anesthesia/webRecord.ts` | Key facts are one more line, read from the newest assessment that is not struck (`newestAssessment`) |
| F2 | The assessment has no "difficult airway" field. It has 4 airway items (`AIRWAY_ITEMS`: Mallampati, mouth opening, neck movement, teeth), 13 history items (`HISTORY_ITEMS`) and an ASA class. The item keys inside `airway` are the screen's to define; the server stores the object as sent | `packages/shared/src/anesthesia/webAssessment.ts`; [../contract.md](../contract.md) | A "difficult airway" mark would have to be worked out from Mallampati, which is the app judging a finding. D6 adds a tick a person gives instead. No migration |
| F3 | After "Anesthesia end": a handover summary (`handoverSummary`), rounds every 15 minutes (`RECOVERY_ROUND_INTERVAL_MIN`, a draft), a note with "Any complication?" stored as an event of kind `recovery_note`. No destination, no receiver | `apps/mobile/src/components/patient-chart/anesthesia/AfterView.tsx`, `apps/mobile/src/utils/anesthesia/after.ts` | D8 |
| F4 | A dose (`CaseDose`) has drug, strength, dose, unit, route and one time. The first plan's sketch named "rate and stop time for a drip" on `case_doses`; neither was built. No file of the record names a drip or a rate | `packages/shared/src/anesthesia/types.ts`; `apps/web/db/schema/anesthesia.ts` | D7: drips get their own entry table |
| F5 | Every case has the three checklist pauses in its template and the full Missing rules (`missingList`). A case started by the record has no planned day (`planned_on` null) | `packages/shared/src/anesthesia/missing.ts`; [../../my-cases/contract.md](../../my-cases/contract.md) | D9: a `kind` on the case, a shorter Missing list, the day set at creation |
| F6 | A procedure note holds `attendingPhysician`, `procedureName`, `diagnosis`, code lists, `notes` and `plan` (`ProcedureNoteContent`), stored as JSON. Plan D14 (the note reads the case) was never built | `packages/shared/src/patient/note-types.ts`; `apps/web/components/patient-chart/PatientNotes/forms/ProcedureNoteView.tsx`; `apps/mobile/src/components/patient-chart/notes/forms/ProcedureNoteForm.tsx` | D11: text is filled into fields that exist. No new key, no migration |
| F7 | The chart's Medications area holds prescriptions and requests for unavailable medications, on web and phone. Doses of a case are sent to phones in 2 of the 21 sync buckets (`anesthesia_record` for triage and admins, `chart` for each chart a clinician holds) | `apps/web/components/patient-chart/Medications/MedicationsView.tsx`; `apps/mobile/src/components/patient-chart/medications/MedicationsView.tsx`; `apps/powersync-server/config/sync-rules.yaml` | "Given in theatre" is a read of rows a phone already has for the charts it holds. No copy (D10) |
| F8 | A chart's photos are `patient_media` rows with a `source` (`PATIENT_MEDIA_SOURCE`: `upload`, `video_call`, `import`). Uploads go through one service and one set of file rules; guard tests fail on an upload that goes around them. The phone queues photos taken offline. Uploads are blocked on a demo. Viewers exist on both sides | `apps/web/db/schema/patients.ts`; `apps/web/app/api/patient/[id]/upload-photo/route.ts`; `apps/web/lib/storage/fileRules.ts`; `apps/web/lib/demo/uploadGate.ts`; `apps/mobile/src/components/patient-chart/media-gallery/hooks/useQueuedPatientPhotos.ts`; `apps/web/components/ui/MediaViewer.tsx`; `apps/mobile/src/components/ui/FullScreenMediaViewer.tsx` | D12: one new column and one new source value. No new upload route, no new viewer |
| F9 | A Theatre list row shows order, patient initials and record number, operation, people, gaps and a status chip. The web row takes an `actions` slot; the phone's card takes `children`. MC round 2 rewrites the web row and adds day, week and month boards. The list's rows come slim (`case_list`), without the charting person or any entry | `apps/web/components/my-cases/CaseRow.tsx`; `CaseCard` in `apps/mobile/src/components/my-cases/parts.tsx`; `packages/shared/src/my-cases/api.ts` | D13: the facts come from a route of our own and plug into the row through one slot, after MC round 2 |
| F10 | **Needs anesthesia** lists cases with no anesthesia provider. MC's README already expects patients tagged "Anesthesia wanted" there "once that tag exists". That tag (specialties plan, A1) is not built: the only code that names it is one Start here line, and the docs' roadmap page lists it as planned | `anesthesiaQueueTitle` in `apps/web/components/my-cases/caseListView.ts`; `apps/web/components/start-here/startHere.ts`; `apps/docs/content/docs/about/roadmap.mdx`; [the specialties plan](../../specialties-and-demo-entry/README.md) | D14: the request is its own row and feeds the queue |
| F11 | Planner and anesthesia lead are markers per mission (`mission_roles`, `MISSION_ROLES`), set by an admin (`POST /api/my-cases/roles`). The lead plans anesthesia people and nothing else. Mission case settings are admin-only and live in a dialog of the admin dashboard, on the web only | `apps/web/app/api/my-cases/roles/route.ts`; `packages/shared/src/my-cases/api.ts`; `apps/web/app/api/my-cases/settings/route.ts`; `apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx` | D1, D2, D4: the lead gets a page outside the admin dashboard and one table they may write |
| F12 | The record's lists (`drug_list`, `case_templates`, `la_limit_tables`), the clearance setting and the Beta switch are one per organization, changed by admins, blocked on a demo | [../contract.md](../contract.md); `apps/web/components/adminDashboard/sections/beta-features/anesthesia/AnesthesiaSettingsView.tsx` | D3: they stay so; the lead's page shows them read-only |
| F13 | **Kinds of care provider (K1) are on `main`, server only.** The catalogue has six kinds; accounts carry a kind and a training stage (`qualified`, `in_training`, `student`); sign-up, admin create-user and profile requests accept them. No screen asks for them or shows them (K2 web and K3 phone are not built), and no sync rule sends them to phones. On a real server everyone reads "Not stated"; on the demo, seeded staff carry a kind | `apps/web/db/schema/providerKinds.ts`; `apps/web/lib/providerKinds/statement.ts`; `packages/shared/src/user/providerKinds.ts`; `apps/web/lib/providerKinds/label.guard.test.ts` | The "level" line on the lead's page reads these on the server. It will say "Not stated" for most people until K2. A kind is a label, never a right: our route joins the guard's list as a display-only reader |
| F14 | Mission membership is an array on the account today. MC round 2 moves it into `team_members`, behind one module, with a guard test against new readers of the array | MC round 2 contract, "Mission membership (Q24)" | The team list on the lead's page reads that module. It waits for MC round 2 |
| F15 | MC round 2 adds `started_at` and `ended_at` to the case, sends both in the slim list, and syncs the list by mission membership (`case_list_mission`) | MC round 2 contract, "Case times and durations", "Sync (round 2)" | "Time since the start" needs no column of ours. Our sync lines are written after theirs |
| F16 | Notices go out through one service; My cases adds the category `case_list` with its own user switch and quiet hours (`sendCaseNotice`) | `apps/web/lib/my-cases/notices.ts`; `apps/web/lib/NotificationService.ts` | The request's "now" notice and the lead's notice use that category. No new user setting |
| F17 | The phone's open case: a fixed frame (the Beta line, a header with initials and operation, tabs, strips), then one scrolling view per tab. On the Now tab the first scrolling row is the case header | `apps/mobile/src/screens/anesthesia/AnesthesiaCaseScreen.tsx`; `apps/mobile/src/screens/anesthesia/anesthesiaScreen.tsx`; `apps/mobile/src/components/patient-chart/anesthesia/NowView.tsx` | D15: the Emergency manual row is the first row inside the scrolling views, above the header. Seen on Now and After in the code; Watcher and Summary to confirm in the phase |
| F18 | The Emergency manual is a PDF inside the phone app, opened by one component. The web has no copy | `apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualEntry.tsx`; `apps/mobile/src/assets/stanford-emergency-manual/README.md` | Phone only |
| F19 | The printed page and the web's case view are drawn from one view model (`caseView`); the export sends whole records (`serializeAnesthesia`) | `apps/web/components/patient-chart/anesthesia/AnesthesiaPrintSheet.tsx`; `apps/web/lib/anesthesia/export.ts` | New entries join the view model once and reach screen, print and export together (Phase 8) |
| F20 | The lists that name tables one by one: backups (`ANESTHESIA_BACKUP_TABLES`, `SERVER_ONLY_BACKUP_TABLES`), demo spaces (`SPACE_TABLES`, 33 tables), the demo reset (`WIPE_TABLES`, `KEEP_TABLES`), the test-account removal plan (`TABLE_DECISIONS`, `AUTHORED_CASE_TABLES`, `FILE_COLUMNS`), the upload routes of the phone (`UPLOAD_ROUTES`) | `apps/web/lib/backup/tables.ts`; `apps/web/lib/demo/spaces.ts`; `apps/web/lib/demo/resetPlan.ts`; `apps/web/lib/testAccounts/removalPlan.ts`; `apps/mobile/src/services/powersync/uploadRoutes.ts` | The checklist under [Data model](#data-model) |
| F21 | The chart access record writes who opened which chart (`chart_access_log`: open, export, look, look-ended, delete). It does not record reads of single sections | `apps/web/db/schema/chartAccess.ts`; `apps/web/lib/patient/chartAccessRecord.ts` | Nothing new is recorded for "Given in theatre" (it is inside an opened chart). The list facts are read without opening a chart: D13 keeps them to people who could open the record anyway |
| F22 | The data shape is one number (`DATA_SHAPE`, 1) and the window around it (versions plan D3) is not built yet. A change to the sync rules makes every phone download again (its F7) | `packages/shared/src/user/dataShape.ts`; [the versions plan](../../versions-and-whats-new/plan.md) | One migration, one sync change, in one phase (D16) |
| F23 | Dictation on the phone: three ways on a note (Guided, Hands-Free, Smart). Speech comes from a native module: Apple's recognizer on the iPhone, nothing yet on Android. Hands-Free is a fixed flow over the four fields of a procedure note. Two test files touch dictation, neither the engine nor the flow | `apps/mobile/src/native/NativeSpeechRecognition.ts`; `apps/mobile/src/components/patient-chart/notes/voice-dictation/useHandsFreeDictation.ts` | Likely why it felt shaky and is hard to test (read in the code, not tried): one platform, a flow tied to one form, and nothing that can be run without a phone and a voice. Phase 12 is an experiment with a written result |
| F24 | A case planned on the list has no staffing mode and no monitors until it starts. The web reader and the phone's row reader each fill in defaults their own way | `packages/shared/src/anesthesia/webRecord.ts`; `apps/mobile/src/utils/anesthesia/rows.ts` | Phase 0 gives every reader one helper |
| F25 | Medication orders ("Request for Unavailable Medications") are per patient, with the medicine as typed text, and an admin view lists them all (the admin docs page: "for pharmacy and procurement"). A pharmacist's page behind a prescription's code exists, with a gate that issues a cookie. Missions can hold attached files | `apps/web/db/schema/medOrders.ts`; `apps/web/components/adminDashboard/sections/med-orders/MedOrdersView.tsx`; `apps/docs/content/docs/admin/clinical.mdx`; `apps/web/app/api/rx-order-qr-code/pharmacy/[uuid]/unlock/route.ts`; `apps/web/lib/rx-access-gate.ts`; `apps/web/db/schema/missionAttachments.ts` | The ground for [Drugs on a mission](#drugs-on-a-mission-what-is-there-what-is-needed-what-was-used) |

## Architecture decisions

| # | Decision | Reason | Not chosen |
| --- | --- | --- | --- |
| D1 | **No new account type. The anesthesia lead marker gains one right:** to read and change the Anesthesia settings of the missions they lead. Admins may too. Nothing else changes for the lead: no admin page, no chart they could not open before | Q56; F11. Every rule in the code asks "clinician or not"; a third type would need an answer in each. A guard test holds that the marker gives exactly this and what My cases already gives | A "lead anesthesia" account type (Q65 asks Kyle to confirm) |
| D2 | **One new table, `mission_anesthesia_settings`,** one row per mission key, like `mission_case_settings`. No row means the defaults | The lead may write this table and must never write My cases' settings; two tables keep the two rights apart, and My cases' table is being changed right now | Columns on `mission_case_settings` |
| D3 | **Four settings, no more.** (1) Drip totals: show a worked-out figure, off. (2) Theatre list: show the last round, on. (3) Minutes between rounds in recovery, 15 (a draft). (4) Where patients go after a case: the built-in draft list, which the lead can shorten or add to. Everything else in this round is simply on with the Beta feature. The drug list, the templates, the limit table, the clearances and the Beta switch stay one per organization and admin-only; the page shows them read-only with "Ask an admin of {organization} to change these" | Q56 ("defaults if not set"); a setting only where missions differ. Per-mission drug lists would be a second copy of every list | Letting the lead edit the organization's lists, or lists per mission (Q66 asks) |
| D4 | **The settings page is a web page of its own,** outside the admin dashboard, reached from a notice, from the Theatre list, and from the mission's row in the admin dashboard. It shows the four settings, the read-only block, and the team in an accordion: people holding the Anesthesia specialty first, each with a second line for their level (kind and stage, or "Not stated"). On the phone the notice opens a short read-only screen with the settings in force and the page's address | Q56; F11 (My cases' mission settings are web only too); F13 (phones do not hold kinds) | A full phone page in this round (Q70 asks) |
| D5 | **Marking someone as lead sends them one notice** that opens the page: "You are the anesthesia lead for {mission}. Open Anesthesia settings to choose how the record works there." Only while the Beta feature is on. Taking the marker away sends nothing | Q56 ("send the settings page to them"); F16 | A notice on every settings change |
| D6 | **Key facts are read, never worked out.** One line on the open case from the newest assessment that is not struck: the ASA class as recorded, each airway finding that is not "normal" or "nothing to note" in the form's own words, and the history items ticked yes. A new tick on the assessment form, "Airway expected to be difficult: yes / no", stored inside `airway`, is what the Theatre list's airway mark shows. No assessment: "No assessment". | Q56, Q63; F1, F2. The app shows what a person recorded and judges nothing | A mark worked out from the Mallampati class |
| D7 | **A drip is a set of entries in its own table, `case_infusion_steps`:** start (drug, rate and unit as typed), rate change, stop. At stop the total is a field the person fills. The screen always lists each rate and how long it ran. With the mission's setting on, a worked-out figure shows beside the field and one tap takes it; the entry keeps whether the total was `typed` or `taken`. A figure is shown only when the rate's unit is an amount per hour or per minute from the form's own list; for anything else (a rate per kg) the screen says it is not worked out. Nothing is converted, no rate and no total is proposed before a person types a rate | Q61; F4; entries are never edited, so a rate change must be its own entry | Columns on `case_doses`; a per-user setting (one record must read the same whoever charts it, and charting passes between people) |
| D8 | **After the case is an entry, `case_handoffs`:** where the patient went (from the mission's list), an optional note, who took over (an account or a typed name) and their role as typed. A wrong one is struck and replaced like any entry; after signing it is an addendum | Q56; F3; the sources' "disposition changed" case is our addendum | Columns on the case (a signed case does not change); an event with free text (cannot be counted or linked to a person) |
| D9 | **A short case is a `kind` on the case, set at creation and never changed.** It is made running, through the record's own route, with today as its day so it shows on the Theatre list. One screen: what kind, where, doses, drips, optional rounds, a note, finish, sign. No template, no checklist pauses, no monitors question. Its Missing list is short (draft): no start or end time, no dose for a block or a sedation, no note. It never moves the patient's status and never needs a surgeon. A block charted there goes through the limit check like any dose | Q59; F5. Made through the record's route, not the list's, so a provider is never stopped by a mission's planning style | A second record type; converting a planned operation into a short case |
| D10 | **"Given in theatre" is a read.** A list on the chart's Medications area, under prescriptions and medication orders: case day, drug, dose and unit as typed, route, time. A struck dose is not shown. Stopped drips show as "drip, {total} over {time}" once drips exist. Nothing is copied into prescriptions or orders, and nothing is sent to OpenEMR | Q62; F7 | Copying doses into a medication table |
| D11 | **"Fill from the case" writes text into the procedure note's own fields:** the operation into Procedure Name when that is empty, and a block of lines into Notes (day and times, technique, ASA class, surgeon and anesthesia by name, blood loss and fluids in, as charted). The surgeon edits it like any text. The note keeps no link to the case | Q56; F6. A signed note must not change when the record gets a late entry; old phones and exports read the note unchanged | A live link; new keys in the note's JSON |
| D12 | **A paper page is a chart photo that names its case:** `patient_media.case_id` and the source `anesthesia_paper`. It uses the upload, the offline queue and the viewers that exist. The record lists its pages with who added them and when; adding one after signing is allowed and shown with its time | Q56; F8 | A new upload route or a new files table |
| D13 | **Theatre list facts come from the record through one function and one route of ours, and plug into My cases' row through one slot.** Time since the start, who is charting, the count of Missing lines, the ASA class when 4 or higher and the airway tick, and the last round with its age ("14:05 · 118/72 · 76 · SpO2 98 · 6 min ago"). The age is always beside the values, no colour judges a value, nothing alerts. A person sees the facts of a case only when they could open that case's record today; otherwise the row is as it is now. The phone works them out from the rows it holds and asks the route for the rest when online | Q63; F9, F21. "More is better" is kept for what is shown; who sees it follows the record's own read rule, so no access changes | Showing the facts to everyone on the mission (Q69 asks); a new sync bucket for them |
| D14 | **The request is a row of its own, `anesthesia_requests`,** one open request per patient: a reason from a draft list, now or later (with a day), who asked, who took it, how it closed. It feeds **Needs anesthesia**. "Now" sends one notice to the people My cases' anesthesia call would reach (`callRecipients`) and to the mission's lead. Taking it puts the taker on the patient's care team, as being put on a case does (MC D8), so the chart opens by a rule that exists. A short case made for the patient closes it; an operation closes it only when the reason was the operation | Q60; F10 | The "Anesthesia wanted" specialty tag as the way to ask (Q68 asks; see [Coordinating with](#coordinating-with)) |
| D15 | **The Emergency manual row is the first row of the open case's scrolling content,** on the Now, Watcher, After and Summary tabs and on the short case's screen. It is the existing button. It scrolls away with the page | Q64 ("re enforced into memory"); F17, F18 | A fixed bar; a row on the sideways page view |
| D16 | **All new stored fields land in one additive migration in Phase 5,** with the sync rules and the phone's schema names, so phones download once. No phase before it changes a table or a rule; no phase after it does | F22; versions plan F7 | A migration per feature |
| D17 | **"Copy settings from" covers the new table.** My cases' copy takes `mission_anesthesia_settings` with the rest | Kyle, My cases Q4: a new per-mission settings table comes with copy | A second copy button |
| D18 | **Voice stays an experiment,** last, on the short case's note only: speak, read it on screen, tap to save. No dose, rate or reading by voice. A written result before anything ships | Q59 note; F23; first plan, Phase 5 | Building it into charting now |
| D19 | **Drips do not feed the local anesthetic check in this round.** The check's block says how many drips of a listed drug it left out, in a line of the screen's own. A stopped drip's total joins the drug's total and the controlled-drug log under its own unit, marked "drip" | The limit module may not change; whether a drip should count is a clinician's call (added to the questions) | Feeding drip totals into the check |

## Data model

One migration, generated in Phase 5. Names may still change there; the phase writes them into
`docs/features/anesthesia/round-2/contract.md`. No number is written here.

| Table | Change | Notes |
| --- | --- | --- |
| `surgical_cases` | `kind` varchar, not null, default `operation` (`operation`, `short`); `short_kind` varchar, null | `short_kind` from a draft list: `airway_help`, `nerve_block`, `line`, `sedation_elsewhere`, `epidural_or_pain`, `other`. Set once |
| `case_infusion_steps` (new) | The entry columns of [../contract.md](../contract.md), plus `infusion_id` (the start entry's id), `step` (`start`, `rate`, `stop`), `drug`, `drug_key`, `strength`, `route`, `rate` numeric, `rate_unit` (as typed), `total` numeric, `total_unit`, `total_source` (`typed`, `taken`) | Append-only like every entry. `rate` on start and rate steps; the three `total` columns on stop only |
| `case_handoffs` (new) | The entry columns, plus `went_to`, `went_to_note`, `receiver_user_id` → `users` (set null), `receiver_name`, `receiver_role` (text, a label) | Draft list for `went_to`: `recovery_area`, `ward`, `intensive_care`, `home`, `another_hospital`, `other` |
| `anesthesia_requests` (new) | `id`, `demo_space`, `patient_id` (cascade), `mission_id` (set null), `scope_key`, `reason`, `reason_other` (80 characters, only with `other`), `urgency` (`now`, `later`), `wanted_on` date, asked by (id, name, when), taken by (id, name, when), closed (when, by, `close_reason`: `case_made`, `done`, `withdrawn`), `case_id` → `surgical_cases` (set null), `recipient_count`, timestamps | A changeable row like `case_calls`, not an entry of the record. Unique open request per patient. Draft reasons: `operation`, `assessment`, `airway_help`, `nerve_block`, `line`, `sedation_elsewhere`, `epidural_or_pain`, `other` |
| `mission_anesthesia_settings` (new) | `id`, `demo_space`, `mission_id` (cascade), `scope_key`, `drip_figure` boolean default false, `list_last_round` boolean default true, `recovery_round_minutes` integer default 15, `destinations` jsonb default `[]` (empty = the built-in draft list), updated by (id, name), timestamps | Unique per mission key and demo space |
| `patient_media` | `case_id` → `surgical_cases` (set null); new source value `anesthesia_paper` | The source is text; no enum changes |

Functions and triggers go in a post-baseline file of their own,
`apps/web/db/migrations/anesthesia_round2.sql`: the demo space of the two entry tables and of
requests from their patient (`space_from_patient`), and the trigger that closes a request when its
case is made. That trigger writes only `anesthesia_requests`.

Every new table and column is checked against each list, in Phase 5:

- [ ] Drizzle schema (`apps/web/db/schema/anesthesiaRound2.ts`), a generated migration, the journal
- [ ] Baseline (`apps/web/db/baseline/schema.sql`) and `POST_BASELINE_FILES`
- [ ] A primary key on every new table (the sync publication covers all tables)
- [ ] Sync rules: the two entry tables wherever `case_doses` goes (`anesthesia_record`, `chart`);
      requests wherever `case_calls` goes after MC round 2; the settings wherever
      `mission_case_settings` goes; `kind` and `short_kind` in every select of `surgical_cases`
      (4 buckets today); `case_id` in every select of `patient_media` (2 buckets today)
- [ ] The phone's schema names (`apps/mobile/src/db/anesthesiaSchema.ts`,
      `apps/mobile/src/db/powerSyncSchema.ts`) and `UPLOAD_ROUTES`: entries upload like `case_doses`;
      requests and settings are read-only on the phone and go through the routes
- [ ] The sync rules test of the record (`apps/web/lib/anesthesia/syncRules.test.ts`)
- [ ] Backup and restore: the two entry tables in `ANESTHESIA_BACKUP_TABLES`, requests and settings
      in `SERVER_ONLY_BACKUP_TABLES`, column maps and restore order in `apps/web/lib/backup/columnMaps.ts`
- [ ] Demo spaces: all four new tables in `SPACE_TABLES`; the settings table copied like
      `mission_case_settings`; the reset wipes all four (`WIPE_TABLES`)
- [ ] Demo policy (`apps/web/lib/demo/policy.ts`): a rule for every new route. Settings writes are
      allowed (a visitor's own copy); the paper photo stays blocked with every other upload
- [ ] Patient export: drips and handoffs inside each case; requests beside the cases. Anonymous
      leaves out names, as it does for staff
- [ ] Printed page and handover summary (Phases 7 and 8)
- [ ] Test-account removal plan: a decision per new table in `TABLE_DECISIONS`; the two entry
      tables in `AUTHORED_CASE_TABLES`
- [ ] Account removed: entries and requests keep the name they were written with (set null)
- [ ] Patient delete, Clear Test Data: everything goes with the patient (cascade). Mission deleted:
      its settings go, requests keep their row
- [ ] Chart access record: no new action (F21)
- [ ] OpenEMR: nothing is sent
- [ ] "Copy settings from" (D17)

### What a released build sees

| Stage | A phone build from before this round | A browser |
| --- | --- | --- |
| Phases 0 to 4 | No difference. No table or rule changes | New read-only lines |
| Phase 5 is deployed and the sync service redeployed | Downloads its data again, once. Then works as before. It does not show drips, handoffs, requests or paper marks, and shows a short case as an ordinary case | Nothing new on screen yet |
| Phases 7 and 10 reach phones (one build each, JS only) | An older build still cannot see a running drip. Until the versions plan's window exists there is no "update" banner | |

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
  chart → Ask for anesthesia → reason, now or later → Needs anesthesia
  now → one notice → "I'll take it" → on the care team → chart opens
  a short case (or the operation it asked for) is made → the request closes

The lead
  admin marks the lead → notice → Anesthesia settings → four choices, the team, what an admin holds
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
second group: "Asked for, no case yet", with reason, now or later, who asked, and **I'll take it**.

**Chart, Anesthesia section.** **Ask for anesthesia**; the open request with who took it.

**Anesthesia settings (web).** D3 and D4. Also "Used on this mission": per drug and unit, the sum
of what the mission's records hold and the number of cases, struck doses left out, nothing
converted or added across units.

**Assessment form (web).** One more airway item (D6).

What these screens deliberately cannot do: propose a rate, a dose or a total before a rate was
typed; convert a unit; colour or sort a row by a reading; alert; chart from a template; let a lead
change the organization's lists; count stock.

## Drugs on a mission: what is there, what is needed, what was used

Kyle, Q62: "which drugs are available, which are needed, and which were used", a tie to the admin's
medication orders, and a secure page for local staff to say what the clinic has before the team
lands. This is a second feature. Only "used" is built in this work order (Phase 6). No other phase
exists for it until Kyle has answered Q67.

What exists today (F25):

| Thing | What it is | What it is not |
| --- | --- | --- |
| Request for Unavailable Medications (`med_orders`) | Per patient: medicines the mission has to find. The admin dashboard lists every one | Not per mission, and the medicine is typed text, so two spellings are two medicines |
| The record's drug list (`drug_list`) | The organization's pick list with strengths | No amounts, no place |
| The controlled-drug log (`case_controlled_drugs`) | Per case: drawn up, wasted, witness | Plan D18 chose not to track stock: "that is a pharmacy system" |
| The pharmacist's page | A page outside sign-in, opened with a code, for one prescription | Reads and confirms one thing. It takes no free input today |
| Mission attachments | Files on a mission | A list of what the clinic has could be a file today |

Shapes it could take:

| Shape | What a person gets | Cost |
| --- | --- | --- |
| A. Used only | The lead and admins see what the records hold, per drug and unit | In this work order (Phase 6). No table |
| B. A mission drug sheet | The lead keeps one list per mission: drug, "on site: yes, no, not known", a note. Everyone on the mission reads it. "Used" sits beside it | One table, one web page section, one phone read view. About two worker runs. Staff only |
| C. B plus a page for local staff | Someone at the clinic without an account opens a link with a code and ticks what the clinic has, before the team lands. It is stored as "reported by {name}, {date}" | The largest part: a page outside sign-in that takes input needs its own gate, limits, demo rule, docs and a security look. About three more runs |
| D. B plus "asked for" | Beside the sheet, the medicines asked for in this mission's Requests for Unavailable Medications, counted by typed name | One run, read-only. Typed names will not always match |

Smallest next slice we would suggest: **B**, with yes / no / not known and no counts, then **D**,
and **C** only once a real mission asks for it. Its own questions, each with a default, for after Q67:

| Question | Default |
| --- | --- |
| Counts, or yes / no / not known? | Yes / no / not known. A count nobody updates is worse than none |
| Who fills the sheet? | The lead and admins; everyone on the mission reads |
| Local staff: accounts, names on the mission's local staff list, or the page with a code? | Names today; the page with a code is shape C |
| Are controlled drugs treated apart? | No. The per-case log stays as it is |

## Edge cases

### People and roles

| Case | Handling | Phase |
| --- | --- | --- |
| A mission without a lead | The defaults apply. Admins can open the page. The Theatre list and the record work the same | 6 |
| The lead is taken off | They lose the page at once. What they set stays, with their name and the time. No notice | 6 |
| Two leads on one mission | Both may change the settings; the page shows who changed what last | 6 |
| A lead who is also an admin | One page; nothing differs | 6 |
| The organization uses no missions | One settings row for the organization's own list (`ORG_SCOPE`, as My cases keys its settings); admins set it, and so does a lead marked for that list | 5, 6 |
| The Beta feature is off | No page, no notice, no facts line, no "Given in theatre", no request button. Saved settings are kept and not applied | every |
| A person's level is not stated | "Not stated". Nobody is asked from this page | 6 |
| A triage account opens a chart's Medications | Sees "Given in theatre", as it can read the record today | 1, 2 |
| A clinician who cannot open a patient's chart looks at the Theatre list | Sees the row as today, without the facts line (D13) | 3, 4 |
| The receiver at handoff has no account | A typed name and a typed role | 7 |
| A request is made on a mission whose anesthesia is given by local staff | No notice (as My cases sends no anesthesia call there). It shows in the queue with "local staff" wording | 9 |
| Nobody on the mission holds Anesthesia | "Now" still tells the lead when one is marked; with no lead and nobody to tell, the request is saved and the screen says nobody was told | 9 |

### Offline and sync

| Case | Handling | Phase |
| --- | --- | --- |
| A drip is started offline | Saved on the phone like a dose; uploaded in order after its case | 7 |
| A stop reaches the server before its start | Both are kept; the drip shows whole once both are there (as corrections do today) | 5 |
| The same drip is stopped on two phones | Both stops are kept as entries; the later one is shown struck-through as a duplicate only if a person strikes it. The screen shows "stopped twice" on the drip | 7 |
| A phone that holds no record for a Theatre list row, offline | The row is as today. Online, the facts come from the route | 4 |
| The setting "show a worked-out figure" changes mid-case | The next Stop follows the new setting. Entries already saved keep their `typed` or `taken` mark | 7 |
| A request is made offline | Not in this round: the button says there is no connection (as My cases' call did before its Q28). Listed under Decided by the plan | 10 |
| A paper photo is taken offline | Queued like any chart photo; the record lists it once it is uploaded, and shows "1 page waiting to upload" on the phone that took it | 10 |
| An older phone build after Phase 5 | Downloads once, then works as before; see [What a released build sees](#what-a-released-build-sees) | 5 |

### The record

| Case | Handling | Phase |
| --- | --- | --- |
| A drip is running at a charting handover | The hand-over screen's "what is running" lists it with its rate and time (`runningNow`). Nothing stops it | 7 |
| A drip is running at "Anesthesia end" | The step is charted. The After tab and the Missing list say "1 drip still running"; it can be stopped afterwards with its own time | 7 |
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
| A short case on a mission where the planner assigns everything | Allowed: it is made through the record's route (D9) and shows on the list as running | 5 |
| A short case and "Needs a surgeon" | A short case never has that gap | 9 |
| A request, then a short case for the patient | The request closes as `case_made` and points at the case | 5 |
| A request for a block, then the operation is planned for next week | The request stays open; its row says a case is planned for that day | 9 |
| A request with reason "operation", then the operation is planned | The request closes; the case's own gap ("Needs anesthesia") takes over | 5, 9 |
| Two people tap "I'll take it" | The first is kept; the second is told who took it | 9 |
| The taker cannot do it after all | "Give it back": the request is open again and keeps the history of who held it | 9 |
| The last round on a row is 40 minutes old | Shown with "40 min ago". No colour, no mark, no sort | 3, 4 |
| The lead switches "show the last round" off | Rows show the other facts | 3, 4, 6 |

Add new cases to these tables in the branch that handles them.

## Phases

One phase per branch, one worker run each. Details are in [phases/](phases/).

| # | Phase | Worktree | Starts | Migration · rules · access | Phone build |
| --- | --- | --- | --- | --- | --- |
| 0 | [Groundwork, nothing to see](phases/0-groundwork.md) | web/server | As soon as My cases is on `main` | None | No |
| 1 | [Read-only on the web: key facts, Given in theatre, Fill from the case](phases/1-web-read-only.md) | web/server | After 0 | None (one read route) | No |
| 2 | [Read-only on the phone, and the Emergency manual row](phases/2-phone-read-only.md) | phone | After 0 | None | Yes, JS only |
| 3 | [Theatre list facts: route and web row](phases/3-list-facts-web.md) | web/server | Waits for My cases round 2: the web's new rows and boards, `started_at` | None (one read route) | No |
| 4 | [Theatre list facts on the phone](phases/4-list-facts-phone.md) | phone | Waits for My cases round 2: the phone's list (its P2) | None | Yes, JS only |
| 5 | [The one migration, routes, sync, contract](phases/5-migration-and-server.md) | web/server | Waits for My cases round 2: its migration, `team_members`, its sync buckets | **One migration, the sync rules, the lead's right. Pushed alone** | No |
| 6 | [Anesthesia settings page, the lead's notice, Used on this mission](phases/6-settings-page.md) | web/server | After 5 | None | No |
| 7 | [Drips and After the case on the phone](phases/7-phone-drips-and-after.md) | phone | After 5 | None | Yes, JS only |
| 8 | [The web record: drips, After, short cases, paper pages, print, export](phases/8-web-record.md) | web/server | After 5 | None | No |
| 9 | [The request and the short case on the web: chart, queue, list](phases/9-web-request-and-list.md) | web/server | After 5; waits for My cases round 2: its queue files | None | No |
| 10 | [Short case, request and paper photo on the phone](phases/10-phone-short-case.md) | phone | After 7 | None | Yes, JS only |
| 11 | [Docs pass and the demo seed](phases/11-docs-and-demo.md) | web/server | Last | None (a seed version) | No |
| 12 | [Experiment: a spoken note on a short case](phases/12-voice-experiment.md) | phone | After 10 | None | Only if its result says so |

Pushed alone: Phase 5. Every other phase can merge with its neighbours.

### First wave

Starts the day My cases is on `main`. It touches no table, no sync rule and no file My cases'
second round is rewriting.

| Phase | Worktree | Branch | Brief |
| --- | --- | --- | --- |
| 0 | web/server | `feat/anes2-groundwork` | Add `packages/shared/src/anesthesia/caseShape.ts` (one place that answers a case's staffing mode and monitors when they are null) and `packages/shared/src/anesthesia/facts.ts` (pure: key facts from assessments, "given in theatre" from doses, list facts from a record, the text block for a procedure note). Move the web and shared readers onto the first. Prove nothing changed: `apps/web/scripts/anesthesia-facts-snapshot.ts` writes the case view model of every seeded case, byte for byte equal before and after, and a test runs every reader over a planned case. No screen, route, table or rule changes |
| 1 | web/server, after 0 | `feat/anes2-web-read` | On the web: the key facts line in the case view and on the printed page; the "Airway expected to be difficult" tick on the assessment form; "Given in theatre" in the chart's Medications from one new read route with its demo rule; "Fill from the case" in the procedure note form. Everything carries the Beta badge and shows only while the feature is on. Docs pages and the five sources on the sources page travel with it. A browser look at each, light and dark |
| 2 | phone, after 0 | `feat/anes2-phone-read` | On the phone, from rows it already holds: the key facts line in the case header; "Given in theatre" in the chart's Medications; "Fill from the case" in the procedure note form; the Emergency manual button as the first scrolling row of the open case (the existing component). Move the phone's row reader onto `caseShape.ts`. No schema, no upload, no native change. A simulator look, large and small phone, top of the page and scrolled, online and with nothing answering |

### Which phases can run side by side

The two columns of a row share no file.

| Wave | Web/server worktree | Phone worktree |
| --- | --- | --- |
| 1 | 0, then 1 | 2 (after 0 is merged) |
| 2 (after My cases round 2) | 3 | 4 (after 3's route is pushed) |
| 3 | 5, pushed alone | Nothing: the phone waits for 5's contract |
| 4 | 6, then 8 | 7 |
| 5 | 9 | 10 |
| 6 | 11 | 12 |

## Docs pages this touches

108 pages under `apps/docs/content/docs`. Each phase writes the pages of what it ships, in its own
merge. Shared pages are Phase 11's.

| Page | Change | Phase |
| --- | --- | --- |
| `apps/docs/content/docs/about/sources-and-credits.mdx` | A section "Research behind the anesthesia record" with the five links and what was taken from each. It says plainly that these are sources we read, not works Firstline ships | 1 |
| `apps/docs/content/docs/clinicians/anesthesia/before.mdx` | The airway tick | 1 |
| `apps/docs/content/docs/clinicians/anesthesia/during.mdx` | Key facts line; the Emergency manual row (its `#emergency-manual` anchor is linked from the sources page and must stay); drips | 1, 2, 7 |
| `apps/docs/content/docs/clinicians/anesthesia/after.mdx` | Where the patient went, who took over; paper pages; the printed page | 7, 8 |
| `apps/docs/content/docs/clinicians/anesthesia/index.mdx` | Links to the new pages; what is still Beta | 11 |
| `apps/docs/content/docs/clinicians/anesthesia/limit-check.mdx` | Drips are not counted; a short case is checked by itself | 7, 10 |
| `apps/docs/content/docs/clinicians/prescriptions.mdx`, `apps/docs/content/docs/clinicians/patient-chart.mdx` | "Given in theatre" in Medications | 1, 2 |
| `apps/docs/content/docs/clinicians/notes.mdx` | "Fill from the case" | 1, 2 |
| `apps/docs/content/docs/clinicians/my-cases.mdx` | The facts line; "Asked for, no case yet"; short cases on the list. Agreed with the My cases thread first | 3, 9 |
| `apps/docs/content/docs/clinicians/mobile-app/index.mdx` | What the phone shows of the above | 2, 10 |
| New: `apps/docs/content/docs/clinicians/anesthesia/drips.mdx`, `apps/docs/content/docs/clinicians/anesthesia/short-cases.mdx`, `apps/docs/content/docs/clinicians/anesthesia/asking-for-anesthesia.mdx` | One page each, marked Beta, with shots | 7, 10, 9 |
| New: `apps/docs/content/docs/admin/mission-anesthesia-settings.mdx` | The lead's page: who may open it, the four settings, what stays with admins | 6 |
| `apps/docs/content/docs/admin/anesthesia-settings.mdx`, `apps/docs/content/docs/admin/missions.mdx` | A link to the lead's page; marking a lead sends a notice | 6 |
| `apps/docs/content/docs/leadership/roles.mdx`, `apps/docs/content/docs/developers/access-control.mdx` | The lead's one new right | 6 (access-control), 11 (roles) |
| `apps/docs/content/docs/developers/offline-sync.mdx`, `apps/docs/content/docs/self-hosting/updating.mdx` | The new tables in the buckets; the one download | 5 |
| `apps/docs/content/docs/about/roadmap.mdx`, `apps/docs/content/docs/clinicians/anesthesia/meta.json`, `apps/docs/content/docs/admin/meta.json` | Single writer. The roadmap's planned row for "Anesthesia wanted" is reworded to the request once Q68 is answered | 11 |
| `apps/docs/content/docs/clinicians/doctor.mdx`, `apps/docs/content/docs/clinicians/triage.mdx` | Link only | 11 |
| `apps/docs/content/docs/clinicians/mobile-app/notifications-calls-dictation.mdx` | Unchanged unless Phase 12's result says to build | 12 |

Every docs-touching phase runs the docs checks the docs app defines, `node apps/docs/scripts/code-refs.mjs`
among them.

## Demo note

What a visitor could try, and what the seed would need (Phase 11, with the specialties plan's B4
seed if that lands first):

- **Works with today's seed:** key facts need one seeded assessment on the sample case's patient
  (the seed has none today); "Given in theatre" shows the sample case's one cited ketamine dose;
  "Fill from the case" works on that case.
- **Needs new seed rows:** a running case so the Theatre list shows a facts line; one open request
  ("later") in Needs anesthesia; one signed short case; one handoff on the sample case. No drip is
  seeded unless a number cited in [../research/01-clinical.md](../research/01-clinical.md) supports
  it: a rate is a dose. A visitor can chart one.
- **The lead's page:** the clinician a visitor enters as is marked lead of the seeded Amman
  mission (the marker has to follow the visitor's copy of that account, as `mission_roles` rows
  do in a demo space), so the page opens and its four settings change the visitor's own copy only.
- **Cannot be tried on a demo:** the paper photo (uploads are blocked there).
- A visitor who enters as the admin can read all of it and chart none; charting needs the
  clinician entry, as today.

## Coordinating with

| Other work | Where | Files both would touch | Who goes first |
| --- | --- | --- | --- |
| **My cases round 2** (thread 9206; branches `feat/my-cases-s2`, `feat/my-cases-w2a`, `feat/my-cases-w2b`, later its phone, CLI and docs) | [../../my-cases/next.md](../../my-cases/next.md) and its contract's "Round 2" | `apps/web/components/my-cases/CaseRow.tsx` and the new boards (one slot for the facts line); `apps/web/components/my-cases/TheatreListView.tsx` and its new queue file (a second group); `apps/mobile/src/screens/my-cases/TheatreListScreen.tsx` (children of `CaseCard`); `packages/shared/src/my-cases/rules.ts` (`gapsOf`: a short case has no surgeon gap); `packages/shared/src/my-cases/api.ts` (`kind` on a list item); `apps/web/app/api/my-cases/roles/route.ts` (one call to our notice); `apps/web/lib/my-cases/settings.ts` (copy takes our table); `apps/powersync-server/config/sync-rules.yaml`; `apps/web/lib/demo/spaces.ts` | **My cases, every time.** Phases 3, 4, 5 and 9 start only when its round 2 is on `main`. Each of our edits in its files is a small mount point, named to that thread before the phase starts. Our own code lives in new folders: `apps/web/components/anesthesia-list/`, `apps/mobile/src/components/anesthesia-list/` |
| **The cutover** (stored account word, the two old specialty columns go) | [The specialties plan](../../specialties-and-demo-entry/README.md); its own branch and a draft pull request, planned again once My cases is on `main` (Q58) | The sync rules; `SPACE_TABLES` | Either order works. This plan never spells a stored account word and never names the two columns: it uses `isClinician()`, `account_is_clinician()` and the specialties module (`apps/web/lib/specialties/read.ts`). If the cutover is open when Phase 5 is ready, Phase 5 waits: two sync changes in one week would be two downloads |
| **Kinds of care provider** (K2 web, K3 phone screens) | Same plan | None | The level line reads what K1 stores. It fills in as K2 and K3 let people state a kind. K4's rule holds here too: the page never says a person was checked |
| **"Anesthesia wanted"** (A1, A2) | Same plan | The chart's Anesthesia section | D14 takes over the asking. We suggest A1 and A2 are dropped as written, and the Anesthesia specialty stays what a person holds. Q68 asks Kyle; that plan's author should hear it from the lead |
| **Versions and What's new** | [plan.md](../../versions-and-whats-new/plan.md) | `CHANGELOG.md` | Lines under `[Unreleased]` only. Phase 5's upgrade note names the sync change (its F7). The data shape number is that plan's |
| **Sessions and real sign-out** | [plan.md](../../sessions/plan.md) | None | New routes use the session helpers that exist. Nothing here reads or writes a session |
| **Design system** | [README.md](../../design-system/README.md) | New screens only | Use the `ui` components and the type roles that are on `main` the day a phase starts. Greyscale; status colours conventional; colour never the only carrier |
| **Typography audit** (holds branch `typography/audit`; its sweeps reached `main` on 28 Dec 2026) | `docs/features/design-system/audit.md` | None by plan. The sweeps restyled files Phases 2 and 12 edit | New components use the type roles and theme colours the sweeps put in place; a phase that edits a file that branch still holds asks its lead first |
| **Interactive demos** | `docs/features/interactive-demos/handoff.md` | The seed | The demo note above is what that work can build on |

## Risks

| Risk | What limits it |
| --- | --- |
| An older phone build takes over a case with a running drip and does not show it | The Phase 7 build goes out before anyone charts a drip; the upgrade note says so. Look at this again before outside testers: by then the versions plan's window should make old builds say "update" |
| A worked-out drip figure reads as the app's advice | Off by default; shown only beside a field a person fills; one tap to take it; the entry says `taken`; no figure for a rate per kg |
| Readings on a list read as monitoring | Always with their age; no colour, no sort, no alert; only to people who can open the record; a lead can switch them off |
| Two threads in the same files | My cases goes first every time; our code in new folders; mount points named before a phase starts |
| A draft clinical list is taken as checked | "Draft, not yet checked by a clinician" on every one: short-case kinds, request reasons, destinations, the short Missing list, minutes between recovery rounds |
| The lead's right grows by accident | A guard test: the marker gives planning of anesthesia people (My cases) and the settings table (this plan), nothing else |
| Before outside testers or a store submission | Look again at two things: the worked-out drip figure, and readings shown on the Theatre list. Regulatory questions are not blockers while Kyle is the only tester |

## Decided by the plan, say if you disagree

- The lead's settings page is on the web; the phone shows the settings read-only (D4; Q70).
- Four settings, as listed in D3. Short cases, requests, paper photos, key facts and "Given in
  theatre" have no switch of their own.
- Minutes between recovery rounds becomes the lead's choice, default 15. It was on the list for an
  anesthetist; a lead is the nearest person to one a mission has.
- The airway mark on the list is a tick a person gives on the assessment, never worked out (D6).
- A figure for a drip is worked out only for a plain amount per hour or per minute (D7).
- Drips are not counted by the local anesthetic check in this round (D19).
- A short case is always started now. "Later" is a request (D9).
- A case's kind never changes after it is made.
- A short case never moves the patient's status.
- Taking a request puts the taker on the care team, in the role My cases gives an anesthesia
  provider (`careTeamRoleFor`).
- A request can be made only with a connection in this round.
- "Fill from the case" writes plain text and keeps no link (D11).
- The Emergency manual row is on four tabs and the short case's screen, not on the sideways page
  view, and not on the web (the web has no copy of the manual).
- "Used on this mission" sits on the lead's page, for the lead and admins.
- The request's reason has no free note beyond 80 characters under "other", because the queue is
  seen by everyone on the mission's list.
- The five sources go on the docs' sources page as research we read, apart from the works the app
  ships. No picture of the Epic tip sheet is copied (it carries Epic's notice).
- Phase 5 waits if the cutover is open, so phones download once, not twice in a week.

## Where this plan reads Kyle's answers differently from the lead

| Point | The lead's reading | This plan | Why |
| --- | --- | --- | --- |
| Marks on the Theatre list | "Marks from the assessment (difficult airway, ASA 4 or higher)" | The ASA class is read. The airway mark needs a new tick on the assessment | The assessment has no such field (F2); working it out from Mallampati would be the app judging |
| Who sees the list's facts | Not said; Kyle: "more is better" | Only people who could open that case's record | Vitals and the ASA class on a list everyone on the mission sees would be a new access to clinical facts. Q69 puts his choice back to him |
| The request and "Anesthesia wanted" | "Replace it, or sit beside it" | Replace the asking; keep the specialty | The tag opens charts through the specialty rule and needs the specialties catalogue, which waits for the cutover. A request that puts the taker on the care team needs neither (D14; Q68) |
| The lead's page | A page with the team and settings | The same, on the web only for now | My cases' mission settings are web only; phones do not hold kinds (Q70) |
| The total of a drip | A worked-out figure "beside the field" when the setting is on | The same, but only for a plain amount per hour or minute | A rate per kg needs a weight and a multiplication the first plan keeps out |
| Settings | "Propose the list. Keep it short" | Four, one of them (recovery minutes) taken from the list for an anesthetist | The lead is the clinician on the spot |
| Short case on the list | "How it sits on My cases' case row" | Made by the record's route with today's day, never planned ahead | A planner-assigns mission would otherwise stop a provider from starting airway help |

Everything else in the lead's readings is taken as written.

## Open questions

For the anesthesia board, section "Round 2 work order". None blocks the first wave. The run counts
are estimates.
Q69 is needed before Phase 3; Q65, Q66, Q68 and Q70 before Phase 5; Q67 only for what comes after
this work order. The same six are in the lead's notes folder as a JSON list.

| # | Question | Recommended | What another answer costs |
| --- | --- | --- | --- |
| Q65 | The anesthesia lead: a marker with one more right, or a new account type? | The marker My cases already has, with the settings page as its one new right | A new account type: about three more worker runs, and it touches sign-up and every access rule |
| Q66 | The drug list, templates and limit table: who changes them? | Admins, for the whole organization; the lead sees them read-only | Lists per mission: about three more runs, a bigger database change, more for phones to download |
| Q67 | Drugs on a mission (available, needed, used): what comes after "used"? | A simple sheet per mission the lead keeps: yes / no / not known | The page for local staff: about three more runs and a security look |
| Q68 | Asking for anesthesia: the new request, or the "Anesthesia wanted" tag? | The request takes over; the tag is not built | Both: about two more runs and two ways to do one thing |
| Q69 | Who sees the anesthesia facts on the Theatre list? | People who can already open that case's record | Everyone on the mission: nothing more to build, but clinical facts reach people who cannot open the chart |
| Q70 | The lead's settings page on the phone? | Web now; the phone shows the settings read-only | The full page on the phone: one more run and one more phone build |

## Could not find out

| What | Why it matters | How it gets answered |
| --- | --- | --- |
| Whether My cases round 2 reaches `main` together with round 1 or after it | It decides when Phases 3, 4, 5 and 9 may start | The My cases lead |
| The final names in My cases round 2 (`team_members`, its membership module, its queue file) | Our mount points name them | Read its contract again on the day Phase 3 or 5 starts |
| Whether the Watcher and Summary tabs scroll as one view | Where the manual row goes on them | Two screenshots in Phase 2 |
| Why dictation felt shaky to Kyle | F23 is from the code, not from use | Phase 12 starts by asking him and trying it on an iPhone |
| Which phone builds are in use on each server | Who is affected by the one download | The lead, on the day (`push_devices.app_version`) |
| Whether a second sync change from the cutover lands near Phase 5 | Two downloads | The two leads agree the order |

## Rules for agents working on this

- Read the root and per-app `CLAUDE.md` files first; never edit one. pnpm, generated Drizzle
  migrations, docs travel with the code.
- One phase per branch, off `origin/main` on the day, upstream unset, pushed by name.
- Never propose a dose, a rate or a total; never convert a unit; no alarm, no sound; a template
  charts nothing; entries are struck, never deleted; one device charts a case at a time.
- Do not change a number, a rounding rule or a sentence of
  `packages/shared/src/anesthesia/localAnestheticLimits.ts`.
- Everything new in the record carries the Beta words from `packages/shared/src/beta-features/betaNotes.ts`
  and shows only while the feature is on. Every clinical list is marked with `DRAFT_LABEL`.
- A kind of care provider is a label, never a right. No screen, notice or page says "licensed",
  "verified", "certified" or "qualified to" about a person.
- Never spell a stored account word or name the two old specialty columns: `isClinician()`,
  `account_is_clinician()`, the specialties modules.
- Only Phase 5 changes a table, a sync rule or the phone's schema. Never write a migration number
  in a plan or a commit.
- Before touching a file under `apps/web/components/my-cases/`, `apps/web/lib/my-cases/`,
  `apps/mobile/src/components/my-cases/` or `packages/shared/src/my-cases/`, tell the lead; keep
  the edit to the mount point named in the phase file.
- A new route under `/api/anesthesia` needs its demo policy rule. A seed change needs a new
  `SEED_VERSION`. A new table needs `demo_space` and a place in `SPACE_TABLES`.
- English only. Made-up patients only. Greyscale, the existing `ui` components.
- No commands the approval layer flags; scripts in files; `git commit -F`.
- No string of 32 or more random-looking characters anywhere.
- New edge cases go into the tables above in the same branch.

## Tracking

| Phase | Status |
| --- | --- |
| Plan | Written 28 Dec 2026 on `anesthesia-gaps-plan`. Waits for Kyle's answers to Q65 to Q70 |
| 0 Groundwork | Not started. Can start as soon as My cases is on `main` |
| 1 Web read-only | Not started. After 0 |
| 2 Phone read-only | Not started. After 0 |
| 3 List facts, web | Not started. Waits for My cases round 2 |
| 4 List facts, phone | Not started. Waits for My cases round 2 |
| 5 Migration and server | Not started. Waits for My cases round 2 |
| 6 Settings page | Not started. After 5, so it waits for My cases round 2 |
| 7 Phone drips and After | Not started. After 5, so it waits for My cases round 2 |
| 8 Web record | Not started. After 5, so it waits for My cases round 2 |
| 9 Web request and list | Not started. After 5; waits for My cases round 2 (its queue files) |
| 10 Phone short case | Not started. After 7, so it waits for My cases round 2 |
| 11 Docs and demo | Not started. Last |
| 12 Voice experiment | Not started. After 10 |

Next task: Kyle answers Q65 to Q70; My cases reaches `main`; the lead dispatches the first wave.
