# Organisation modules: each organisation sees only what it uses

Status: plan only, nothing built. Written 30 Dec 2026 on `docs/org-modules-plan` from `main` at
d9610b28 (plus the telehealth client research commit); Kyle's second round (ORG11 to ORG18) folded in the
same day, and ORG19, ORG20 after them. Paths are from the repository root. The work order for
the first builds is in [work-order.md](work-order.md).

Terms used here:

- **Module**: a part of the app an organisation can switch on or off as a whole (for example
  "Surgery and theatre"). Off hides its screens, menus, notices and reminders; its data stays.
- **Core**: what every organisation always has (patients, the patient dashboard, the chart, notes,
  medicines and prescriptions, staff messages, video calls, care teams, missions and programs,
  triage and specialties, the patient messaging channels, notifications, admin). Channels are
  listed in `packages/shared/src/messaging/channels.ts`; Telegram is the only one today.
- **Preset**: the answer to "what kind of organisation is this?" at setup (Surgical missions,
  Telehealth, Both). It only fills in the module switches; after that the switches are the truth.
- **Seam**: the one function every screen and route asks ("is this module on?"), so nothing
  decides it on its own.
- **Surgical org / telehealth org / Both org**: an organisation whose switches came from that
  preset (or were set that way by hand).

## Goal

Kyle (board `org-modules`, ORG1 to ORG10): each organisation sees only what it uses. A telehealth
organisation (such as a Gaza telehealth NGO) sees no theatre lists, no Pre-Op statuses and no
anesthesia record; a surgical organisation sees exactly today's app. The end is a telehealth organisation on
`main`, show-ready for the telehealth client:

> My goal is to merge to main yes. And then have this be a part of the app. Since it's all still
> in prototype phase still putting it in main still means it's a prototype, but I want it to be
> basically a finished product I can show them. (ORG10)

## Why this is needed

- Firstline was built for surgical missions: My cases and the Theatre list, Pre-Op / Peri-Op /
  Post-Op statuses, a "cleared" step before triage may pick a specialty, the anesthesia record,
  "Given in theatre" on medicines, a care-team lead called "Surgeon (Lead)", eight orthopedic
  specialties in every picker.
- A second kind of customer is coming: telehealth services with Medicine and mental health
  departments, no surgery, a queue, partner pharmacies and WhatsApp
  ([client research](../programs/research/gaza-telehealth.md)).
- Today surgery has **no switch at all**: its home tile, menu entries, phone screens, reminders,
  notices, statuses and chart sections show for every organisation. The only switch that exists is
  the Beta switch of the anesthesia record.
- Three pieces point at this and are not connected: the Beta features pipe, the dark
  `organization_profile.work_style` column, and `specialty_fields.in_use` (F1 to F5).

## Outcome we want

- At setup an admin picks **Surgical missions**, **Telehealth** or **Both**; the module switches,
  the specialty fields in use and the work style follow. Admins change any switch later.
- A telehealth organisation sees: Patient Dashboard, intake (Arabic included), triage with a
  short status set (New, In care, Follow-up, Closed), Medicine and mental health specialties, a
  "Lead clinician" on care teams, prescriptions and the pharmacy page. No surgery anywhere, on web
  or phone, and docs pages marked by module.
- A surgical organisation sees today's app, pixel for pixel. "Surgical missions" is the default,
  so every phase merges dark.
- Switching a module off hides it and keeps its data; switching it back on brings everything back.
- Later modules (consultation queue, pharmacy and pickup) plug into the same switch.
- The first App Store release (1.0, phone and server together) ships with this (ORG16), so there
  are no older phone builds to carry.

## Non-goals

- The WhatsApp channel. Kyle builds it with a separate agent: the same patient experience on
  another channel, registered in `packages/shared/src/messaging/channels.ts` (ORG15). It is a
  channel, not a module.
- MedGemma help in the queue (ORG17 note): written separately in
  [docs/features/medgemma/telehealth.md](../medgemma/telehealth.md) on `docs/medgemma-telehealth`
  (another worker; on that branch, not on `main` yet). Nothing is designed here.
- Support for phone builds older than 1.0 (ORG16).
- The consultation queue itself ([its plan](../consultation-queue/README.md)); this plan gives it
  a module key and a start screen.
- Partner pharmacies, pickup points and reimbursement (a later plan; module key only here).
- New account types (ORG7: keep Clinician, Triage, Admin).
- Statuses defined by each program (ORG4 chose one fixed telehealth set).
- More than one organisation per server.
- Changing the sync rules per module (D11).
- A redesign of the demo (Kyle is redoing it; only a small hook here, Phase 8).

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Beta switches: one list (`BETA_FEATURES`, only `anesthesia_record`), one row per switch in `org_feature_flags`, the "on" keys sent as `betaFeatures` in GET /api/org/profile. **A missing row or a missing list means off.** The table is left out of backups on purpose ("a restore must not switch a beta feature on") and is re-seeded by the demo reset | `packages/shared/src/beta-features/index.ts`, `apps/web/lib/betaFeatures.ts`, `apps/web/db/schema/anesthesia.ts`, `apps/web/lib/backup/tables.ts`, `apps/web/lib/demo/resetPlan.ts` | Modules need the opposite defaults (missing = today's app, surgery on) and must come back from a backup. Same pipe, own table (D2) |
| F2 | The web builds the organisation profile in two places: `getPublicOrgProfile()` for the API and `apps/web/app/layout.tsx` for the web's own `useOrg()` | `apps/web/lib/org/index.ts`, `apps/web/app/layout.tsx` | Phase 0 adds `modules` in one helper both call |
| F3 | On the web, six components ask `(useOrg().betaFeatures ?? []).includes(ANESTHESIA_RECORD_FEATURE)` each on their own; on the phone, `useAnesthesiaFeature()` is already one gate (10 callers) | `apps/web/components/anesthesia-list/RequestsQueue.tsx`, `apps/web/components/anesthesia-settings/AnesthesiaSettingsLink.tsx`, `apps/web/components/patient-chart/Medications/GivenInTheatre.tsx`, `apps/web/components/patient-chart/PatientNotes/forms/FillFromCase.tsx`, `apps/web/components/patient-chart/PatientViewModel.tsx`, `apps/web/components/start-here/useStartHere.ts`; `apps/mobile/src/hooks/useAnesthesiaFeature.ts` | Phase 0 moves the six web checks onto the seam; the phone gate becomes a wrapper of it |
| F4 | `organization_profile.work_style` (`missions` / `programs` / `both`) is dark: only the backup map and `getOrgWorkSettings()` touch it. Programs D5: "Work style sets defaults, never hides data" | `apps/web/db/schema/organization.ts`, `packages/shared/src/org/workStyle.ts`, `apps/web/lib/org/profile.ts`, `docs/features/programs/README.md` | Work style stays "defaults only"; the preset writes it (D3). ORG3 reverses "never hides" for modules: D5 gets a pointer note now and a rewrite in Phase 1 |
| F5 | `specialty_fields.in_use` **is read already**: the one writer of specialty lists only accepts a new name "of a field in use". Orthopedics is in use on a new server; anesthesia and mental health are not. Pickers still offer the eight hard-coded orthopedic names (`DoctorSpecialtyList`, 38 code files) | `apps/web/lib/specialties/assign.ts`, `apps/web/lib/specialties/builtin.ts`, `packages/shared/src/constants/doctor-specialties.ts` | Switching a field on lets the server accept its names today; the pickers are the missing half (D7, Phase 4) |
| F6 | Patient status is a Postgres enum `status` with five surgical values, default `Pre-Op / Not Cleared`; phones store it as text and sync it in the patient rows; an unknown value gets the grey badge (`getStatusColor` default) | `apps/web/db/schema/patients.ts`, `packages/shared/src/patient/enums.ts`, `packages/shared/src/patient-utils/status-colors.ts`, `apps/powersync-server/config/sync-rules.yaml` | New values can join the same column without a sync change, and old phones show them as plain grey text (D5) |
| F7 | Triage may pick a specialty only once the status is past `Pre-Op / Not Cleared` and the priority past `Not Selected`; clinicians may not set either back | `packages/shared/src/patient-dashboard/utils.ts` (`hasStatusAndPriority`, `getFilteredStatusOptions`), `apps/web/components/patient-dashboard/cells/SpecialtyCell.tsx`, `apps/docs/content/docs/clinicians/triage.mdx`; the phone keeps its own status list and a stricter copy of the gate (triage sets the status before the priority) in `apps/mobile/src/components/PatientMobileActions.tsx` | The gate needs a telehealth form (D6), and the phone's list moves onto the shared sets in Phase 5 (its surgical order kept) |
| F8 | Five places create patients on the server (`insert(patients)`), the phone creates them offline, and both CSV imports write `Pre-Op / Not Cleared` themselves | `apps/web/app/api/patient/route.ts`, `apps/web/app/api/patient/drafts/publish/route.ts`, `apps/web/lib/telegram-db-helpers.ts`, `apps/web/lib/fhir/import/patients.ts`, `apps/web/lib/demo/seed.ts`, `apps/web/components/create-patient/BulkPatientUploadCSV.tsx`, `apps/mobile/src/utils/csvParser.ts` | One `defaultStatusFor()` helper; the server swaps a surgical default for `New` when the patient's set is telehealth (D5) |
| F9 | The care-team lead's stored role is `surgeon` ("Surgeon (Lead)"); `isLeadRole()` is `role === 'surgeon'`. Case roles on My cases are a separate list (`ASSIGNMENT_ROLES`: surgeon, assistant, anesthesia_provider, supervisor, nurse) | `packages/shared/src/care-team/constants.ts`, `packages/shared/src/care-team/utils.ts`, `packages/shared/src/my-cases/api.ts` | The lead can't be hidden, only renamed: "Lead clinician" when surgery is off, stored key unchanged (D8) |
| F10 | The 25 My cases routes, the 3 command-line case routes and the anesthesia list-facts route share one gate (`gate()` in `apps/web/lib/my-cases/http.ts`, 29 routes); the other 17 anesthesia routes (the settings team route, the mission's Drugs route and the drugs sheet's route included) share `apps/web/lib/anesthesia/http.ts`, whose refusal for a switched-off feature is 403 `feature_off`. The phone keeps a refused anesthesia upload as "Not on the server" instead of dropping it | `apps/web/lib/my-cases/http.ts`, `apps/web/lib/anesthesia/http.ts`, `apps/mobile/src/services/powersync/anesthesiaUpload.ts` | Two gates cover 45 routes; module refusals reuse `feature_off`, which every client already handles (D10) |
| F11 | 25 of the 68 notice kinds are surgical (14 `case_list.*`, 11 `anesthesia.*`); one once-a-minute sweep sends the evening reminders and passes up anesthesia requests; the phone schedules its own local reminder | `packages/shared/src/notifications/catalog.ts`, `apps/web/lib/my-cases/sweep.ts`, `apps/web/instrumentation.ts`, `apps/mobile/src/services/myCasesReminder.ts` | A `module` per notice kind and one check in the sender, the sweep and the phone reminder (D12) |
| F12 | Sync: 9 buckets carry only surgical tables (`case_list`, `case_list_mission`, `case_list_admin`, `case_drafts`, `case_drafts_admin`, `anesthesia_record`, `anesthesia_mission`, `anesthesia_mission_admin`, `demo_case_list`), and `chart` / `org_reference` carry the case tables too. With the beta switch off they are simply empty | `apps/powersync-server/config/sync-rules.yaml` | Leave the sync rules alone: an organisation without surgery has empty case tables (D11) |
| F13 | Phones cache the organisation profile per server and fetch it again on start, on a server change and on foreground at most once a minute | `apps/mobile/src/services/OrgProfileService.ts` | Offline phones keep the last switches they saw (edge cases) |
| F14 | Phones state their build since 1.0.142; a server can set a minimum build per platform and show "Update Firstline" | `packages/shared/src/version/phoneBuild.ts`, `apps/web/app/api/admin/GET/phone-builds/route.ts` (PRG10, on `main`) | Not used here: the app is not on the App Store yet and this ships in 1.0 (ORG16), so no build rule is tied to modules |
| F15 | Medevac is not a feature on `main`: its tables were dropped in migration 0010. Left over: a `medevac` search filter value answered for old screens, a "MedEvac / Regular" badge in Clear Test Data, file names | `apps/web/app/api/admin/patients/search/route.ts`, `apps/web/components/adminDashboard/sections/delete-patients/ClearTestDataView.tsx`, `apps/docs/content/docs/about/changes-since-2025.mdx` | Not a module; a small cleanup (D16) |
| F16 | The Start screen setting has two values, `dashboard` (default, the usual landing page) and `my_cases`; web and phone both honour it | `packages/shared/src/my-cases/api.ts` (`START_SCREENS`), `apps/web/components/my-cases/useStartScreen.ts`, `apps/mobile/src/hooks/useStartScreen.ts`, `apps/web/components/user-profile/settings/view/StartScreenSetting.tsx` | "Start screen follows the modules" is a resolver over this setting, no new column (D9) |
| F17 | The demo has one organisation row; visitors can't change Beta switches (demo policy blocks the route); each visitor gets their own account and patient copies | `docs/features/demo-per-visitor.md`, `apps/web/lib/demo/policy.ts`, `apps/web/lib/demo/entryChoice.ts` | A per-visitor "surgical or telehealth" choice can only narrow what that visitor's screens show (Phase 8) |
| F18 | Prescriptions today: a patient link and a 6-digit code; any pharmacist opens the pharmacy page, no account | `apps/web/app/rx-order/pharmacy/[uuid]/page.tsx`, `apps/web/app/api/rx-order-qr-code/pharmacy/[uuid]/route.ts`, `apps/docs/content/docs/patients/for-pharmacists.mdx` | "No pharmacist accounts" is today's flow and stays the default (D15) |
| F19 | The setup checklist has eight steps (name, patient bot, staff bot, push, email, two-factor, staff, backup); programs PRG8 put "How does your organisation work?" there as a step (Phase 1 of that plan, not built) | `apps/web/lib/admin/setupChecklist.ts`, `docs/features/programs/README.md` | One step asks the preset and fills work style too (D18) |
| F20 | Docs pages: 116; 4 are wholly about My cases and planning, 9 wholly about the anesthesia record; 29 more mention surgical parts in passing. Docs already have a Beta badge and note | `apps/docs/content/docs/`, `apps/docs/components/beta.tsx`, `apps/docs/lib/beta.ts` | A `modules:` frontmatter field and a badge on the 13; inline notes on mixed pages where they matter (D13) |
| F21 | Statistics count specialties against the eight orthopedic names | `apps/web/lib/admin/doctorSpecialtyCounts.ts`, `apps/web/app/api/admin/GET/statistics/patient-specialty-spread/route.ts` | Telehealth specialties would count as nothing; they read the catalogue in Phase 4 |
| F22 | Patient messaging channels have one registry already: `MESSAGING_CHANNELS` (only `telegram`), `getPatientChannel()`, labels per channel. The setup checklist step still says "Connect the patient Telegram bot" | `packages/shared/src/messaging/channels.ts`, `apps/web/lib/admin/setupChecklist.ts` | Nothing here names Telegram where a channel word works; the preset never switches channels (D17) |
| F23 | Built-in specialty rows are written with `ON CONFLICT DO NOTHING`, so an organisation's `in_use` and `retired_at` changes survive later runs. The built-in key `pediatrics` is taken (Pediatric Orthopedics). The demo reset keeps the catalogue ("No route writes them"). Unsorted rows use keys `unsorted:<name>` | `apps/web/db/migrations/specialties.sql`, `apps/web/lib/demo/resetPlan.ts` | New built-in keys get a field prefix (D7); organisation-made rows use a key prefix of their own (Organisations' own specialties); Phase 1 corrects the reset comment |
| F24 | The specialties plan's rule for built-in names, as written: "Every clinical name beyond these **needs a clinician** of that field, named in the commit." Kyle replaced it (ORG20): "We can remove that rule. We don't need a clinician to review the names of every specialty added. Especially since they can remove and add their own. Just as long as we verify the specialties against a legitimate source then use that source in the credits of the app in the docs" | `docs/features/specialties-and-demo-entry/README.md` ("The end state") | New rule (D7): built-in specialty names come from a named public source, cited in the commit and credited on the docs site. Phase 4 rewrites that line in the specialties plan in its own small commit. Names an organisation makes itself (4B) need no source |
| F25 | The chart rule doesn't read `in_use` or `retired_at`: switching a field off or retiring a specialty changes no one's chart access; holders keep their names | `apps/web/db/migrations/chart_sync_scope.sql`, `apps/web/lib/specialties/assign.ts` | Retiring and switching off are safe before the specialties cutover; renaming is not (Organisations' own specialties) |

The rule this plan reverses (quoted from `docs/features/programs/README.md`, D5):

> **D5. Work style sets defaults, never hides data.** An organisation setting: missions (default),
> programs, or both. It sets the new-mission form's default kind, the word suggested at setup, and
> whether the Theatre list jumps to "This quarter" first. Any mission can still be either kind.

ORG3 decides that modules hide screens and menus (data stays). Work style itself keeps meaning
"defaults only"; what hides is the module switch. A pointer note is added under D5 now; Phase 1
rewrites D5.

## Architecture decisions

**D1. One module list beside the Beta list.** `packages/shared/src/modules/index.ts` (new) holds
`MODULES`: key, title, one-line description, default (on or off), what it requires, and whether it
carries the Beta mark. Keys are stored and never renamed. A key enters the list in the phase that
ships its first screen, so no switch does nothing.

| Key | Title | Default | Notes |
| --- | --- | --- | --- |
| `surgery` | Surgery and theatre | On | My cases, Theatre list, case planning and calls, surgical statuses and the clearing step, Given in theatre, Fill from case, surgical care-team words, case notices and reminders, mission case settings, the command-line case commands |
| `anesthesia_record` | Anesthesia record | Off | Requires `surgery`. Keeps its Beta mark and its switch in Beta features (`org_feature_flags`, unchanged). On = surgery on and the Beta switch on |
| `consult_queue` | Consultation queue | Off | Added by the queue plan's Phase 1 |
| `pharmacy_pickup` | Pharmacy and pickup | Off | Added by its own plan (partner pharmacies, pickup points, receipts, reimbursement) |

Not modules, and why:

- **Mental health**: a specialty field (`mental_health`, switched by `in_use`), not a set of
  screens. Restricted therapy notes, if the client needs them, become a setting of that field in
  their own plan.
- **Orthopedics**: a specialty field too; the Telehealth preset switches it off (ORG5).
- **Medevac**: nothing to hide (F15).
- **Patient messaging channels** (Telegram today, WhatsApp from Kyle's separate work): core for
  every preset (ORG15). Which channels an organisation uses follows which ones it has set up, as
  Telegram does today; that is the channel work's business, not a module.
- **Prescriptions, pharmacy page, video calls, care teams, programs**: every preset uses them.
- **Households, restricted notes, telehealth intake fields**: decided in their own plans; each
  may add a key then.

*Rejected:* one "organisation type" with no switches (ORG1); per-person choices (ORG8).

**D2. Storage: a table of its own, same shape as the Beta table; clients learn it from the profile.**

- `org_modules` (new): one row per module an admin has ever switched (key, on/off, who and when).
  **No row means the module's default**, so every existing server reads as today without a write.
- The anesthesia record stays in `org_feature_flags`; the module helper folds it in.
- `GET /api/org/profile` and the web's `useOrg()` carry `modules`: the keys that are on, worked out
  on the server (anesthesia listed only when surgery and its Beta switch are both on). Always sent
  from Phase 0.
- A client that gets no `modules` uses the defaults (today's app). This costs one line in the
  shared helper; no other work goes into mixed versions.
- Phone and server ship together as 1.0 on the App Store (ORG16): no minimum-build rule tied to
  modules and no work for builds that don't read `modules`. The server still refuses writes for a
  module that is off (D10): that is correctness (a stale offline phone, a script), not old-app
  support.

*Rejected:* rows in `org_feature_flags` (a missing row means off there, the table is kept out of
backups on purpose, and the demo reset re-seeds it: all three are wrong for modules); one column
per module on `organization_profile` (a migration per module and no "who switched it").

**D3. Work style stays; the preset writes it.** The preset fills module switches, specialty fields
in use, `work_style` and the suggested mission word. Work style keeps meaning what programs D5 says
(new-mission form default, "This quarter"). Nothing reads work style to decide a module.
*Rejected:* replacing work style with the preset (a surgical hospital can run ongoing programs);
deriving modules from work style (the same reason in reverse).

**D4. Per-mission picks (ORG2): exclusions on the mission row (Phase 7).**
`missions.modules_off` (new, list, default empty). What a mission shows = what the organisation has
on, minus its exclusions. So a mission starts with everything the organisation has on; a module the
organisation switches on later reaches every mission without a write; a module the organisation
switches off disappears from every mission, and the mission's own choice is kept for when it comes
back. Missions already sync to every phone with all their columns, so the phone gets the column
for free once its local schema lists it. In a Both organisation the new-mission form pre-ticks by
kind (ORG18: "Pre-tick by kind: programs without surgery, missions without telehealth modules"):
a program starts with surgery excluded, a mission with the telehealth modules excluded; the admin
can change the ticks.
*Rejected:* a `mission_modules` table (a new sync rule, backup entry, demo copies, for one list per
mission).

**D5. Telehealth statuses are new values in the same status column.** `New`, `In care`,
`Follow-up`, `Closed` join the enum (one migration that only adds values). Two fixed sets in
shared code: `SURGICAL_STATUSES` (today's five) and `TELEHEALTH_STATUSES` (new).
`statusSetFor(surgeryOn)` picks one; a patient's set follows its mission's modules (the
organisation's until Phase 7; patients without a mission follow the organisation). Every picker,
filter and gate reads the set; a patient whose stored value is from the other set keeps it, shown
as is, and the picker offers the current set plus that value. The server accepts only values of
the patient's set (or the value it already has). On create, a missing status or the surgical
default becomes the set's first value. This is needed whatever the build: the database default is
`Pre-Op / Not Cleared`, and server-side creates (intake, FHIR import) and CSV files rely on it.
*Rejected:* a second status column (two statuses on one row, every filter twice); statuses per
program (ORG4); hiding the status (triage and lists use it).

**D6. The triage gate in telehealth: priority first, the specialty moves New to In care.**
Surgical organisations keep today's gate. In the telehealth set, triage needs a priority before a
specialty; picking the specialty moves `New` to `In care` in the same save. Clinicians may not set a
patient back to `New` (as they can't set `Pre-Op / Not Cleared` today). Reason: "cleared" is a
clinical step; "in care" is just the fact that someone is on it. Request states (to triage, waiting,
taken, done, closed) stay in the queue (ORG4). Decided: ORG13, "Yes: priority first, the specialty
moves New to In care". MedGemma's triage suggestion request
([triage-specialty.md](../medgemma/triage-specialty.md)) describes today's surgical gate ("Triage
sets status and priority first"); in a telehealth org its button unlocks after the priority only.

**D7. Telehealth specialties: a built-in Medicine field, more names under mental health, pickers
from the catalogue.**

- A new built-in field `medicine` ("Medicine", not in use on a new server, **no Beta mark**: the
  mark meant "not yet reviewed by a practitioner", and that review is no longer asked for names,
  ORG20) with the list Kyle approved (ORG12): Family medicine, Internal medicine, Pediatrics,
  Obstetrics and gynecology (approved as "Women's health"; renamed (ORG21), see
  [Built-in names and their source](#built-in-names-and-their-source)), Dermatology,
  Rheumatology, Endocrinology and diabetes, Cardiology. Mental health gains Psychiatry and
  Psychotherapy beside "Mental health". The anesthesia and mental health fields keep their Beta
  marks: they are about features that still need review, not about names. Seeded the way
  `apps/web/db/migrations/specialties.sql` and `apps/web/lib/specialties/builtin.ts` seed the
  others (fixed keys, fixed ids). Keys carry the field (`medicine_pediatrics`, and so on) because
  `pediatrics` is already Pediatric Orthopedics (F23).
- These ten are built-in names, so the new rule applies (F24, ORG20): each comes from a named
  public source, the commit cites the source and the entry each name matches, and the docs'
  Sources and credits page credits it. The source picked is the UK's statutory list of recognised
  medical specialties (Open Government Licence); the mapping is in
  [Built-in names and their source](#built-in-names-and-their-source).
- The Telehealth preset sets `in_use`: Medicine and mental health on, orthopedics off. Names
  people and patients already hold stay (the writer keeps held names, F5).
- Pickers read one list, `offeredSpecialtyNames(profile)` (new; the server-side twin of the private
  helper in `apps/web/lib/testAccounts/create.ts`), from a `specialtyFields` field in the
  organisation profile (the shape the specialties plan planned for T2). This works before the
  specialties cutover: the arrays still store names, and the writer already accepts catalogue
  names of fields in use.
- MedGemma's triage suggestions (when built) take the specialties in use; nothing extra here.
- Coordination: T2 and T3 belong to the specialties plan. If that thread has not started them
  when Phase 4 starts, Phase 4 builds the profile field and swaps the pickers triage and clinicians
  use in the show-ready path, in that plan's shape, and tells that thread. Its admin "Specialties"
  section (T2) replaces Phase 4's small "Specialty fields in use" card later.

*Rejected:* keeping orthopedic names for telehealth (ORG5 note: "Ortho doesn't line up anymore").
Organisations making their own names: see [Organisations' own specialties](#organisations-own-specialties)
(Kyle's ORG12 note), proposed as Phase 4B.

**D8. Care-team words follow the modules; stored roles don't change.** One helper,
`careTeamRoleWord(role, modules)` (new): with surgery off the lead reads "Lead clinician" and
"Assistant" is not offered (its description is "Assist the lead surgeon"); Consulting, Triage and
Coordinator stay. The stored key stays `surgeon`, so the chart rule, `isLeadRole()` and every
client keep working unchanged. Case roles (surgeon, anesthesia provider, supervisor, nurse) live only inside
My cases and hide with it.

**D9. Start screen follows the modules, with no new column.** `startScreenFor(setting, modules)`
(new, shared): `my_cases` opens My cases only while surgery is on, otherwise the usual landing page.
Until the queue exists, a telehealth user lands on Home, whose first tile is Patient Dashboard (as
today; the My cases tile is gone). The Start screen setting is hidden while it has only one choice.
When the queue ships it adds `queue` to `START_SCREENS`; in an organisation with the queue on and
surgery off, the stored default (`dashboard`) opens the queue. Decided: ORG17, "The queue, unless
the person picked otherwise". Kyle's note on using MedGemma to help with the queue is being
written in [docs/features/medgemma/telehealth.md](../medgemma/telehealth.md) (branch
`docs/medgemma-telehealth`, another worker); it changes nothing here.

**D10. What "off" does (ORG3).**

| Part | Off |
| --- | --- |
| Menus, home tiles, chart sections, settings rows, admin cards | Hidden |
| Pages and deep links (`/my-cases`, `/theatre-list`, `/anesthesia-settings`, phone links) | A short "switched off" page: "Surgery and theatre is switched off for this organisation. An admin can switch it on under Modules." |
| Routes that create or change module records | 403 `feature_off` with the module's sentence (the code clients already handle, F10) |
| Routes that read | Still answer (an open chart, an export, a backup stay complete) |
| Notices and reminders | Not sent (D12) |
| Data | Kept, untouched; all back when switched on |
| Exports and backups | Always include everything, whatever is switched |

**D11. Sync rules don't change.** Buckets keep sending what they send; an organisation without
surgery has empty case tables. Phones hide by the profile. *Rejected:* gating buckets by module (a
synced switch table, and a full download on every switch).

**D12. Notices carry their module.** Each notice kind in `NOTICE_KINDS` gets `module`
(`case_list.*` → `surgery`, `anesthesia.*` → `anesthesia_record`). The sender drops a kind whose
module is off (one check in `apps/web/lib/NotificationService.ts`), the sweep skips its steps, and
the phone's local reminder checks the seam. A notice already delivered stays in the list; tapping
it opens the "switched off" page.

**D13. Docs: a `modules:` field and a badge (ORG9).** Frontmatter `modules: [surgery]` or
`[anesthesia_record]`; the docs page shows a small greyscale badge under the title ("Surgery and
theatre"), like the Beta badge; the badge links to `admin/modules` (new page). Filtering by module
is optional, later. Tagged pages: the 4 wholly surgical pages and the 9 anesthesia pages (13).
Mixed pages get a short inline note only where a paragraph is module-only (triage statuses, care
roles, Given in theatre). The docs site stays standalone (no `@firstline/shared` import): the
module names are copied into `apps/docs/lib/modules.ts` (new) with a test against the shared list.

**D14. Demo: the server stays "Both" and a visitor's choice narrows only their own screens
(Phase 8).** The demo organisation keeps everything on, as today. When Kyle's new demo entry asks
"surgical missions or telehealth?", the answer is stored on the visitor's row and narrows the
modules that visitor's web pages and phone show; the server's switches don't change and no route
reads the narrowing. Waits for Kyle's demo redesign.

**D15. Pharmacist modes (ORG7 note, ORG14): only the switch point now.**

| Mode | What pharmacists do | Needs |
| --- | --- | --- |
| No pharmacist accounts (today, default) | Open the patient's prescription link or QR, unlock with the 6-digit code, mark Not Reviewed / Partially Filled / Declined / Completed | Nothing new |
| Pharmacist accounts | Sign in, see "Prescriptions to fill" for their pharmacy or pickup point, record what was given, cost and a receipt photo, no chart beyond the prescription | A rights decision (a Clinician account with the Pharmacist kind, or a narrower one), a list screen, pickup points (`pharmacy_pickup`), a reimbursement export |

Decided (ORG14): "Keep today's link and code; plan only the switch point; decide after talking to
the client". The switch point: one function, `pharmacyMode()` (new, in Phase 2), returning `link`; the two
pharmacy page routes ask it. No setting, no screen. Phase 9 stays a placeholder until Kyle has
talked to the client.

**D16. Medevac leftovers go.** The search filter value stays answered (old screens), the badge and
the "Med-evac" wording in two component comments go, in Phase 2. Nothing else.

**D17. Patient channels stay core; build on Telegram (ORG15).** Decided: "Core for now; revisit
when WhatsApp lands", with the note "Just build off telegram for now. I'll add in WhatsApp support
on a different agent. It'll be a similar UX just different channel". Every preset keeps the
channel setup step. Nothing in this plan reads a channel: where a phase writes words about how
patients reach the organisation, it uses the channel's own label from
`packages/shared/src/messaging/channels.ts` or a channel-neutral word ("the patient's chat"), so
WhatsApp needs no change here. Telegram-specific files (the bots, `telegram-db-helpers.ts`) are
touched only where a phase already must (the intake create path's default status, Phase 3).

**D18. Setup: one checklist step, changeable later.** A new step in the setup checklist, "What kind
of organisation is this?" (Surgical missions / Telehealth / Both), opens Admin → Modules. It writes
`organization_profile.module_preset` (new, empty = never chosen = today's switches) and applies the
preset. This step also answers programs PRG8 ("How does your organisation work?") through D3, so
programs Phase 1 doesn't add a second step. Changing the preset later shows what will change and
only fills switches: it never deletes, never touches held specialties, and leaves the anesthesia
Beta switch to Beta features.

## Organisations' own specialties

Kyle's ORG12 note: "I am wondering about the complexity of enabling orgs to set their own
'speciality' like orthopedics and then sub specialties like orthopedics back / spine in the admin
dashboard? So they can make up their own names and then also disable the ones they don't need."

**What exists.** The tables fit already: `specialty_fields` (a field such as Orthopedics, with
`in_use`) and `specialties` (names under a field, with `retired_at`). The one writer accepts any
catalogue name of a field in use (F5), so a name added to the catalogue is valid at once. The
specialties plan has **T6** (`feat/specialty-admin-edit`): admins add, rename and retire
specialties and map `unsorted` names, after its cutover (C1, C2, which wait for its Q51, Q52).

**What Kyle asks adds:** admins creating their own **fields** with names under them, and
switching fields and names off.

**Complexity, honestly: medium for adding and switching off, larger for renaming.**

| Part | State | Work |
| --- | --- | --- |
| Tables | Fit | None. No migration: an organisation-made row is told apart by its key (`org:<random>`, never a word a later built-in could take; F23), with a random id |
| Admin screens | Missing | Web: a Specialties section (fields with an in-use switch, names under each, Add field, Add name, Retire / Bring back). Phone: a "change this on the web" row (`apps/mobile/src/components/admin/shared/WebOnlyPartRow.tsx`) in the first slice |
| Pickers | Phase 4 (web) and Phase 5 (phone) make every picker read `specialtyFields` from the profile | Organisation-made names show up with no extra work |
| Built-in rows | Fixed keys and ids on every server, `ON CONFLICT DO NOTHING` (F23) | An organisation may switch built-in fields off and retire built-in names; it may not rename them before the cutover |
| Renaming | Arrays (`users.doctor_specialty`, `patients.specialties`) still store names until the cutover; phones read the arrays | A rename before the cutover would leave arrays and phones on the old name and the database would make an `unsorted` row on the next save. **Renaming waits for the cutover** (T6 as written) |
| Retiring, switching a field off | Holders keep their names; chart access unchanged (F25) | Safe now |
| Unique names | One name once across all fields (case ignored) | "Spine" can't exist under two fields; the screen says so and offers the existing row |
| Two specialties per person (`MAX_SPECIALTIES`) | Unchanged | A sub-specialty such as Spine counts as one of the two |
| Notifications by specialty | Picking a specialty notifies the clinicians who hold it | A brand-new name has no holders: triage sees today's "no clinicians" modal until an admin gives the name to someone |
| Demo | Catalogue rows have no demo space; the reset keeps them | Catalogue edits blocked on the demo (like Beta features); the section is read-only there |
| Backups | `specialty_fields` and `specialties` are in the backup | Organisation-made rows come back with it |
| MedGemma's triage list | Takes the organisation's list with each field | Works with organisation-made names; a long list makes the request longer (that plan's business) |
| Other languages, "Start here" | Names are free text (not translated); Start here has rows for built-in fields only | Organisation-made names show as typed in every language; their holders get the general Start here |
| The source rule (F24, ORG20) | About built-in names | Organisation-made names are the organisation's own words: no source needed, no Beta mark |

**Smallest slice (Phase 4B, web and server, no migration):** add a field, add names under
any field (on patients or not), retire and bring back a name, switch a field off. No rename, no
delete, no merging, no mapping of `unsorted` names. Grows Phase 4's "Specialty fields in use" card
into the Specialties section of the specialties plan's T2, in its shape.

**Where and when (decided, ORG19):** "Phase 4B here, right after the telehealth milestone: add fields and
names, retire them, switch fields off; renaming waits for the specialties cutover". A lettered phase
here rather than widening T6, because T6 waits for the cutover and adding, retiring and switching
off don't. T6 keeps renaming, mapping `unsorted` names and phone editing, after the cutover. The
specialties thread is told before 4B starts.

## Built-in names and their source

Rule (ORG20, replacing the clinician rule in F24): a **built-in** specialty name comes from a named
public source. The commit that adds it cites the source and the entry it matches, and the docs'
[Sources and credits](https://docs.firstline.care/about/sources-and-credits/) page credits the
source. A name may differ from the entry only by US spelling, a dropped qualifier, or a common
name for the same specialty; the commit and the credits page record the entry. Field names
(Medicine, Mental health) are groupings, not specialties, and need no source. Names organisations
make themselves (Phase 4B) need no source.

**Candidates checked (30 Dec 2026):**

| Source | Terms | Covers the ten? | Verdict |
| --- | --- | --- | --- |
| **UK: The Postgraduate Medical Education and Training Order of Council 2010 (SI 2010/473), Schedule "Recognised specialities within the United Kingdom" (as substituted 31 Dec 2020), and articles 3 and 4 (General Practitioner Register)**, [legislation.gov.uk/uksi/2010/473/schedule](https://www.legislation.gov.uk/uksi/2010/473/schedule) | Crown copyright, [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/): free to copy, adapt and use worldwide, commercial use included, with an attribution statement | All ten, with general practice from articles 3 and 4 and psychotherapy as "Medical psychotherapy (formerly known as psychotherapy)" | **Picked**: a statutory list, free to use and credit, and it names psychotherapy |
| NUCC Health Care Provider Taxonomy (US), [nucc.org](https://nucc.org/index.php/21-provider-taxonomy/111-permission-to-use-and-distribute-the-health-care-provider-taxonomy-code-set) | AMA copyright; permission only for products in the United States, no changes or derivative works; a licence for commercial use | Most, and the orthopedic subspecialties | Unsuitable: US-only permission, no derivatives, and a self-hosted open-source app is used outside the US |
| ABMS member boards' specialty and subspecialty certificates, [abms.org](https://abms.org/member-boards/specialty-subspecialty-certificates/) | [Website terms](https://www.abms.org/terms-of-use/): individual, non-commercial use only; other use needs written consent | Most; no psychotherapy | Unsuitable on terms |
| UK GMC approved curricula, [gmc-uk.org](https://www.gmc-uk.org/education/standards-guidance-and-curricula/curricula) | GMC website content; not checked further | The same specialties as the statutory list (the GMC works from it) | Not needed: the statutory list is the primary source and has a clear licence |
| ILO ISCO-08 occupation codes | Occupation groups (for example generalist and specialist medical practitioners), not specialties | No | Unsuitable on scope |
| SNOMED CT | Licensed by SNOMED International; free only in member countries | Yes | Unsuitable: not free to use everywhere Firstline is installed |

**The ten names (and today's built-ins) against the picked source:**

| Built-in name | Field | Source entry (SI 2010/473) | Word for word? |
| --- | --- | --- | --- |
| Family medicine | Medicine | "general practice" (the General Practitioner Register, articles 3 and 4; general practice is not in the Schedule) | No: the common international name for the same specialty |
| Internal medicine | Medicine | "General (internal) medicine (formerly known as general medicine)" | No: qualifier dropped |
| Pediatrics | Medicine | "Paediatrics" | US spelling |
| Obstetrics and gynecology (approved as "Women's health") | Medicine | "Obstetrics and gynaecology" | US spelling. "Women's health" has no entry and is wider than the specialty, so it is renamed (ORG21) |
| Dermatology | Medicine | "Dermatology" | Yes |
| Rheumatology | Medicine | "Rheumatology" | Yes |
| Endocrinology and diabetes | Medicine | "Endocrinology and diabetes mellitus (also known as endocrinology)" | No: "mellitus" dropped |
| Cardiology | Medicine | "Cardiology (formerly known as cardio-vascular disease)" | Yes |
| Psychiatry | Mental health | "General psychiatry (also known as psychiatry, as general adult psychiatry, and as mental illness)" | Yes, as the "also known as" name |
| Psychotherapy | Mental health | "Medical psychotherapy (formerly known as psychotherapy)" | Yes, as the former name. In the UK it is a doctors' specialty; in Firstline it also holds therapists who are not doctors |
| Anesthesia (today) | Anesthesia | "Anaesthetics" | No: spelling and form. Predates the rule; kept |
| Mental health (today, the field's one name) | Mental health | Closest: "General psychiatry (… and as mental illness)" | No. Predates the rule; kept |
| The eight orthopedic names (today): Hand & Upper Extremity, Foot & Ankle, Spine, Sports Medicine & Arthroscopy, Orthopedic Trauma, Pediatric Orthopedics, Orthopedic Oncology, Total Joints & Arthroplasty | Orthopedics | The field matches "Trauma and orthopaedic surgery (also known as orthopaedics …)"; the eight are areas within it with no entries of their own | No. They predate the rule and stay (renaming waits for the cutover anyway); a new built-in orthopedic name would need a source |

**The credit** (Phase 4) goes in a new section "Specialty names" on
`apps/docs/content/docs/about/sources-and-credits.mdx`, in that page's table form: what (the list of
recognised specialties and the General Practitioner Register), whose (UK legislation, Crown
copyright), licence (Open Government Licence v3.0, with its statement "Contains public sector
information licensed under the Open Government Licence v3.0."), where in Firstline (the built-in
specialty lists), and the table above in short. The page's `code:` list gains
`apps/web/lib/specialties/builtin.ts` and `apps/web/db/migrations/specialties.sql`.

## Data model

| Table | Column | Type, default | Phase | Note |
| --- | --- | --- | --- | --- |
| `org_modules` (new) | `key` | varchar(64), primary key | 1 | A key from `MODULES` |
| | `enabled` | boolean, not null | 1 | |
| | `changed_by_id`, `changed_by_name`, `changed_at`, `created_at` | as in `org_feature_flags` | 1 | Name kept as a snapshot |
| `organization_profile` | `module_preset` | varchar(16), null; check (`surgical`, `telehealth`, `both`) | 1 | Null = never chosen |
| `status` enum | values `New`, `In care`, `Follow-up`, `Closed` | added | 3 | Add-only migration |
| `specialty_fields` / `specialties` | built-in rows `medicine` and its names; two more mental health names | rows, `in_use` false | 4 | Same seeding as today's built-ins |
| `missions` | `modules_off` | jsonb list, not null, default `[]` | 7 | Exclusions (D4) |
| `demo_visitors` | `module_view` | varchar(16), null | 8 | Demo only |
| `specialty_fields` / `specialties` | organisation-made rows, key `org:<random>` | rows only, no column | 4B | No migration |

Side lists, per new table or column:

- [ ] Baseline regenerated (`apps/web/db/baseline/schema.sql`) and migrations generated, never
  hand-written, each in `_journal.json` (don't hard-code numbers; `main` is at 0109 today).
- [ ] Backups: `org_modules` in the server-only backup list with a comment saying why it is
  restored when `org_feature_flags` is not (`apps/web/lib/backup/tables.ts`); `module_preset` and
  `modules_off` in the column maps (`apps/web/lib/backup/columnMaps.ts`).
- [ ] Sync rules: none for `org_modules` (clients read the profile); `missions.modules_off` rides on
  `SELECT * FROM missions`; the phone's local schema lists it (`apps/mobile/src/db/powerSyncSchema.ts`)
  in Phase 7B.
- [ ] Demo: `org_modules` in `WIPE_TABLES` and the seed writes the demo's switches (everything on);
  `apps/web/lib/demo/resetPlan.ts` test passes; `SEED_VERSION` bumped when the seed changes.
- [ ] Delete paths: none (no patient data); a deleted mission takes its column with it.
- [ ] Upgrade rehearsal from `main`'s seeded database for each migration (every existing server
  reads as Surgical missions, every patient keeps its status).
- [ ] Demo policy: the new admin route is `write(..., "block")` like Beta features
  (`apps/web/lib/demo/policy.ts`), its section listed in `apps/web/lib/demo/adminSections.ts`.

## Flows

```
Setup checklist → "What kind of organisation is this?"
  [Surgical missions]  surgery on · orthopedics in use · work style missions · word Mission
  [Telehealth]         surgery off · Medicine + mental health in use, orthopedics off ·
                       work style programs · word Program (suggested) · telehealth modules on
                       once they exist
  [Both]               surgery on · all three fields in use · work style both
  → saved; Admin → Modules shows each switch; the checklist step is done

Any client asks "is X on?"
  web:    useModule("surgery")      ← useOrg().modules
  phone:  useModule('surgery')      ← cached org profile (refreshed on start / foreground)
  server: isModuleEnabled("surgery") ← org_modules row, else the default

Admin switches a module off
  → row written (who, when) → profile answers without it → web at next page load, phones at next
    foreground (≤ 1 min) → screens hide; routes refuse new records (403 feature_off); notices stop
  → switch on → everything back

Triage in a telehealth org
  new patient (status New) → priority → specialty (offered: fields in use)
  → status In care, specialty clinicians notified → clinician: notes, prescription, Follow-up/Closed
```

## Admin and user experience

**Admin → Modules** (new section, web and phone, under Organization next to Beta features):

- The preset at the top: "This organisation: Telehealth" and "Change…", which lists what would
  change before it saves.
- One row per module: title, one line, a switch, "switched by Amira, 3 Jan". The anesthesia record
  shows its Beta mark and "Switch it in Beta features" (one switch, one place).
- Until the specialties plan's admin section exists: a card "Specialty fields in use" (Orthopedics,
  Anesthesia, Mental health, Medicine) with switches.
- Can't: delete module data, rename modules, switch modules per person.

**Telehealth org, clinician or triage**: Home shows Patient Dashboard, Create Patient, Messages,
Notifications, Settings (no My cases). The dashboard's status filter offers New / In care /
Follow-up / Closed. The chart has no Cases or Anesthesia section, no "Given in theatre", no "Fill
from case". Care team: Lead clinician, Consulting, Triage, Coordinator. Settings: no Start screen,
no time display for case lists, no "Case list" notice switch.

**Surgical org**: no visible change. Admin → Modules exists (and the setup step), nothing else.

**Mission form (Phase 7)**: "Modules for this mission": the organisation's modules, ticked; unticked
ones are hidden in that mission only. Can't switch on a module the organisation has off.

**Docs**: a badge under the title of module pages; `admin/modules` explains the switches and
presets.

## Edge cases

### Switching and presets

| Case | Handling | Phase |
| --- | --- | --- |
| Surgery switched off mid-mission with cases planned | Cases, drafts and calls kept; reminders and notices stop; open calls stay open and resume when switched on | 2 |
| Admin switches the preset back (Telehealth → Surgical) | Switches and fields refilled; telehealth statuses already set stay on their patients and show as is; nothing deleted | 1, 3 |
| Anesthesia Beta on, then surgery off | Anesthesia counts as off (requires surgery); its Beta switch keeps its state | 0, 2 |
| A module switched off while someone is on its page | Web: next navigation shows the "switched off" page; a save answers `feature_off` with the sentence | 2 |
| Preset never chosen (every server today) | Defaults = Surgical missions; checklist step shows as not done | 1 |

### Links, notices and clients

| Case | Handling | Phase |
| --- | --- | --- |
| A chart or list opened from an old notification for a hidden module | Opens the "switched off" page (web) or the notification list with the same sentence (phone, `targetFor`) | 2, 5 |
| Deep link `/my-cases`, `/theatre-list?mission=…`, phone `my-cases`, `theatre-list/:missionId` | Same page | 2, 5 |
| Offline phone with stale switches | Keeps the last profile it saw; a write to a switched-off module is refused on arrival (`feature_off`) and shown, never silently dropped; anesthesia changes go to "Not on the server" as today | 5 |
| A client sends a surgical status for a telehealth patient (a stale offline phone, a script) | Server refuses (400, plain sentence); a create with the surgical default becomes `New` | 3 |
| Web tab open while an admin switches | Next page load picks it up (the layout reads the profile per request) | 2 |

### Both orgs and missions

| Case | Handling | Phase |
| --- | --- | --- |
| Both org, patient with no mission | Surgical set (the organisation has surgery on) | 3 |
| Patient moves from a telehealth program to a surgical mission | Keeps its status until someone changes it; the picker offers the new set plus the current value | 3, 7 |
| Organisation switches a module off that a mission had on | Hidden in that mission too; the mission's own exclusions kept | 7 |
| Mission excludes surgery but a patient there has planned cases | Cases kept, hidden in that mission's screens; Theatre list for that mission shows the "switched off" line | 7 |

### Data, demo and operations

| Case | Handling | Phase |
| --- | --- | --- |
| Backup and restore | `org_modules` and `module_preset` come back with the backup; anesthesia Beta stays off after a restore, as today | 1 |
| Restore of a backup taken before this plan | No rows: defaults (Surgical), as the server was | 1 |
| Demo nightly reset | Seed writes everything on; visitors' narrowing kept with their account (Phase 8) | 1, 8 |
| Data export of a patient | Includes planned cases and anesthesia records whatever is switched | 2 |
| Statistics | Specialty spreads read the catalogue; status counts (when added) group by set | 4 |
| Status names in other languages | Staff screens are English on `main`; the four names go into the languages glossary when that branch lands. Patients never see the status today (checked the intake and prescription pages), so the 8 intake languages need nothing now | 3 |
| An organisation retires a specialty patients still hold | Kept on those patients and people, shown as is; not offered for new picks; chart access unchanged | 4B |
| CSV import with surgical statuses into a telehealth org | Surgical default becomes `New`; any other surgical value refused per row with the reason | 3 |

## Phases

Each phase: one branch off `main`, one worker run, docs in the same merge. "Safe to start now"
means no other thread's in-flight files are touched; "waits for" names what must land first.

### Phase 0: the seam, no behaviour change (safe to start now)

- [ ] **0-contract** (lead, first commit): `packages/shared/src/modules/index.ts` (new): `MODULES`
  (`surgery`, `anesthesia_record`), `modulesOn(profile)`, `isModuleOn(profile, key)`,
  `MODULE_OFF` wording, `PRESETS`; `modules?: string[]` on `PublicOrgProfile`
  (`packages/shared/src/org/types.ts`); tests.
- [ ] **0A web and server**: `apps/web/lib/modules.ts` (new): `enabledModules()` (never throws;
  defaults on error), `isModuleEnabled(key)`, `moduleOffBody(key)`; `modules` added in one helper
  that `getPublicOrgProfile()` and `apps/web/app/layout.tsx` both call (F2); `useModule()` and
  `<ModuleGate>` in `apps/web/components/modules/` (new); the six web Beta checks (F3) through the
  seam; every surgical entry point through the seam: home tile, bottom menu, user drawer (2), the
  three pages, chart sections (`cases`, anesthesia), Given in theatre, Fill from case, the clearing
  dialog on the dashboard, Start screen and time display settings, the "Case list" notice switch,
  mission case settings dialog; `gate()` in `apps/web/lib/my-cases/http.ts` and the anesthesia gate
  ask the seam; the sweep asks it. All answer "on" with today's data.
- [ ] **0B phone** (phone worktree, after 0-contract): `apps/mobile/src/hooks/useModule.ts` (new)
  from `useOrgProfile()`; `useAnesthesiaFeature()` becomes a wrapper; the home tile, the 6 stack
  screens and 2 link entries, chart entries (cases block, anesthesia entry, Given in theatre, Fill
  from case), the dashboard clearing sheet, settings rows, notification targets and the local
  reminder ask the seam.
- [ ] Proofs: a guard test on each side (`apps/web/lib/modules.guard.test.ts`,
  `apps/mobile/src/utils/__tests__/modules.guard.test.ts`, both new) that parses the code and fails
  when a file imports My cases or anesthesia components, links to their pages or reads
  `betaFeatures` outside the seam, with an allow-list of file, count and reason; the helper broken
  on purpose (always off) to show the suites notice; screenshots before and after (web Home, chart,
  dashboard, settings; phone Home, chart, Settings) on a seeded database, Surgical preset: no
  difference.

**Done when:** the guard tests pass, the before/after screenshots match, `modules` is in the
profile on web and API, and no screen changed.

### Phase 1: switches, preset, setup step (server and web admin; waits for 0A)

- [ ] Migration: `org_modules`, `organization_profile.module_preset`; side lists (Data model).
- [ ] Routes `GET /api/admin/GET/modules` and `POST /api/admin/POST/modules` (new; admins; demo
  blocks writes); preset apply (switches, specialty `in_use`, work style, word suggestion).
- [ ] Admin → Modules on the web (`apps/web/components/adminDashboard/sections/modules/`, new) and a
  read-and-switch section on the phone (`apps/mobile/src/components/admin/sections/modules/`, new;
  ships in the 1.0 store build, works from day one through the server).
- [ ] The demo blocks the preset route; the reset comment in `apps/web/lib/demo/resetPlan.ts`
  ("No route writes them") says the preset now writes `in_use`.
- [ ] Setup checklist step (`apps/web/lib/admin/setupChecklist.ts`); programs Phase 1 told not to
  add its own step.
- [ ] Rewrite programs D5 (`docs/features/programs/README.md`): work style = defaults; hiding is the
  module switch.
- [ ] Docs: `apps/docs/content/docs/admin/modules.mdx` (new), `admin/organization.mdx` (preset),
  `admin/beta-features.mdx` (anesthesia needs surgery).

**Done when:** on a fresh database an admin picks Telehealth in the checklist, Admin → Modules shows
surgery off and who switched it, the profile no longer lists `surgery`, and a backup restored on a
second database brings the switches back.

### Phase 2: surgery off on the web and server (waits for 1)

- [ ] Check that every Phase 0 gate hides its entry point when off (the gates read the seam since
  Phase 0; no server could say "off" before Phase 1); the three pages and their deep links show the
  "switched off" page; `gate()` and the anesthesia gate refuse writes with `feature_off`.
- [ ] `module` on notice kinds; the sender drops them; the sweep skips; tests per kind.
- [ ] Medevac leftovers (D16).
- [ ] `pharmacyMode()` returning `link`, asked by the two pharmacy page routes (D15); no setting.
- [ ] Docs: the 13 tagged pages get their badge (Phase 6A mechanism), `clinicians/doctor.mdx`,
  `clinicians/patient-chart.mdx`, `clinicians/prescriptions.mdx` notes.

**Done when:** with surgery off, a browser walk through Home, dashboard, chart, settings and admin
shows no surgical word; `/my-cases` shows the switched-off page; a My cases POST answers 403
`feature_off`; no case notice is written in a day of the sweep; with surgery on, screenshots match
Phase 0's.

### Phase 3: telehealth statuses (server and web; waits for 0A; migration pushes alone)

- [ ] Migration adding the four values; `SURGICAL_STATUSES`, `TELEHEALTH_STATUSES`,
  `statusSetFor()`, `defaultStatusFor()` in `packages/shared/src/patient/enums.ts`.
- [ ] Gate and options: `hasStatusAndPriority`, `getFilteredStatusOptions`, `canEditSpecialty` and
  the specialty cell read the set (D6); specialty pick moves New → In care on the server.
- [ ] Server: the five create paths (F8) and the patient update route accept only the set's
  values; CSV import mapping.
- [ ] Web: status dropdowns and filters, table columns, the take-case cell's branches for the
  telehealth set, the web's copy `apps/web/data/patientStatus.enum.ts`.
- [ ] Docs: `clinicians/triage.mdx` (the telehealth set and gate), inline note on
  `clinicians/doctor.mdx`.

**Done when:** in a telehealth org a patient arriving through the intake form (Telegram today)
shows `New`; triage sets a priority,
picks Family medicine, the row shows `In care` and the specialty's clinicians are notified; a
surgical org's triage flow is unchanged (screenshots).

### Phase 4: telehealth specialties and care-team words (waits for the specialties thread's answer on T2/T3; migration pushes alone)

- [ ] Built-in `medicine` field (`beta: false`) and names, mental health names (D7), migration and
  `apps/web/lib/specialties/builtin.ts`; the preset sets `in_use`. The commit cites SI 2010/473
  and the entry each name matches ([Built-in names and their source](#built-in-names-and-their-source)).
- [ ] Credit: the "Specialty names" section on `apps/docs/content/docs/about/sources-and-credits.mdx`
  with the Open Government Licence statement, and the two files in its `code:` list.
- [ ] Its own small commit: rewrite the rule line in
  `docs/features/specialties-and-demo-entry/README.md` ("Every clinical name beyond these needs a
  clinician of that field, named in the commit.") to "Every built-in name beyond these comes from a
  named public source, cited in the commit and credited on the docs site (Kyle, ORG20; see
  docs/features/org-modules/README.md)." That file is the specialties thread's: tell it first.
- [ ] `specialtyFields` in the profile; `offeredSpecialtyNames()`; web pickers on the show-ready path
  (dashboard specialty cell and dropdown, filters, create patient, sign-up and profile specialty
  picker, admin user creation) read it.
- [ ] Statistics read the catalogue (F21).
- [ ] `careTeamRoleWord()` (D8) on web care-team screens and the take-case cell.
- [ ] "Specialty fields in use" card in Admin → Modules (until the specialties plan's section).
- [ ] Docs: `leadership/roles.mdx` (Lead clinician), `clinicians/triage.mdx` (specialty lists).

**Done when:** a telehealth org's pickers offer Medicine and mental health names and no orthopedic
ones; a patient can be routed to Psychotherapy; a surgical org's pickers show the eight names as
today.

### Phase 4B: organisations' own specialties (right after M1, decided ORG19; no migration)

- [ ] Specialties section on the web (grows Phase 4's card, in the specialties plan's T2 shape):
  add field, add name, retire and bring back, switch a field off; route with its demo rule
  (blocked) in `apps/web/lib/demo/policy.ts`.
- [ ] Keys `org:<random>`, random ids; names checked against the unique-name rule with a plain
  sentence.
- [ ] Phone: a "change this on the web" row; pickers already read the profile (Phase 5).
- [ ] Tell the specialties thread: T6 keeps rename, `unsorted` mapping and phone editing.
- [ ] Docs: the admin page for specialties. Organisation-made names need no source (ORG20).

**Done when:** an admin adds a field "Physiotherapy" with "Back and spine", gives it to a
clinician, triage routes a patient to it and that clinician is notified; retiring it keeps it on
that patient and removes it from the pickers.

### Phase 5: the phone (waits for 2, 3, 4; ends in the 1.0 store build)

- [ ] Check Phase 0B's gates with surgery off (they are live in every build since 0B); the
  switched-off page for phone links and notice taps.
- [ ] Statuses, gate, filters, offline create default, CSV parser; `PatientMobileActions` drops its
  own status list for the shared sets; its stricter surgical order (status before priority) stays
  as it is, since surgical orgs must see no change.
- [ ] Specialty pickers from the cached profile (offline); care-team words.
- [ ] The 1.0 App Store build (ORG11, ORG16), from `main` after this phase merges.
- [ ] Docs: `clinicians/mobile-app/index.mdx`, phone screenshots.

**Done when:** on the simulator, a telehealth org shows no surgery on Home, chart, dashboard and
Settings, online and offline; a status set offline syncs and is accepted; a surgical org's phone
screens match Phase 0's.

### Phase 6: docs tags and the final docs package

- [ ] **6A (safe to start now)**: `modules:` frontmatter, the badge component
  (`apps/docs/components/module-tag.tsx`, new), `apps/docs/lib/modules.ts` (new); tag the 13
  pages (today they are all surgery and anesthesia, so the tag is already true).
- [ ] **6B (after 5)**: shared pages, single writer: `about/roadmap.mdx`,
  `leadership/status-and-limits.mdx`, `leadership/getting-started.mdx`, `index.mdx`; screenshot
  pass; link check of the built site; inline notes on the remaining mixed pages that need one.

**Done when:** the docs build passes `node apps/docs/scripts/code-refs.mjs`, every tagged page shows
its badge, and the getting-started page says how a telehealth organisation starts.

### ★ Milestone M1: show-ready for the telehealth client (after Phases 0 to 6, with the 1.0 store build)

Decided (ORG11): "Web and phone: the milestone includes one store build". An admin creates an
organisation with the Telehealth preset; a patient registers through the intake form in Arabic
(on Telegram today; the same steps on WhatsApp once Kyle's channel lands); triage sets a priority
and a Medicine specialty; the clinician writes a note and a prescription on the web and on the
phone (1.0 from the App Store or TestFlight); the pharmacist opens the pharmacy page with the code;
nowhere on web or phone is there surgery.

### After M1

| Phase | What | Gate |
| --- | --- | --- |
| 4B | Organisations' own specialties | Right after M1 (ORG19) |
| 7A / 7B | Per-mission picks (D4), pre-ticked by kind (ORG18) | 7A after M1; 7B rides the next phone build after 1.0 |
| 8 | Demo hook (D14) | Waits for Kyle's demo redesign |
| 9 | Pharmacist accounts mode (D15) | Waits for Kyle's talk with the client (ORG14) |
| Queue | `consult_queue` key, Queue start screen (D9) | The consultation queue plan's Phase 1 |
| WhatsApp | A channel in `channels.ts`, not a module; revisit whether channels need a switch (ORG15) | Kyle's separate agent |
| Pharmacy and pickup | `pharmacy_pickup` key; partner pharmacies, pickup points, receipts, reimbursement | Needs its own plan |
| Households, restricted therapy notes, telehealth intake fields | Each decides whether it is a module | Their own plans |

## Decisions from Kyle

Board `org-modules`, answered 30 Dec 2026.

| # | Question | Decision | Where |
| --- | --- | --- | --- |
| ORG1 | How an org chooses | "A preset at setup (Surgical missions / Telehealth / Both) that sets module switches; admins adjust later" | D1, D2, D18 |
| ORG2 | Org-wide or per mission | "Org-wide switches, and each mission/program picks from the modules the org has on" | D4, Phase 7 |
| ORG3 | What off does | "Hide screens and menus, keep the data, can switch back on (like Beta Features)" | D10; programs D5 note |
| ORG4 | Statuses with surgery off | "A short telehealth set (New, In care, Follow-up, Closed); request states live in the queue" | D5, D6 |
| ORG5 | What disappears with surgery off | All ticked: My cases and Theatre list; Pre-Op/Peri-Op/Post-Op and the cleared step; anesthesia record and settings; Given in theatre; surgeon/anesthesia/assistant roles; orthopedic specialties (unless added); Medevac. Note: "I imagine we will have to add new specialists for this domain. Ortho doesn't line up anymore" | D1, D7, D8, D16 |
| ORG6 | Telehealth features as modules | "Yes: every organisation sees only what it switched on" | D1 |
| ORG7 | Roles | "Keep account types; use specialties (incl. mental health) and care-team roles". Note on pharmacist modes (with and without accounts) | D8, D15, ORG14 |
| ORG8 | Landing | "Start screen follows the modules: the queue for telehealth, My cases for surgery" | D9 |
| ORG9 | Demo and docs | "Demo entry asks 'surgical missions or telehealth?' and docs mark pages by module". Notes: demo UX redesign coming; a docs tag "is a good approach" | D13, D14 |
| ORG10 | Next | "A full phased plan doc first, then build" | This doc |
| ORG11 | Phone in the telehealth demo | "Web and phone: the milestone includes one store build" | M1, Phase 5 |
| ORG12 | Built-in telehealth specialties | The short list as proposed (Family medicine, Internal medicine, Pediatrics, Women's health, Dermatology, Rheumatology, Endocrinology and diabetes, Cardiology; Psychiatry and Psychotherapy under Mental health). Note: "That all sounds good, but I am wondering about the complexity of enabling orgs to set their own 'speciality' like orthopedics and then sub specialties like orthopedics back / spine in the admin dashboard? So they can make up their own names and then also disable the ones they don't need." | D7, Organisations' own specialties, Phase 4B, ORG19, ORG20 |
| ORG13 | Telehealth triage gate | "Yes: priority first, the specialty moves New to In care" | D6, Phase 3 |
| ORG14 | Pharmacists | "Keep today's link and code; plan only the switch point; decide after talking to the client" | D15, Phase 2, Phase 9 |
| ORG15 | Telegram a module? | "Core for now; revisit when WhatsApp lands". Note: "Just build off telegram for now. I'll add in WhatsApp support on a different agent. It'll be a similar UX just different channel" | D1, D17 |
| ORG16 | Old phone builds | Other: "Still not on the AppStore so this will be on version 1.0 on the AppStore and server version. Not worried about 'older apps' right now." | D2, F14, Phase 5, Risks |
| ORG17 | Telehealth landing once the queue exists | "The queue, unless the person picked otherwise". Note: "The queue, but I want to take into the possibility of using med Gemma to help with the queue." | D9; MedGemma telehealth doc |
| ORG18 | New program in a Both org | "Pre-tick by kind: programs without surgery, missions without telehealth modules" | D4, Phase 7 |
| ORG19 | Organisations' own specialties | "Phase 4B here, right after the telehealth milestone: add fields and names, retire them, switch fields off; renaming waits for the specialties cutover" | Organisations' own specialties, Phase 4B |
| ORG20 | Review of built-in names | "No review needed for department names like these". Note: "We can remove that rule. We don't need a clinician to review the names of every specialty added. Especially since they can remove and add their own. Just as long as we verify the specialties against a legitimate source then use that source in the credits of the app in the docs" | F24, D7, Built-in names and their source, Phase 4 |
| ORG21 | "Women's health" has no entry in the source: what is the built-in name? | "'Obstetrics and gynecology' as the built-in name; organisations add 'Women's health' themselves if they want it" (31 Dec 2026) |

## Open questions

None open. Every question on the board **org-modules** (https://questions.testing.firstline.care/b/org-modules) is answered; see [Decisions from Kyle](#decisions-from-kyle).

## Risks

- Mixed versions: phone and server ship together as 1.0 (ORG16), so nothing guards a phone build
  that predates modules; one that existed would show surgery to a telehealth org, and the server
  would refuse its surgical writes.
- A specialty the client asks for later may have no entry in the picked source; it goes in as an
  organisation-made name (Phase 4B) rather than a built-in one.
- The specialties cutover is not scheduled; renaming specialties (T6) waits for it.

## Coordinating with

| Other work | Where | What not to hard-code | Which lands first |
| --- | --- | --- | --- |
| My cases, overnight build and phone round 2 (thread 9206; items `my-cases-plan`, `mc-p2`) | `docs/features/my-cases/`, `spike/my-cases-next` (3 commits, web My cases components) | Gate at entry points (pages, menus, imports outside `apps/web/components/my-cases/`); don't edit inside My cases components in Phase 0. Don't assume `START_SCREENS` has two values | My cases first; rebase Phase 0 on `main`. `mc-p2` still says "working" though its branches are on `main`: ask that lead before 0B |
| Anesthesia round 2 (thread 8202; `feat/anes2-phone-drips` open) | `docs/features/anesthesia/` | Keep `anesthesia_record` and its Beta switch as they are; gate the phone record at its entry (`useAnesthesiaFeature`), not inside its panels | Either order; 0B touches no drips file |
| Patient portal (thread 8377; `patient-portal`, 84 commits, not on `main`) | `docs/features/patient-portal/` | No module key for the portal now; when it lands it may register one. Don't edit its docs pages | Portal is independent; whichever lands second rebases |
| Visit notes, MedGemma (thread 9906; `visit-notes-spike`) | `docs/features/medgemma/` | Triage suggestions take the specialties in use (D7); in a telehealth org the suggestion unlocks after the priority only (D6) | Independent |
| MedGemma in the telehealth queue (another worker, `docs/medgemma-telehealth`) | `docs/features/medgemma/telehealth.md` | Nothing designed here; the queue start screen (D9) stands | Independent |
| Typography audit (thread 8985) | on `main` | Greyscale UI default: badges and switches neutral | Done |
| What's new in the apps (`feat/whats-new-3a`, not on `main`) | `docs/features/versions-and-whats-new/` | A "What's new" line per phase that users see goes through it once it lands | Independent |
| Specialties cutover (`plan/cutover`; T2, T3, T6, C1, C2 not built) | `docs/features/specialties-and-demo-entry/` | Use its `specialtyFields` shape and the catalogue; don't add another list of names; built-in names follow the source rule that replaces its clinician rule (F24, ORG20); Phase 4 edits that one line in its own commit | Ask its lead before Phase 4 whether T2/T3 start there or here (D7), and before 4B that T6 shrinks to renaming, `unsorted` mapping and phone editing |
| Programs and consultation queue (same owner as this plan) | `docs/features/programs/`, `docs/features/consultation-queue/` | One setup step (D18); the queue adds `consult_queue` and `queue` start screen through this seam | This plan's Phase 1 before programs Phase 1 |
| Kyle's WhatsApp channel (separate agent, not in the repo) | `packages/shared/src/messaging/channels.ts` | No channel names in new code or words; use the channel's label or a neutral word (D17) | Independent; it registers its channel there |

## Rules for agents working on this

- One phase per branch, off `main`; rebase on `main` before each phase. One migration at a time;
  a migration phase pushes alone.
- No surgical-org change: every behaviour keys on a module switch whose default is today's.
  Before/after screenshots with the Surgical preset in every web and phone phase.
- Ask the seam (`isModuleOn`, `useModule`, `isModuleEnabled`), never `betaFeatures` or a local
  list; the guard tests enforce it. Add to the allow-list only with a reason.
- Module refusals answer 403 `feature_off`; never delete module data.
- Docs travel with the code (page, `code:` list, history line for big changes); shared docs pages
  are Phase 6B's. Run `node apps/docs/scripts/code-refs.mjs`.
- Web tests `pnpm --filter web test`, types `pnpm --filter web check-types`; phone `pnpm --filter
  mobile test` and `check-types`; shared `pnpm --filter @firstline/shared test`; schema
  `pnpm --filter web db:check-pending` and `db:baseline:check`; docs
  `node apps/docs/scripts/code-refs.mjs`.
- Don't start dev servers and simulators side by side on the 24 GB Mac; one simulator at a time.
- Add new edge cases to the table in the same PR. Public repo: plain, humble wording.

## Tracking

| Phase | Status |
| --- | --- |
| 0-contract, 0A, 0B the seam | Not started |
| 1 switches, preset, setup step | Not started |
| 2 surgery off (web, server) | Not started |
| 3 telehealth statuses | Not started |
| 4 telehealth specialties, care-team words | Not started; waits for the specialties thread's T2/T3 answer |
| 4B organisations' own specialties | Not started; right after M1 (ORG19) |
| 5 the phone, 1.0 store build | Not started |
| 6A docs tags / 6B final docs | Not started |
| ★ M1 show-ready | — |
| 7A, 7B per-mission picks | Not started |
| 8 demo hook | Waits for Kyle's demo redesign |
| 9 pharmacist accounts | Waits for Kyle's talk with the client |

- 30 Dec 2026: plan written; ORG11 to ORG18 answered and folded in the same day; then ORG19 and
  ORG20, and the source for built-in specialty names picked. 31 Dec 2026: ORG21 answered.

Next task: the first wave in [work-order.md](work-order.md) (0-contract, then 0A, 0B and 6A side by
side). No open questions.

## Appendix: surface inventory

Counted on `main` at d9610b28. "Phase" is the phase that hides it (0 routes it through the seam
first).

### Web (screens)

| Surface | Path | Module | Phase |
| --- | --- | --- | --- |
| Home tile "My cases" (1) | `apps/web/components/home/Home.tsx` | surgery | 0, 2 |
| Bottom menu "My cases" (1) | `apps/web/components/ui/bottom-menu.tsx` | surgery | 0, 2 |
| User drawer "My cases", "Theatre list" (2) | `apps/web/components/ui/userDrawer.tsx` | surgery | 0, 2 |
| Pages (3) | `apps/web/app/my-cases/page.tsx`, `apps/web/app/theatre-list/page.tsx`, `apps/web/app/anesthesia-settings/[missionId]/page.tsx` | surgery / anesthesia_record | 0, 2 |
| My cases components (49 files) | `apps/web/components/my-cases/` | surgery | gated at entry |
| Anesthesia list and settings (15 files) | `apps/web/components/anesthesia-list/`, `apps/web/components/anesthesia-settings/` | anesthesia_record | gated at entry |
| Chart section "Cases" | `apps/web/components/patient-chart/cases/PatientCasesSection.tsx` via `PatientViewModel.tsx` | surgery | 0, 2 |
| Chart anesthesia section (15 files) | `apps/web/components/patient-chart/anesthesia/` | anesthesia_record | 0 |
| Given in theatre | `apps/web/components/patient-chart/Medications/GivenInTheatre.tsx` (in `MedicationsView.tsx`) | anesthesia_record | 0 |
| Fill from case | `apps/web/components/patient-chart/PatientNotes/forms/FillFromCase.tsx` (in `ProcedureNoteView.tsx`) | anesthesia_record | 0 |
| Dashboard clearing dialog | `apps/web/components/patient-dashboard/DashboardView.tsx` → `apps/web/components/my-cases/ClearingPlanDialog.tsx` | surgery | 0, 2 |
| Dashboard status column, dropdowns, filters | `apps/web/components/patient-dashboard/utils/column-definitions.tsx`, `apps/web/components/patient-dashboard/filters/StatusDropdown.tsx`, `apps/web/components/patient-dashboard/filters/MobileStatusSelect.tsx`, `apps/web/components/ui/Table/filters.ts`, `packages/shared/src/patient-dashboard/filtering.ts` | surgery (status set) | 3 |
| Take-case cell (status and role branches) | `apps/web/components/patient-dashboard/cells/TakeCaseCell.tsx` | surgery | 3, 4 |
| Specialty cell gate | `apps/web/components/patient-dashboard/cells/SpecialtyCell.tsx` | surgery (status set) | 3 |
| Dashboard start of a case | `apps/web/components/patient-dashboard/viewModel/usePatientMutations.ts` | surgery | 0, 2 |
| Settings: Start screen, time display, "Case list" notices | `apps/web/components/user-profile/settings/view/StartScreenSetting.tsx`, `apps/web/components/user-profile/settings/view/TimeDisplaySetting.tsx`, `apps/web/components/user-profile/NotificationSettings.tsx` | surgery | 0, 2 |
| Mission sheet case settings | `apps/web/components/user-profile/MissionInfoSheet.tsx` | surgery | 0, 2 |
| Start here (anesthesia row) | `apps/web/components/start-here/useStartHere.ts` | anesthesia_record | 0 |
| Care-team role words (web) | `apps/web/components/patient-chart/care-team/CareTeamModal.tsx`, `apps/web/components/patient-chart/care-team/RequestChartAccessModal.tsx`, `apps/web/components/patient-dashboard/PatientMobileActions.tsx` | surgery | 4 |
| Create patient and CSV status | `apps/web/components/create-patient/CreatePatientForm.tsx`, `apps/web/components/create-patient/BulkPatientUploadCSV.tsx` | surgery (status set) | 3 |

### Web admin

| Surface | Path | Module | Phase |
| --- | --- | --- | --- |
| Beta features with anesthesia settings | `apps/web/components/adminDashboard/sections/beta-features/` | anesthesia_record | 1 (note: needs surgery) |
| Mission case settings dialog | `apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx` | surgery | 0, 2 |
| Anesthesia settings link on missions | `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx` | anesthesia_record | 0 |
| Statistics specialty spreads | `apps/web/components/adminDashboard/sections/staistics/views/StatisticsView.tsx`, `apps/web/lib/admin/doctorSpecialtyCounts.ts` | specialties | 4 |
| Clear Test Data MedEvac badge | `apps/web/components/adminDashboard/sections/delete-patients/ClearTestDataView.tsx` | (cleanup) | 2 |
| Modules section (new) | `apps/web/components/adminDashboard/sections/modules/` (new) | all | 1 |

### Server

| Surface | Path | Module | Phase |
| --- | --- | --- | --- |
| My cases routes (25), command-line case routes (3), anesthesia list-facts (1): one gate | `apps/web/app/api/my-cases/`, `apps/web/app/api/cli/cases/`, `apps/web/app/api/anesthesia/list-facts/route.ts`, `apps/web/lib/my-cases/http.ts` | surgery | 0, 2 |
| Other anesthesia routes (15, settings team route included): one gate | `apps/web/app/api/anesthesia/`, `apps/web/app/api/anesthesia-settings/team/route.ts`, `apps/web/lib/anesthesia/http.ts` | anesthesia_record | 0 |
| Take a case (care-team role) | `apps/web/app/api/patient/[id]/take-case/route.ts` | surgery (words) | 4 |
| Patient update: cleared guard, status values | `apps/web/app/api/patient/[id]/route.ts` (`guardClearedMove`) | surgery | 3 |
| Patient create paths (5) | F8 | surgery (status set) | 3 |
| Reminder sweep (4 steps) | `apps/web/lib/my-cases/sweep.ts`, started in `apps/web/instrumentation.ts` | surgery / anesthesia_record | 0, 2 |
| Notice kinds (25 of 68) | `packages/shared/src/notifications/catalog.ts`, sent through `apps/web/lib/NotificationService.ts` | surgery / anesthesia_record | 2 |
| Delivery preference "case list" | `apps/web/lib/delivery/preferences.ts` | surgery | 2 |
| Org profile builders (2) | `apps/web/lib/org/index.ts`, `apps/web/app/layout.tsx` | all | 0 |
| Patient export of planned cases | `apps/web/lib/my-cases/export.ts` | surgery | unchanged (D10) |
| Demo seed samples | `apps/web/lib/demo/myCasesSample.ts`, `apps/web/lib/demo/anesthesiaSample.ts`, `apps/web/lib/demo/seed.ts` | surgery / anesthesia_record | 1 (demo = everything on) |
| Pharmacy page routes (2) | `apps/web/app/api/rx-order-qr-code/pharmacy/[uuid]/route.ts`, `apps/web/app/rx-order/pharmacy/[uuid]/page.tsx` | (pharmacist mode seam) | 9 |
| Telegram bot texts | `apps/telegram-bots/` | none: no surgical words found | — |

### Sync

| Surface | Path | Module | Phase |
| --- | --- | --- | --- |
| 9 surgical buckets; case tables in `chart` and `org_reference` | `apps/powersync-server/config/sync-rules.yaml` | surgery / anesthesia_record | unchanged (D11) |
| `missions` (all columns) | same file | per-mission picks | 7B (phone schema only) |

### Phone

| Surface | Path | Module | Phase |
| --- | --- | --- | --- |
| Home tile "My cases" (1) | `apps/mobile/src/screens/HomeScreen.tsx` | surgery | 0B, 5 |
| Stack screens (6): MyCases, TheatreList, AnesthesiaStart, AnesthesiaCase, AnesthesiaCases, AnesthesiaLimits | `apps/mobile/src/navigation/PatientStackNavigator.tsx` | surgery / anesthesia_record | 0B, 5 |
| Link entries (2) and start-screen opener | `apps/mobile/src/navigation/MainNavigator.tsx`, `apps/mobile/src/hooks/useStartScreen.ts` | surgery | 0B, 5 |
| Chart: cases block, anesthesia entry, Given in theatre, Fill from case | `apps/mobile/src/components/patient-chart/patient-info/PatientInfoView.tsx`, `apps/mobile/src/components/patient-chart/PatientChartView.tsx`, `apps/mobile/src/components/patient-chart/medications/MedicationsView.tsx`, `apps/mobile/src/components/patient-chart/notes/forms/ProcedureNoteForm.tsx`, `apps/mobile/src/screens/PatientChartScreen.tsx` | surgery / anesthesia_record | 0B, 5 |
| Dashboard clearing sheet, start choice, statuses and filters | `apps/mobile/src/screens/patient-dashboard/PatientDashboardScreenView.tsx`, `apps/mobile/src/screens/patient-dashboard/usePatientDashboardViewModel.ts`, `apps/mobile/src/utils/myCases/startChoice.ts`, `apps/mobile/src/components/dashboard-filters/FilterSheet.tsx`, `apps/mobile/src/components/PatientMobileActions.tsx` | surgery | 0B, 5 |
| Settings: Start screen, time display, "Case list" notices | `apps/mobile/src/screens/settings/SettingsSheet.tsx` | surgery | 0B, 5 |
| Notification targets (My cases, Theatre list) | `apps/mobile/src/utils/notifications/target.ts`, `apps/mobile/src/utils/myCases/noticeTarget.ts` | surgery | 0B, 5 |
| Local evening reminder | `apps/mobile/src/services/myCasesReminder.ts` | surgery | 0B, 5 |
| Anesthesia gate (10 callers) | `apps/mobile/src/hooks/useAnesthesiaFeature.ts` | anesthesia_record | 0B |
| Offline patient create, CSV status, list fallback | `apps/mobile/src/hooks/usePatientDraftViewModel.ts`, `apps/mobile/src/utils/csvParser.ts`, `apps/mobile/src/components/MobilePatientDashboardTable.tsx` | surgery (status set) | 5 |
| Specialty pickers (hard-coded names) | `apps/mobile/src/hooks/useAvailableSpecialties.ts`, `apps/mobile/src/screens/user-profile/components/SpecialtyPickerSheet.tsx`, `apps/mobile/src/components/dashboard-filters/FilterSheet.tsx` | specialties | 5 |
| Care-team words | `apps/mobile/src/components/patient-chart/CareTeamSheet.tsx`, `apps/mobile/src/components/patient-chart/RequestChartAccessSheet.tsx` | surgery | 5 |
| Admin: Beta features, missions (case settings) | `apps/mobile/src/components/admin/sections/betaFeatures/`, `apps/mobile/src/components/admin/sections/missions/MissionsView.tsx` | anesthesia_record / surgery | 0B, 5 |
| Admin Modules section (new) | `apps/mobile/src/components/admin/sections/modules/` (new), listed in `apps/mobile/src/utils/adminSections.ts` | all | 1 |

### Docs

| Surface | Count | Module | Phase |
| --- | --- | --- | --- |
| Wholly surgical pages: `clinicians/my-cases.mdx`, `clinicians/planner-tools.mdx`, `clinicians/building-the-list.mdx`, `command-line/cases.mdx` | 4 | surgery | 6A |
| Anesthesia pages: `clinicians/anesthesia/` (7), `admin/anesthesia-settings.mdx`, `admin/mission-anesthesia-settings.mdx` | 9 | anesthesia_record | 6A |
| Mixed pages that mention surgical parts | 29 (must change in their phase: triage, doctor, patient-chart, prescriptions, mobile-app/index, missions, roles, leadership/getting-started, beta-features, organization; the rest link only or stay) | surgery | 2 to 6B |
| New page `admin/modules.mdx` | 1 | all | 1 |
