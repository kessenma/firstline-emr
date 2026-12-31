# Programs: organisations that run all year, not in missions

Status: plan, round 2; Phase 0 built on `feat/programs-groundwork` (see Tracking). Round 1 was written 28 Dec 2026 on
`docs/my-cases-followups`; this version folds in Kyle's answers to PRG1–PRG5 and is written on
`docs/programs-round2` from `main` at 20590529. Paths are from the repository root.

## Goal

Kyle (round 2 of My cases, note on Q24):

> I am also thinking more critically about a client that has shown interest in the app who is not
> necessarily running the app the same exact way as anesthesia + ortho are. they are a tele health
> platform providing prescriptions and rx to patients in Gaza. right now they are using Notion and
> WhatsApp and it is a bit too chaotic for them, so they are especially interested in my app, but
> since it is not exactly a one and done mission but more so a company / business operating in
> business quarters and cycles... I am wanting to leave room for those types of hospital systems
> too.

And on the board (PRG1, PRG2, PRG3):

> for now... your suggestion works. I imagine this would get upgraded soon as long as we build out
> our tables to not be super rigid I am ok. Need to get this client to demo the app a bit more to
> decide how to go forward.

> just want to make sure our table schema can be updated and migrated with live client data and
> not be a disaster. if we need to make big migrations, now is the time to do it. Or even if they
> are not seeming to be needed now but make sense for later... can add them in now to be better
> safe than sorry.

> it... may even be best to adjust the onboarding wizard that shows up when setting up firstling
> for this honestly. but then let them change it in the admin settings too...

So: leave room for an organisation that works continuously (telehealth, prescriptions,
quarters); put the cheap schema in now, while there is no live client data; let an organisation
choose its word for "mission" at setup and later; plan the consultation queue now
([its own plan](../consultation-queue/README.md)).

## Decisions from Kyle

| # | Question | Kyle's answer | What it changes here |
| --- | --- | --- | --- |
| PRG1 | How should an ongoing organisation appear? | A mission marked "ongoing program", for now; keep tables flexible | D1 unchanged; [Phase 0](#phase-0-schema-groundwork-now) |
| PRG2 | How are cycles set? | Calendar quarters with a start-month setting, worked out; do big or likely migrations now | D3 unchanged; cycle month and an organisation time zone go in Phase 0 |
| PRG3 | Which word shows? | **An organisation setting to rename "Mission"**, asked at setup, changeable in admin settings | D2 rewritten: a word from a translated list (translations rule out free text, F8) |
| PRG4 | When to plan the consultation queue? | **Now**; triage approves anything MedGemma suggests; organisations plan their own queue logic | New plan [`docs/features/consultation-queue/`](../consultation-queue/README.md) |
| PRG5 | How long does membership last? | Until they leave or an admin removes them | D4 unchanged |
| PRG6 | Build the schema groundwork now? | Yes: five columns, dark, one small migration | [Phase 0](#phase-0-schema-groundwork-now), migration `0104_programs_groundwork` |
| PRG7 | How is the word chosen? | From a fixed list (Mission, Program, Project, Deployment, Service), each translated | D2 as written; the keys are `MISSION_WORD_KEYS` |
| PRG8 | Where is it set? | A setup checklist step, changeable in Organization Profile | Phase 1 (setup step, profile fields) |
| PRG9 | Retire the `users.missions` copy before the first live client? | Yes, once phones read `team_members` | Step 1 (phones read `team_members`) in Phase 0; the drop waits for the phone build (Tracking) |
| PRG10 | How do we know every phone has updated? | "Yes: build a minimum phone version check first, then remove the old list" | Built on `feat/min-phone-version` (Phone Builds, below); step 2 of PRG9 waits on its numbers |

## Why this is needed

Firstline is built around the mission: a trip with a place, dates and a team.

| # | What assumes a mission | Where | Works for an ongoing service? |
| --- | --- | --- | --- |
| A1 | A mission has start and end dates and a status `planned` / `active` / `completed` | `apps/web/db/schema/missions.ts` | Yes: both dates are optional |
| A2 | Only one mission takes new patients at a time (`is_active_intake`) | `apps/web/lib/missions/getActiveIntakeMission.ts`, `apps/web/app/api/admin/POST/set-active-intake-mission/route.ts` | Yes, if the program is that mission |
| A3 | Staff belong to missions through `team_members` (joined, left); `users.missions` is kept as a copy by a trigger | `apps/web/db/schema/myCases.ts`, `apps/web/lib/missions/membership.ts` | Yes; nothing ends membership when a mission ends |
| A4 | My cases reminders stop when the mission is completed or past its end date | `apps/web/lib/my-cases/sweep.ts` | Yes: no end date means always live |
| A5 | The Theatre list's **Mission** view prints the mission's date range | `apps/web/components/my-cases/TheatreListView.tsx` (`rangeFor`) | No: a program needs "this quarter" |
| A6 | My cases has an organisation-wide mode, `scope_key = 'org'` | `packages/shared/src/my-cases/api.ts` (`ORG_SCOPE`) | Yes, for an organisation with one team |
| A7 | Per-mission settings, patients, visits, cases, files, chat and FHIR scopes key on `mission_id` | `apps/web/db/schema/` (`myCases.ts`, `patientPortal.ts`, `patients.ts`, `encounters.ts`, `anesthesia.ts`, `missionAttachments.ts`, `dataExchange.ts`) | Yes, if a program is a row in `missions` |
| A8 | Missions are made in the admin dashboard, web and phone | `apps/web/components/adminDashboard/sections/missions/MissionsManagementView.tsx` → `POST /api/admin/POST/create-mission`; `apps/mobile/src/viewModels/admin/useMissionsManagementViewModel.ts` | The "ongoing program" tick goes in both forms |
| A9 | The word "mission" is in about 245 web files, 101 phone files, 70 docs pages | counted in round 1 | Renaming needs one helper, then a sweep |

What a telehealth and prescription service already has: triage picking a specialty that notifies
its clinicians (`apps/docs/content/docs/clinicians/triage.mdx`), care teams, charts,
prescriptions with a patient link and pharmacy code
(`apps/docs/content/docs/clinicians/prescriptions.mdx`), video calls, Telegram messaging, and
visits with a virtual class (`patient_encounters.class` = `VR`,
`apps/web/db/schema/encounters.ts`). What it lacks is a queue:
[consultation-queue](../consultation-queue/README.md).

## How telehealth and prescription services organise teams (short, cited)

- **A coordinator allocates each case to a specialist**, and re-allocates it when the specialist
  doesn't answer ([MSF, seven years of telemedicine](https://pmc.ncbi.nlm.nih.gov/articles/PMC6292825/)).
- **Turnaround is the measure, not dates**: MSF aims for an answer within 24 hours; the 2023
  median first answer came in 9 hours
  ([MSF annual report 2023](https://www.aerzte-ohne-grenzen.de/sites/default/files/2024-05/MSF_AnnualReport2023_EN_FINAL.pdf)).
- **One shared queue, routed** by who may treat, then urgency
  ([Lithos Health](https://www.lithoshealth.com/journal/clinician-capacity-planning-async-telehealth);
  [Fuse Health](https://www.fusehealth.com/blogs/asynchronous-telehealth-state-rules-and-workflow)).
- **In Gaza, telemedicine runs at volume over WhatsApp today**: UNRWA reports 55 remote medical
  officers doing about 43 consultations each per day in 2025, 65% ending in a prescription
  ([UNRWA Department of Health annual report 2025](https://www.un.org/unispal/sites/default/files/2026/07/signed-hd_annual_report_2025_final_version-compressed.pdf)).

An ongoing service is organised by **team, queue and time window**; a mission by **place and
dates**. Both need members, settings per team, patients that belong to the team, and statistics
per period.

## Outcome we want

- An admin can create a **program**: a mission marked ongoing, with no end date and no "ending"
  reminders.
- At setup, an organisation says how it works (missions, programs, or both) and which word it
  uses; it can change both later in admin settings.
- Reports and lists show **this quarter** where a mission shows its dates.
- The schema pieces programs will need are in place before the first live client, switched off.
- Nothing changes for organisations that run missions.

## Non-goals (for this plan)

- The consultation queue itself ([its own plan](../consultation-queue/README.md)).
- Partner pharmacies, stock, delivery, billing.
- A free-text word for "mission" (F8).
- More than one organisation per server.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Mission dates are optional; status has no "ongoing" meaning | `apps/web/db/schema/missions.ts` | A program is a mission row with a kind; no new table |
| F2 | Every per-team table keys on `mission_id` | A7 | A separate `programs` table would double every key |
| F3 | `team_members` already has a `kind` column (default `mission`), left for "a later parent" | `apps/web/db/schema/myCases.ts` | With D1 a program is a mission row, so `kind` stays `mission`; it stays free for an organisation-wide team later |
| F4 | Adding a table or a nullable column later is cheap with live data; changing a column's type, or removing a column phones still read, is not (add, move, then remove) | `apps/docs/content/docs/developers/database-and-migrations.mdx` | Phase 0 adds the few columns whose defaults decide behaviour; the rest waits |
| F5 | The organisation's settings are one row, `organization_profile` | `apps/web/db/schema/organization.ts` | Cycle month, time zone, work style and word go there |
| F6 | First run is `/setup` (start fresh or restore a backup), then the admin dashboard's **setup checklist**: name your organisation, patient bot, staff bot, email, two-factor, staff, backup | `apps/web/app/setup/page.tsx`, `apps/web/lib/admin/setupChecklist.ts` | "How does your organisation work?" becomes a checklist step that opens Organization Profile |
| F7 | The demo's entry wizard is for demo visitors, not organisations | `apps/web/components/demo/EntryWizard.tsx` | Not the place for this |
| F8 | Screen translations (Arabic, German) live on `feat/languages`: English text is the message key, values go in by name (`{name}`), "no variables as messages, no string building"; the glossary translates Mission as "البعثة" and "Einsatz" | `docs/features/languages/contract.md` and `glossary.md` on `origin/feat/languages` | A free-text word can't be translated, and dropping a word into a sentence breaks German and Arabic grammar (gender, articles). The word is a key from a fixed list, each translated |
| F9 | Stored words already go through one helper with a guard test (account types: `accountTypeWord`) | `packages/shared/src/patient/enums.ts`, `apps/web/lib/accountWords.guard.test.ts` | The mission word follows the same pattern |

## Architecture decisions

**D1. A program is a mission with `kind = 'program'`** (PRG1). Programs have a start date, no end
date, and stay `active`. Every per-mission table, setting, membership and filter works unchanged.
*Rejected for now:* a `programs` table (F2). Kyle expects to revisit after the client demo; a later
split can read `kind`.

**D2. The organisation picks its word from a list** (PRG3): Mission (default), Program, Project,
Deployment, Service. Each has singular and plural forms and glossary translations; the database
stores only the key. Screens get the word from one helper, `missionWord(key, { plural })`, like
`accountTypeWord`, with a guard test that fails when a screen spells "Mission" itself (F9). In
translated messages the word goes in through an ICU `select` on the key, so each language writes
its own grammar (to confirm against the languages contract). A program row reads "Program" when
the organisation's word is Mission. *Rejected:* free text (F8); a word per mission.

**D3. Cycles are worked out, not stored** (PRG2). Organisation settings: the month quarters start
(default January) and the organisation's time zone. "This cycle" and "last cycle" come from
`cycleFor(date, startMonth, zone)` in `packages/shared`. *Rejected for now:* a `program_cycles`
table.

**D4. Membership lasts until the person leaves or an admin removes them** (PRG5), as
`team_members` already does (A3).

**D5. Work style sets defaults; hiding is the module switch.** An organisation setting: missions
(default), programs, or both. It sets the new-mission form's default kind, the word suggested at
setup, and whether the Theatre list jumps to "This quarter" first. Any mission can still be either
kind, and work style never hides anything.

What an organisation sees is decided by its module switches
([org-modules](../org-modules/README.md), ORG3, D1 to D3): a switched-off module (Surgery and
theatre, for a telehealth organisation) hides its screens, menus, notices and reminders and keeps
its data. Nothing reads work style to decide a module, and nothing reads a module to decide work
style. The two meet only in a module preset (org-modules D3, D18), which fills in the switches,
the specialty fields in use, the work style and the suggested word in one step; after that each is
changed on its own. (Before 31 Dec 2026 this decision read "Work style sets defaults, never hides
data"; Kyle's ORG3 answer moved hiding to the module switch.)

> Note (30 Dec 2026): Kyle's ORG3 answer ("Hide screens and menus, keep the data, can switch back
> on") means organisation **modules** hide screens; see the
> [org modules plan](../org-modules/README.md) (D3, D10, D18). Work style itself still only sets
> defaults; the setup preset writes it. This decision is rewritten in that plan's Phase 1.

**D6. The consultation queue is planned now, separately** (PRG4):
[consultation-queue](../consultation-queue/README.md). It keys on the program (a mission row).

## Phase 0: schema groundwork now

Kyle (PRG2): add now what is likely later, while there is no live client data. Each item is one
column whose default keeps today's behaviour, so it ships **dark**: nothing reads it until its
phase. One migration, one package.

| Item | Type, default | Why now | Read first by | Dark? |
| --- | --- | --- | --- | --- |
| `missions.kind` | varchar(16), not null, default `mission`; check (`mission`, `program`) | Every mission gets a value from the start; phones learn the column before any program exists | Phase 1: forms, label helper, the reminders sweep | Yes |
| `organization_profile.work_style` | varchar(16), not null, default `missions`; (`missions`, `programs`, `both`) | The setup step (D5) can ship without a migration | Phase 1: setup step, mission form default | Yes |
| `organization_profile.mission_word` | varchar(16), not null, default `mission`; check in D2's list | A key, not text, from the start: moving from free text to keys later would mean cleaning live data (F8) | Phase 1: `missionWord()` | Yes |
| `organization_profile.cycle_start_month` | smallint, not null, default 1; check 1–12 | Statistics and exports by quarter (`docs/features/mission-stats/`, D5) | Phase 2: `cycleFor` | Yes |
| `organization_profile.time_zone` | varchar(64), nullable (null = UTC, today's behaviour) | Quarters, queue due times and "today" for a program need a zone; missions have theirs (`mission_case_settings.time_zone`), the organisation has none | Phase 2: `cycleFor`; the queue's due times | Yes |

Side lists for all five: baseline, backups column map (`apps/web/lib/backup/columnMaps.ts`), sync
(`missions` and the organisation row reach phones; the phone's local schema
`apps/mobile/src/db/powerSyncSchema.ts`), demo seed, the CLI mission shapes
(`apps/web/lib/testAccounts/missionShape.ts`), check-migrations, and an upgrade rehearsal from
`main`'s seeded database. Code only, also dark: `missionWord()` returning Mission/Missions for the
default key, and `cycleFor()`, both with tests.

**Looked at and left out** (additive later, or not needed):

| Idea | Why not now |
| --- | --- |
| Consultation queue tables | New tables are additive; they come with the queue's Phase 1 |
| A `programs` table | D1; revisit after the client demo |
| More `mission_status` values (paused, closed) | Adding an enum value later is one statement |
| A team role on `team_members` (pharmacist, consulting physician) | A nullable column later is cheap; wait for the queue's routing |
| Several missions taking intake at once | A code rule (A2), not schema |
| `patients.mission_id` as several missions | Visits and cases already carry their own mission (A7) |

**Before the first live client, not dark:** retire the `users.missions` copy once every phone
reads `team_members` (PRG9). Removing a column phones read is the painful kind of change (F4),
so it is cheapest now. Two steps:

1. **Done (Phase 0):** the phone reads `team_members` everywhere it read the copy
   (`hooks/useMissionMembers.ts`, `utils/missionMembership.ts`: My cases, the profile's missions
   and enrollment sheet, the admin missions screen's member counts and members, the recipient
   picker), and `utils/__tests__/missionMembership.guard.test.ts` fails for new phone code that
   reads `users.missions`. The staff directory bucket sends the rows to every approved account
   (demo visitors too), as it sends `users.missions`.
2. **Later:** drop the column, its trigger (`team_members_users_missions`) and the copy in the
   sync rules, once installed phones read `team_members` (Tracking says which build). The steps
   are in [PRG9 step 2: the drop plan](#prg9-step-2-the-drop-plan).

**Done when:** the upgrade rehearsal from `main`'s seeded database passes, every existing mission
has `kind = 'mission'`, and no screen changes.

### PRG9 step 2: the drop plan

Nothing is dropped yet. This waits for proof that no staff phone still reads `users.missions`.

**How we know (PRG10, built on `feat/min-phone-version`).** Each phone states its platform,
version and build in the `X-Firstline-App` header on the sync token refresh and its API calls.
The server keeps the latest on the phone's staff session row (`staff_sessions.app_platform`,
`app_version`, `app_build`, migration `0106_phone_builds`), with `last_active_at` as its last
request. Admin → System Tools → **Phone Builds** (web and phone) lists every open phone sign-in
of an approved account and two counts: phones on a build older than the minimum, and phones on
an unknown build. Unknown means a build from before the header (iOS 1.0.141 and older, and the
Android builds of the same code): they read `users.missions`, so they are exactly the phones
this drop would break. They are never refused (they could not show a notice); only the count
shows them. The minimum build per platform is a server setting (`PHONE_MIN_BUILD_IOS`,
`PHONE_MIN_BUILD_ANDROID`, empty = no minimum): a phone that states a lower build gets "update
required" from the sync token route and a full-screen "Update Firstline" notice, keeps its local
data and stops syncing until it updates.

A phone session lasts at most 30 days from sign-in (`STAFF_SESSION_DAYS`), so an old phone used
at any point in the last 30 days still has an open row and still shows in the list, unless its
person signed out.

**The condition.** Both counts at 0 on Phone Builds on two checks 30 days apart, with checks in
between (write each date and the two numbers in Tracking), on every server we run (the demo, the
test install, each organisation's).

**Steps, in order:**

1. Ship the phone release that carries this check (iOS 1.0.142 (143) or later; the Android
   release of the same code). If a build without the header went out first, raise
   `FIRST_VERSION_THAT_REPORTS` in `packages/shared/src/version/phoneBuild.ts` to the first
   build that has it, so the admin wording stays true.
2. Once that build is in the stores (TestFlight, App Store, Play or the APK link), set
   `PHONE_MIN_BUILD_IOS` to its build number (143) and `PHONE_MIN_BUILD_ANDROID` to the Android
   one, on every server. Point `APP_STORE_URL` / `PLAY_STORE_URL` at the listing if the server has
   its own; otherwise the notice links firstline.care/download.
3. Watch Phone Builds. For each phone on an unknown build: ask its person to update. A phone that
   is lost or not used any more: Existing Clinicians & Triage → End sessions → Sign out of all
   phones, which ends its row and takes it off the list.
4. When the condition holds, release A (stop using the copy; the column stays):
   - Server: every reader and writer of `users.missions` goes through `team_members`
     (`apps/web/lib/missions/membership.ts`). Find them with
     `git grep -n "users\.missions\|missions: users\|\.missions\b" apps/web apps/cli packages/shared`
     (today these files mention it, some only in comments: `lib/storage/mediaAccess.ts`,
     `lib/backup/restoreService.ts`, `lib/demo/seed.ts`, `lib/testAccounts/missionShape.ts`,
     `lib/my-cases/calls.ts`, the mission routes `missions/[missionId]/leave`,
     `admin/POST/assign-mission-members`, `admin/POST/delete-mission`).
   - Sync rules: take `missions` out of the three `users` selects in
     `apps/powersync-server/config/sync-rules.yaml`; the phone's local schema
     (`apps/mobile/src/db/powerSyncSchema.ts`, `users.missions`) loses the column in the same PR
     (`uploadRoutes.test.ts` compares the two).
   - One migration: `DROP TRIGGER team_members_users_missions ON team_members;` and
     `DROP FUNCTION team_members_users_missions();`, with
     `-- gate: allow-auto-apply — nothing reads users.missions any more (PRG9 step 2)` at the top
     (the deploy gate refuses DROP otherwise).
   - Restore: a backup from before My cases round 2 holds `users.missions` and no
     `team_members` rows; `restoreService.ts` turns them into rows by calling the SQL function
     `team_members_backfill()`, which reads the column. Move that conversion into the restore
     code (from the backup's own user records) in this release, so release B can drop the column
     and the function.
   - Deploy the web, then redeploy the sync service by hand and check its log for "Activated new
     replication stream"; every phone downloads again once.
5. One release later, release B (drop the column): a migration with
   `DROP FUNCTION team_members_backfill();` and `ALTER TABLE users DROP COLUMN missions;` and the
   same gate line, the column out of
   `apps/web/db/schema/users.ts`, the baseline regenerated, the users column map in
   `apps/web/lib/backup/columnMaps.ts` without it. Before the push: the upgrade rehearsal from
   `main`'s seeded database, the guard
   `apps/mobile/src/utils/__tests__/missionMembership.guard.test.ts`, and the grep above finding
   nothing.

**If an old phone turns up after the drop:** it shows no missions for its person and still syncs
everything else; updating fixes it. Raising the minimum does not stop it (it states no build), so
step 3 matters.

## Flows

```
First run → /setup → Start fresh → admin account → Admin dashboard → setup checklist
  → "How does your organisation work?"  [Missions] [Ongoing programs] [Both]
  → "What do you call them?"            [Mission ▾]  (Program, Project, Deployment, Service)
  → saved to Organization Profile; changeable there any time

Admin → Missions (or the chosen word) → New → "This is an ongoing program" (ticked by default
when the work style is Programs)
  → no end date field; status stays Active
  → members, planners, case settings, portal settings as for a mission

Theatre list / My cases on a program → quick jump "This quarter"
Statistics on a program → this quarter / last quarter / a custom range
```

## Admin and user experience

- **Missions list**: programs show "Ongoing" where missions show dates; filter All · Missions ·
  Programs (in the organisation's word).
- **Mission sheet (profile)**: for a program, "Since <start date>".
- **Organization Profile**: "How we work" and "Our word for missions", each with a one-line
  example ("New project", "3 projects").
- A program can't be completed by a date passing; an admin completes it by hand.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| A program and a trip take patients at the same time | One active intake mission (A2); staff pick the mission at create | 1 |
| A mission turned into a program, or back | Allowed; the end date is kept but hidden for a program | 1 |
| Program with no start date | "Since" uses the first patient's date; the sheet says "Ongoing" | 1 |
| Word changed after a year | Only labels change; data is keyed, nothing migrates | 1 |
| Screen not yet swept to `missionWord()` | Still says "Mission"; the guard test lists what's left | 1 |
| Arabic or German screens (when languages land) | The word's glossary translation; English until then | 1 |
| Cycle month changed mid-year | Ranges are computed; exports print the range used | 2 |
| No organisation time zone | UTC, as today | 2 |
| Older phone builds without `kind` | Show a program as a mission with no end date; accepted (pre-production) | 1 |
| Demo visitors | One seeded program, copied per visitor like other mission rows | 1 |

## Phases

### Phase 0: schema groundwork now

[Above](#phase-0-schema-groundwork-now).

### Phase 1: programs as a kind of mission, the word, the setup step

- [ ] Admin forms on web and phone (A8): the "ongoing program" tick, end date hidden
- [ ] `missionWord()` on the most-seen screens first (navigation, mission sheet, admin missions,
  Theatre list headings), then a sweep with the guard test
- [x] ~~Setup checklist step "How does your organisation work?"~~: not added here. The
  org-modules step "What kind of organization is this?" (D18, built in its Phase 1) writes work
  style and the suggested word through its preset; this phase adds no second step. The two
  settings still get their own fields in Organization Profile here.
- [ ] Theatre list and My cases: "This quarter" for programs
- [ ] Docs: `apps/docs/content/docs/admin/missions.mdx` (programs),
  `apps/docs/content/docs/admin/organization.mdx` (work style, word)

**Done when:** an admin picks "Ongoing programs" and "Project" in Organization Profile, makes a program,
and the mission sheet, admin list and Theatre list say "Project" with no end-date text.

### Phase 2: cycles

- [ ] `cycleFor` read by statistics and exports ("this quarter", "last quarter";
  `docs/features/mission-stats/` D5)

**Done when:** a program's statistics show this quarter and last quarter side by side, in the
organisation's time zone.

## Coordinating with

- **Consultation queue** ([plan](../consultation-queue/README.md)): keys on the program.
- **Languages** (`origin/feat/languages`): the word list goes into the glossary; `select` support.
- **Mission statistics** (`docs/features/mission-stats/`): ranges by cycle.
- **Availability** (`docs/features/availability/`): who is working, for the queue.
- **MedGemma** (`docs/features/medgemma/`): triage help for the queue.

## Open questions

For the board **programs** (https://questions.testing.firstline.care/b/programs), each with the
recommended answer first. All four were answered as recommended (see Decisions).

| # | Question | Recommended |
| --- | --- | --- |
| PRG6 | Build the schema groundwork now? | Yes: five columns, dark, one small migration (Phase 0) |
| PRG7 | How is the word chosen? | From a fixed list (Mission, Program, Project, Deployment, Service), each translated |
| PRG8 | Where is it set? | A setup checklist step, changeable in Organization Profile |
| PRG9 | Retire the `users.missions` copy before the first live client? | Yes, once phones read `team_members` |

## Rules for agents working on this

- One phase per branch, off `main`. Only one package writes a migration at a time.
- No new behaviour for missions: every change keys on `kind = 'program'` or on a setting whose
  default is today's behaviour.
- Once the guard test lands, no screen spells the mission word; use `missionWord()`.
- Add new edge cases to the table in the same PR. Public repo: plain, humble wording.

## Tracking

| Phase | Status |
| --- | --- |
| 0 schema groundwork | Done on `feat/programs-groundwork` (PR to `main`): items below |
| 1 programs, word, setup step | Not started |
| 2 cycles | Not started |

Phase 0 items:

| Item | Status |
| --- | --- |
| `missions.kind`, `organization_profile.work_style`, `mission_word`, `cycle_start_month`, `time_zone` (migration `0104_programs_groundwork`, checks on each list) | Done, dark |
| Typed accessor: `getOrgWorkSettings()` / `OrgProfile.work` (`apps/web/lib/org/profile.ts`), lists and checks in `packages/shared/src/org/workStyle.ts` | Done, nothing reads it |
| `missionWord()` and `cycleFor()` with tests (`packages/shared/src/org/workStyle.ts`) | Done, nothing reads them |
| Side lists: baseline, backups column map, phone local schema (`missions.kind`) | Done |
| Demo seed, CLI mission shapes | Nothing needed: the column defaults fill them |
| Upgrade rehearsal from `main`'s seeded database | Done (every mission `kind = 'mission'`) |
| PRG9 step 1: phones read `team_members`, guard against `users.missions` | Done |
| PRG9 step 2: drop `users.missions`, its trigger and its sync rule column | Waiting: the first phone release built after this change (iOS after 1.0.141, build 142; the Android release of the same code) must be installed on every staff phone first. The minimum phone version check (PRG10) shows it: Phone Builds at 0 below the minimum and 0 unknown on two checks 30 days apart ([the drop plan](#prg9-step-2-the-drop-plan)). Checks so far: none |
| PRG10: phones state their build, Phone Builds (web and phone admin), minimum per platform with the "Update Firstline" notice (migration `0106_phone_builds`) | Built on `feat/min-phone-version` (PR open, not merged) |

Next task: Phase 1 on its own branch; PRG9 step 2 once the phones have updated.
