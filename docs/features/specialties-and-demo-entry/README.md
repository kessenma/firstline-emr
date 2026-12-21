# Specialties in two levels, and choosing who you are in the demo

Status: plan only, nothing built. Written on `plan/specialties-demo-entry` from `main` at
`c7caf1dd` (21 Dec 2026). Questions for Kyle: the anesthesia board, Q29 to Q36.

Two parts that depend on each other:

- **Part A**: a primary specialty (orthopedics, anesthesia, mental health; more later) with
  sub-specialties under it.
- **Part B**: the demo's entry tells a visitor they have admin rights and lets them pick who they
  are: Triage or Doctor, and for a doctor a specialty. They can change it later in Profile.

## Goal

A doctor's specialty has two levels, so an organization that does anesthesia or mental health can
use Firstline without seeing orthopedic lists, and a demo visitor picks the kind of person they
want to try the product as, in one screen, with the choice kept on their own demo account.

## Where this comes from

Kyle, answering board question Q28 (a second demo button, "Enter as a doctor"), 21 Dec 2026:

> Since everyone is coming in as an admin maybe we say that but then we improve the onboarding
> for which account type they come in as? So we let them pick if they want to come in as triage,
> doctor, and if doc what specialty. But let them know they can change it from the user profile
> settings in demo. […] if we're adding in anesthesia that is almost a different path compared to
> ortho. I am planning on adding in mental healthcare professional doctors too […] So there's
> ortho docs, anesthesiologist, and mental health care docs, as the primary specialty but then
> under that they have sub specialties like how ortho does now […] May be time to adjust the
> database schema for that too… I'm not sure what sorta sub specialties exist for mental and
> anesthesia yet so can leave those sparse for now till I get more feedback.

## Why this is needed: how it works today

### Where the values live

| What | Where | Notes |
| --- | --- | --- |
| Account type | `users.account_type`, Postgres enum `account_type` = `Doctor`, `Triage` (`apps/web/db/schema/users.ts`, `accountTypeEnum`) | `STORED_ACCOUNT_TYPES` in `packages/shared/src/user/profileChanges.ts` mirrors it |
| Admin | A row in `admins`, not an account type (`apps/docs/content/docs/leadership/roles.mdx`) | Admins open every chart (`evaluateChartAccess`, `packages/shared/src/care-team/chart-access.ts`) |
| "Evac" | Named in code, not storable: `apps/web/app/api/auth/signup/route.ts` and `apps/web/lib/auth.ts` list it, the enum does not | The user docs say it "is left over and doesn't work" (`apps/docs/content/docs/admin/users.mdx`) |
| A doctor's specialties | `users.doctor_specialty`, a text array of names, at most two (`MAX_SPECIALTIES`, `packages/shared/src/signup/validation.ts`) | One licence file per specialty: `users.medical_licenses[].specialty` |
| The list of names | One flat enum of eight orthopedic names, `DoctorSpecialtyList` in `packages/shared/src/constants/doctor-specialties.ts` | No parent level anywhere. 55 source files name the enum or its list |
| A patient's specialties | `patients.specialties`, a text array of the same names (`apps/web/db/schema/patients.ts`); also `patient_drafts.specialties` | Set by triage, coordinators and admins only (`packages/shared/src/care-team/specialty-change.ts`) |
| Copies on orders | `med_orders.doctor_specialty`, `rx_orders.doctor_specialty` (`apps/web/db/schema/medOrders.ts`, `patients.ts`) | Text kept with the order and printed on a prescription (`packages/shared/src/medications/utils.ts`) |
| On phones | `users.account_type`, `users.doctor_specialty` and `patients.specialties` sync as text (`apps/powersync-server/config/sync-rules.yaml`, `apps/mobile/src/db/powerSyncSchema.ts`) | The phone filters patients with `specialties LIKE '%"<name>"%'` (`apps/mobile/src/hooks/usePatients.ts`) |
| Provider type (anesthesia) | Only on a case: `case_staff.provider_type` (`apps/web/db/schema/anesthesia.ts`), values `PROVIDER_TYPES` in `packages/shared/src/anesthesia/api.ts` | Not on accounts yet: the anesthesia plan's open item D11 |

### Who reads them

| Reader | File | What it does with the value |
| --- | --- | --- |
| Who may open a chart | `packages/shared/src/care-team/chart-access.ts`, `apps/web/lib/patient/chartAccess.ts`, `apps/mobile/src/hooks/useChartAccess.ts` | A doctor opens charts on their care team or where one of their specialties equals one of the patient's (`hasSpecialtyOverlap`, same text, case ignored) |
| Changing type or specialties | `apps/web/app/api/user/[id]/route.ts`, `apps/web/app/api/profile-update-requests/route.ts`, `packages/shared/src/user/profileChanges.ts` | Admins change them directly; others send a request. `checkGatedValue` accepts only names in the list |
| Web session | `apps/web/lib/auth.ts` (two places) | Drops any specialty not in the enum from the session |
| Web profile form | `apps/web/components/user-profile/viewModel/schema.ts`, `DoctorSpecialties.tsx`, `ProfileChangeRequestDialog.tsx` | Validates against the enum; pickers list all eight |
| Phone profile | `apps/mobile/src/screens/user-profile/components/SpecialtyPickerSheet.tsx`, `ProfileChangeRequestSheet.tsx` | Same list, compiled into the app |
| Sign-up | `apps/web/components/auth/signup/user-type-forms/DoctorSignupForm.tsx`, `apps/mobile/src/screens/signup/steps/ProfileStep.tsx`, `apps/web/app/api/auth/signup/route.ts` | Doctor picks up to two and uploads a licence for each (`apps/web/lib/licenseUploadAccess.ts`) |
| Admin: create and edit users | `apps/web/components/adminDashboard/sections/user-creation/`, `userProfileAdminViewModel.ts`, `apps/mobile/src/components/admin/sections/createUser/CreateUserView.tsx`, `apps/web/app/api/admin/POST/create-user/route.ts` | Same list |
| Triage: a patient's specialty | `apps/web/components/patient-dashboard/cells/SpecialtyCell.tsx`, `apps/web/components/create-patient/CreatePatientForm.tsx`, `apps/mobile/src/components/create-patient/SinglePatientForm.tsx` | Same list |
| Dashboard filters | `apps/web/components/patient-dashboard/filters/SpecialtyDropdown.tsx`, `apps/mobile/src/components/dashboard-filters/FilterSheet.tsx`, `apps/mobile/src/hooks/useAvailableSpecialties.ts` | Same list |
| "No doctor for this specialty" | `apps/web/app/api/doctors/available-specialties/route.ts`, `apps/web/app/api/notifications/specialty-no-doctors/route.ts`, `apps/web/lib/NotificationService.ts` (`sendToSpecialty`) | Matches doctors by name |
| Staff group chats | `apps/web/lib/internal-messages-helpers.ts` (`ensureDefaultInternalGroupsForUser`) | One group per specialty a doctor holds, titled `Specialty: <name>` |
| Sending a patient to colleagues | `packages/shared/src/patient-share/recipients.ts` | A "specialty" tab of recipients |
| Statistics | `apps/web/app/api/admin/GET/statistics/doctor-specialty-spread/route.ts`, `patient-specialty-spread/route.ts`, `apps/web/app/api/admin/GET/doctor-specialty-breakdown/route.ts` | One bar per name in the list |
| Imports and exports | `apps/web/components/create-patient/BulkPatientUploadCSV.tsx`, `apps/mobile/src/utils/csvParser.ts`, `apps/web/lib/admin/existingUsersCsv.ts`, `apps/web/lib/backup/columnMaps.ts`, `apps/web/lib/fhir/practitioner.ts` | CSV columns; backups carry the arrays as they are; FHIR reads an incoming practitioner's qualification as text |
| Staff bot and push texts | `packages/shared/src/staff-bot/templates.ts` | Only the notice type `specialty_no_doctors`; no specialty name is put into a prompt. No AI prompt reads account type or specialty |
| The anesthesia record | `packages/shared/src/anesthesia/rules.ts` (`canWriteAnesthesia`), `apps/web/lib/anesthesia/http.ts` | Account type `Doctor` writes; specialty is not asked |
| User docs and site | Five docs pages print the enum (`<RepoValues … name="DoctorSpecialtyList" />`, e.g. `apps/docs/content/docs/leadership/roles.mdx`); `apps/site/components/aboutPage/DoctorSpecialtiesDialog.tsx` | "Specialties today are orthopedic" |

### The demo's entry today

- `DEMO_ROLES = ["admin", "doctor"]` (`apps/web/lib/demo/info.ts`); each role is one seeded account
  (`ROLE_ACCOUNT` in `apps/web/lib/demo/session.ts`): `admin` is a Triage account with admin
  rights, `doctor` a Doctor account without them.
- Web: a card with two buttons (`apps/web/components/demo/EnterDemoCard.tsx`). Phone: the sign-in
  panel has both buttons (`apps/mobile/src/screens/LoginScreen.tsx`,
  `apps/mobile/src/utils/demoEntry.ts`), but **Try the demo** → **Continue** goes straight in as
  the admin (`apps/mobile/src/screens/ServerChoiceScreen.tsx`).
- A visitor with admin rights can already change their own account type and specialties in
  Profile: an admin's change is saved directly (`apps/web/app/api/user/[id]/route.ts`), and the
  demo policy has no rule against that route (`apps/web/lib/demo/policy.ts`).
- Every visitor of a role shares one account, so one visitor's change shows for the next.

## Coordinating with

Another thread (the edge-case audit, `docs/audits/edge-case-audit.md`) is changing this same area.
Its follow-ups were built on their own branches while this was written; none is on `main` yet.
This plan is laid around them.

| Their work | Branch (21 Dec) | What it means here |
| --- | --- | --- |
| Account type and specialty changes need an admin (audit Phase 6) | On `main` | Part B's "change it later in Profile" uses these screens as they are |
| A demo of one's own (audit Phase 7) | `origin/feat/demo-per-visitor` (`apps/web/lib/demo/visitors.ts`, `visitorRules.ts` there) | Each visitor gets a copy of the role's seeded account (one per visitor and role), found again by a random id the browser or phone keeps; patients stay shared; a copy unused for a day is cleared; limits on new copies per address and in total. **Part B waits for it** and changes what a copy is made from (D8) |
| Who sees which chart | `origin/feat/chart-access-model`; its next step is in `docs/features/chart-access-sync.md` on that branch | Doctors see care-team and specialty charts, others for 24 hours with a reason. Its next step keeps an access table in Postgres from `patients.specialties` and `users.doctor_specialty`. **Part A must not change those two columns or how they match** (D1) |
| Profile requests follow-ups | `origin/feat/profile-requests-followups` | A person may remove their own specialty without an admin, withdraw a request, and read their profile history. Edits `packages/shared/src/user/profileChanges.ts`. Phase A0 leaves that file alone; A1 touches it after their merge |
| Admin and device settings | `origin/feat/admin-device-settings` | Adds three organization settings to `organization_profile`, one of them sent in the public profile, and an admin section **Privacy Settings**. Phase A1 follows that pattern and merges after it |
| Mission scoping spike | `origin/docs/mission-scoping-spike` (`docs/features/mission-scoping-spike.md` there) | Asks whether a mission should limit which patients staff see; its options keep care team and specialty as they are. It does not change what a specialty is. If it is built, a mission could later narrow the organization's specialty groups; nothing here depends on it |

- Migration numbers: three of those branches hold new migrations. Never write a number into this
  plan or a commit message; the number is whatever is free when a phase merges.
- Rebase on `main` before each phase and read that thread's status first.

## Options looked at: how to store two levels

| | A. Keep the two columns; the levels are a shared list plus one organization setting | B. A `specialties` table (name, parent) that admins edit | C. Primary on the user, sub-specialties in join tables |
| --- | --- | --- | --- |
| What is stored | `users.doctor_specialty` and `patients.specialties` as today. A catalogue in `packages/shared` says which names belong to which primary. One new organization setting says which primaries are in use | The same two columns, plus a table of names with a parent, synced to phones | `users.primary_specialty`, `user_specialties`, `patient_specialties`; the arrays go |
| Moving today's data | None. The eight names become the sub-specialties of Orthopedics | A seed of the table from today's names | Every user and patient row is rewritten |
| Phones on an old app | Nothing changes for them. They show new names as text and offer only the eight in their pickers | Same as A; the new table is ignored | Break, unless the old arrays are kept in step for months (two sources of truth) |
| Sync cost | None: no synced column changes | One new small bucket; nothing else is downloaded again | The `patients` and `users` column lists change: every phone downloads every patient and note again, and two more tables sync per patient |
| Hiding orthopedics for a mental-health organization | The organization setting | The table's rows | The table's rows |
| A new name or a new field | An app release (phone) and a deploy (web), until the phone reads the list from the organization profile (A3) | An admin adds it; no release | Same as B |
| Cost in this repo | Small: new shared files, pickers, one column that is not synced | Medium: 55 files stop reading a constant and read data; an admin screen; a synced table | Large: every reader above, the upload routes, and the other thread's access rule |
| Collides with the other thread | No | Little | Yes: its access table is built from the two arrays |

**Recommended: A now, shaped so B can follow.** The sub-lists for anesthesia and mental health
are not known yet (Kyle: "leave those sparse"), old phones keep working, and nothing syncs again.
B earns its cost when a second organization needs its own names without a release; the catalogue
is read through one accessor so a table can stand behind it later. C is not worth its cost: it
buys database-level tidiness and pays with a full re-sync, old-app breakage and a collision.

So the schema change Kyle expects is small: one organization setting, and (for anesthesia staff)
one field on the account. The specialty columns stay.

## Outcome we want

- A doctor picks a primary specialty first, then a sub-specialty where the primary has any.
- An organization chooses which primary specialties it uses; the others are not offered.
- Anesthesia staff are named as such on their account (the anesthesia plan's D11).
- A demo visitor reads that they have admin rights, picks Triage or Doctor and a specialty, and
  can change it later in Profile. Their choice touches no one else's account.

## Non-goals

- No change to `users.doctor_specialty`, `patients.specialties` or how they are compared.
- No new account type. No "Evac".
- No mental-health clinical content (notes, scales, statuses). Only the hooks are named.
- No rule that limits who charts the anesthesia record by specialty (see F9).
- No admin screen for editing specialty names (option B), until it is asked for.
- Nothing here decides who sees which chart; that is the other thread's.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The list is one flat enum with no parent, named in 55 source files | `packages/shared/src/constants/doctor-specialties.ts` | Keep the enum's name and its eight values; add the levels beside it (D2) |
| F2 | Three places refuse a name outside the enum: the web session, the web profile form, the change check | `apps/web/lib/auth.ts`, `apps/web/components/user-profile/viewModel/schema.ts`, `packages/shared/src/user/profileChanges.ts` | A new name must be known to all three in one step, or a mental-health doctor loses the specialty in the web session |
| F3 | The check of specialty names is written once, for profile changes; sign-up and admin "create user" are separate routes with their own handling | `packages/shared/src/user/profileChanges.ts`, `apps/web/app/api/auth/signup/route.ts`, `apps/web/app/api/admin/POST/create-user/route.ts` | Phase A1 gives every route that stores specialties the one shared check, so a new name is accepted or refused the same way everywhere |
| F4 | Old phones carry the list in the app | `apps/mobile/src/data/doctorSpecialty.ts`, `useAvailableSpecialties.ts` | They display a new name but cannot pick or filter by it. New names need a phone release to be chosen on a phone (A3) |
| F5 | The phone reads the organization's public profile and keeps it offline | `apps/mobile/src/services/OrgProfileService.ts`, `apps/mobile/src/utils/orgProfile.ts` | The organization's specialty groups travel there, like `betaFeatures`; no sync rule changes |
| F6 | Chart access compares names, and the other thread will build its access table from the two arrays | `packages/shared/src/care-team/chart-access.ts`; that thread's `docs/features/chart-access-sync.md` | D1 |
| F7 | An anesthesia provider is not matched to patients by specialty: they need the patients on the theatre list | Anesthesia plan, F18 and D11 (`docs/features/anesthesia/README.md`); `mayOpen` in `apps/web/lib/anesthesia/http.ts` already opens a chart for someone on the case | "Anesthesia" is a staff specialty, not a patient tag (D4) |
| F8 | In many missions the anesthesia provider is not a physician; Kyle decided "A Doctor account with an Anesthesia specialty and a provider type" | `docs/features/anesthesia/research/01-clinical.md` section 1; anesthesia plan, Decisions, Q7 | D5 |
| F9 | The record's own staffing modes let a surgeon chart ("surgeon-led, with a watcher") | Anesthesia plan D3, D4; `canWriteAnesthesia` | Writing the record stays "account type Doctor", whatever the specialty |
| F10 | "Evac" cannot be stored | "Where the values live" above | The demo offers Triage and Doctor only |
| F11 | Admins open every chart | `evaluateChartAccess` | A demo doctor with admin rights never meets the "join the care team" prompt (Q31) |
| F12 | A demo visitor with admin rights changes account type and specialties in Profile today, on web and phone | `apps/web/components/user-profile/UserProfileView.tsx` (`canEditGated`), `apps/mobile/src/screens/user-profile/ProfileScreenView.tsx`, `apps/mobile/src/components/AccountSwitcher.tsx` | "Change it later in Profile" needs no new screen |
| F13 | This plan reverses a rule written into three documents on 20 Dec: the demo doctor "is not an admin" | `docs/features/anesthesia/contract.md` ("`doctor` … an approved Doctor account that is not an admin"), `docs/features/demo-mode-contract.md` section 2 ("`doctor` an approved Doctor account without them"), `apps/docs/content/docs/admin/beta-features.mdx` ("The doctor is not an admin") | Phase B1 rewrites the three lines; `demoAccountProblem` in `apps/web/lib/demo/session.ts` changes with them |
| F14 | Released phone builds send `role: "doctor"` when the server lists it in `demo.roles` | `apps/mobile/src/utils/demoEntry.ts` (`offersDoctorEntry`) | D9 |
| F15 | The demo's reset reseeds when `SEED_VERSION` changes, at the next entry or the nightly call | `apps/web/lib/demo/seed.ts`, `apps/web/lib/demo/resetPlan.ts` | New seeded people for Part B arrive with a version bump, no extra step |

## Architecture decisions

| # | Decision | Reason | Not chosen |
| --- | --- | --- | --- |
| D1 | `users.doctor_specialty` and `patients.specialties` keep their type, their values and their comparison | F4, F6: old phones, no re-sync, the other thread's access table | Options B and C above |
| D2 | A catalogue in `packages/shared/src/specialties/`: groups (primary specialties), each with its storable names. `DoctorSpecialtyList` and `DoctorSpecialties` stay exported with today's eight values, so the 55 importers compile unchanged; pickers move to the catalogue's accessors one by one | F1 | Renaming the enum in one sweep |
| D3 | A primary with no sub-specialties is itself the stored name: `Anesthesia`, `Mental health`. When sub-specialties arrive they are added beside it and the primary's own name stays valid ("general") | The lists are sparse today; nobody is left without a value | A separate `primary_specialty` column: a second place to keep in step |
| D4 | Each group says whether its names may be put on a patient. Orthopedics and mental health: yes. Anesthesia: no | F7 | Tagging surgical patients "Anesthesia" so the specialty match opens them: every patient would carry it |
| D5 | Non-physician providers sign in as account type `Doctor` and carry a **provider type** on the account (anesthesia: the values of `PROVIDER_TYPES` except `surgeon`). It is shown beside the name and is the default when they are added to a case. Changing it follows the same rule as specialties (admin, or a request) | F8; Kyle's Q7 | A new account type: the enum, every `accountType === 'Doctor'` check and every released phone would have to learn it |
| D6 | One organization setting, `specialtyGroups`: the primaries in use. Unset means orthopedics only, so no existing server changes. Clients read it from `/api/org/profile`; a server that does not send it means orthopedics | F5 | A beta-feature flag per primary: a specialty is not a feature to try |
| D7 | A primary that no practitioner of its field has looked over shows the **Beta** mark in the admin setting and in user docs (anesthesia, mental health) | Kyle's rule for fields the product was not reviewed for (`apps/docs/content/docs/leadership/status-and-limits.mdx`) | Offering them unmarked |
| D8 | Demo: one account per visitor, with admin rights whatever they pick. The pick sets the account type and specialties of the visitor's **own new** account. A returning visitor comes back as they left; Profile is where they change it | Kyle's words; F12. Applying the pick again on every entry would overwrite what they changed in Profile | A copy per role (today's shape on `feat/demo-per-visitor`): a visitor who tries both would hold two accounts with different data |
| D9 | The request names words from two closed server lists, `accountType` and `specialty`. `role` stays: absent or `admin` is the plain entry. `doctor` stops being listed in `demo.roles` (so released phones show one button) and is still accepted for a while as "Doctor, Foot & Ankle" | F14; a list the server owns can't be widened by a request | Giving `role: "doctor"` a new meaning while old phones still send it |
| D10 | The demo's seeded staff accounts keep their seeded account type and specialties: a demo server refuses a change to them, in the route. A visitor changes only their own account | A visitor's account is made from a seeded one, so the seeded ones must stay as seeded | Leaving it to the nightly reset |
| D11 | The demo offers a specialty only when its group has seeded people and patients to meet. Orthopedics and anesthesia from the start; mental health when its first content exists (Q32) | An empty path teaches nothing | Listing all three at once |

## Data model

### The catalogue (no database)

```ts
// packages/shared/src/specialties/catalogue.ts (new)
export interface SpecialtyGroup {
  key: 'orthopedics' | 'anesthesia' | 'mental_health';
  label: string;                      // "Orthopedics"
  /** Names stored in users.doctor_specialty and patients.specialties. */
  values: readonly string[];
  /** May these names be put on a patient? */
  tagsPatients: boolean;
  /** Looked over by a practitioner of the field? false shows the Beta mark. */
  reviewed: boolean;
  /** Provider types of this field (D5); empty when not known yet. */
  providerTypes: readonly string[];
}
```

| Group | First entries | Tags patients | Reviewed |
| --- | --- | --- | --- |
| `orthopedics` | The eight names of `DoctorSpecialtyList`, unchanged | yes | yes |
| `anesthesia` | `Anesthesia` only. Sub-specialties: none until an anesthesiologist names them | no | no |
| `mental_health` | `Mental health` only. Sub-specialties: none until a clinician of that organization names them | yes | no |

Every clinical name beyond the eight orthopedic ones **needs a clinician** before it is added.
Candidates heard so far are deliberately not listed here, so nobody ships them by copying.

Accessors, all pure: `DEFAULT_SPECIALTY_GROUPS = ['orthopedics']`, `ALL_SPECIALTY_VALUES`,
`isKnownSpecialty(value)`, `groupOf(value)`, `groupsOf(values)`,
`specialtyOptions(enabledGroups, { forPatients })` (grouped, for pickers), and
`specialtyGroupsOf(profile)` (reads D6's field; missing means the default).

### Database (two small changes, in different phases)

| Change | Phase | Notes |
| --- | --- | --- |
| `organization_profile.specialty_groups` (text array, null = orthopedics) | A1 | Not synced. Sent as `specialtyGroups` in `/api/org/profile` (`apps/web/lib/org/index.ts`) |
| `users.provider_type` (short text, null) and a new value `providerType` in the request field enum `admin_approval_field` (`apps/web/db/schema/userProfileUpdateRequests.ts`) | A4 | Not added to the sync rules: the phone reads it from the account routes. Adding it to the three `users` column lists later would make phones download those buckets again |

Side lists to check for each: `apps/web/db/baseline/schema.sql`, `apps/web/scripts/check-migrations.ts`,
`apps/web/lib/backup/columnMaps.ts` (a column added to a backed-up table), the demo seed
(`organization: true` writes the profile; the demo has every seeded group on), and the user
export. No new table, so `WIPE_TABLES` / `KEEP_TABLES` do not change.

## Part B: the demo flow

### What the server offers

`/api/org/profile` on a demo, beside what it sends today:

```jsonc
"demo": {
  "roles": ["admin"],                       // "doctor" no longer listed (D9)
  "notice": "Demo. Made-up patients. Resets every night. Don't enter real data.",
  "entry": {
    "adminRights": true,
    "accountTypes": ["Triage", "Doctor"],   // first is the default
    "specialties": [                        // offered for Doctor; from the catalogue (D11)
      { "group": "orthopedics", "label": "Orthopedics", "values": ["Foot & Ankle", "…"] },
      { "group": "anesthesia", "label": "Anesthesia", "values": ["Anesthesia"] }
    ]
  }
}
```

A client draws the choice only from `demo.entry`. A server without it gets today's screen.

### What a request carries

`POST /api/demo/session` (phone) and `signIn("demo", …)` (web), both through
`apps/web/lib/demo/session.ts`:

| Field | Allowed | Otherwise |
| --- | --- | --- |
| `accountType` | One of `demo.entry.accountTypes`. Missing: the first | 400 |
| `specialty` | One of the `values` in `demo.entry.specialties`; required with `Doctor`, refused with `Triage` | 400 |
| `role` | Missing or `admin`. `doctor`: accepted, not offered (D9) | 400 |
| `visitor` | The other thread's random id; it finds the caller's own account and nothing else | A new account |

No user id, e-mail, name or free text chooses or changes an account. The lists are the server's.

### Screens: web (`/auth/login` on a demo)

**W1. First visit.** The card above the sign-in form:

> **Look around the demo**
> Demo. Made-up patients. Resets every night. Don't enter real data.
>
> No account needed. You get a demo account of your own, with admin rights, so every screen is
> open to you.
>
> **Who do you want to be?**
> ( • ) **Triage** · Sorts new patients: status, priority and specialty.
> (   ) **Doctor** · Treats patients: notes, prescriptions and the anesthesia record.
>
> You can change this later in Profile.
>
> [ **Enter the demo** ]

**W2. Doctor picked.** One more field appears under the two choices:

> **Specialty**
> [ Orthopedics ▾ ] then [ Foot & Ankle ▾ ]
> (with Anesthesia picked there is no second list)

The button is disabled until a specialty is picked. While entering it reads **Opening the demo**.

**W3. Returning visitor** (this browser entered before):

> **Look around the demo**
> Demo. Made-up patients. Resets every night. Don't enter real data.
>
> Welcome back. You come in as you left. To be someone else, change it in Profile.
>
> [ **Enter the demo** ]
> Start over as a new visitor

"Start over as a new visitor" lets the old account go (the other thread's "leave the demo") and
shows W1. The browser remembers only that it entered and what was picked (not who the visitor
is); the remembered pick is sent again and used only if the server has to make a new account.

**W4. Profile, on a demo.** One line above the account type, for a visitor's own account:

> Demo: you have admin rights here, so you can change your account type and specialties
> yourself. On a real server an admin does this.

The pickers under it are the ones admins have today (F12).

**Problems**, shown under the button, as today: "Too many tries. Wait a minute.", "The demo is
not ready. Try again in a minute.", "The demo could not be opened. Try again in a minute."

### Screens: phone

**P1. Try the demo → the confirm card** (`ServerConfirmCard`), unchanged in shape: the demo's
name, the notice, one main button **Continue**, and "Sign in with an account instead". Try the
demo stays a small link on the first screen (demo contract, section 6).

**P2. Continue → the demo panel** on the sign-in screen (today Continue goes straight in):

> **Who do you want to be?**
> You get a demo account of your own, with admin rights.
>
> [ **Triage** ] [ Doctor ]
> Sorts new patients: status, priority and specialty.
>
> You can change this later in Profile.
>
> [ **Enter the demo** ]
> Sign in with an account instead

With **Doctor** selected the line reads "Treats patients: notes, prescriptions and the anesthesia
record." and a row **Specialty** opens a sheet: the groups first, then the names of the group.

**P3. Returning visitor**: the same panel reads "Welcome back. You come in as you left. To be
someone else, change it in Profile.", with **Enter the demo** and "Start over as a new visitor".
A visitor who tapped **Leave the demo** starts at P2 again.

**P4. Profile, on a demo**: the same line as W4, above the account type row.

### What entering does, in order

```
limits per address → reset if due → find the visitor's own account by their id
  found  → enter as it is (the pick in the request is ignored)
  none   → make it from the seeded account of the pick:
             Triage → the seeded triage admin
             Doctor → a seeded doctor of the picked group
           then set account type and specialties from the pick, give it admin rights,
           and copy the care-team places of the seeded doctor who holds that specialty
→ note the entry
```

### If the per-visitor account is not there yet

Only if `feat/demo-per-visitor` slips. Then:

- The pick maps to a **fixed seeded account** per choice: Triage → the seeded triage admin;
  Doctor → one seeded doctor per group, with admin rights. No sub-specialty choice (the account is
  shared, so its specialties stay as seeded).
- D10 applies to every seeded account: a demo server refuses account type and specialty changes
  to them. So no visitor changes an account another visitor uses.
- "You can change this later in Profile" becomes "To be someone else, sign out and enter again."
- When the per-visitor account lands, the same request fields keep working; only the server's
  mapping changes.

### What happens to what exists

- The **`doctor` role**: no longer listed, still accepted for a while (D9), then removed with its
  tests once builds that send it are gone. `demoAccountProblem`'s "a doctor is never an admin"
  goes (F13).
- The branch **`origin/demo-card-doctor`** (two buttons on the confirm card): not merged. Its
  confirm-card tests are the starting point for P1 and P2; the branch is deleted when B3 merges.
- The web card's second button and `DEMO_DOCTOR_ENTRY_NOTE` go with W1.

## "A different path": what each primary specialty meets first

Hooks only. Nothing below is clinical content.

| | Orthopedics (today) | Anesthesia | Mental health |
| --- | --- | --- | --- |
| Home | "Ready to care for your patients", Patient Dashboard (`apps/web/components/home/Home.tsx`, `apps/mobile/src/screens/HomeScreen.tsx`) | Same, plus a tile to the open cases once the theatre list exists (anesthesia plan, Phase 1) | Same as orthopedics until the organization says what it needs first |
| Patient list, first filter | All patients; "My Cases" and a specialty filter are there to pick (`DEFAULT_DASHBOARD_FILTERS`, `packages/shared/src/patient-dashboard/constants.ts`) | No specialty filter applies (D4). Later: "On today's list" | The specialty filter offers only the organization's groups |
| Chart, first tab | Info (`PatientChartContext.tsx`, `initialTab`) | The Anesthesia section first: the hook is `initialTab` on the phone and the section order on the web (`PatientViewModel.tsx`) | Info; the hook for anything else is the same `initialTab` |
| Statuses and notes | Pre-Op / Peri-Op / Post-Op, SOAP and surgical notes | Unchanged | **Not designed.** The surgical statuses do not fit; this is the first thing to ask that organization |
| Sign-up | Specialty, then a licence per specialty | The same step, with provider type; the licence line reads "licence or certificate" | The same step; provider types unknown |
| Demo seed | 16 patients, 8 approved staff of whom 5 are doctors (`apps/web/lib/demo/seed.ts`) | One seeded anesthesia provider on the patient with the sample case | Nothing until Q32 |

One helper decides the path: `groupsOf(user.doctorSpecialty)[0]`, the group of the first
specialty. No screen branches on a specialty name directly.

## Edge cases

### Specialties

| Case | Handling | Phase |
| --- | --- | --- |
| A doctor holds names from two groups (orthopedic trauma and anesthesia) | Allowed, within the limit of two (Q36). The first one decides the path | A2 |
| An organization switches a group off while people hold its names | Nobody loses a value. The names stop being offered; the admin setting says how many people and patients still carry them | A1 |
| A phone on an old app meets a new name | Shows it as text; cannot pick it or filter by it. An admin who edits specialties on such a phone saves only names it knows, so a new name can be dropped; the profile log shows it. Until the phone is updated, change specialties on the web | A1, A3 |
| Triage on the web tries to give a patient "Anesthesia" | Not offered (D4); the route refuses a name whose group does not tag patients | A1 |
| A name gets a sub-specialty later | The primary's own name stays valid; nobody is migrated | A6 |
| A server older than A1 | Sends no `specialtyGroups`: clients offer orthopedics, as today | A2, A3 |
| A specialty change widens which charts a doctor opens | Unchanged rule: an admin makes it or approves it, and it is in the profile log (audit Phase 6) | — |
| A nurse anesthetist's account says "Doctor" | The provider type shows beside the name, on the profile, the staff list and the case (D5) | A4 |
| A doctor without the Anesthesia specialty charts a case | Allowed, as today (F9). The case's staff row says what they were | — |
| The per-specialty staff chat for a new name | Made the same way (`Specialty: Anesthesia`); only for groups the organization has on | A1 |

### Demo

| Case | Handling | Phase |
| --- | --- | --- |
| A request sends a specialty with Triage, an unknown word, a list, a number | 400, nobody is signed in | B1 |
| A request sends a user id or an e-mail in any field | 400 for the listed fields; any other field is not read | B1 |
| A returning visitor sends a different pick | Ignored: they come in as they left (D8) | B1 |
| The other thread leaves the seeded person a visitor was copied from out of that visitor's lists, by role (`DEMO_TEMPLATE_EMAILS` on its branch) | With one account per visitor the seeded person left out is the one the account was made from; keep that rule in step in B1 | B1 |
| A visitor's account was cleared after a day unused | A new one is made from the pick their browser or phone remembered | B1 |
| A visitor makes themselves Triage in Profile, then opens the anesthesia record | Reads it; "Only doctors can add to an anesthesia record" (as any Triage account) | — |
| A visitor with admin rights edits a seeded colleague's account type | Refused on a demo (D10) | B1 |
| A released phone build | Sees one button, **Enter the demo**, and comes in as Triage with admin rights; Profile changes it | B1 |
| A phone build from before the visitor id | Gets an account nobody can find again; cleaned up like any other (the other thread's rule) | — |
| The demo doctor has admin rights, so the "join the care team" prompt never shows | Stated on the card ("every screen is open to you"). Q31 offers a switch | B2 |
| Many visitors at once | The other thread's limits per address and in total apply unchanged | — |

## Phases

Each phase is one branch and can merge alone. "Safe now" means it does not wait for the other
thread.

### Phase A0: the catalogue, no behaviour change (safe now)

- [ ] `packages/shared/src/specialties/` (`catalogue.ts`, `index.ts`, tests) with the
  orthopedics group only; export from the package index
- [ ] `apps/web/lib/auth.ts` (both filters) and
  `apps/web/components/user-profile/viewModel/schema.ts` use `isKnownSpecialty`
- [ ] A test that the catalogue's orthopedic names equal `DoctorSpecialties`, and that every
  name is free of `"` and `%` (the phone filters with `LIKE`, see "Where the values live")
- **After it**: nothing a user can see. Migration: none. Sync: none.
- **Done when**: web, shared and mobile checks are unchanged; `rg DoctorSpecialtyList` finds no
  validation outside the catalogue and `profileChanges.ts`.

### Phase A1: groups an organization can switch (waits for `feat/admin-device-settings` and `feat/profile-requests-followups` on `main`)

- [ ] Add the `anesthesia` and `mental_health` groups to the catalogue
- [ ] `organization_profile.specialty_groups` (one migration, generated); `specialtyGroups` in
  `/api/org/profile`; `PublicOrgProfile` in `packages/shared/src/org/types.ts`
- [ ] Admin section **Specialties**: tick the primaries this organization uses, with the Beta
  mark (D7) and the count of people and patients per group. Four places for a new section:
  `packages/shared/src/admin/constants.ts`, `sectionRegistry.ts`, a rule per route in
  `apps/web/lib/demo/policy.ts`, and `apps/web/lib/demo/adminSections.ts` (a demo shows it locked)
- [ ] One check for every route that stores specialties: `checkGatedValue` reads the catalogue
  and the organization's groups; sign-up and admin "create user" call it (F3); the patient routes
  refuse a name whose group does not tag patients
- [ ] Demo seed: the demo organization has its seeded groups on; `SEED_VERSION`
- **After it**: an admin can switch a group on; nothing offers the new names yet except the API.
- **Tests**: catalogue, the routes (allowed, refused, a held name of a switched-off group kept),
  the admin section's render test, demo policy tests.
- **Sync**: none. **Old apps**: unchanged.

### Phase A2: two-level pickers on the web (after A1)

- [ ] Sign-up, profile, request dialog, admin create and edit: primary first, then sub-specialty
- [ ] Patient specialty cell, create patient, CSV import: groups that tag patients only
- [ ] Dashboard filter and statistics: grouped by primary, organization's groups only
- [ ] User docs: the five pages that print the enum, `roles.mdx`, `status-and-limits.mdx`,
  roadmap; the site's dialog
- **After it**: on the web, a mental-health organization sees no orthopedic names.

### Phase A3: the same on the phone (after A2; needs an app release)

- [ ] The phone reads `specialtyGroups` from the cached organization profile
  (`apps/mobile/src/utils/orgProfile.ts`) and draws every picker from the catalogue
- [ ] Files: `SpecialtyPickerSheet.tsx`, `ProfileChangeRequestSheet.tsx`, `ProfileStep.tsx`,
  `CreateUserView.tsx`, `FilterSheet.tsx`, `useAvailableSpecialties.ts`, `SinglePatientForm.tsx`,
  `BulkPatientCard.tsx`, `csvParser.ts`
- **Old apps**: keep the eight names; see Edge cases.

### Phase A4: provider type on accounts (after A1; the "specialty and provider type" part of the anesthesia plan's D11)

- [ ] `users.provider_type`, the request field, the profile log line; shown on profile, staff
  list and as the default in the case's staff form
- [ ] Sign-up asks it when the Anesthesia specialty is picked
- [ ] Update `docs/features/anesthesia/README.md` (D11, the Phase 1 checklist line, the roadmap
  line in `apps/docs/content/docs/about/roadmap.mdx`). The care-team role and the theatre-list
  access rule stay with the anesthesia plan.

### Phase A5: first screens per primary (after A2; each row of the table above is its own small change)

### Phase A6: an admin-edited list (option B). Not planned until an organization asks.

### Phase B1: the server's choice (waits for `feat/demo-per-visitor` on `main`; needs A0)

- [ ] `demo.entry` in the profile; `DemoInfo` in `packages/shared/src/demo/types.ts`
- [ ] `parseDemoChoice` beside `parseDemoRole`; `enterDemo` takes the choice; one account per
  visitor, made from the pick, with admin rights (D8); `demo.roles` back to `["admin"]`, `doctor`
  accepted (D9)
- [ ] D10 in `apps/web/app/api/user/[id]/route.ts` and the request approval route, listed in
  `NARROWED_IN_ROUTE`
- [ ] Rewrite the three lines of F13 and the demo contract's sections 1, 2 and 7
- **Tests**: the closed lists (every wrong shape is 400), a new and a returning visitor, the
  seeded accounts stay as seeded, the blocked routes stay blocked with a doctor's and a triage
  session, the reset keeps it so; a status-code pass against a local demo server.
- **After it**: nothing new on screen (clients still send no choice); the API takes one.

### Phase B2: the web card (after B1)

- [ ] `EnterDemoCard.tsx` as W1 to W3; the Profile line W4; render tests; screenshots light and
  dark; user docs sentence in `beta-features.mdx`

### Phase B3: the phone panel (after B1; needs an app release)

- [ ] `ServerChoiceScreen.tsx` (Continue opens the panel), `LoginScreen.tsx` (P2, P3),
  `demoEntry.ts`, the Profile line P4; delete `origin/demo-card-doctor` after the merge

### Phase B4: seeded people for the new groups (after A1 and B1)

- [ ] One seeded anesthesia provider (on the sample case's patient); mental health when Q32 says
- [ ] `SEED_VERSION`; `seed.test.ts`

### Interim Phase Bi: fixed seeded accounts per pick (only if `feat/demo-per-visitor` slips)

As described under "If the per-visitor account is not there yet". Safe now, but thrown away
later: start it only on Kyle's word.

## Risks

| Risk | What limits it |
| --- | --- |
| Clinical: the product names a field (mental health) no practitioner has looked at | D7: marked Beta until one has; no clinical content in this plan |
| Clinical: who may chart anesthesia | Unchanged (F9). The provider type is a label and a default, not a permission |
| Access: a specialty change opens more charts | Unchanged rule (admin or approved request, logged). New names open nothing until a patient carries them, and "Anesthesia" is never on a patient (D4) |
| Demo misuse | The pick is two words from server lists; a visitor changes only their own account; the other thread's limits; the nightly reset |
| Old app versions | D1: nothing they read changes. Their pickers stay orthopedic until they update |
| The other thread's concurrent changes | "Coordinating with"; each phase names what it waits for; no migration numbers written down |
| The list in code needs a release to grow | Accepted for now; A6 is the way out |

## Open questions

On the anesthesia board, section "Specialties and demo entry". Work is never blocked: each has a
default.

| # | Question | Default |
| --- | --- | --- |
| Q29 | How far to change the database for the two levels | Option A: keep the columns, add the list and one organization setting |
| Q30 | A nurse anesthetist or a therapist is account type "Doctor" with a provider type. Keep the word "Doctor" on screen? | Keep "Doctor" for now |
| Q31 | Demo: admin rights for a doctor too? | Yes, for everyone; no switch |
| Q32 | Mental health in the demo now? | Not until the first content from that organization exists |
| Q33 | Phone: after Continue, stop at "Who do you want to be?" | Yes, with Triage preselected |
| Q34 | A returning visitor | Comes back as they left; Profile changes it |
| Q35 | May triage put "Anesthesia" on a patient? | No: a staff specialty only |
| Q36 | One person, two primary specialties? | Allowed, within today's limit of two |

## Rules for agents working on this

- Read `docs/audits/edge-case-audit.md` and that thread's status before each phase; rebase on
  `main`; never plan or build over its files without checking what it has in flight.
- Do not change `users.doctor_specialty`, `patients.specialties`, the sync rules or
  `hasSpecialtyOverlap` under this plan.
- A clinical name is added to the catalogue only with the name of the clinician who gave it, in
  the commit body.
- The demo's choice stays words from server lists. No id, e-mail or free text in the entry
  request, ever. Tests send the wrong shapes.
- A new route under `apps/web/app/api/demo` or `/api/admin` needs its demo policy rule; a seed
  change needs `SEED_VERSION`.
- One migration per phase at most, generated, never numbered in a commit message.
- Made-up people only. No 32+ character literals. Never edit a `CLAUDE.md` or `AGENTS.md`.
- New edge cases go into the tables above in the same branch.

## Tracking

| Phase | Status |
| --- | --- |
| A0 catalogue | Not started. Safe to start now |
| A1 groups per organization | Waits for `feat/admin-device-settings` and `feat/profile-requests-followups` |
| A2 web pickers | After A1 |
| A3 phone pickers | After A2; app release |
| A4 provider type | After A1 |
| A5 first screens | After A2 |
| B1 server choice | Waits for `feat/demo-per-visitor`; needs A0 |
| B2 web card | After B1 |
| B3 phone panel | After B1; app release |
| B4 seeded people | After A1 and B1 |

Next task: Kyle's answers to Q29 to Q36, then Phase A0.
