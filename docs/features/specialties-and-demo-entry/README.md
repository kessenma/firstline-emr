# Specialties in tables, the word "Clinician", and the demo's entry wizard

Status: the work order, second version, 22 Dec 2026 (written on `plan/specialties-demo-entry` from
`main` at `525e522f`). Phases are sized for one worker run and the first wave is named under
[First wave](#first-wave). Built so far: T1 (on its branch), W1, E1 and B1; see [Tracking](#tracking).

Four parts:

- **T**: specialties move into tables: fields (orthopedics, anesthesia, mental health, more
  later), specialties under them, and what a person and a patient hold.
- **W**: staff read "Clinician" where they read "Doctor" today. No stored value changes.
- **A**: "Anesthesia" on a patient means anesthesia is wanted; anesthesia staff on accounts; the
  emergency manual in an anesthesia start page.
- **B**: the demo's entry is a short wizard with a fast path, and the demo has something to show
  for anesthesia and for mental health.

## Goal

An organization that does anesthesia or mental health can use Firstline without orthopedic lists,
new fields and specialties can be added without reshaping the database again, and a demo visitor
picks who they want to be in a few taps and lands on something worth seeing.

## What changed on 21 Dec

Kyle answered Q29 to Q39 on the anesthesia board. Five answers differ from the first plan.

| # | Kyle's answer (21 Dec 2026) | What it changes here |
| --- | --- | --- |
| Q29 | "Large: new tables for specialties … I'd rather have a solid foundation" | Tables are the truth (part T). The first plan kept the two columns and a list in code |
| Q30 | "Show 'Clinician' on screen instead of 'Doctor' (stored value unchanged)", and he is "ok with renaming it in the tables" | Part W, and [Renaming what is stored](#renaming-what-is-stored) |
| Q31 | A switch in Profile to see it without admin rights; "let people pick whether they want to come in as an admin or not", with an info button | The wizard asks; Profile has the switch (part B) |
| Q32 | Mental health in the demo now: "one made-up patient and a 'Beta' mark … Make it a rich experience" | Phases B4, B5 and B6 |
| Q33 | "Yes, with nothing preselected"; an entry wizard that explains, and "a 'fast path' for researchers" | The wizard and the fast path |
| Q34 | "They can pick up where they left off or start fresh since their device ID / session … is recognized" | The "Welcome back" screen |
| Q35 | "Yes: triage can tag a patient 'Anesthesia'"; "the surgeon can mark anesthesia as well as triage" | Part A. His two open cases go to a clinician |
| Q36 | Two fields per person, within today's limit of two | No admin switch for it until someone needs one |
| Q37, Q39 | Emergency manual: ship it; a courtesy note to Stanford | With the anesthesia thread, not this plan |
| Q38 | The manual "accessible for the anesthesiologist user type on patient charts", not fixed at the top, and "in anesthesia onboarding" | Phase E1 |

Also new since the first plan: everything it waited for is on `main` (chart access model, profile
request follow-ups, admin and device settings, a demo account per visitor), and one fact about
released apps (F1).

## Why this is needed: how it works today

| What | Where | Notes |
| --- | --- | --- |
| Account type | `users.account_type`, enum `Doctor`, `Triage` (`apps/web/db/schema/users.ts`). "Evac" is named in code but cannot be stored | Shown through `ACCOUNT_TYPE_LABELS` in `packages/shared/src/patient/enums.ts` and many literal strings |
| A person's specialties | `users.doctor_specialty`, text array of names, at most two (`MAX_SPECIALTIES`, `packages/shared/src/signup/validation.ts`) | |
| A patient's specialties | `patients.specialties`, text array of the same names | Set by triage, coordinators and admins (`packages/shared/src/care-team/specialty-change.ts`) |
| The list | One enum of eight orthopedic names, `packages/shared/src/constants/doctor-specialties.ts` | Named in 55 source files (40 web, 12 phone, 3 shared) |
| On phones | Both arrays and the account type sync as text (`apps/powersync-server/config/sync-rules.yaml`, `apps/mobile/src/db/powerSyncSchema.ts`) | The list is compiled into the app (`apps/mobile/src/data/doctorSpecialty.ts`) |
| Who opens a chart | `evaluateChartAccess` in `packages/shared/src/care-team/chart-access.ts`; server side `apps/web/lib/patient/chartAccess.ts`, `chartAccessDb.ts` | Admins and triage: every chart. A Doctor: care team, or one of their specialties equals one of the patient's by name (`hasSpecialtyOverlap`), or a 24-hour look. Every open is recorded |
| Changing type or specialties | `apps/web/app/api/user/[id]/route.ts`, `apps/web/lib/profile/adminGatedChanges.ts`, `packages/shared/src/user/profileChanges.ts` | Admins directly; others by request. A person may remove their own specialty |
| The demo's entry | `apps/web/lib/demo/session.ts`, `visitors.ts`, `info.ts`; `docs/features/demo-per-visitor.md` | Roles `admin` and `doctor`; each visitor gets a copy of that role's seeded account, found again by a random id (cookie on the web, kept on the phone); one copy per id and role; cleared after 24 hours unused |
| The emergency manual | `apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualEntry.tsx`, mounted in `patient-info/PatientInfoView.tsx` | A button at the top of the chart's Info tab (Q42; on the chart's Anesthesia record bar until W2), for everyone who sees the bar. Phone only |

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Two iPhone apps exist. **Fajr Mission EMR** (`com.fajr.emr`) is on the App Store: version 1.2, released August 2026; its TestFlight testers have a build from 9 Dec 2026. **Firstline Care** (`care.firstline`) has never been on the App Store: its version 1.0 is at "Prepare for submission", with seven TestFlight builds (build numbers 132 to 138, the newest 1.0.137; `main` was bumped to 1.0.138 as this was written) for internal testers. No Android build is distributed (`apps/docs/content/docs/about/changes-since-2025.mdx`) | App Store Connect, read on 22 Dec 2026 | There is a released app to keep working. Its code is older than this repository's history (first commit September 2026); the closest we can read is that first commit |
| F2 | At the first commit the phone already read `users.account_type` (`'Doctor'` or `'Triage'`), `users.doctor_specialty` and `patients.specialties` as text, compared the account type with `'Doctor'` in 21 places, and carried the specialty list in the app | `apps/mobile/src/db/powerSyncSchema.ts` and `apps/mobile/src` at commit `3fda486b` | Those three columns and the word `Doctor` in them are what released apps depend on |
| F3 | Any change to the sync rules makes every phone download patients, notes and staff lists again | `apps/docs/content/docs/self-hosting/updating.mdx`; `docs/features/demo-per-visitor.md` (the spike) | No stage here changes the sync rules. The one that would is last and not planned |
| F4 | The repo already keeps "rows are the truth, a copy on the patient row for phones": `patient_care_team` rows and the `patients.care_team` copy, which chart access reads | `packages/shared/src/care-team/chart-access.ts`; `apps/web/lib/demo/visitors.ts` rebuilds the copy | The same shape for specialties. A copy kept by hand drifted once (the demo seed, fixed 20 Dec), so this one is kept by the database |
| F5 | Chart access reads the two arrays and compares names, and the other thread's next step builds a sync table from them | `chart-access.ts`; `docs/features/chart-access-sync.md` | The arrays stay correct at every stage; chart access code is not edited by part T |
| F6 | `patients.specialties` "is known to contain malformed values" | Comment in `chart-access.ts`; `apps/web/scripts/fix-malformed-patient-data.ts` | A name that matches no specialty is kept and counted, never dropped |
| F7 | The server knows which app version each phone runs | `push_devices.app_version` (`apps/web/db/schema/pushDevices.ts`) | "Which apps are in use" is one read-only query per server. No route refuses an old app today: there is no minimum-version check |
| F8 | A fresh install starts from a baseline with no rows | `apps/web/db/baseline/schema.sql` has no `INSERT` | Built-in fields and specialties are written by code that runs on every server, not only by a migration |
| F9 | "Doctor" as a word people read, estimated from the lines where it sits in a string or in screen text: about 69 lines in 37 web screens, 49 in 23 web server files, 33 in 22 phone files, 29 in 14 shared files. The word appears in 200 lines of 44 docs pages, 17 lines on the site, and 453 lines of 77 test files | `rg -i '\bdoctors?\b'`, counted on 22 Dec | Part W is three worker runs, not one |
| F10 | "Doctor" as a stored value: the enum value; about 208 lines with the literal `'Doctor'` in 118 source files; columns `users.doctor_specialty`, `med_orders.doctor_specialty`, `rx_orders.doctor_specialty`, `patients.has_specialty_without_doctors`; the request field `doctorSpecialty`; the notice type `specialty_no_doctors`; group chats titled "All Doctors" | `apps/web/db/schema/`, `apps/web/lib/internal-messages-helpers.ts` | See [Renaming what is stored](#renaming-what-is-stored) |
| F11 | Some "doctor" texts are read by patients, in several languages: "Your doctor is ready for a video call", "contact your doctor", and "Prescribing Doctor" on the printed prescription | `packages/shared/src/medications/patient-rx-translations.ts`, `prescription-message.ts`, `packages/shared/src/video-call/invite-message.ts` | Q40 |
| F12 | The user docs' section for triage and doctors is already called "Clinicians" | `apps/docs/content/docs/clinicians/meta.json` | Phase W3 renames the section so "Clinician" means one thing |
| F13 | The app already tells triage when a patient gets a specialty nobody holds, and lists such patients | `apps/web/app/api/notifications/specialty-no-doctors/route.ts`, `patients.has_specialty_without_doctors`, `packages/shared/src/patient-dashboard/help-content.ts` | "Anesthesia is wanted and nobody can give it" is visible with no new mechanism |
| F14 | A Doctor may not change a patient's specialties | `canChangePatientSpecialties`; `denySpecialtyChange` in `apps/web/lib/patient/chartAccessDb.ts` | Q35 needs one narrow addition, in the other thread's files (phase A1) |
| F15 | The demo makes one copy per visitor id **and role**, and throws a non-admin copy away once it has admin rights | `apps/web/db/schema/demoVisitors.ts`; `demoAccountProblem` in `apps/web/lib/demo/session.ts` | The wizard keeps that model: a kind of account is a role word; admin rights and the specialty are set on the copy (D14) |
| F16 | Seeded anesthesia data follows written rules: one dose line with a cited source, no limit table picked, readings are plain made-up numbers | Header of `apps/web/lib/demo/anesthesiaSample.ts` | The richer seed keeps them. A visitor may pick a limit table on the demo (`/api/anesthesia/limit-table` in `apps/web/lib/demo/policy.ts`) |
| F17 | Mental health has nothing to attach to yet: patient statuses are surgical (`Pre-Op / Not Cleared` to `Post-Op / Discharged`), note types are `procedure`, `subjective`, `blank`, `triage`, `patient_call`, and there are no appointments | `apps/web/db/schema/patients.ts`, `notes.ts` | The demo shows what exists and says what is missing (phase B5) |
| F18 | There is no start page per kind of account. The "onboarding" sheet is a welcome with a "Contact Admin" button | `apps/mobile/src/components/notification-sheets/OnboardingSheet.tsx` | Phases E1 and B6 add "Start here" |
| F19 | The anesthesia plan's theatre list is not built | `docs/features/anesthesia/README.md`, Phase 1 checklist | The tag is its first input (D12) |
| F20 | The 20 Dec rule "the demo doctor is not an admin" is written in three documents | `docs/features/anesthesia/contract.md`, `docs/features/demo-mode-contract.md` section 2, `apps/docs/content/docs/admin/beta-features.mdx` | Phase B1 rewrites the three lines |
| F21 | The sync publication covers every table: the sync service's setup creates `powersync` FOR ALL TABLES, and a migration cannot leave a table out of it. 67 of the 110 tables are published and in no sync rule already | `apps/powersync-server/setup-database.sh`; `apps/docs/content/docs/services/offline-sync.mdx` | The four specialty tables are published, in no sync rule: no phone gets them, and the sync service reads their changes and discards them. Each has a primary key, because a published table without one refuses updates and deletes |

## Coordinating with

| Other work | Where | What it means here |
| --- | --- | --- |
| The edge-case audit thread: chart access, profile requests, the per-visitor demo, admin and device settings | On `main`; `docs/audits/edge-case-audit.md` | It may start again at any time and owns those areas. Each phase below names which of its files it touches |
| Its next step for chart access: scoping what phones sync | `docs/features/chart-access-sync.md`, not built | It will change the sync rules. If the arrays are ever removed (T7), that is the moment |
| The anesthesia thread | `docs/features/anesthesia/README.md` | Owns the record, the theatre list and the emergency manual. A1, P1 and E1 update its plan |
| `origin/demo-card-doctor` (two buttons on the phone's confirm card) | Not merged | Replaced by B3; delete the branch when B3 merges |

Never write a migration number into this plan or a commit message. Rebase on `main` before each
phase.

## Decisions from Kyle

| # | Decision | Date |
| --- | --- | --- |
| Q29 | Specialties in tables | 21 Dec 2026 |
| Q30 | "Clinician" on screen; stored value unchanged; renaming storage is allowed | 21 Dec 2026 |
| Q31, Q33 | Entry wizard, nothing preselected, admin rights asked with an info button, a fast path, a Profile switch to see it without admin rights | 21 Dec 2026 |
| Q32 | Mental health in the demo now, Beta, with a made-up patient; a rich demo for anesthesia and mental health | 21 Dec 2026 |
| Q34 | A returning visitor is told they are recognised and picks up or starts fresh | 21 Dec 2026 |
| Q35 | "Anesthesia" can be put on a patient, by triage and by the surgeon | 21 Dec 2026 |
| Q36 | Two fields per person, within the limit of two | 21 Dec 2026 |
| Q38 | The manual on charts for anesthesia staff, not fixed at the top, and in an anesthesia onboarding | 21 Dec 2026 |

## Architecture decisions

| # | Decision | Reason | Not chosen |
| --- | --- | --- | --- |
| D1 | Four tables hold the truth: `specialty_fields`, `specialties`, `user_specialties`, `patient_specialties` | Q29 | A list in code (first plan) |
| D2 | `users.doctor_specialty` and `patients.specialties` stay, as copies the **database** keeps equal to the tables, in both directions, by triggers | F2 to F5: released apps and chart access read them; no sync rule changes; no phone downloads anything again | Dropping them now: every phone downloads everything again and the App Store app breaks. Q41 asks Kyle to confirm |
| D3 | Names are unique, case ignored, so "same name" and "same row" are the same test | Chart access compares names (F5) | Moving chart access to ids: the other thread's code, and nothing is gained |
| D4 | Built-in rows have fixed keys and ids worked out from the key, the same on every server; one SQL file writes them on every server: the migration carries it for an upgrade and a fresh install applies it after the baseline (F8) | Exports, the demo seed and tests can name them | Random ids per server |
| D5 | A field with no specialties yet has one specialty of its own name (`Anesthesia`, `Mental health`). Later specialties are added beside it | Kyle: "leave those sparse" | A person holding a field directly: two kinds of holding |
| D6 | A field carries `in_use` (this organization uses it) and `beta` (no practitioner of the field has reviewed it). Anesthesia and Mental health arrive not in use and Beta; the demo has all three in use | One organization per server; Kyle's Beta rule | A setting elsewhere |
| D7 | Clients read the list from the public organization profile, which the phone already keeps offline (`apps/mobile/src/services/OrgProfileService.ts`) | No sync rule changes (F3) | Syncing the tables |
| D8 | A client that does not say it knows the tables can add or remove only the eight orthopedic names; what it cannot see is kept. Builds from phase T5 on say so with a request header | An old phone's picker shows eight names; saving from it must not drop "Anesthesia" | Trusting every list as complete |
| D9 | "Clinician" is a display word: one label map and the strings. Stored values, routes, column names, export values and group chat titles in the database keep "Doctor" (chat titles get a display map) | Q30; F10 | See the rename section |
| D10 | "Anesthesia" on a patient is the specialty `Anesthesia`, shown as **Anesthesia wanted**. Triage sets it like any specialty; a clinician on the patient's care team may add or remove this one tag and no other | Q35; F14 | A separate request table: a second thing to sync |
| D11 | The tag opens the chart to clinicians who hold `Anesthesia`, by the specialty rule that exists; every open is recorded as today | F5: no access code changes for it | A new access rule |
| D12 | The tag is a request; an assessment or a case is the answer. A request with neither shows **Not answered yet** on the chart and the list, and stays until someone removes the tag. Starting a case never needs the tag | Kyle's two open cases must stay visible, not solved here | Clearing a request by time |
| D13 | Non-physician staff: account type stays `Doctor` (shown as Clinician) with a **provider type** on the account, per field, not synced. Who may chart the anesthesia record does not change | Anesthesia plan D11 and Q7 | A new account type |
| D14 | Demo: a kind of account is a role word from a closed list (`triage`, `doctor`, `anesthesia`, `mental`), each one seeded account to copy. Admin rights (yes or no) and, for orthopedics, the specialty are set on the visitor's own copy. `admin` and `doctor` sent without the new fields keep meaning what they mean today | F15; TestFlight builds send those two | One account per visitor whatever the role: a rewrite of the other thread's model |
| D15 | The server tells a client whether its id has an account and what kind, so "Welcome back" is true | Q34: a choice remembered on the device can outlive the account | Trusting the device's memory |
| D16 | Starting fresh lets the earlier account go (the "leave" that exists) and asks again | Q34 | Keeping several accounts per visitor in play |
| D17 | Seeded staff keep their seeded account type and specialties on a demo; a visitor changes only their own account | A visitor's account is copied from a seeded one | Leaving it to the nightly reset |
| D18 | The emergency manual's chart button stays for everyone who sees the Anesthesia bar. A specialty never hides it. Anesthesia staff also reach it without a chart, from "Start here" and Settings | Q38; the surgeon who leads a case without an anesthetist, and the watcher | Showing it only to people with the Anesthesia specialty |
| D19 | "Start here" is one component per client, with content per kind of account. It opens by itself only in the demo, when asked for; everywhere it is reachable from Settings or Profile | F18; Q33, Q38 | A tour that points at screens |
| D20 | Mental health in the demo shows what the app has (notes, a visit, messages) on a made-up patient, and says in words what is missing. No form, scale, status or risk wording is invented | Q32; F17 | A mock-up |

## Data model

```
specialty_fields      id, key (unique), name, beta, in_use, sort, created_at
specialties           id, field_id, key (unique), name (unique, case ignored),
                      on_patients, sort, retired_at, created_at
user_specialties      user_id, specialty_id, position        (key: user and specialty)
patient_specialties   patient_id, specialty_id, position     (key: patient and specialty)
provider_types        id, field_id, key, name                (phase P1)
users.provider_type_id                                       (phase P1, not synced)
```

| Field | Specialties at the start | On patients | Beta |
| --- | --- | --- | --- |
| `orthopedics` | The eight names of today, unchanged | yes | no |
| `anesthesia` | `Anesthesia` | yes: "Anesthesia wanted" | yes |
| `mental_health` | `Mental health` | yes | yes |

Every clinical name beyond these **needs a clinician** of that field, named in the commit.

**The mirror (D2)**: three rules in the database, as functions and triggers
(`apps/web/db/migrations/chart_access_log_append_only.sql` does the same kind of thing for
another table).

1. An array is written: that person's or patient's rows are replaced by the specialties whose
   name matches (trimmed, case ignored). A name that matches nothing stays in the array and gets
   no row (F6).
2. Rows are written: the array is rewritten, matched names in order, unmatched names kept after
   them.
3. A specialty is renamed: the arrays of every person and patient who holds it are rewritten in
   the same transaction. Those rows reach phones as ordinary changes.

One query, `specialties_in_step()`, returns the people and patients where the two disagree. It
must return nothing. Tests call it, and so does the migration check.

As built in T1 (`apps/web/db/migrations/specialties_mirror.sql`, with the reasons in its header):

- `position` keeps the order of the names, on patients too. "At most two per person" stays a
  rule of the routes (`MAX_SPECIALTIES`), not of the database: the mirror must never refuse a
  name that is already stored.
- Nothing is written when nothing would change. The two directions cannot answer each other: a
  setting that lasts for the current transaction only marks the mirror as busy.
- Code that deletes rows wholesale pauses the mirror for its transaction and ends with
  `specialties_rebuild_holdings()`, which makes every person's and patient's rows equal to their
  names again and writes no person and no patient (`apps/web/lib/specialties/mirror.ts`). The
  demo reset and a restore do this.
- A write from the row side replaces the person's names with the catalogue's spelling, held
  names first. A write from the name side leaves the names exactly as written.
- Later phases write one side per code path. Two transactions that write the same person from
  both sides at the same moment can block each other; the database then ends one with an error,
  and never leaves the two sides unequal.

Not changed: `patient_drafts.specialties` (a draft is unchecked input), the specialty text kept on
orders and printed on prescriptions (a record of what was printed), `users.medical_licenses`.

Side lists for the four tables: `apps/web/db/baseline/schema.sql` (regenerated),
`apps/web/scripts/check-migrations.ts`, `apps/web/lib/backup/columnMaps.ts` and
`apps/web/lib/backup/tables.ts` (the two catalogue tables are backed up; the two holdings tables
are not, because a restore ends by making them again from the names),
`apps/web/lib/demo/resetPlan.ts` (fields and specialties kept, holdings emptied and made again),
and **not** the sync rules or the phone schema. All four are published (F21).

## How the stages keep released apps and chart access right

| Stage | Fajr Mission EMR 1.2 (App Store) | Firstline Care TestFlight builds | Phones download again | Chart access |
| --- | --- | --- | --- | --- |
| T1 tables and mirror, nothing reads them | No difference | No difference | Nothing. The four tables are published, in no sync rule (F21); the migration writes no row of `users` or `patients` | Untouched: it reads the arrays, which T1 does not change (a test compares every array before and after) |
| T2 the list comes from the tables; new fields can be switched on | Shows a new name as text; its pickers offer eight | Same | Nothing | Unchanged code. New names enter only through checked routes. A database test: for random holdings, "names overlap" equals "rows overlap" |
| T3 web pickers in two levels | Same | Same | Nothing | Same |
| T4 the server writes through the tables | An edit from it can add or remove only the eight (D8) | Same | The rows that were edited, as today | Arrays are rewritten in the same transaction; the other thread's `chartAccessRoutes.test.ts` passes unchanged |
| T5 phone pickers in two levels | Same as T2 | Old builds as T2; the new build picks any name | Nothing | Same |
| T6 an admin adds or renames a specialty | Shows the new name as text | Same | The people and patients who hold a renamed specialty | A test renames a specialty and checks every verdict stays the same |
| T7 remove the arrays (not planned) | **Breaks** | **Breaks** below the build that reads the tables | **Everything, once** | Needs the other thread's code changed |

- Before T4 and before any store release, read `push_devices.app_version` on each server to see
  which builds are in use (F7). The lead runs it; workers never touch a deployed server.
- If the other thread builds its sync access table from the arrays, its triggers fire after the
  mirror's; from the tables it is a plain join. Either works; tell that thread which exists.

## Renaming what is stored

Kyle is fine with renaming `Doctor` to `Clinician` in the tables too. What it costs today:

| What | Cost |
| --- | --- |
| The enum value `Doctor` | One statement in Postgres. Then every released app and every TestFlight build reads an account type it does not know: its "is this a doctor" checks fail, so on that phone a clinician is shown every chart without the care-team prompt and loses the prescribing and anesthesia buttons. The server still decides what is allowed |
| About 208 lines in 118 source files, plus tests | Mechanical, but one change across web, phone and shared at once |
| Columns named `doctor_…` on synced tables | A sync rule change: every phone downloads everything again (F3), and old apps stop reading specialties |
| Route names, the request field, the notice type | Old apps call and send the old names |

**Recommendation: not now, and not as part of this plan.** It changes nothing a person sees after
part W. Do it only when (1) the server can refuse apps below a version (no such check exists, F7),
(2) no build that compares with `Doctor` is in use, and (3) another change already forces a full
download, so phones pay once. If account types are reworked later ("sub clinician paths", Kyle),
rename then, in that work. Tracked as phase R, not scheduled.

## The demo entry

### What the server offers

`demo` in `/api/org/profile` keeps `roles`, `notice` and `entryNote` as they are (TestFlight
builds read them) and gains `entry`. A client draws the wizard only from `entry`.

```jsonc
"entry": {
  "kinds": [
    { "role": "triage",     "label": "Triage" },
    { "role": "doctor",     "label": "Clinician", "field": "Orthopedics",
      "specialties": ["Foot & Ankle", "…"] },
    { "role": "anesthesia", "label": "Clinician", "field": "Anesthesia", "beta": true },
    { "role": "mental",     "label": "Clinician", "field": "Mental health", "beta": true }
  ],
  "guides": { "triage": "https://docs.firstline.care/…", "admin": "…" }
}
```

A kind is listed only when its seeded account exists, so anesthesia and mental health appear when
phases B4 and B5 land. Triage and Clinician are the only account types: "Evac" cannot be stored.

| Request | Fields | Rules |
| --- | --- | --- |
| `POST /api/demo/session`, and the web's `signIn("demo", …)` | `role`, `adminRights`, `specialty`, `resume`, `visitor` | `role`: a word from `entry.kinds`, or `admin` / `doctor` as today. `adminRights`: true or false; without it the role means what it means today. `specialty`: one of that kind's names; required when the kind has a list, refused otherwise. `resume: true`: enter the account this id used last; the other fields are not read. Anything else: 400, nobody is signed in |
| `POST /api/demo/visitor` (new) | `visitor` (phone) or the cookie (web) | Answers `{ known: false }`, or `{ known: true, label, field, specialty, adminRights, lastUsed }` for the caller's own account. Limited per address like the entry. 404 off a demo |
| `POST /api/demo/me` (new) | `adminRights` | Signed in as a visitor's own account only: gives or takes that account's admin rights. 403 for a seeded account, 404 off a demo |
| `POST /api/demo/leave` | As today; on the web the cookie | "Start fresh" |

No user id, e-mail or free text chooses or changes an account. The lists are the server's.

### Screens: web (`/auth/login` on a demo), the card above the sign-in form

**S0. First visit**

> **Look around the demo**
> Made-up patients. Yours alone, cleared after a day without use.
>
> No account needed. You get a demo account of your own. Three short questions decide what you
> see.
>
> Your demo account is yours alone and is cleared after a day without use. The patients are
> shared with other visitors and reset every night.
>
> [ **Start** ]
> I know what I want

**S1. Question 1 of 3**

> **Do you want admin rights?** (i)
> ( ) **With admin rights** · You also get the admin dashboard and can open every chart.
> ( ) **Without admin rights** · You see what a staff member sees.
>
> You can switch this later in Profile.
> [ Back ] [ **Next** ]

Nothing is selected; **Next** works once one is. The (i) opens:

> **What an admin can do that others can't**
> - Approve new accounts, and decide requests to change an account type or specialties.
> - Change anyone's account type and specialties directly.
> - Open every patient's chart. A clinician without admin rights opens the charts of their care
>   team and their specialties, and any other for 24 hours with a reason.
> - Use the admin dashboard: users, missions, statistics, organization and privacy settings, beta
>   features.
>
> In the demo some admin actions are switched off. The app says so when you meet one.

**S2. Question 2 of 3**

> **Triage or clinician?**
> ( ) **Triage** · Registers new patients and sorts them: status, priority and specialty.
> ( ) **Clinician** · Treats patients: notes, prescriptions and the anesthesia record.

With **Clinician** picked, under it:

> **Field**
> ( ) Orthopedics   ( ) Anesthesia `Beta`   ( ) Mental health `Beta`
> **Specialty** (Orthopedics only): one of the eight.
> Beta: no practitioner of this field has reviewed it yet.

**S3. Question 3 of 3**

> **Do you want a short "Start here" first?**
> ( ) **Yes, show me where to start** · A few things to try, and a link to the guide.
> ( ) **No, take me straight in**
>
> You come in as: **Clinician · Anesthesia · with admin rights**.
> [ Back ] [ **Enter the demo** ]

**Fast path** ("I know what I want"): the same choices on one screen, nothing selected.

> **Enter the demo**
> Admin rights (i): [ With ] [ Without ]
> I am: [ Triage ] [ Clinician ]
> Field and specialty: [ choose ] (for a clinician)
> [ ] Show me where to start
> [ **Enter the demo** ]
> Ask me step by step

One tap after the choices. A browser or phone that remembers an earlier set of choices whose
account is gone offers them first, one tap: **Same as last time: Clinician · Anesthesia · with
admin rights**.

**R. Returning visitor** (the server knows this id, D15)

> **Welcome back**
> This browser already has a demo account: **Clinician · Anesthesia · with admin rights**, last
> used 3 hours ago.
>
> [ **Pick up where I left off** ]
> [ Start fresh ]
>
> Starting fresh lets that account go and asks the questions again. What you wrote on the shared
> made-up patients stays until tonight's reset.

While entering, the button reads **Opening the demo**. Problems, under the button, in the words
the server already uses: "Too many tries. Wait a minute.", "Too many new demo visitors from this
network. Try again in an hour.", "The demo is busy. Try again in a few minutes.", "The demo is not
ready. Try again in a minute.", "The demo could not be opened. Try again in a minute."

**Profile, on a demo**: a box above the account type, for a visitor's own account.

> **Your demo account**
> Clinician · Anesthesia
> [ switch ] **Admin rights** · Off shows the app as a staff member sees it. You can switch it
> back on here.
> With admin rights on, you change your account type and specialties below yourself. On a real
> server an admin does this.
> Start here

### Screens: phone

- **Try the demo** and the confirm card stay as they are: the demo's name, the notice, the entry
  note, **Continue**, "Sign in with an account instead".
- **Continue** opens the sign-in screen's demo panel instead of going straight in. The panel shows
  S0, then S1 to S3 one at a time, in the same words. Field and specialty open as a sheet: fields
  first, then the names.
- The fast path is the same single screen. **R** reads "This phone already has a demo account",
  and **Start fresh** uses the phone's "Leave the demo" call.
- Profile has the same box. "Leave the demo" stays where it is.
- A TestFlight build from before this keeps its two buttons, **Enter the demo** and **Enter as a
  doctor**, and they do what they do today.

### Start here

Web: a card on the first page after entering, and **Start here** in Profile. Phone: a sheet, and a
row in Settings. Each step is a link into the app. The last line of each links to the guide on
docs.firstline.care.

| Kind | Steps (exact words) |
| --- | --- |
| Triage | 1. Open the Patient Dashboard and find a patient who is Not Cleared. 2. Give a patient a specialty and a priority. 3. Register a new made-up patient. · Guide: Triage |
| Clinician, orthopedics | 1. Open a patient in your specialty. 2. Write a note. 3. Open a chart outside your specialty: join the care team, or look for 24 hours with a reason (without admin rights). · Guide: Clinicians |
| Clinician, anesthesia `Beta`, on an organization's server | 1. Open a patient's chart and find the Anesthesia record bar. 2. Write the assessment before anesthesia. 3. Start a case. 4. The local anesthetic check is off until an admin picks a limit table. 5. Emergency manual. · Guide: Anesthesia record |
| Clinician, anesthesia `Beta`, in the demo | 1. Open the signed sample case and read the page. 2. Open the case that is running and add a reading. 3. Find a patient marked "Anesthesia wanted" and write the assessment. 4. Pick a limit table (Admin, with admin rights), then type a made-up local anesthetic dose to see the check. 5. Emergency manual. · Guide: Anesthesia record |
| Clinician, mental health `Beta` | 1. Open the made-up patient. 2. Read the notes and the visit. 3. Write a note. 4. Send the patient a message. · "Firstline has no mental-health forms yet. This shows what exists today. Statuses are still the surgical ones." · Guide: Mental health (beta) |
| With admin rights, added to any | Open the Admin dashboard and look at the list of users. · Guide: Admin |

Step 5 for anesthesia opens the manual on the phone. On the web it reads "The emergency manual is
in the phone app: a patient's chart, the Info tab, Emergency manual." Nothing of the manual's
content is quoted, listed or indexed anywhere (its licence; see the anesthesia plan, D19).

## "Anesthesia wanted" on a patient

| | |
| --- | --- |
| Who sets it | Triage, coordinators and admins, in the specialty picker like any specialty. A clinician on the patient's care team, with **Ask for anesthesia** on the chart's Anesthesia section. Whoever may add it may take it back |
| Who sees the patient because of it | Clinicians who hold `Anesthesia`: the chart opens by the specialty rule (D11). They get the specialty notice that exists (`apps/web/app/api/user/send-specialty-notification/route.ts`) |
| On the list | The specialty chip reads **Anesthesia wanted** |
| On the chart | In the Anesthesia section and the phone's Anesthesia bar: **Anesthesia wanted · Not answered yet**, then the newest assessment's line (**Ready** or not), then the case's status |
| Nobody holds Anesthesia | The patient shows in the "specialty without doctors" view and triage gets that notice (F13). The request stays **Not answered yet** |
| The theatre list (anesthesia plan, not built) | Its first rows: patients with the tag and no case |
| Starting a case | Never needs the tag, and does not add it |
| The two clearances (anesthesia plan D16) | Unchanged |

**For a clinician, not decided here** (also on the review list in
`docs/features/anesthesia/README.md`):

- Anesthesia is wanted and no anesthesia provider is available. What should the surgeon and
  triage see or do beyond "Not answered yet"? Does surgeon-led with a watcher count as an answer?
- Anesthesia is wanted and the drugs asked for are not available. Is the existing "Request for
  Unavailable Medications" the right place, or does the request itself need a state?

## Mental health in the demo

- **What a visitor lands on:** the Patient Dashboard, with "Start here" if asked for.
- **The made-up patient's chart:** the specialty `Mental health`; one visit; two notes of type
  `blank` in plain words (a first conversation, a follow-up agreed), each ending "(made-up)"; one
  message thread. No diagnosis code, no medicine, no scale, no risk wording. The status is the
  default surgical one, and "Start here" says so.
- **A seeded clinician** of that field to copy, with no provider type.
- **Beta** on the field wherever it is named: the wizard, the pickers, the docs page.

Hooks where real content would attach:

| Hook | Where |
| --- | --- |
| The field decides "Start here" and the first screens | `fieldOf(user)`, phase T2 |
| A note type of the field | `note_type` and the free-form `notes.content` (`apps/web/db/schema/notes.ts`) |
| Statuses that are not surgical | The `status` enum on `patients`; a status set per field would hang off `specialty_fields` |
| Which chart section comes first | `apps/web/components/patient-chart/PatientViewModel.tsx`; `initialTab` in `apps/mobile/src/components/patient-chart/PatientChartContext.tsx` |
| Who may read mental-health notes | The chart access model (the other thread's). Today a specialty match opens the whole chart |

To ask the mental-health organization (every answer **needs a clinician** of theirs):

1. Who are the staff, by title, and which of them write in a record?
2. What do you write down at a first contact, and at a follow-up? Show us the paper.
3. Which stages does a person go through with you, in your words?
4. Who inside the team may read a person's notes? Everyone, or only the person's own clinician?
5. What must never be on a phone that can be lost?
6. Which questionnaires or scales do you use, if any? We add none on our own.
7. How do you plan follow-ups? (The app has no appointments.)
8. Do you message the people you care for, and through what?
9. Group sessions, family members, referrals in and out: which of these do you record?
10. What do you count for your own reports?

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| An array holds a name that matches no specialty | Kept in the array, no row, counted by the check; an admin sees the count (T6 lets them map it) | T1 |
| Two names differ only by case or spaces | One specialty; the array is rewritten to its spelling when the row is next written | T1 |
| A field is switched off while people hold its specialties | Nobody loses anything; the names are no longer offered; the admin section shows how many hold them | T2 |
| A new specialty's staff group chat | Made the way it is today (`Specialty: <name>`), only for fields in use | T2 |
| An old phone edits a patient who holds "Anesthesia" | The tag is kept (D8) | T4 |
| An old phone's admin edits their own specialties | Same rule | T4 |
| A person holds two fields | Allowed (Q36). The first one decides "Start here" and the first screens | T2 |
| A specialty is retired | Not offered; holders keep it; chart access unchanged | T6 |
| A restore from a backup made before T1 | The arrays are restored and the mirror fills the rows | T1 |
| A clinician not on the care team tries to ask for anesthesia | Refused with the existing message | A1 |
| The tag is removed after an assessment exists | The assessment stays; the line no longer says "wanted" | A1 |
| A demo request with a specialty for Triage, an unknown word, a list, a number | 400, nobody is signed in | B1 |
| A returning visitor sends new choices without "start fresh" | With `resume` the choices are not read; without it they get the account for that role, new or old | B1 |
| A visitor switches admin rights off, then wants another account type | The box in Profile says to switch admin rights on first | B2, B3 |
| A visitor with admin rights edits a seeded colleague's type or specialties | Refused on a demo (D17) | B1 |
| A visitor with admin rights approves a seeded colleague's profile request (the seed has one) | Refused on a demo like the edit, and the request stays open; declining it works. A visitor's own request is approved and applied | B1 |
| A visitor changed their own account type or specialties, then comes back | Resume enters the account as it is now, and "is this visitor known" describes it as it is now; asking for a kind again sets the account back to what was asked for | B1 |
| A role alone (`doctor`) from a released build, for an account whose visitor switched admin rights on | The rights are taken off the account before entering: that entry never has them | B1 |
| One visitor tries several kinds | Each is one more account in the visitor's one space: the same patients from each. The triage kind and the old admin entry copy the same seeded account, so the second of the two joins without that account's places | B1 |
| One of a visitor's accounts goes a day without use while another is used | That account is deleted, the space stays; asking for its kind again makes a new account in the same space | B1 |
| The other thread leaves a visitor's own seeded original out of lists, by role | The new role words join that list (`DEMO_TEMPLATE_EMAILS`) | B1 |
| The seeded running case gets old during the day | It starts 40 minutes before the reset that wrote it, and its age shows. The reset on entry after 30 quiet minutes renews it | B4 |
| Docs screenshots still show "Doctor" | Listed in W3 and retaken with the next screenshot round | W3 |
| Notices already stored with the word "doctor" | Left as written | W1 |

## Phases

One branch per phase, in the order of [Order and pairs](#order-and-pairs). "Other thread" means
the edge-case audit's files:

- chart access: `packages/shared/src/care-team/`, `apps/web/lib/patient/chartAccess*.ts`;
- profile requests: `packages/shared/src/user/profileChanges.ts`, `apps/web/lib/profile/`,
  `apps/web/app/api/user/[id]/route.ts`;
- the per-visitor demo: `apps/web/lib/demo/visitor*.ts`, `session.ts`, `apps/web/app/api/demo/`,
  `packages/shared/src/demo/types.ts`, the entry card and the phone's demo panel.

### T1 · `feat/specialty-tables` · server

- **After it:** nothing a person can see. The tables exist, hold today's data and stay equal to
  the arrays.
- **Files:** `apps/web/db/schema/specialties.ts` (new), `schema/index.ts`, one migration (tables,
  backfill, functions, triggers), `apps/web/lib/specialties/` (new: built-in rows, `ensure`, the
  in-step check), the baseline, `lib/backup/columnMaps.ts`, `lib/demo/resetPlan.ts`,
  `apps/web/scripts/` (a read-only report: unmatched names, app versions in use).
- **Tests:** on a scratch database: backfill equals the arrays; each mirror rule; unmatched names
  kept; no array differs before and after; a database built from the baseline gets the built-in
  rows; the demo reset and a demo visitor's copied account leave the two in step; a restore of a
  dump made before T1.
- **Migration:** one. **Sync rules:** none. **Auth:** none.
- **Released apps:** no difference. **New app build:** no.
- **Other thread:** the lists in `resetPlan.ts` only.
- **Done when:** `specialties_in_step()` returns nothing after the database tests, the demo seed
  and a reset. If it does not fit one run: ship tables, backfill and built-in rows first, the
  mirror second; nothing reads the tables until T2.
- **Built (22 Dec, one run):** as above, with three differences from the first wording. There is
  no `ensure` code: the built-in rows come from the SQL file (D4). Only the catalogue is backed
  up. The report is `apps/web/scripts/specialty-report.ts` (counts only).
- **For T2 and T4:** the catalogue is in the demo reset's kept list because no route writes it.
  The first route that does needs its demo policy rule, and the catalogue then has to be put
  back by the reset. A restore into a server that already has a specialty of the same name
  under another id fails for that row (names are unique); T6 has to decide which one wins.

**Undoing T1 on a server**, if it has to be: run the release from before T1, then this, once.
It removes the triggers, the four tables and the functions, and makes the deploy check forget
the migration. `users.doctor_specialty` and `patients.specialties` are not touched, so nothing
reaches a phone. Tried on a scratch database on 22 Dec: every row of `users` and `patients`
identical before and after, the earlier release's deploy check reports "up to date", and
applying T1 again ends in step.

```sql
BEGIN;
DROP TRIGGER IF EXISTS specialties_mirror_users_insert ON users;
DROP TRIGGER IF EXISTS specialties_mirror_users_update ON users;
DROP TRIGGER IF EXISTS specialties_mirror_patients_insert ON patients;
DROP TRIGGER IF EXISTS specialties_mirror_patients_update ON patients;
DROP TABLE IF EXISTS patient_specialties, user_specialties, specialties, specialty_fields;
DROP FUNCTION IF EXISTS
  specialties_in_step(), specialties_rebuild_holdings(), specialties_mirror_names(),
  specialties_mirror_patient_rows(), specialties_mirror_user_rows(),
  specialties_mirror_patients(), specialties_mirror_users(),
  specialties_write_patient_array(uuid), specialties_write_user_array(uuid),
  specialties_set_patient_rows(uuid, text[]), specialties_set_user_rows(uuid, text[]),
  specialty_unmatched(text[]), specialty_matches(text[]);
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797914390166;
COMMIT;
```

### T2 · `feat/specialty-catalogue` · server

- **After it:** an admin can switch Anesthesia and Mental health on (Beta); every route that
  stores a specialty accepts exactly the names in use.
- **Files:** `packages/shared/src/specialties/` (new: types, `fieldOf`, `optionsFor`),
  `packages/shared/src/org/types.ts`, `apps/web/lib/org/index.ts` (`specialtyFields` in the
  profile), `profileChanges.ts` (`checkGatedValue` takes the list), `apps/web/lib/auth.ts` (the
  two filters), the sign-up and admin create-user routes, the patient routes; admin section
  **Specialties** (`packages/shared/src/admin/constants.ts`,
  `apps/web/components/adminDashboard/sectionRegistry.ts`, two routes, `lib/demo/policy.ts`,
  `lib/demo/adminSections.ts`); the demo seed switches all three on.
- **Tests:** the routes (in use, not in use, a held name of a switched-off field kept); "names
  overlap equals rows overlap"; the section's render and policy tests.
- **Migration:** none if the built-in rows cover it. **Sync rules:** none. **Auth:** the session
  keeps a person's specialties by the list instead of the enum: tested with a session of each kind.
- **Released apps:** show a new name as text. **New app build:** no.
- **Other thread:** `profileChanges.ts`, `policy.ts`, `adminSections.ts`, `admin/constants.ts`.

### T3 · `feat/specialty-pickers-web` · web

- **After it:** on the web, people and patients are given a field, then a specialty; an
  organization that only uses mental health sees no orthopedic names.
- **Files:** sign-up, profile, the request dialog, admin create and edit, the patient specialty
  cell, create patient, CSV import, the dashboard filter, the three statistics routes.
- **Tests:** render tests per picker; a browser look, light and dark.
- **Migration, sync rules, auth:** none. **Released apps:** no difference. **New app build:** no.
- **Other thread:** the profile request dialog.
- If it does not fit one run: people's pickers first, patients' pickers and statistics second.

### T4 · `feat/specialty-writes` · server

- **After it:** nothing new to see. Every write of a specialty goes through one module, by id,
  and an old client cannot drop what it cannot see (D8).
- **Files:** `apps/web/lib/specialties/assign.ts` (new); the user, profile-request, sign-up,
  create-user and patient routes, which accept `specialtyIds` beside names.
- **Tests:** per route, by id and by name; D8 with and without the header; the other thread's
  `chartAccessRoutes.test.ts` unchanged and green.
- **Migration:** none. **Sync rules:** none. **Auth:** who may change specialties is not changed.
- **Released apps:** can add and remove the eight names only. **New app build:** no.
- **Other thread:** `apps/web/app/api/user/[id]/route.ts`, `lib/profile/adminGatedChanges.ts`,
  the profile-request routes. Tell that thread before starting.

### T5 · `feat/specialty-pickers-phone` · phone

- **After it:** the phone's pickers and filters show the organization's fields and specialties,
  offline too.
- **Files:** `apps/mobile/src/utils/orgProfile.ts`, `SpecialtyPickerSheet.tsx`,
  `ProfileChangeRequestSheet.tsx`, `ProfileStep.tsx`, `CreateUserView.tsx`, `FilterSheet.tsx`,
  `useAvailableSpecialties.ts`, `SinglePatientForm.tsx`, `csvParser.ts`; the header of D8.
- **Tests:** unit tests; the simulator against a local server with a field switched on and off.
- **Migration, sync rules, auth:** none. **New app build:** yes.
- **Other thread:** `ProfileChangeRequestSheet.tsx`.

### T6 · `feat/specialty-admin-edit` · server and web (later)

An admin adds, renames and retires specialties and maps unmatched names. Tests rename a specialty
and check that chart access verdicts stay the same. Admin only; a demo shows it locked. No
migration, no sync rule change; phones download the people and patients who hold a renamed
specialty.

### T7, R · not planned

Removing the arrays, and renaming stored values. Their conditions are in the sections above.

### W1 · `feat/clinician-word` · shared and web

- **After it:** staff read "Clinician" on the web, in notices and in messages the server writes.
- **Files:** `ACCOUNT_TYPE_LABELS`; the strings of F9 in `packages/shared/src` and `apps/web`; a
  display map for the group chat titles; tests that assert the old words.
- **Not changed:** stored values, routes, export values, texts patients read (until Q40).
- **Tests:** a test that no staff-facing string in the two packages says "doctor" outside an
  allow-list; the existing suites.
- **Migration, sync rules, auth:** none. **Released apps:** keep their own words. **New app
  build:** no.
- **Other thread:** message strings in `profileChanges.ts` and `help-content.ts` only.
- **Built (22 Dec, one run):**
  - One map, `ACCOUNT_TYPE_WORDS` with `accountTypeWord()` in
    `packages/shared/src/patient/enums.ts`, turns a stored account type into the word. The
    formal names (`ACCOUNT_TYPE_LABELS`) and the role cards take the word from it.
  - `groupChatTitleWord()` in `packages/shared/src/messaging/groupChatTitles.ts` gives the two
    system group chats the title people read. The stored titles stay: the server finds the
    chats by them.
  - The guard is `apps/web/lib/clinicianWord.guard.test.ts`; its list of exceptions, each with
    a kind and a reason, is `apps/web/lib/clinicianWord.allow.ts`. When Q40 is answered, the
    entries of kind `patient` are the texts to change, and the guard fails for an entry that
    no longer exists.
  - Stored values are held by `packages/shared/src/patient/accountTypeWords.test.ts` and
    `apps/web/lib/clinicianWord.stored.test.ts`.
  - More files of the other thread than the two named above had wording to change: the
    profile request and profile history screens and their notices, and the care team notices.
    Wording only; no rule of chart access or of the demo changed.
  - No other language was changed. Every text in another language that says "doctor" is one a
    patient reads, so it waits for Q40 with its English row.
- **Left for a seed phase:** two seeded notices and one seeded chat line still say "doctor"
  (`apps/web/lib/demo/seed.ts`); changing them needs a new `SEED_VERSION`.
- **Left for B2:** the demo entry card's "Enter as a doctor" and its sentence.

### W2 · `feat/clinician-word-phone` · phone (after W1)

- **After it:** staff read "Clinician" in the phone app.
- **Files:** the strings in `apps/mobile/src` (about 33 lines, 22 files) and the tests that
  assert them. **Tests:** unit tests; a simulator look at Home, Profile and the staff list.
- **Migration, sync rules, auth:** none. **Released apps:** keep their own words. **New app
  build:** yes. **Other thread:** wording only, in its chart access and demo screens.
- **From W1:** a build from this code already reads "Clinician" wherever the phone takes a
  shared text: the account type label and role cards, the admin section titles, the dashboard
  help, the "Clinicians" tab when sending a patient, "Requested: Clinician" on Profile, and the
  anesthesia record's read-only sentence. Still to do on the phone:
  - pass `accountTypeWords: true` where `apps/mobile/src/utils/profileLog.ts` calls
    `profileLogLines`, update the test that expects "Triage to Doctor", then remove the option;
  - show group chat titles through `groupChatTitleWord()` (the phone compares the stored
    titles in `useThreadDetailViewModel.ts`, which stays);
  - show an account type through `accountTypeWord()` where a screen prints the stored value;
  - change "lead doctor" in `packages/shared/src/care-team/constants.ts`, which only the phone
    reads, and take its entry off the guard's list.
- **Built (22 Dec, one run):**
  - All four points above, and the phone's own strings. `profileLogLines` gives the word on
    both sides; its option is gone.
  - Kyle's answer to Q40 ("Change everything, including the prescription") holds on the phone:
    there is no kind of exception for texts a patient reads. The phone's own two changed with
    the rest (the prescription's row label, the video call link's share text).
  - The guard is `apps/mobile/src/config/__tests__/clinicianWord.guard.test.ts`, with the
    scanner in `apps/mobile/src/testing/clinicianWordScan.ts` (the web guard's rules, copied,
    because jest can't load a bun test file) and its list in
    `apps/mobile/src/testing/clinicianWord.allow.ts`: two entries, both the stored chat titles
    the thread screen compares. It also fails for a screen that prints an account type as it
    is stored, and for a field's placeholder that says "doctor" (the e-mail hint did).
  - Stored values are held by `apps/mobile/src/config/__tests__/clinicianWord.stored.test.tsx`:
    sign-up and the demo send `Doctor` and `doctor`, the word is never a value, and the local
    schema, the sync rules and the screen names keep their names.
  - The demo's second entry on the phone now reads **Enter as a clinician**. The web's card
    still reads "Enter as a doctor" until B2, and the docs quote the old words (W3).
  - Seen on the iPhone simulator (large and small, light and dark, as a clinician and as the
    demo's admin): Home, the admin's staff list, statistics and profile requests, Profile with
    its account type and a request, the two group chat titles and a chat's participants, the
    care team sheet, the anesthesia record's read-only sentence, sign-up's account type step.
    Not seen (tests only): sign-up's profile step, the admin's Create New User form, the
    notices for a specialty nobody holds, the prescription sheet, the video call's share text.
  - Not on the phone's side: the video call invitation the phone sends is a shared text
    (`packages/shared/src/video-call/invite-message.ts`, "Your doctor is ready for a video
    call.", eight languages). It is on W1's list of texts patients read and changes with the
    web's remaining strings; until then a patient reads "clinician" in the share text and
    "doctor" in the invitation.
  - No other language on the phone says "doctor": the phone has no translations of its own.
    The eight-language tables are shared code (W1's list).

### W3 · `docs/clinician-word` · docs and site (after W1)

- **After it:** the user docs and the site say "Clinician". The section "Clinicians" becomes
  "Staff guides" (the address `/clinicians/` stays); "Getting started: doctors" becomes "Getting
  started: clinicians".
- **Files:** about 200 lines in 44 pages under `apps/docs/content/docs`, 17 on the site. It lists
  the screenshots that still show the old word. **Tests:** the docs build, code-refs, links.
- **Migration, sync rules, auth, released apps:** none. **New app build:** no. **Other thread:**
  wording in the pages it wrote on 21 Dec (users, roles, getting started).
- **From W1:** the web now says these, and the docs still quote the old words: the admin
  section titles ("Existing Clinicians & Triage", "Denied Clinicians & Triage", "Create New
  Clinician, Triage, or Evac User"), the group chats "All Clinicians" and "All Triage and
  Clinicians", "Clinician Specialty", "lead clinician", and "Only clinicians can add to an
  anesthesia record", which `docs/features/anesthesia/contract.md` quotes. "Enter as a doctor"
  stays until B2. Screenshots to retake: sign-up's account type choice, the admin sections and
  staff list, Profile, the profile requests, Messages.

### E1 · `feat/phone-start-here` · phone

- **After it:** on a phone with the anesthesia record on, a clinician has **Start here** in
  Settings, with the anesthesia steps and the **Emergency manual**, without opening a chart. The
  chart's button is unchanged (D18).
- **Files:** `apps/mobile/src/components/start-here/` (new),
  `apps/mobile/src/screens/settings/SettingsSheet.tsx`; it reuses `EmergencyManualEntry.tsx`.
- **Tests:** unit tests; the simulator, light and dark, a small and a large iPhone.
- **Migration, sync rules, auth:** none. **New app build:** yes.
- **Other thread:** none.
- Until T5 it shows to every Doctor account while the feature is on; from T5, by field. It
  ships the steps for an organization's server; the demo's steps come with B6.

### A1 · `feat/anesthesia-wanted` · server and web (after T2)

- **After it:** triage or a care-team clinician marks a patient "Anesthesia wanted" on the web;
  anesthesia clinicians see and open that patient; the chart says whether it was answered.
- **Files:** `packages/shared/src/care-team/specialty-change.ts` (the one-tag rule),
  `apps/web/lib/patient/chartAccessDb.ts` (`denySpecialtyChange`), the Anesthesia section on the
  web chart, the specialty cell's label, `docs/features/anesthesia/contract.md`, user docs.
- **Tests:** who may add and remove the tag, per kind of account; that no other specialty can
  ride along; the notice; the three chart lines.
- **Migration:** none. **Sync rules:** none. **Auth:** widens who may change one specialty on a
  patient, and through it who opens the chart: the lead reviews this one alone.
- **Released apps:** show the chip as "Anesthesia". **New app build:** no.
- **Other thread:** `specialty-change.ts`, `chartAccessDb.ts`. Agree the rule with that thread
  first.

### A2 · `feat/anesthesia-wanted-phone` · phone (after A1 and T5)

- **After it:** the same on the phone, offline too: **Ask for anesthesia** on the Anesthesia bar,
  the chip, the three lines.
- **Files:** `AnesthesiaChartEntry.tsx`, `apps/mobile/src/components/MobilePatientDashboardTable.tsx`;
  the change goes up as the patient edit that exists. **Tests:** unit tests; the simulator,
  online and offline, as triage, a care-team clinician and a clinician off the team.
- **Migration, sync rules:** none. **Auth:** the server's rule from A1 decides; the phone only
  hides the button. **Released apps:** show the chip as "Anesthesia". **New app build:** yes.
  **Other thread:** none.

### P1 · `feat/provider-type` · server and web (after T2)

- **After it:** an account says what its holder is in a field (for anesthesia: the provider
  types the case form already has), on the web profile, the staff list and as the default in a
  case's staff form.
- **Files:** `provider_types`, `users.provider_type_id`, the request field, the profile log line;
  D11 in the anesthesia plan. **Tests:** the routes, the request and its approval, the log line.
- **Migration:** one. **Sync rules:** none (not synced). **Auth:** changed like a specialty: an
  admin, or a request. **Released apps:** do not show it. **New app build:** no; the phone shows
  it in a later build. **Other thread:** the profile request files.

### B1 · `feat/demo-entry-choice` · server

- **After it:** nothing new on screen. The demo's API takes the choices, says whether a visitor is
  known, and switches a visitor's own admin rights.
- **Files:** `packages/shared/src/demo/types.ts` (`entry`, the role words), `lib/demo/info.ts`,
  `session.ts`, `visitors.ts`, `app/api/demo/session/route.ts`, `app/api/demo/visitor/route.ts`
  and `app/api/demo/me/route.ts` (new), `leave/route.ts` (the cookie), `lib/auth.ts` (the demo
  provider's fields), `lib/demo/policy.ts`, D17 in the user routes; the demo contract, sections 1,
  2 and 7; the three lines of F20.
- **Tests:** every wrong shape is 400; a new, a returning and a resumed visitor; admin rights on
  and off on the copy and never on a seeded account; the old `admin` and `doctor` requests
  unchanged; blocked routes stay blocked for every kind; the reset keeps it; a status-code pass
  against a local demo.
- **Migration:** none (the role column fits the new words). **Sync rules:** none. **Auth:** yes,
  entry and session code: small, closed, the lead reviews it alone.
- **Released apps:** no difference. **New app build:** no.
- **Other thread:** nearly every file. Do it when that thread is not in the demo, and say so first.
- Orthopedic specialties come from today's list until T2; the other two kinds appear with B4, B5.
- **Built (22 Dec, one run):**
  - `entry` in the profile's `demo` field (`lib/demo/info.ts`: `DEMO_KINDS`, today `triage` and
    `doctor` with its eight specialties, and the guide addresses).
  - The request is read in one place, `lib/demo/entryChoice.ts`: three shapes (a role alone, the
    choices, resume), a body of at most 1,024 bytes with no field outside the list, 400 for the
    rest. `lib/demo/session.ts` enters; the route only passes the body on.
  - `POST /api/demo/visitor` (`lib/demo/visitorCheck.ts`) and `POST /api/demo/me`
    (`lib/demo/ownRights.ts`), each with its rule in `lib/demo/policy.ts`.
  - D17 is one helper, `isSeededAccount` in `lib/demo/visitorTargets.ts`, asked by the two
    routes that change a type or specialties. `lib/demo/seededAccounts.test.ts` walks every
    route that writes `users` or `admins`.
  - Leaving was not built here: the other thread's `POST /api/demo/leave` already reads the
    cookie on the web and ends the sessions, and "start fresh" is that call followed by an entry.
  - `lib/auth.ts`: only the demo provider changed (three more form fields, passed on).
  - Database tests of their own: `entryChoice.db.test.ts`, `seededAccounts.db.test.ts` and
    `entrySpaces.db.test.ts`, each with its own database variable.
  - **On top of visitors' own patients** (the other thread's step B, merged from `main` on 22
    Dec): no code of theirs changed. Two lines of B1 did: an account found again, by a kind or by
    resume, first gets its space if it was made before spaces existed, then the choices are set.
    Everything else is their database triggers doing the work for B1's writes:
    - an `admins` row written for a visitor takes the account's space on insert, and the chart
      rule's tables are worked out again for that account on insert and on delete;
    - a change of `users.account_type` or `doctor_specialty` works them out again too;
    - no trigger moves a chart row, and `users.demo_space` is written by `makeVisitorCopy` only.
  - What that gives, tested in `entrySpaces.db.test.ts` with the sync rules' own parameter
    queries run for each account: one space per visitor id for every kind; a triage account
    holds every chart of its space with or without admin rights; a clinician holds the charts
    the rule opens, and every chart of the space while they have admin rights; no visitor
    account gets a bucket of the seeded clinic's patients; leaving, the reset and a day without
    use leave no account without a space and no space without an account.
  - The `triage` kind and the `admin` entry are copies of the same seeded account. The one made
    first takes that account's places in the space (care teams, authorship); the second joins
    without places. Both hold every chart of the space.
- **For B2 and B3:** the web sends the choices as form text (`"true"`, `"false"`) and never the
  id; the phone sends JSON with its id. Ask `/api/demo/visitor` before offering "pick up where I
  left off", and treat 410 on resume as "choose again". A visitor without admin rights changes
  their account type or specialties in Profile by switching admin rights on first
  (`/api/demo/me`); with them, Profile saves the change directly.
- **For B2 and B3, about spaces:**
  - Every kind a visitor tries is one more account in the same space: they see the same
    patients, with their own edits, from each of them. Say so on the wizard ("your patients stay
    as you left them") rather than promising a fresh clinic per kind. Only "Start fresh" gives
    new patients.
  - Each kind tried counts as one account towards the limits (10 new per address per hour, 300
    in use): three kinds are three.
  - Accounts expire one by one after a day without use, the space only when none is left. "Is
    this visitor known" then describes the account used last; a kind whose account has gone is
    made again in the same space.
  - After `/api/demo/me` the phone's buckets change without a new sign-in: the two admin
    buckets come or go, and a clinician's charts grow to the whole space or shrink back. What
    the phone stored at sign-in about admin rights is stale after the switch: B3 has to read it
    again.
  - A clinician's specialty decides which of the space's charts open without a prompt. Changing
    it at the entry changes that list at once.
- **For the seed phases (B4, B5):**
  - A new kind needs its seeded account in `ROLE_TEMPLATE` (`lib/demo/visitors.ts`) and in
    `DEMO_TEMPLATE_EMAILS`: the space copy gives that account's places to the visitor, and the
    reset gives its notices back by the role word.
  - Seeded chart rows for a new field (the anesthesia cases, the mental health patient) must be
    rows of the tables in `SPACE_TABLES` (`lib/demo/spaces.ts`) or they are not copied into a
    visitor's space; a new chart table needs `demo_space`, its trigger and a place in that list,
    which is a migration in the other thread's files.
  - The seeded account's care-team places decide what its visitors open by care team, and the
    patients' specialties what they open by specialty: seed both for the new clinician.

### B2 · `feat/demo-wizard-web` · web (after B1)

- **After it:** a visitor on the web meets the wizard, the fast path and "Welcome back", and can
  switch admin rights in Profile.
- **Files:** `apps/web/components/demo/EnterDemoCard.tsx` as S0 to S3, the fast path and R; the
  Profile box. **Tests:** render tests per screen; a browser pass on a local demo, light and dark.
- **Migration, sync rules:** none. **Auth:** none of its own: the card only sends B1's fields.
  **Released apps:** no difference. **New app build:** no. **Other thread:** the entry card.

### B3 · `feat/demo-wizard-phone` · phone (after B1)

- **After it:** the same on the phone, after **Try the demo** and **Continue**.
- **Files:** `ServerChoiceScreen.tsx` (Continue opens the panel), `LoginScreen.tsx`,
  `demoEntry.ts`, `demoVisitor.ts`, the Profile box. **Tests:** unit tests; the simulator against
  a local demo: first visit, fast path, welcome back, start fresh, the switch.
- **Migration, sync rules, auth:** none. **Released apps:** keep their two buttons. **New app
  build:** yes. **Other thread:** the demo panel and the visitor id store.

### B4 · `feat/demo-anesthesia-seed` · server (after T2)

- **After it:** a visitor who picks Anesthesia finds a signed case, a running one, one in
  recovery, a planned one with a **Ready** assessment, and a patient who is "Anesthesia wanted ·
  Not answered yet".
- **Files:** `lib/demo/seed.ts` (one seeded anesthesia clinician, the tags), `anesthesiaSample.ts`
  (three more cases), `SEED_VERSION`, `seed.test.ts`.
- **Rules kept (F16):** no new dose number, no limit table picked, readings plain made-up numbers,
  every person invented. The made-up record **needs a clinician** to look at it, like the first.
- **Other thread:** none beyond the seed.
- Until A1 the tagged patient's chip reads "Anesthesia"; the chart line comes with A1.

### B5 · `feat/demo-mental-health-seed` · server and docs (after T2)

- **After it:** a visitor who picks Mental health finds a made-up patient with a visit, notes and
  a message thread, and a page that says what exists and what does not.
- **Files:** `lib/demo/seed.ts` (the seeded clinician and patient of
  [Mental health in the demo](#mental-health-in-the-demo)), `SEED_VERSION`, `seed.test.ts`, a
  docs page "Mental health (beta)". **Tests:** the seed tests; a browser look as that clinician.
- **Migration, sync rules, auth:** none. **Released apps:** show the specialty as text. **New
  app build:** no. **Other thread:** none beyond the seed.

### B6 · `feat/start-here` · web, then phone (after B2, B3, E1)

"Start here" for every kind on the web; the other kinds on the phone; opened after entering when
asked for. Two runs: web, phone. No migration, sync rule or auth change; the phone part needs a
new app build; it touches none of the other thread's files.

### Order and pairs

The two columns of a row can run at the same time: they share no file.

| Wave | Web/server worktree | Phone worktree |
| --- | --- | --- |
| 1 | T1, then W1 | E1 |
| 2 | B1, then T2 | W2 |
| 3 | B2, then B4 and B5 | B3 |
| 4 | A1, then T3 | T5 |
| 5 | T4, P1, W3, B6 (web) | A2, B6 (phone) |
| Later | T6 | |

Phases with a migration (T1, P1) and phases that touch entry or access (B1, A1) are pushed one at
a time. B1 comes before T2 so the wizard is not held up by the tables, and the two seeds come
before the web pickers because Kyle asked for mental health in the demo now.

## First wave

| Phase | Branch | Brief |
| --- | --- | --- |
| T1 | `feat/specialty-tables` | Add the four specialty tables with built-in rows, backfilled from `users.doctor_specialty` and `patients.specialties`. Keep tables and arrays equal in both directions with database triggers; unmatched names are kept. Nothing reads the tables yet and no array may change. Prove it on a scratch database, including one built from the baseline and a demo reset. One migration; no sync rule, phone or chart access change |
| W1 | `feat/clinician-word` | Staff read "Clinician" instead of "Doctor" on the web and in every text the server writes. Change the label map and the strings in `packages/shared/src` and `apps/web`; add a display map for the stored group chat titles. No stored value, route, export value or patient-facing text changes (Q40 decides those). Add a test that keeps the old word out of staff-facing strings. No phone code |
| E1 | `feat/phone-start-here` | On the phone, add **Start here** to Settings for clinicians while the anesthesia record is on: the anesthesia steps of this plan and the **Emergency manual**, opened with the existing viewer. The chart's button stays as it is. Build it as one component that takes its content by kind of account. Simulator look on a small and a large iPhone, light and dark. No server change |

## Risks

| Risk | What limits it |
| --- | --- |
| The tables and the arrays disagree | The database keeps them (D2); one query proves it; it runs in tests and after the demo reset |
| A released app loses or mangles a specialty | D8; the stage table; reading the versions in use before T4 |
| Access widens by accident | Part T edits no chart access code. A1 is the one deliberate widening: one tag, care-team clinicians only, recorded, reviewed alone |
| Clinical: a field nobody reviewed looks finished | Beta on the field everywhere; no clinical content added; the lists of questions for clinicians |
| Clinical: seeded anesthesia data read as an example | The rules of F16; the review list |
| Demo misuse | Closed lists; a visitor changes only their own account; the other thread's limits; the nightly reset |
| Two threads in the same files | Each phase names the files; B1, A1 and T4 start only after telling the other thread |
| Before outside testers or a store submission | Revisit wording that could read as a clinical claim (Beta fields), and whether the first store build should already read the tables |

## Decided by the plan, say if you disagree

- The two array columns stay as database-kept copies (Q41 asks; the plan assumes yes).
- Stored values are not renamed (phase R is not scheduled).
- No admin switch for "two fields per person" (Q36): not until someone needs it.
- The emergency manual's chart button is not narrowed by specialty (D18).
- Exports and the user CSV keep the stored word `Doctor`; screens say Clinician.
- The docs section "Clinicians" becomes "Staff guides".
- The demo keeps the other thread's model, one copy per id and role (D14).
- "Start fresh" lets the earlier demo account go at once (D16).
- Mental health in the demo keeps the surgical status and says so, instead of hiding it.
- The seeded anesthesia cases add no dose and pick no limit table; the visitor does both.
- Provider type is per field and not synced (D13).
- Whoever may add the "Anesthesia wanted" tag may remove it.

## Open questions

On the anesthesia board, section "Specialties and demo entry". Only what the first wave needs.

| # | Question | Default |
| --- | --- | --- |
| Q40 | Texts that patients read say "your doctor", and the printed prescription says "Prescribing Doctor". Change them too? | Keep them as they are |
| Q41 | Specialties move to tables. Keep the two old columns as copies the database keeps in step? | Yes, keep them |

## Rules for agents working on this

- Read `docs/audits/edge-case-audit.md` and that thread's tracker item before each phase; rebase
  on `main`; tell the lead before touching a file listed under "Other thread".
- Part T never edits chart access code, the sync rules or the phone's database schema.
- A clinical name enters the built-in rows only with the name of the clinician who gave it, in the
  commit body.
- The demo's choices stay words from server lists. Tests send the wrong shapes.
- A new route under `apps/web/app/api/demo` or `/api/admin` needs its demo policy rule; a seed
  change needs `SEED_VERSION`.
- One migration per phase at most, generated, never numbered in a plan or a commit message.
- Made-up people only. No 32+ character literals. Never edit a `CLAUDE.md` or `AGENTS.md`.
- Nothing of the emergency manual's content is retyped anywhere.
- New edge cases go into the table above in the same branch.

## Tracking

| Phase | Status |
| --- | --- |
| T1 tables and mirror | Built on `feat/specialty-tables`, 22 Dec: four tables, built-in rows, backfill, the mirror in both directions, backup, demo reset, the report script. Nothing reads the tables yet. Waits for the lead's review before `main` **Not on `main`:** taken out of the integration branch again on 22 Dec (the merge was reverted), because `main` took migration slots 0087 and 0088 meanwhile, 0088 adds its own triggers on the same two columns, and Kyle's answer to Q41 changes where this ends. It comes back renumbered, tested beside 0088 |
| W1 "Clinician", shared and web | Built on `feat/clinician-word`, 22 Dec: one word map, the strings on the web and in server texts, a display map for the two group chat titles, a guard test with a list of 49 exceptions. No stored value changed. Texts patients read wait for Q40. Waits for the lead's review |
| W2 "Clinician", phone | Built on `feat/clinician-word-phone`, 22 Dec, seen on the iPhone simulator: the phone's strings, account types and group chat titles through the word maps, a guard test with two named exceptions and a test that holds the stored values. The same branch moves the Emergency manual button from the chart's bar into the Info tab (Q42). Waits for the lead's review |
| E1 phone "Start here" with the manual | Built on `feat/phone-start-here`, 22 Dec, seen on the iPhone simulator; on `main` |
| B1 the demo's server takes the entry choices | Built on `feat/demo-entry-choice`, 22 Dec: the three request shapes, "is this visitor known", a visitor's own admin rights, seeded staff stay as seeded. No screen changed, no migration, no sync rule. A role alone answers as before, compared on a local demo. Merged with visitors' own patients from `main` the same day: every kind of account is in its visitor's one space. Waits for the lead's review |
| T2, W2 | Wave 2 |
| B2, B4, B5, B3 | Wave 3 |
| A1, T3, T5 | Wave 4 |
| T4, P1, W3, A2, B6 | Wave 5 |
| T6 | Later |
| T7, R | Not planned |

Kyle's answers of 22 Dec, which this plan does not carry yet:

- **Q40**: change every text, also what patients read and the printed prescription. And sign-up
  should ask a clinician what kind of care provider they are (his examples: attending doctor,
  resident doctor, nurse, student), to be used later, for example when prescribing. He asked for
  research on how to build that.
- **Q41**: remove the two array columns now and accept the full download and the broken old apps:
  "This app is still pre prod. I am the only developer working on it. I want to make the big
  refactors like this now." That lifts the reasons this plan gave against T7 (remove the arrays)
  and R (rename what is stored).
- **Q42**: the Emergency manual button moves from the chart's bar into the chart's Info tab.

Next task: revise this plan for those three answers (the cutover to the tables, the stored
rename, provider types at sign-up), beside the other thread's chart sync scope (migration 0088).
