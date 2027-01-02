# Specialties in tables, "Clinician" stored, kinds of care provider: the work order

Status: third version, 22 Dec 2026, written on `plan/cutover`. Counts were taken on `main` at
`98f87dee`; the comparisons named in
[The one risk](#the-one-risk-a-comparison-left-on-doctor), the raw SQL filters and every path
were read again at `e0459c59`. Nothing here is built unless the [Done](#done) table says so.

**Where it stands on 2 Jan 2027:** everything planned before the cutover is on `main`, and so is
most of what was planned after it that did not need the new shape. The cutover itself is being
built on `feat/cutover` as a draft pull request that stays parked until Kyle picks the day
([Tracking](#tracking), [Kyle's answers of 2 Jan](#decisions-from-kyle)). The numbers and line
counts below are the plan's, of 22 Dec; [What 2 Jan 2027 changed](#what-2-jan-2027-changed)
lists where today's `main` differs.

It replaces the second version, which kept old apps working and changed the word on screen only.
Kyle's answers of 22 Dec end both. The proposal for kinds of care provider is folded in; its
reasoning stays in [clinician-roles](../clinician-roles/README.md) ("the kinds proposal" below).

Parts, by the letter of their phases:

- **G** groundwork: changes nobody sees, which make the cutover small.
- **C** the cutover: the tables are the only place specialties live, the stored account type is
  `Clinician`, every phone downloads once, old apps stop.
- **K** kinds of care provider at sign-up.
- **T** the catalogue and the pickers in two levels (field, then specialty).
- **B** the demo's entry wizard and the anesthesia and mental-health seeds.
- **A** "Anesthesia wanted" on a patient. **W** the remaining words. **X** clean-up.

## Goal

An organization that does anesthesia or mental health can use Firstline without orthopedic lists;
a nurse anesthetist, a clinical officer, a resident and a student each have a truthful place; and
the database has one shape for specialties and one word for the people who treat patients, so
others can build on it.

## Done

| Phase | What | Where |
| --- | --- | --- |
| W1 | Staff read "Clinician" on the web and in texts the server writes; one word map; a guard test with a list of exceptions | On `main` |
| E1 | **Start here** in the phone's Settings, with the Emergency manual | On `main` |
| B1 | The demo's server takes the entry choices, says whether a visitor is known, switches a visitor's own admin rights, keeps seeded staff as seeded; on top of visitors' own patients | On `main` |
| W2 | The phone's own strings say "Clinician", also the two a patient reads; a guard test (`apps/mobile/src/config/__tests__/clinicianWord.guard.test.ts`) and a test that holds the stored values (`clinicianWord.stored.test.tsx`) | On `main` |
| Q42 | The Emergency manual button is at the top of the chart's Info tab | On `main`, with W2 |
| T1 | Four specialty tables, built-in rows, backfill, a two-way mirror | Built on `feat/specialty-tables`, **not on `main`** (its merge was taken out). Phase G3 reuses its tables, rows, backfill and tests and drops half of its mirror |

## Decisions from Kyle

| # | Decision | Date |
| --- | --- | --- |
| Q29 | Specialties in tables: "I'd rather have a solid foundation" | 21 Dec |
| Q30, Q50 | "Clinician", and stored as `Clinician`, "in the same change that removes the old specialty columns" | 21, 22 Dec |
| Q31, Q33, Q34 | Demo entry wizard, nothing preselected, admin rights asked, a fast path, pick up or start fresh | 21 Dec |
| Q32 | Mental health in the demo now, Beta, a made-up patient, "a rich experience" | 21 Dec |
| Q35 | "Anesthesia" can be put on a patient, by triage and by the surgeon | 21 Dec |
| Q36 | Two fields per person within the limit of two; no admin switch for it | 21 Dec |
| Q40 | "Change everything, including the prescription": also what patients read | 22 Dec |
| Q41 | "Remove them now and accept the full download and the broken old apps … This app is still pre prod … I want to make the big refactors like this now" | 22 Dec |
| Q43 | Two short questions: the profession, then qualified / in training / student | 22 Dec |
| Q44 | A label first; later each organization switches on its own rules. He asks for first ideas: [Ideas for organization-set rules](#ideas-for-organization-set-rules-not-decided-nothing-built) | 22 Dec |
| Q45 | Triage accounts are asked too, with "Not a health professional" | 22 Dec |
| Q46 | A prescription shows name, kind and specialty, "as recorded by" the organization | 22 Dec |
| Q47 | "Dr." only when the account's kind is Doctor | 22 Dec |
| Q48 | Accounts that exist stay "Not stated". Nobody is prompted | 22 Dec |
| Q49 | "requiring everyone to upload some sort of doc, but … it does not have to be a license … For students maybe their transcript"; students can be clinicians | 22 Dec |
| Q37 to Q39, Q42 | The Emergency manual: with the anesthesia thread | 21, 22 Dec |
| Q51 | The cutover runs "As soon as the rehearsal has passed; tell me an hour before" | 22 Dec |
| Q52 | "Rename all of them now, in the one download": the prescriber columns on orders, the "specialty without doctors" mark, the two group chat titles, one notice type, with the account type | 22 Dec |
| Q53 | Triage accounts upload no document: "No: only Clinician accounts, as today" | 22 Dec |
| Q54 | The kinds "Other" and "Not a health professional": "Add both when the sign-up screens are built" | 22 Dec |
| Q55 | The two sentences a patient agrees to: "Change both, with their versions raised" | 22 Dec |
| Q58 | The cutover had not run by 28 Dec: "Do it before 1.0.0 as one clean break; plan it again once My cases is on main", and "it may be best to make it a PR that can be parked and merged" | 28 Dec |
| 2 Jan, first | "Build the whole switch now on its own branch as a parked pull request, knowing it will need redoing after the languages branches" | 2 Jan 2027 |
| 2 Jan, second | "I thought the clinician change was done, but if it's not I'm open with you parking it as a PR to [add] in later." So `feat/cutover` is a draft pull request; Kyle merges it on a day he picks, after the two languages branches have landed and a new phone build is uploaded | 2 Jan 2027 |

## The cutover in ten lines

1. **End state:** specialties live in four tables and nowhere else. `users.doctor_specialty` and
   `patients.specialties` are gone. The stored account type is `Clinician`. A kind and a stage
   sit beside it.
2. **Phones** get the four tables through buckets that exist today. No new bucket; the per-chart
   buckets keep their keys.
3. **Before it, with nothing anyone sees:** one helper for the stored word in TypeScript and one
   in SQL; the tables, filled and kept by a one-way copy from the arrays; the chart rule reading
   the tables; web readers and writers and the phone's queries behind one module each; the
   kinds' columns; a "too old" check that still lets everyone in.
4. **The cutover is one merge:** one migration, the sync rules, a sync service redeploy, the web
   release and one phone build. Every phone downloads once, and every session ends.
5. **T1's two-way mirror is not the bridge.** Its second direction existed so old apps could
   read the arrays for good. A one-way copy does the job until the day the arrays go.
6. **The one risk** (a comparison left on `Doctor`) is closed before the rename: every
   comparison goes through a helper that knows both words, a test forbids the literal anywhere
   else, and each account's buckets are compared before and after.
7. **Old apps** are signed out by the server and read "This app is too old for this server.
   Update the app." when they sign in.
8. **A way back** exists and is rehearsed: one script puts the two columns, the word and the old
   functions back from the tables, and the previous release runs again.
9. **Kinds:** the table and columns land before the cutover, so the one download carries them.
   The screens come after.
10. **Everything else** (pickers, wizard, seeds, "Anesthesia wanted", words, docs) is built on
    the new shape, after it.

## Findings that shape the plan

Numbers F1 to F21 are the second version's. Those about keeping old apps working are left out;
they are in this file's history.

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | **Firstline Care** (`care.firstline`) has never been on the App Store: TestFlight builds 136 to 140 (versions 1.0.135 to 1.0.139) for internal testers; `main` is numbered for the next one, 1.0.140 (141). No Android build is distributed; APKs exist only on the workers' emulator and test phone. **Fajr Mission EMR** 1.2 (`com.fajr.emr`) is on the App Store; its code is older than this repository | App Store Connect, 22 Dec; `apps/docs/content/docs/about/changes-since-2025.mdx` | Kyle: none of these is a reason to hold back (Q41). [Old apps](#old-apps-a-clean-break) says what each shows |
| F6 | `patients.specialties` "is known to contain malformed values" | Comment in `packages/shared/src/care-team/chart-access.ts`; `apps/web/scripts/fix-malformed-patient-data.ts` | A name that matches no specialty becomes a retired specialty, never a lost one (D32) |
| F8 | A fresh install starts from a baseline with no rows, then applies the files listed in `POST_BASELINE_FILES` | `apps/web/db/baseline/schema.sql`, `apps/web/scripts/check-migrations.ts` | Built-in rows and every function and trigger live in such a file; the numbered migration carries the same SQL |
| F13 | The app tells triage when a patient gets a specialty nobody holds | `apps/web/app/api/notifications/specialty-no-doctors/route.ts`, `patients.has_specialty_without_doctors` | "Anesthesia is wanted and nobody can give it" needs no new mechanism |
| F14 | A clinician may not change a patient's specialties | `canChangePatientSpecialties`; `denySpecialtyChange` in `apps/web/lib/patient/chartAccessDb.ts` | Q35 needs one narrow addition (A1) |
| F16 | Seeded anesthesia data follows written rules: one dose line with a cited source, no limit table picked, plain made-up readings | Header of `apps/web/lib/demo/anesthesiaSample.ts` | The richer seed keeps them |
| F17 | Mental health has nothing to attach to: statuses are surgical, there are no appointments | `apps/web/db/schema/patients.ts`, `notes.ts` | The demo shows what exists and says what is missing (B5) |
| F21 | The sync publication covers every table (`powersync` FOR ALL TABLES) | `apps/powersync-server/setup-database.sh` | A new table is published the moment it exists and reaches no phone until a sync rule names it. Every new table needs a primary key |
| F22 | (22 Dec; today five calls of the two SQL helpers in two files, see [What 2 Jan 2027 changed](#what-2-jan-2027-changed)) The database decides what each phone syncs, and compares the stored account type with `Doctor` in three places: `chart_sync_scope_for` (not `Doctor` → every chart), the `doctors` list in `chart_access_wanted`, and its `space_rows` (a demo visitor who is not `Doctor`, or is an admin, holds every chart of their space) | `apps/web/db/migrations/chart_sync_scope.sql` | See [The one risk](#the-one-risk-a-comparison-left-on-doctor) |
| F23 | The same shape in code: `evaluateChartAccess` opens every chart to an account type that is not `Doctor`; the account-type checks at the top of `apps/web/lib/auth.ts` and `apps/web/lib/mobileSession.ts` and `ACCOUNT_TYPES` in `apps/mobile/src/utils/sessionUser.ts` drop a word they do not know | `packages/shared/src/care-team/chart-access.ts` | A word nobody taught these places is read as "triage" in one and as "nothing" in another |
| F24 | The literal `'Doctor'` as a value: 233 source lines in 128 files (web 162 in 86, phone 43 in 28, shared 28 in 14), 117 of them comparisons; 247 test lines in 67 files; 3 lines in a Go test (today `apps/telegram-bots/outbox_test.go`) | `rg` on 22 Dec | One helper first (G1, G6), then the rename is one constant |
| F25 | No sync rule compares with the word. Buckets key on `sync_scope`, `patient_access`, `admins` and `demo_space` | `apps/powersync-server/config/sync-rules.yaml` | The rules change for the columns, not for the word |
| F26 | The rules send `patients.specialties` in five buckets (`reference_data`, `chart`, the slim list in `org_reference`, `global`, the slim list in `demo_space`) and `users.doctor_specialty` in five (`user_data`, `global`, `staff_directory`, `demo_space`, `demo_admin`) | Same file | Ten select lists lose a column; four tables are added |
| F27 | The server reads a session's account type and specialties from the database on every request, in one function | `applyCurrentAccountState` in `apps/web/lib/dal.ts` | The server's view of "who is this" has one seam already |
| F28 | Who touches the two columns: 51 server files a person's, 19 a patient's (ten routes write each); seven filters in raw SQL (`@>`, `= ANY`); 86 web screens; 68 phone files, 32 of them with local SQL; 26 shared files | `rg` on 22 Dec | Too many for one push. They go behind one module per side first (G5, G6) |
| F29 | The phone uploads a local change of `patients` or `users` as a PATCH of the changed columns, arrays included | `apps/mobile/src/services/powersync/uploadRoutes.ts` | After the cutover a patient's specialties upload as their own request (C2) |
| F30 | There is no minimum app version. Every Bearer session token is read by one function, which already has a cutoff for older tokens. A failed sign-in shows the server's `error` text, today and at the repository's first commit. Sync tokens last 24 hours; their key id is written in two places. 161 `fetch` calls sit in 81 phone files | `readSessionToken` in `apps/web/lib/sessionToken.ts`; `apps/mobile/src/services/AuthService.ts`; `apps/web/lib/jwt-config.ts`, `apps/powersync-server/entrypoint.sh` | The check lives in the token, not in a header on every request |
| F31 | The deploy check applies additive migrations by itself and refuses drops, renames and backfills unless the file carries `-- gate: allow-auto-apply`; a refusal fails the deploy and leaves the old release running | `apps/web/scripts/check-migrations.ts`; `apps/docs/content/docs/self-hosting/updating.mdx` | D30 |
| F32 | A demo visitor's patients are copies in a "space": 26 tables in `SPACE_TABLES` carry `demo_space`, filled by triggers; a copy inserts whole patient rows; a visitor's accounts are always sync scope `chart` | `apps/web/lib/demo/spaces.ts`, `apps/web/db/migrations/demo_spaces.sql` | The two holdings tables need the column and their trigger; `patient_specialties` joins `SPACE_TABLES` at the cutover |
| F33 | T1 as built: 420 lines of mirror SQL, 61 database tests in four files, a migration numbered 0087, which `main` has since used | `origin/feat/specialty-tables` | G3 |
| F34 | Licence files are kept per specialty name in `users.medical_licenses`; the web form cannot be finished without one per specialty; Triage accounts upload nothing | `apps/web/components/auth/signup/4MedicalLicenseUpload.tsx`, `container/Submit.tsx` | Q49 changes the step's words and its rule, not its storage (K2, K3) |
| F35 | Texts patients read exist in up to eight languages, in nine files | [The remaining words](#the-remaining-words-w4-and-other-languages) | English changes; other languages wait for a named person to confirm them (D34) |
| F36 | The web session keeps only specialties from the list of eight compiled into the app | `apps/web/lib/auth.ts` (two filters on `DoctorSpecialtyList`) | G5 replaces both by the catalogue; left alone, an anesthesia clinician's web session would carry no specialty |

## Architecture decisions

D1 to D20 are the second version's. Replaced: D2 (the arrays as copies), D8 (what an old client
may change), D9 (a display word only), D13 (a provider type per field). Kept and still binding:
D1, D3 to D7, D10 to D12, D14 to D20, repeated here in short.

| # | Decision | Reason | Not chosen |
| --- | --- | --- | --- |
| D1 | Four tables hold the truth: `specialty_fields`, `specialties`, `user_specialties`, `patient_specialties` | Q29 | |
| D3 | Names are unique, case and outer spaces ignored, so "same name" and "same row" are one test | The chart rule compares names that way today (F22) | |
| D4 | Built-in rows have fixed keys and ids worked out from the key, the same on every server | Seeds, exports and tests can name them | Random ids |
| D5 | A field with no specialties yet has one specialty of its own name (`Anesthesia`, `Mental health`) | Kyle: "leave those sparse" | A person holding a field directly |
| D6 | A field carries `in_use` and `beta`. Anesthesia and Mental health arrive not in use and Beta; the demo has all three in use | One organization per server; the Beta rule | |
| D7 | Signed out (sign-up), clients read the catalogue from the public organization profile. Signed in, the phone reads the synced tables | Sign-up has no sync; offline lists need joins | The profile alone |
| D10 | "Anesthesia" on a patient is the specialty `Anesthesia`, shown as **Anesthesia wanted**. Triage sets it like any specialty; a clinician on the patient's care team may add or remove this one tag and no other | Q35; F14 | A separate request table |
| D11 | The tag opens the chart to clinicians who hold `Anesthesia`, by the specialty rule that exists; every open is recorded as today | No access rule changes for it | A new access rule |
| D12 | The tag is a request; an assessment or a case is the answer. A request with neither shows **Not answered yet** and stays until someone removes the tag. Starting a case never needs the tag | Kyle's two open cases stay visible, not solved here | Clearing a request by time |
| D14 | Demo: a kind of account is a role word from a closed list (`triage`, `doctor`, `anesthesia`, `mental`), each one seeded account to copy. Admin rights and, for orthopedics, the specialty are set on the visitor's own copy. `admin` and `doctor` alone keep their meaning | Builds from before the phone wizard send those two | One account per visitor whatever the role |
| D15 | The server tells a client whether its id has an account and what kind, so "Welcome back" is true | Q34 | Trusting the device's memory |
| D16 | Starting fresh lets the earlier accounts and their patients go (the "leave" that exists) and asks again | Q34 | Keeping them in play |
| D17 | Seeded staff keep their seeded account type and specialties on a demo; a visitor changes only their own account | A visitor's account is copied from a seeded one | Leaving it to the reset |
| D18 | The Emergency manual is offered to everyone who sees a chart's anesthesia entry (since Q42 in the chart's Info tab). A specialty never hides it. Anesthesia staff also reach it from "Start here" and Settings | Q38, Q42 | Showing it only to holders of the Anesthesia specialty |
| D19 | "Start here" is one component per client, with content per kind of account. It opens by itself only in the demo, when asked for | Q33, Q38 | A tour that points at screens |
| D20 | Mental health in the demo shows what the app has (notes, a visit, messages) on a made-up patient, and says in words what is missing. No form, scale, status or risk wording is invented | Q32; F17 | A mock-up |
| D21 | The two array columns are dropped in the cutover. Nothing keeps a copy | Q41 | A database-kept copy (the second version's D2) |
| D22 | The cutover renames everything that is **stored and synced** and says "doctor": the enum value; the columns `rx_orders.prescribing_dr`, `rx_orders.doctor_specialty`, `med_orders.prescribing_dr`, `med_orders.doctor_specialty`, `patients.has_specialty_without_doctors`; the two stored group chat titles; the notice type `specialty_no_doctors`; the field name and values of open profile requests. Names that are not stored (routes, JSON fields, identifiers) wait for X2. Two stored columns are left as written, like the profile log: `notes.last_editor_account_type` and `note_edits.editor_account_type` are history, and every reader of them asks the helper that knows both words (taken as the default on 2 Jan 2027; a test holds that an old note still reads right) | Q50, Q40. A stored name costs a full download to change later; this is the one download | Only the enum value. Kyle confirmed all of them (Q52) |
| D23 | Every "is this a clinician" test, in TypeScript and in SQL, is one helper that accepts `Doctor` and `Clinician`, from before the rename. An account type the helpers do not know gets **no** chart and no clinician right | F22, F23: today an unknown word reads as triage | Changing each comparison in the cutover |
| D24 | The bridge is a one-way copy: a trigger writes a person's or patient's rows whenever their array is written. Nothing writes rows directly before the cutover | F33; see [the bridge](#the-bridge-three-ways-and-their-cost) | T1's two-way mirror; no bridge |
| D25 | Phones sync all four tables. The catalogue goes where the organization's lists go (`org_reference`, `demo_org`); a patient's holdings go with the slim patient list (`org_reference`, `demo_space`); a person's holdings go wherever that person's row goes. Each holdings row has an `id` worked out from its pair and a `demo_space` | F25, F26, F32; the list shows specialties for charts a phone does not hold | A names column on the synced rows (the arrays again); the organization profile alone (no joins offline) |
| D26 | At the cutover, requests and answers keep their fields: a person's and a patient's specialties as lists of names. Ids come with the pickers (T3, T5) | It keeps 86 web screens and most phone screens out of the one push (F28) | Ids everywhere in the cutover |
| D27 | "Too old" is a number, the data shape. The phone sends it when it signs in; the server signs it into the session token and refuses a token below its own number where every token is read. The public organization profile carries the server's number. Since the versions plan (`docs/features/versions-and-whats-new/plan.md`, D5) a raise of the number comes with its row in `packages/shared/src/version/compat.json`; the cutover raises it by one as a clean break (oldest = current) and builds no window | F30 | A header on every request; a version string compared by parts |
| D28 | The cutover ends every session, on phones and in browsers | No session then carries the old word or the old lists; old phones go to their sign-in screen, where the sentence is shown | Letting old sessions run out over 30 days |
| D29 | The kinds table and columns land **before** the cutover, as an additive migration of their own (K1). The cutover only adds them to the sync rules | "Right after" would be a second download for what a phone must hold (its own kind for "Dr.", colleagues' kinds, the kind on a prescription). "In the same migration" would put harmless additions inside the one change that must stay small | Either of those |
| D30 | The cutover migration carries the allow marker, with its reason. The lead takes a dump first and watches the deploy | Applied by hand, the old release would run against the new shape until the redeploy (F31) | Leaving the gate to stop it |
| D31 | The cutover ships with a script that undoes it, and the rehearsal runs it | [Going back](#going-back) | "Restore the backup" alone |
| D32 | A stored name that matches no specialty becomes a specialty of a field `unsorted`, retired from the first day: not offered, kept by its holders, counted for the admin | F6; the chart rule matches such names today, so verdicts stay equal | Dropping them; refusing the migration |
| D33 | On the phone, a patient's specialties can be changed offline (rows written locally, uploaded as one request per patient). A person's specialties change online only | Today's profile requests and admin edits need the server anyway | Offline edits of staff |
| D34 | A text in another language changes only when a named person has confirmed the new wording, recorded in `translations-to-confirm.md`. A reader of that language is preferred; the owner may confirm (Kyle, Q13 of the sync-rig board: no native readers for every language yet). Until then it keeps today's text. The worker proposes, marks every proposal, and invents nothing | Brief; Q40; Q13 | Machine wording shipped to patients |

## The end state

```
specialty_fields      id, key (unique), name, beta, in_use, sort, created_at
specialties           id, field_id, key (unique), name (unique, case and outer spaces ignored),
                      on_patients, sort, retired_at, created_at
user_specialties      id, user_id, specialty_id, position, demo_space      (unique pair)
patient_specialties   id, patient_id, specialty_id, position, demo_space   (unique pair)

provider_kinds        id, key (unique), name, field_id (null: every field),
                      audience (clinician | triage | both), who_group, sort, retired_at, created_at
users.account_type    enum: Clinician, Triage
users.provider_kind_id    -> provider_kinds; null = not stated
users.provider_kind_other text, 60 characters, only with the kind "other"
users.training_stage      qualified | in_training | student; null = not stated
rx_orders, med_orders     prescriber_name, prescriber_specialty, prescriber_kind (text, as printed)
patients.has_specialty_without_clinicians

gone: users.doctor_specialty, patients.specialties
```

| Field | Specialties at the start | On patients | Beta |
| --- | --- | --- | --- |
| `orthopedics` | The eight names of today, unchanged | yes | no |
| `anesthesia` | `Anesthesia` | yes: "Anesthesia wanted" | yes |
| `mental_health` | `Mental health` | yes | yes |
| `unsorted` | Whatever names the arrays held that match nothing (D32); empty on a fresh install and on the demo | as they were | no; never offered |

Every clinical name beyond these **needs a clinician** of that field, named in the commit.

Not changed: `patient_drafts.specialties` (a draft is unchecked input; it is checked when
published), the specialty and kind text kept on orders (a record of what was printed),
`users.medical_licenses` (entries keep the specialty name they were uploaded for).

### Who reads what afterwards

| Reader or writer | Today | After the cutover |
| --- | --- | --- |
| The chart rule in the database: `chart_sync_scope_for`, `chart_access_wanted`, their triggers | The account type compared with `Doctor`; the two arrays unnested; triggers on `UPDATE OF account_type, doctor_specialty` and `UPDATE OF specialties` | `account_is_clinician()` and `account_gets_every_chart()`; a join of the two holdings tables on `specialty_id`; triggers on the holdings tables instead of the two columns. From G4, before the cutover |
| The demo's spaces: `demo_spaces.sql`, `apps/web/lib/demo/spaces.ts`, `visitors.ts` | A copy of a patient or an account carries its array | The holdings tables carry `demo_space` (trigger, G3). At the cutover `patient_specialties` joins `SPACE_TABLES`, and `makeVisitorCopy`, `applyChoiceToCopy` and `lastCopyFacts` use the specialties module |
| Sync rules | F26 | The ten select lists lose the column. Added: the catalogue and `provider_kinds` to `org_reference` and `demo_org`; `patient_specialties` to `org_reference` (rows without a space) and `demo_space`; `user_specialties` to `user_data`, `staff_directory`, `global`, `demo_space`, `demo_admin`; the kind columns wherever `account_type` is sent; the renamed columns |
| The server's session | `applyCurrentAccountState` selects both columns of `users` | The same function reads the person's holdings through the module; the session still carries a list of names (D26) |
| Server readers (51 and 19 files, seven raw filters) | The columns | `apps/web/lib/specialties/read.ts`: names of one person, of many, of patients; one SQL condition "this person holds this specialty". From G5 |
| Server writers (about ten routes each, the seed, the demo's visitors) | `UPDATE … SET doctor_specialty`, `specialties` | `apps/web/lib/specialties/assign.ts`, the only writer. Until the cutover it writes the array (the copy follows); from the cutover, the rows |
| Shared code | `DoctorSpecialties` (the enum of eight); `hasSpecialtyOverlap` on two lists of names; comparisons with `'Doctor'` | The catalogue passed in; `hasSpecialtyOverlap` unchanged (names are unique, D3); `isClinician()` |
| Web screens | `session.user.doctorSpecialty`, API fields | The same fields (D26); pickers read the catalogue from the organization profile |
| The phone's local database | `users.doctor_specialty`, `patients.specialties`, `patient_list.specialties` as JSON text | The four tables. `apps/mobile/src/db/specialtySql.ts` gives each query a list of names by a local join, so screens keep their shape |
| The phone's writes | A PATCH of the patient row with the array | Rows of `patient_specialties` written locally; uploaded after the patient as `PUT /api/patient/{id}/specialties` with the whole set (D33) |
| The phone's pickers | A list compiled into the app (`apps/mobile/src/data/doctorSpecialty.ts`) | The synced catalogue; at sign-up, the organization profile |
| Exports | The staff CSV's "Doctor Specialty" column and the word `Doctor`; the chart export and PDF | "Specialties" and `Clinician`; names from the module. FHIR sends a staff member's name only, as today |
| Backups | The arrays travel inside `users` and `patients` | All four tables are backed up. A restore of an older backup turns its arrays and its `Doctor` into rows and `Clinician` in `apps/web/lib/backup/restoreService.ts`, with a test on a dump made before the cutover |
| The demo seed and reset | Arrays and `Doctor` in `apps/web/lib/demo/seed.ts` | Through the module; kinds on seeded staff; a new `SEED_VERSION`; the catalogue kept by the reset, the holdings wiped with their people and patients |
| Profile requests and logs | Field `doctorSpecialty`; values `Doctor` | Open requests are rewritten by the migration (D22). The log is history and stays as written; `accountTypeWord()` goes on reading the old word there |
| Tests | 247 lines with the literal (F24) | The constant. The other thread's chart and space tests keep every assertion |

### How phones get specialties offline, and what it costs

- **Which tables sync:** all four, and `provider_kinds` (D25). No new bucket, so nothing counts
  against the per-connection bucket limit (`POWERSYNC_MAX_BUCKETS`).
- **Rows:** 13 catalogue rows and about 12 kinds, once per phone. One row per specialty a patient
  or person holds: on the demo seed one or two per patient and per clinician, and the same again
  for each visitor's space. The arrays they replace leave the patient and staff rows.
- **A change of a patient's specialties** reaches every approved phone as one or two small rows,
  where today the whole slim list row is sent again.
- **Holdings of an account that is not approved** travel in `staff_directory` too: two ids and a
  number, with no name, because a rule cannot ask another table whether the account is approved.
  The phone shows nothing for an id whose person it does not hold.
- **The per-chart buckets** do not key on the account type. `chart` keys on `patient_access` and
  the five every-chart buckets on `sync_scope`, and the database fills both (F25). Their rules
  lose one column and keep their keys; what changes is inside the functions (G4). After the
  cutover a clinician's phone holds exactly the charts it holds today, which is what
  [the bucket comparison](#tests-that-prove-it) checks.
- **The one download:** any change to the rules makes each phone download its buckets again
  (`apps/docs/content/docs/self-hosting/updating.mdx`). The cutover is the only phase here that
  changes them.

## The one risk: a comparison left on `Doctor`

After the rename, a place that still asks "is the word `Doctor`?" answers "no" for every
clinician. In the sync scope that means every chart on every clinician's phone (F22); in the
prescribing or anesthesia rule it means no buttons; in the session code it means no account type
at all (F23).

### Every comparison today

| Where | What it decides | Count |
| --- | --- | --- |
| `apps/web/db/migrations/chart_sync_scope.sql` | Which charts a phone syncs: `chart_sync_scope_for`; `doctors` and `space_rows` in `chart_access_wanted` | 3 |
| `packages/shared/src/care-team/chart-access.ts` | Who opens a chart (web, server, phone) | 1 |
| `packages/shared/src/medications/prescribing.ts`, `packages/shared/src/anesthesia/rules.ts` | Who prescribes; who writes the anesthesia record | 2 |
| `packages/shared/src/user/profileChanges.ts`, `packages/shared/src/patient-share/recipients.ts`, `packages/shared/src/care-team/utils.ts`, `packages/shared/src/patient-dashboard/utils.ts`, `packages/shared/src/patient-dashboard/constants.ts`, `packages/shared/src/signup/` | The last-specialty rule and the stored list; who a patient can be sent to; care-team roles offered; the dashboard's scope; sign-up's steps | 14 |
| `apps/web/lib/auth.ts`, `apps/web/lib/mobileSession.ts` | Which account type a session may carry at all | 4 |
| `apps/web/app/api/patient/route.ts`, `apps/web/lib/licenseUploadAccess.ts`, `apps/web/lib/care-team-roles.ts` | The patient list's scope for a clinician; who may upload a licence; roles offered | 3 |
| `apps/web/lib/internal-messages-helpers.ts`, `apps/web/lib/NotificationService.ts`, `apps/web/utils/findTriageStaff.ts`, `apps/web/utils/notifications/`, the routes `user/send-specialty-notification`, `user-settings/get-by-specialty`, `doctors/available-specialties`, `notifications/admin`, the statistics in `apps/web/lib/admin/doctorSpecialtyCounts.ts` | Who is in which group chat; who gets which notice; who counts as holding a specialty | about 20 |
| `apps/web/app/api/auth/signup/route.ts`, `apps/web/app/api/admin/POST/create-user/route.ts` | Which words a new account may be given | 4 |
| `apps/web/lib/delivery/staffBot.ts`, `apps/web/utils/emails/new-user-admin-email.ts` | "Dr." and wording (K4 replaces the first by the kind) | 2 |
| Web screens, 30 files | What a signed-in person is shown | about 50 |
| Phone, 28 files, with `apps/mobile/src/utils/sessionUser.ts` | The same, and whether the phone keeps the account type it was sent | 43 lines |
| `apps/web/lib/demo/` (`seed.ts`, `info.ts`, `visitorCheck.ts`, `entryChoice.ts`, `visitors.ts`) | What the demo writes and says | about 20 |

No sync rule and no file of the Go notifications server compares with the word (F25); one Go
test writes it.

### One helper, before the rename

- **TypeScript (G1, G7):** `packages/shared/src/user/accountTypes.ts` holds the stored words and
  nothing else does: `CLINICIAN` (today `'Doctor'`), `TRIAGE`, `isClinician(value)`,
  `isTriage(value)`, `isStoredAccountType(value)`, the `StoredAccountType` type. `isClinician`
  accepts both `Doctor` and `Clinician` from its first day. Every line of the table above calls
  it, and tests take the word from the constant. Built in G1 for shared and web: see the notes
  under [G1](#before-the-cutover).
- **SQL (G4):** `account_is_clinician(account_type) RETURNS boolean` accepts both words;
  `account_gets_every_chart(account_type, is_admin)` is true for an admin and for `Triage`. The
  three places call them. A word neither knows gets nothing (D23). The helpers live in a file of
  their own in `POST_BASELINE_FILES`, before `chart_sync_scope.sql`.
- **A guard test per side** (the pattern of `apps/web/lib/clinicianWord.guard.test.ts`): the
  literal `Doctor` as a value appears in no source file and in no live SQL file outside the two
  helpers, the numbered migrations, and a short list with a reason per entry (the profile log's
  history, the restore of old backups, the provider type "Other doctor" on an anesthesia case).
- **Then the rename is small:** the enum value in the migration, `CLINICIAN = 'Clinician'` in one
  file, the enum in `apps/web/db/schema/users.ts`. If any of the three were forgotten, both
  helpers still say "clinician" for both words.
- **After the cutover (X1):** the helpers drop `Doctor`.

### Tests that prove it

| Test | Proves | Phase |
| --- | --- | --- |
| The other thread's `chartSync.db.test.ts`, `chartSyncRules.test.ts`, `chartAccess.db.test.ts`, `chartLooks.db.test.ts`, `chartAccessRoutes.test.ts`, `chartAccessQuery.test.ts`, `spaces.db.test.ts`, `spaceSyncRules.test.ts`, and the phone's `uploadRoutes.test.ts` and `chartOnPhone.test.ts` | Their rules hold. Allowed changes: the word through the constant, and in the cutover the two columns in their fixtures. No assertion changes; the report names every changed line | G1, G4, C |
| **The bucket comparison**, `apps/web/scripts/access-snapshot.ts`: on a seeded database with made-up accounts of every kind (clinician, clinician with admin rights, triage, triage with admin rights, waiting, denied, an unknown word forced in by SQL on a scratch copy, and two demo visitors with three accounts each), it writes for every account: `sync_scope`, every `patient_access` row with its reason, the answer of every bucket's parameter query read from `sync-rules.yaml`, and the chart rule's verdict for every patient | Run on `main` before each of G1, G4, G5 and C, and after. The two files must be equal, apart from the unknown word, which goes from "every chart" to "none" once, on purpose: in G1 for what the chart rule answers, in G4 for what the database gives a phone. How to run it: the script's header, and the notes under G1 |
| The same script after an upgrade and after a fresh install of the cutover | The rename moved nobody's charts | C |
| A mutation run: with `account_is_clinician` made to answer false, then true, for everyone, the comparison and `chartSync.db.test.ts` must fail | The tests bite | G4 |
| Unit tests of `isClinician`, `evaluateChartAccess`, `canPrescribe`, `canWriteAnesthesia` and the session code for `Doctor`, `Clinician`, `Triage`, an unknown word, null | Both words; unknown gets nothing | G1 |
| The guard tests | Nothing compares outside the helpers | G1, G4, G7 |
| `specialties_in_step()` returns nothing: every person's and patient's rows equal their array | The copy holds, after the seed, a reset, a visitor's copy, a restore | G3 onward, until C |
| "Names overlap" equals "rows overlap" for random holdings | The chart rule on tables is the chart rule on names | G4 |

## Old apps: a clean break

No build before the cutover build can read the new shape: its queries name two columns that no
longer arrive, and its checks do not know `Clinician`. So the server must not let it sync, upload
or sign in, and should say why.

| Piece | What | Phase |
| --- | --- | --- |
| A number | `DATA_SHAPE` in `packages/shared/src`, 1 today, 2 at the cutover, with its row in `packages/shared/src/version/compat.json` | G2, C |
| Sign-in says it | The phone sends its number with every sign-in request (`/api/auth/mobile-login`, `verify-2fa`, the passkey routes, `/api/demo/session`). The server signs it into the session token | G2, G7 |
| One check | `readSessionToken` refuses a token whose number is below the server's (a token without one counts as 1). Every API call and upload from a phone and the sync token refresh pass through it. The answer is the 401 phones know, with a new code `APP_TOO_OLD` | G2 |
| The sentence | A sign-in request with no number or a lower one answers 426 `{ error: "This app is too old for this server. Update the app.", code: "APP_TOO_OLD" }` | G2 |
| Sync stops at once | The sync tokens' key id changes in `apps/web/lib/jwt-config.ts` and `apps/powersync-server/entrypoint.sh`, so the redeployed sync service refuses every token issued before | C |
| The other direction | `/api/org/profile` carries the server's number. A build with a higher number says "This server has not been updated yet." on the server and sign-in screens | G2, G7 |
| Until the cutover | The server's number is 1 and nobody is refused | G2 |

What each build shows after the cutover:

| Build | What happens |
| --- | --- |
| Firstline Care TestFlight 136 to 142 | Its next request is refused and it signs out with the words it has for an ended session. On sign-in, and on **Try the demo**, the red line under the form reads the sentence above |
| Firstline Care TestFlight builds with G7 (on `main` since 22 Dec) up to the last one before the cutover's | When the app opens, the server's profile states the higher number and one full screen reads "This app is too old for this server." and "Update the app.", with the organization's name and host, a link "Use another server" and the build number; nothing to dismiss. A signed-in session ends once with the code `APP_TOO_OLD` and the same screen stands |
| Android test builds from the same commits | The same |
| The cutover build and later | Sign in as before. If a later cutover outdates them, a full screen says the sentence, with nothing to dismiss |
| Fajr Mission EMR 1.2 | By the code at this repository's first commit it shows the server's sentence as its sign-in error. Which servers its installs talk to is [not known](#could-not-find-out) |
| The web | Always the server's own pages. Open tabs are signed out (D28) |

An edit made on an old build and not yet sent is lost with that build's sign-out. Kyle's devices
are the only ones (Q51).

## What lands in one push, what goes first, what comes after

### The bridge: three ways and their cost

| Way | What it is | Cost | Verdict |
| --- | --- | --- | --- |
| T1's two-way mirror, as built | Tables and arrays kept equal in both directions | Renumber it, test it beside the triggers of 0088 and 0090 on the same two columns, keep a loop guard and a rename path that are deleted a few days later (F33) | No. Its second direction served old apps |
| **A one-way copy** | The tables, the built-in rows, the backfill, and a trigger that rewrites a person's or patient's rows when their array is written | About a third of T1's SQL. No loop to guard. Deleted in the cutover | **Yes** (D24). The chart rule and every server reader can move to the tables on `main`, one push at a time, with the arrays still there to compare against |
| No bridge | Tables, backfill, readers, writers and the drop in one migration and one push | Nothing to delete later. But the chart rule on tables and 70 server files run for the first time on cutover day, and the push carries them all | No |

### Before the cutover (nothing anyone sees, no sync rule touched)

| Phase | What | Migration |
| --- | --- | --- |
| G1 | The word helper in shared and web; the guard; the access snapshot script | None |
| G2 | The data shape: token claim, the check (number 1), the sentence, the profile field | None |
| G3 | The tables, built-in rows, backfill, one-way copy, `demo_space` on holdings, backup and reset lists | One, additive |
| G4 | The SQL helpers; the chart rule reads the tables; its triggers move to the holdings | One, additive (functions and triggers) |
| G5 | Web readers and writers behind `apps/web/lib/specialties/` | None |
| G6 | Phone: every local query that names the two columns behind `specialtySql.ts` | None |
| G7 | Phone: the word helper and its guard, the shape sent at sign-in, the two sentences | None |
| K1 | The kinds table and columns; routes accept and check them | One, additive |

### The cutover: one merge of `feat/cutover`

1. **One migration** (allow marker, D30), in this order inside its transaction:
   - holdings: check `specialties_in_step()` is empty and stop if not (every name has a row
     since G3, unmatched ones as `unsorted` specialties, D32); drop the copy triggers;
   - stop if any trigger or function still names one of the two columns (G4 moved the chart
     rule's to the holdings tables);
   - `ALTER TABLE … DROP COLUMN` for the two arrays;
   - the word: `ALTER TYPE account_type RENAME VALUE 'Doctor' TO 'Clinician'`; the renames of
     D22; open profile requests rewritten (their values; the field keeps its name, which is
     the JSON field D26 keeps);
   - sessions: every `token_version` and `web_session_version` raised (D28).
2. **Sync rules:** the lists of [Who reads what afterwards](#who-reads-what-afterwards).
3. **Sync service:** the new key id; redeployed after the web release.
4. **Web:** `CLINICIAN = 'Clinician'`; `DATA_SHAPE = 2` with its `compat.json` row; `assign.ts`
   writes rows; the schema
   files; the seed and `SEED_VERSION`; backup maps and the restore of older backups; the
   baseline; `SPACE_TABLES` and the three visitor functions.
5. **Phone build:** the local schema; `specialtySql.ts` reads the tables; the local write of a
   patient's specialties; `DATA_SHAPE = 2`; the word; the renamed columns.
6. **Proofs in the same branch:** the access snapshot before and after; the down script.

Nothing else rides along: no screen changes, no new field in a request, no picker.

### After it

Kinds on screen (K2 to K5), the catalogue and pickers (T2, T3, T5, T6), the demo wizard and
seeds (B2 to B6), "Anesthesia wanted" (A1, A2), the remaining words (W3, W4), clean-up (X1, X2).

## Rehearsal and the day itself

For the lead. Workers never touch a deployed server.

### Rehearsal (local stack; twice: once when `feat/cutover` is first complete, once on the day)

- [ ] **Fresh install:** an empty database, the deploy check with `--apply`, the demo seed.
      Expect: the built-in catalogue as `apps/web/lib/specialties/builtin.ts` lists it that day
      (on 2 Jan 2027: 20 specialties in four fields), `unsorted` empty, kinds present,
      `account_type` values `Clinician` and `Triage`, no column `doctor_specialty` or
      `specialties`.
- [ ] **Upgrade:** a database built and seeded by `main` as it is that day, with two demo
      visitors entered, one patient given a made-up name that matches no specialty, and one
      open profile request. Run `access-snapshot.ts` and keep the file. Apply the cutover.
      Expect: the migration's own check passes; the made-up name is one `unsorted` specialty
      held by that patient; the request reads `Clinician`.
- [ ] **Counts before and after:** people, patients, holdings per person and per patient (equal
      to the array lengths before, blanks and doubles apart), admins, notes.
- [ ] **Access before and after:** `access-snapshot.ts` again; the two files are equal.
- [ ] **The suites** on the upgraded tree: web, shared, every database group (the other
      thread's chart and space groups with no assertion changed), mobile types and jest.
- [ ] **Sync, locally:** start the sync service against the upgraded database with the new
      rules. Copy the lines it prints when it takes new rules into this checklist (they are
      [not known yet](#could-not-find-out)). A simulator with the cutover build signs in,
      downloads, shows specialties on the list and in a chart, changes a patient's specialty
      offline and sends it when back online.
- [ ] **An old build** (the last one made from `main` before the cutover, on a simulator)
      against the upgraded stack: the full "too old" screen and nothing else; nothing
      uploaded.
- [ ] **Going back:** run the down script on the upgraded database after making one edit of
      each kind (a person's and a patient's specialty, an account type). The release from
      before the cutover reports "up to date" in its deploy check; its access snapshot equals
      the first file apart from the edits; `main`'s suites pass on it.
- [ ] **A restore** of a backup made before the cutover into the upgraded stack.

### The day

- [ ] `main` is quiet: the other thread has been told and has nothing half-landed
      ([the note](#a-note-for-the-other-thread)). `feat/cutover` holds `origin/main`.
- [ ] The phone build is archived and uploaded **first**, and TestFlight shows it as ready. It
      cannot work until the server changes; it says "This server has not been updated yet."
- [ ] Tag `main` as `pre-cutover`. Note the build number of the last old TestFlight build.
- [ ] A dump of each server's database (the live demo holds only made-up data; dump it anyway,
      the rehearsal of going back needs one).
- [ ] Read `push_devices.app_version` on each server: which builds were in use.
- [ ] Push the merge. Watch the web deploy's log: the cutover migration listed, applied, "up to
      date". If it fails, the transaction rolled back and the old release is still running:
      stop here.
- [ ] Watch the sync service redeploy: the entrypoint's "Configuration generated successfully!"
      and "Starting PowerSync server", then the lines noted in the rehearsal, and no line about
      a rule it could not read.
- [ ] Run `access-snapshot.ts` against the live demo's database before the push and after the
      deploy (read-only; the command is in the notes under G1). The two files must be equal
      apart from their `#` lines; visitors who entered or left in between show as whole
      accounts added or gone, never as a changed line of a seeded account.
- [ ] The live demo check: the web entry as triage and as a clinician; the new build on a phone:
      **Try the demo**, the list with specialties, a chart, a specialty changed and sent; the old
      build shows the sentence.
- [ ] Docs: the update notes for self-hosters say what this update does (C carries the text).

### Going back

| What is wrong | What to do |
| --- | --- |
| A screen or a route misbehaves; the data is right | Fix forward. The shape stays; no phone downloads again |
| The deploy failed while applying | Nothing changed (one transaction). Fix and push again |
| The new shape itself is wrong and what was written since must be kept | Run `apps/web/scripts/cutover-down.sql` on the database, then deploy `pre-cutover` for the web and the sync service, and install the last old TestFlight build. The script, in one transaction: adds the two columns again and fills them from the holdings (names in order); renames the enum value, the columns, the titles and the notice type back; puts back the functions and triggers of the release before (the chart rule's are in two files since My cases: `chart_sync_scope.sql` and `my_cases.sql`); forgets the cutover in the migration ledger. The kinds' table and columns stay: the old release ignores them. Phones download once more and everyone signs in again |
| The data is damaged | Restore the dump, then the same two deploys and the old build. What was written since is lost |

The down script is good while the data fits the old shape: until an organization switches on a
field the old release does not know (T2), requests carry ids (T3, T5), or a later migration
builds on the new shape (X1 is the first planned, and retires the script). The lead decides how
long to wait before wave 4; a day of use is enough.

## Kinds of care provider (K)

The reasoning, the research and the full screens are in the kinds proposal. What Kyle's answers
changed in it:

| Point | The proposal said | Now |
| --- | --- | --- |
| Existing accounts (Q48) | Asked at the next sign-in | **Not stated**, and nobody is prompted. A person can state it from Profile (a request an admin accepts); an admin can set it directly |
| No licence to upload (Q49) | The upload may be skipped | Every Clinician account uploads at least one document. It need not be a licence. The step is called **A document for your admin**; the sentence follows the stage (below). No **Skip** |
| Students (Q49) | An open question | A student can hold a Clinician account. The approving admin still reads "A Clinician account can write and send prescriptions. Triage accounts cannot." |
| The stored account type (Q50) | In the kinds work or later | In the cutover (D22) |
| Its place in the plan | Replaces D13 and P1 | K1 before the cutover (D29), K2 to K5 after |

The document step, by the answer to "Where are you in your training?":

| Answer | Sentence | Needed |
| --- | --- | --- |
| Qualified, in training | "Upload your licence or registration. An admin of {Organization} looks at it before approving you." | One file per specialty, as today |
| Student | "Upload a document from your school: a transcript, an enrolment letter or a student card. An admin of {Organization} looks at it before approving you." | One file |
| Other | "Upload your licence or registration, or another document that shows your training. An admin of {Organization} looks at it before approving you." | One file |

- Triage accounts upload nothing, as today (Q53 asks).
- The approval screen says which kind of document the person was asked for. It never says
  "verified", "licensed" or "certified" (the proposal's banned-words test, K4).
- **"Dr."** comes before a name only when that account's kind is `doctor`. Existing accounts are
  "Not stated", so after K4 nobody is "Dr." until a kind is stated. The demo's seeded staff get
  kinds in the cutover's seed, one of them a non-physician anesthesia provider. (The seed has
  more writers today than on 22 Dec: `apps/web/lib/demo/telehealthClinicians.ts` and the demo
  patient pool write accounts and patients too.)
- **The prescription**, to staff and pharmacists: "Prescriber", the name, "Doctor, in training ·
  Hand & Upper Extremity" as it was that day, "As recorded by {Organization}". A prescriber with
  no kind stated has the name and the specialty. To patients: "Prescriber" and the name, in
  English from W4; the kind once its names are confirmed in each language (D34).
- **The kind never opens or closes a chart** and is never read by the chart rule's functions. A
  test holds that (K1).
- **Phones** get the kind columns and `provider_kinds` in the cutover's rules (D29). Before K3
  no phone screen shows them.

## Ideas for organization-set rules (not decided, nothing built)

Kyle asked for first ideas (Q44). Each is something an admin would switch on; the app ships none
of them switched on and no rule filled in for trainees or students. A clinician and a partner
organization should see the list before any is built (the questions are in the kinds proposal).

| # | Idea | What an admin sets | What it would need |
| --- | --- | --- | --- |
| 1 | **Who writes and sends prescriptions** | Per kind and stage: sends, needs a countersignature, or does not prescribe | A rules table; a prescription state "waiting for a countersignature" on web and phone, offline included; the server deciding when a phone's prescription arrives |
| 2 | **Who may countersign** | Per kind and stage | Idea 1; a list of what waits, for those who may; a count for admins when nobody can |
| 3 | **Notes by students and trainees are countersigned** | On or off per stage | A "not yet countersigned" mark on a note and in exports; no change to who may read |
| 4 | **Who charts the anesthesia record alone** | Per kind: alone, or only with a named supervisor on the case | The case's staff form already names people and roles; a check when a case is signed |
| 5 | **A named supervisor** | Per person, or per person and mission | A link between two accounts; it is what ideas 1 to 4 would send their requests to |
| 6 | **Rules per mission** | A mission uses the organization's rules or its own set | Host countries decide differently (research, section 4); rules keyed by mission; a default |
| 7 | **Controlled medicines** | Who prescribes, gives and witnesses them | A "controlled" mark on a medicine, which the app does not have; the anesthesia record's witness field is a start |
| 8 | **Documents are looked at again** | "Remind me every N months" | The upload date exists; a reminder to admins. No register is asked and nothing reads "verified" |

Two things to decide before any of them: whether a rule may ever change **who opens a chart**
(this plan says a kind never does; a "students read only their care team's charts" rule would
break that and belongs to the chart access thread), and whether rules are saved from **presets**
("as today", "trainees countersigned") that an admin must confirm cell by cell, or from an empty
table.

## The catalogue and the pickers (T)

Partly built since, by the organization-modules thread (`docs/features/org-modules/README.md`):
the organization profile carries `specialtyFields`, the web and phone pickers read them, an
admin card shows the specialty fields in use, and a built-in Medicine field exists. That
thread's ORG19 shrinks T6 to renaming and mapping, and its ORG20 replaced "a clinician's name
in the commit" for specialty names by a named source.

- **T2, the catalogue:** an admin section **Specialties** switches Anesthesia and Mental health
  on (Beta). Every route that stores a specialty accepts exactly the names in use. The public
  organization profile carries `specialtyFields` for signed-out screens (D7). The demo has all
  three in use.
- **T3 and T5, pickers in two levels:** field, then specialty, on the web and on the phone; an
  organization that only uses mental health sees no orthopedic names. Requests take
  `specialtyIds` beside names from here on (D26).
- **T6, admins edit the catalogue:** add, rename, retire; map an `unsorted` name onto a real
  specialty. A rename changes one catalogue row and no patient or person row; phones get that
  one row.
- A person holds at most two specialties (`MAX_SPECIALTIES`), from one field or two (Q36). The
  first decides "Start here" and the first screens.

## The demo entry (B)

B1 is built. What follows is what B2 to B6 build on it.

### What the server offers

`demo` in `/api/org/profile` keeps `roles` and `notice` as they are (builds from before the
phone wizard read them; `entryNote` is no longer sent since 23 Dec 2026, see the contract) and
has `entry`. A client draws the wizard only from `entry`.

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
phases B4 and B5 land. Anesthesia is listed since 31 Dec 2026 (see "What the anesthesia kind
built" below); mental health is not yet. Triage and Clinician are the only account types: "Evac" cannot be stored.
Built in B1: the requests below, `entry` with `triage` and `doctor`. After the cutover the
specialties of a kind come from the catalogue, and the entry never asks for a kind of care
provider: seeded accounts carry one.

| Request | Fields | Rules |
| --- | --- | --- |
| `POST /api/demo/session`, and the web's `signIn("demo", …)` | `role`, `adminRights`, `specialty`, `resume`, `visitor` | `role`: a word from `entry.kinds`, or `admin` / `doctor` as today. `adminRights`: true or false; without it the role means what it means today. `specialty`: one of that kind's names; required when the kind has a list, refused otherwise. `resume: true`: enter the account this id used last; the other fields are not read. Anything else: 400, nobody is signed in |
| `POST /api/demo/visitor` | `visitor` (phone) or the cookie (web) | Answers `{ known: false }`, or `{ known: true, label, field, specialty, adminRights, lastUsed }` for the caller's own account. Limited per address like the entry. 404 off a demo |
| `POST /api/demo/me` | `adminRights` | Signed in as a visitor's own account only: gives or takes that account's admin rights. 403 for a seeded account, 404 off a demo |
| `POST /api/demo/leave` | As today; on the web the cookie | "Start fresh" |

No user id, e-mail or free text chooses or changes an account. The lists are the server's.

### Screens: web (`/auth/login` on a demo), the card above the sign-in form

**S0. First visit**

> **Look around the demo**
> Made-up patients. Yours alone, cleared after a day without use.
>
> No account needed. You get a demo account of your own. Three short questions decide what you
> see. Every kind you try shows the same made-up patients, as you left them.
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
> Starting fresh lets that account and its made-up patients go and asks the questions again.

While entering, the button reads **Opening the demo**. Problems, under the button, in the words
the server already uses: "Too many tries. Wait a minute.", "Too many new demo visitors from this
network. Try again in an hour.", "The demo is busy. Try again in a few minutes.", "The demo is not
ready. Try again in a minute.", "The demo could not be opened. Try again in a minute."

**S1a. Surgical missions or telehealth?** Added 31 Dec 2026 for the telehealth demo
(org-modules D14, ORG24/ORG25): a server that offers `demo.setups` asks it first, so S0 counts
four questions ("Four short questions decide what you see.") and S1 to S3 move to Question 2 to 4.

> **Question 1 of 4**
> **Surgical missions or telehealth?**
> ( ) **Surgical missions** · Operations, theatre lists and the surgical statuses.
> ( ) **Telehealth** · Consultations at a distance: no surgery, Medicine and mental health specialties.
>
> Only your own demo changes. You can switch in the demo banner.
> [ Back ] [ **Next** ]

On the fast path the same choice is one more line: The demo: [ Surgical missions ] [ Telehealth ].
Telehealth narrows only that visitor's own demo (modules, specialty fields, statuses, and the
word Program for Mission in the admin dashboard); the
server stays Both. The banner then says **Showing telehealth.** with **Switch to surgical
missions** (or the other way round).
After Telehealth a clinician picks a specialty of the Medicine field (Family medicine, Internal
medicine, ...) instead of the eight orthopedic ones, on S2 and on the fast path, web and phone: the
server lists them in the kind's `forSetup.telehealth` and takes them with that answer.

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
- A build from before B3 keeps its two buttons, and they do what they do today.
- After switching admin rights the phone reads its rights from the server again.

### What B2 built (web, 22 Dec, `feat/demo-wizard-web`)

- **Files:** `apps/web/components/demo/demoEntry.ts` (the words, what may be offered, what is
  sent; no React, so tests read it), `EntryWizard.tsx` (the screens), `demoCalls.ts` (the three
  calls), `DemoAccountBox.tsx` (the Profile box). `EnterDemoCard.tsx` shows the wizard when the
  profile has `demo.entry` and its two buttons when it has not. No server file changed.
- **Words changed, and why:** two. S0 says "Two short questions decide what you see." and the
  questions are numbered "Question 1 of 2" and "Question 2 of 2", because S3 is not asked yet.
  Every other sentence is the plan's; a test reads them out of this file
  (`demoEntry.test.ts`, which also holds the list `WORDS_CHANGED`).
- **Words added, which the plan does not have:** three sentences for a call that did not
  reach the server or was refused: "No connection to the server. Try again." and "Could not
  start fresh. Try again." under **Start fresh**, and "Could not change the admin rights. Try
  again." in the Profile box. The sentence for an account that is gone is the server's own
  ("That demo account is gone. Choose again.").
- **Left out until B6:** S3, the fast path's "Show me where to start" and the Profile box's
  "Start here" link. With S3 gone, "You come in as: …" and **Enter the demo** stand on the
  second question. The words wait in `LEFT_OUT_UNTIL_START_HERE`. (Since B6 on the web all
  three are back; see "What B6 built on the web".)
- **One field:** while the server lists one field for a clinician, S2 says it ("Field ·
  Orthopedics") and asks only the specialty. With two or more it asks the field, "Beta" as a word
  beside a beta field, and the specialty only for a field that has names. Nothing the server
  does not list is drawn.
- **Same as last time:** the browser keeps the three choices it entered with (`role`,
  `adminRights`, `specialty`) as plain text in its own `localStorage`, under
  `fl_demo_last_choice`. No id, no token, no account. They are offered only when the server
  does not know the browser and still offers exactly those choices.
- **Start fresh** is two steps: `POST /api/demo/leave`, then the sign-in page is read again so
  the browser holds a new visitor id before the questions. Without the second step the next
  account would belong to an id nobody keeps.
- **Profile box:** after the switch the page asks next-auth to read the session again; the
  server's session callback reads the rights from the database, so the menu and the page follow
  at once. No server change was needed.
- **Back:** each screen forward is one history entry on the same address, so the browser's Back
  button goes one screen back and then leaves the page.
- **For B3:** the same module can be the phone's source of words if it moves to the shared
  package; it imports nothing of the web but the two calls. **For B4 and B5:** nothing to do in
  the wizard: Anesthesia and Mental health appear when `entry.kinds` lists them.
- **The other thread's files:** `EnterDemoCard.tsx` (the wizard is chosen there; the two buttons
  are unchanged), `apps/web/components/user-profile/UserProfileView.tsx` (the box, four lines),
  `docs/features/demo-mode-contract.md` (section 7). Its checklist
  `docs/features/demo-mode-testing.md` still describes the card with one button.

### What B3 built (phone, 22 Dec, `feat/demo-wizard-phone`)

- **Files:** `apps/mobile/src/utils/demoWizard.ts` (the words, what may be offered, what is
  sent; no React), `components/demo/DemoWizard.tsx` (the screens and the two sheets),
  `services/demoWizardCalls.ts` (the two calls and where "Same as last time" is kept),
  `components/demo/DemoAccountBox.tsx` (the Profile box). `LoginScreen.tsx` shows the wizard
  when the profile has `demo.entry` and its two buttons when it has not. No server file, local
  schema, sync rule, native file or lockfile changed.
- **The words are a checked copy, not shared.** `utils/demoWizard.ts` copies the web's
  `demoEntry.ts` function for function. It did not move to `packages/shared` because the web's
  file was being changed by B6 at the same time. `demoWizard.sameAsWeb.test.ts` loads both
  files and fails when a sentence differs, when the web gains a sentence the phone neither
  shows nor lists as left out, or when the two answer differently for the same choices (every
  path through the questions, for today's server and for one that lists the beta fields).
  One sentence differs on purpose: "This phone already has a demo account:".
- **Two questions, not three.** The phone's "Start here" page exists for one kind of account
  only (a clinician while the anesthesia record is on), so "Yes" could open nothing for a
  triage visitor. S3, the fast path's tick box and the Profile box's link wait for B6's phone
  run (`LEFT_OUT_UNTIL_START_HERE`); the web asks three since its B6.
- **Continue** on the confirm card opens the panel and sends nothing. On a demo without
  `demo.entry` it enters at once, as before.
- **Field and specialty** are one row that reads "choose" and opens a sheet: the fields first
  (with "Beta" as a word), then the names of a field that has them. With one field the sheet
  names it and lists its names.
- **Returning visitor.** With a kept visitor id the panel asks `POST /api/demo/visitor` once.
  **Pick up where I left off** sends `resume`; a 410 falls back to the first screen with the
  server's sentence. **Start fresh** is the leave call (`letDemoVisitorGo`), then the local
  demo data is cleared without asking, as "Leave the demo" does, then the questions.
- **Same as last time** is kept in the app's plain store (MMKV), one entry per demo server,
  under `fl_demo_last_choice`: `role`, `adminRights`, `specialty`. Not in the Keychain, no id,
  no token. Offered only when the server does not know the phone and still offers the choices.
- **Offline at the panel** the profile is the cached one, the question about the visitor id
  gets no answer, and the panel shows the first screen with the questions. Entering then says
  "Couldn't reach the demo. Check your connection and try again."
- **Problems.** The wizard shows the server's own sentence for 400, 410, 429 and 503. The
  phone's entry route answers 500 with "Could not enter the demo", which is none of the five,
  so for a 500 the wizard shows "The demo could not be opened. Try again in a minute."
- **After entering** nothing changed: the same request, the same step before a sign-in
  finishes (`prepareSignIn`: another account's data is cleared, with a question when it holds
  unsent changes), the same visitor id handling.
- **The Profile box** shows on a demo whose profile has `demo.entry`, for a visitor's own
  account. The switch calls `POST /api/demo/me`, then `refreshRights()`. Seen on the simulator
  with the phone's own database read: 5 held charts without admin rights, 16 when read about
  30 seconds after switching on, 5 again when read 3 seconds after switching off, the two
  admin buckets gone, and no sign-in in between.
- **"This server has not been updated yet."** Every button, choice and link of the wizard is
  drawn disabled and nothing is asked; the two buttons of an older demo take the disabled
  label colour.
- **Small screens and large text.** A question scrolls to the top when the wizard moves to it.
  From a text scale of 1.6 on, the two buttons stand one above the other.
- **Back** is the wizard's own trail: the button and Android's Back go one screen back, and at
  the first screen Android's Back is the app's again. The sign-in screen is not in a
  navigator, so there is no iOS swipe to handle.
- **The other thread's phone files:** `LoginScreen.tsx` (the panel, the scroll, the entry from
  the wizard), `ServerChoiceScreen.tsx` (what Continue leads to), `ProfileScreenView.tsx` (the
  box, three lines), `DemoService.ts` (`startDemoFresh`), `AuthService.ts` (the fields sent,
  410, the server's sentence), `DemoDoctorEntry.tsx` (the disabled label). `demoVisitor.ts` is
  unchanged.
- **For B4 and B5:** nothing to do on the phone; a field appears when `entry.kinds` lists it
  (seen with a look-only server patch). **For B6's phone run:** add S3 to `demoWizard.ts`,
  take its words off `LEFT_OUT_UNTIL_START_HERE`, and set `WIZARD_QUESTIONS` to 3; the test
  then asks for the same count as the web.

### What the anesthesia kind built (31 Dec, `fix/demo-entry-anesthesia`)

Kyle (board answer): "when going down the surgical route it doesn't prompt you to select any
anesthesia specialties". The first part of B4: the kind and its seeded account. The richer
seed of the B4 row (a case in recovery, a planned one with a **Ready** assessment) is not built.

- **The kind:** `{ role: "anesthesia", label: "Clinician", field: "Anesthesia", beta: true,
  notFor: ["telehealth"] }` in `DEMO_KINDS` (`apps/web/lib/demo/info.ts`), with its guide
  (`/clinicians/anesthesia/`). No specialty list (D5: the field has one specialty of its own
  name), so no `specialty` is sent or taken.
- **Its seeded account:** Rana Barakat (`rana@demo.firstline.local`, `DEMO_ANESTHESIA_KEY` in
  `lib/demo/seed.ts`): an approved clinician, no admin, who holds `Anesthesia`, is Amman's
  anesthesia lead (the marker moved from Lina, an orthopedic surgeon) and a member of that mission,
  and sits on the care team (consulting) of Mahmoud Qasem (the signed sample case) and of
  Daniel (whose case of today's Amman list is running). `ROLE_TEMPLATE.anesthesia` in
  `lib/demo/visitors.ts` and `DEMO_TEMPLATE_EMAILS.anesthesia` in `@firstline/shared/demo` name
  her. Each visitor gets their own copy, in their own space, which takes over her places there;
  the copy holds `Anesthesia` because she does. `SEED_VERSION` `2026-12-31.2`.
- **The field stays off.** The Anesthesia field is not in use on the demo (T2 is not built, so
  D6's "the demo has all three in use" is not true yet). Holding it needs no field in use: the
  chart rule, the anesthesia record and the request notices read the held rows. Only a visitor
  who takes it off in Profile can't put it back. `readers.guard.test.ts` names her list as the one
  exception to "the seed gives only specialties of a field in use".
- **After Telehealth** the kind is not offered (`kindOfferedAfter` in
  `packages/shared/src/demo/entrySetup.ts`, read by the web's `offeredKinds`, the phone's copy and
  the server's `readDemoChoice`, which answers 400 for `anesthesia` with `setup: telehealth`).
  Picked before switching to Telehealth on the fast path, it is let go (`pickSetup(answers,
  setup, entry)`): the account type stays and the one field left is asked. "Same as last time"
  never offers it with a telehealth answer.
- **Words:** S2 asks the field (Orthopedics, Anesthesia `Beta`) as B2 built for two fields; the
  fast path lists the eight names under Orthopedics and then **Anesthesia (Beta)**. "Welcome
  back" says **Clinician · Anesthesia**: `accountWords` says a specialty that is the field's own
  name once (web and phone). Start here gives the copy the demo's anesthesia row.
- **Mental health** is not as easy: B5 needs its own made-up patient and a docs page, and the
  field is not in use for a surgical visitor either. Not added.

### Start here

**B6 on the web also brings back** what B2 left out: S3 as the third question, "Three short
questions" and "of 3" (`WIZARD_QUESTIONS` and `WORDS_CHANGED` in `demoEntry.ts`), the fast
path's tick box, and the "Start here" link in the Profile box.

Web: a card on the first page after entering, and **Start here** in Profile. Phone: a sheet, and a
row in Settings. Each step is a link into the app. The last line of each links to the guide on
docs.firstline.care.

| Kind | Steps (exact words) |
| --- | --- |
| Triage | 1. Open the Patient Dashboard and find a patient who is Not Cleared. 2. Give a patient a specialty and a priority. 3. Register a new made-up patient. · Guide: Triage |
| Clinician, orthopedics | 1. Open a patient in your specialty. 2. Write a note. 3. Open a chart outside your specialty: join the care team, or look for 24 hours with a reason (without admin rights). · Guide: Clinicians |
| Clinician, anesthesia `Beta`, on an organization's server | 1. Open a patient's chart and find the Anesthesia record bar. 2. Write the assessment before anesthesia. 3. Start a case. 4. The local anesthetic check is off until an admin picks a limit table. 5. Emergency manual. · Guide: Anesthesia record |
| Clinician, anesthesia `Beta`, in the demo | 1. Open the signed sample case and read the page. 2. Open the case that is running and add a reading. 3. Open the Theatre list and find "Asked for, no case yet". 4. Pick a limit table (Admin, with admin rights), then type a made-up local anesthetic dose to see the check. 5. Emergency manual. · Guide: Anesthesia record |
| Clinician, mental health `Beta` | 1. Open the made-up patient. 2. Read the notes and the visit. 3. Write a note. 4. Send the patient a message. · "Firstline has no mental-health forms yet. This shows what exists today. Statuses are still the surgical ones." · Guide: Mental health (beta) |
| With admin rights, added to any | Open the Admin dashboard and look at the list of users. · Guide: Admin |

Step 5 for anesthesia opens the manual on the phone. On the web it reads "The emergency manual is
in the phone app: a patient's chart, the Info tab, Emergency manual." Nothing of the manual's
content is quoted, listed or indexed anywhere (its licence; see the anesthesia plan, D19).

### What B6 built on the web (22 Dec, `feat/start-here-web`)

- **Files:** `apps/web/components/start-here/startHere.ts` (the steps, which kind an account
  gets, where each step leads; no React, so tests read it), `StartHereView.tsx` (the one
  component that draws every kind), `StartHereCard.tsx` (the card), `StartHereProfile.tsx` (the
  section in Profile), `useStartHere.ts` (what the signed-in account gets). No server file
  changed.
- **Where it shows.** In Profile: a closed section **Start here** for every triage and
  clinician account, on a demo and on an organization's server; it opens with its button or by
  the address `/my-profile#start-here`. As a card: on the Patient Dashboard, only on a demo,
  only for a visitor's own account, and only when the visitor asked for it at the entry. This
  is D19 ("it opens by itself only in the demo, when asked for"): an organization's server
  never shows the card, and its sign-in page and first page are drawn exactly as before.
- **Closing the card** is kept in the browser's `localStorage` under `fl_demo_start_here`: one
  word, `show` after an entry that asked for it, `closed` once it was closed; an entry that
  says no removes it. Nothing about it is sent. "Pick up where I left off" and "Same as last
  time" leave it as the browser has it.
- **The words.** The steps are this section's table, word for word; a test reads them out of
  this file. Added, which the plan does not have: one line per step about where the thing is
  in the app ("In the chart: Notes."), the words of each link ("Open a chart in your
  specialty"), "With admin rights" above the added step, and the sentences for a step that has
  nothing to open ("No patient is in your specialty right now.", "Every patient here is in
  your specialty or on your care team."). The title and the first line are the phone's
  ("Start here", "Where things are in this app. Reading this page charts nothing.").
- **Where the steps lead.** A page of the app the account may open: the Patient Dashboard,
  Create Patient, and the Admin Dashboard only with admin rights. On a demo the clinician's
  two chart steps open a made-up patient picked from the list the account already reads
  (`GET /api/patient`): the first in its specialty, and the first outside it whose care team
  the account is not on. That second chart asks before it opens (join, or a 24-hour look),
  which is what the step is about; with admin rights it opens at once and the step says so.
  With no such patient the step says so and links nothing. On an organization's server no
  step points at a patient, the list is never read for it, and the step about a made-up
  patient ("Register a new made-up patient.") is left out.
- **Which kind an account gets.** Triage by its account type. A clinician by the field of the
  first specialty it holds that belongs to a field (the built-in names, held together with
  `apps/web/lib/specialties/builtin.ts` by a test, until `fieldOf` exists, T2). The anesthesia
  rows and the mental-health row are built and tested with made-up accounts, and **nobody can
  see them yet**: a person can hold only a specialty of a field in use, and the demo's entry
  lists neither kind.
- **What decides the demo's anesthesia row:** the demo's own list of kinds
  (`demo.entry.kinds`). A kind joins that list together with its seeded account and patients
  (B4), so the row that names the seeded cases appears on that day and not before. Its links
  to those cases come with the seed. The mental-health row waits the same way (B5), and is
  shown on a demo only: its steps name the demo's made-up patient.
- **The web and the phone differ in one thing today.** The phone shows the anesthesia row to
  every Clinician account while the record is switched on (E1); the web shows it by field
  only. T5 makes the phone ask by field too.
- **Guides.** Triage, Clinicians, Anesthesia record and Admin point at pages the docs have
  (`/clinicians/triage/`, `/clinicians/doctor/`, `/clinicians/anesthesia/`, `/admin/`); a test
  looks for each page under `apps/docs/content/docs`. "Guide: Mental health (beta)" has no
  page yet, so no link is drawn for it. An address from `demo.entry.guides` is used only when
  it is on docs.firstline.care.
- **The wizard.** S3 is asked with nothing selected; "You come in as: …" and **Enter the
  demo** stand on it, and the second question ends with **Next**. The fast path has the tick
  box, where not ticked means no. `WORDS_CHANGED` is empty and `LEFT_OUT_UNTIL_START_HERE` is
  gone. The third answer is not a field of the sign-in.
- **For the phone run:** `startHere.ts` imports nothing of the web but the wizard's words and
  can move to the shared package; the phone needs its own way to pick a patient (its local
  list) and its own place to keep "closed".
- **The other thread's files:** under `apps/web/components`,
  `patient-dashboard/PatientDashboardClientWrapper.tsx` (the card, one element above the
  dashboard) and `user-profile/UserProfileView.tsx` (the section, three lines);
  `docs/features/demo-mode-contract.md` (section 7); and the docs pages
  `admin/beta-features.mdx` and `clinicians/anesthesia/index.mdx`.

## "Anesthesia wanted" on a patient

**Replaced by the request for anesthesia (Kyle, Q68). The tag is not built.** Asking for
anesthesia is a request of its own, with a person who answers for it and a history: see
[Is the request the lazy way out?](../anesthesia/round-2/README.md#is-the-request-the-lazy-way-out)
in the anesthesia record's second round, and its
[Phase 9](../anesthesia/round-2/phases/9-web-request-and-list.md). What follows is kept as the
record of what was planned.

| | |
| --- | --- |
| Who sets it | Triage, coordinators and admins, in the specialty picker like any specialty. A clinician on the patient's care team, with **Ask for anesthesia** on the chart's Anesthesia section. Whoever may add it may take it back |
| Who sees the patient because of it | Clinicians who hold `Anesthesia`: the chart opens by the specialty rule (D11). They get the specialty notice that exists (`apps/web/app/api/user/send-specialty-notification/route.ts`) |
| On the list | The specialty chip reads **Anesthesia wanted** |
| On the chart | In the Anesthesia section and the phone's Anesthesia bar: **Anesthesia wanted · Not answered yet**, then the newest assessment's line (**Ready** or not), then the case's status |
| Nobody holds Anesthesia | The patient shows in the "specialty without clinicians" view and triage gets that notice (F13). The request stays **Not answered yet** |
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
- **A seeded clinician** of that field to copy. Their kind stays "Not stated" until the
  mental-health kinds are confirmed by that organization.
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

## Seeds in a visitor's space

Since the other thread's step B, a demo visitor works on a copy of the seeded patients (a
"space"). A seed is seen by a visitor only if its rows are copied. What the two seed phases
need from that thread's `SPACE_TABLES` (`apps/web/lib/demo/spaces.ts`):

| Seeded thing | Tables | In `SPACE_TABLES` today |
| --- | --- | --- |
| Anesthesia cases (B4) | `surgical_cases`, `case_staff`, `case_events`, `case_doses`, `case_fluids`, `case_readings`, `case_checklist`, `case_controlled_drugs`, `anesthesia_assessments` | Yes, all nine |
| The mental-health patient (B5) | `patients`, `patient_encounters`, `notes`, `telegram_threads`, `telegram_messages`, `patient_care_team` | Yes |
| "Anesthesia wanted" and every patient's specialties | `patient_specialties` | **No.** It joins the list in the cutover (C1), in that thread's file, with its trigger from G3 |
| A seeded clinician per kind | `users`, `admins`, `user_settings`, `user_specialties` | Accounts are not copied by the list: `makeVisitorCopy` makes them. It writes the copy's specialties through `assign.ts` from the cutover on |

So B4 and B5 ask nothing new of the list. They do need, in `apps/web/lib/demo/visitors.ts`
and `packages/shared/src/demo/types.ts` (both that thread's): the new role words in
`ROLE_TEMPLATE` and `DEMO_TEMPLATE_EMAILS`, each with its seeded account, and that account's
care-team places, which decide what its visitors open without a prompt. A seed change needs a
new `SEED_VERSION`; spaces made from the older seed go with the reset that follows it.

## The remaining words (W4) and other languages

What still says "doctor" after W1 and W2, by where it goes. The phone has no translations of
its own and two exceptions left (the stored chat titles it compares). The web's list with every
string is the guard's own (`apps/web/lib/clinicianWord.allow.ts`); an entry leaves it in the
phase that changes its text.

| What | Where | New English | Phase |
| --- | --- | --- | --- |
| Messages to patients | `packages/shared/src/medications/prescription-message.ts`, `packages/shared/src/video-call/invite-message.ts`, `apps/web/utils/telegram/linkCodeMessages.ts`, `apps/web/utils/telegram/postRegistrationConfirmation.ts` | "your clinician" for "your doctor". Until W4 a patient reads "clinician" in the phone's share text for a video call and "doctor" in the invitation itself | W4 |
| Pages a patient opens | `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`, `apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts`, `apps/web/components/telegram-patient/aboutPage/NewPatientTranslations.ts` | The same; "Clinician Gender Preference" | W4 |
| The consent text | `packages/shared/src/legal-content/templates/patient.ts` | "my clinician and other staff at". Legal wording: the English changes, and the change is listed for Kyle to read before it ships | W4 |
| The prescription, for the patient | `packages/shared/src/medications/patient-rx-translations.ts` | "Prescriber", "Prescriber Information", "Specialty", "contact your clinician" | K4 |
| The prescription, for staff and the pharmacy | `apps/web/components/rxQrCode/PharmacyView.tsx`, `RxOrderDrawerView.tsx`, `MedOrderView.tsx`, `MedOrdersView.tsx`, `apps/web/lib/fhir/support.ts` | "Prescriber", with the kind (Q46) | K4 |
| The licence viewer | `apps/web/components/adminDashboard/MedicalLicenseModal.tsx` | "this person"; "Document" where the file need not be a licence (Q49) | K2 |
| Stored: the two group chat titles | `apps/web/lib/internal-messages-helpers.ts`, `packages/shared/src/messaging/groupChatTitles.ts` | Stored as "All Clinicians" and "All Triage and Clinicians" (D22) | C1 |
| Stored: exports | `apps/web/lib/admin/existingUsersCsv.ts`, `ExportPatientChartView.tsx` | "Specialties", "Clinician" | C1 |
| Stored: text sent to other systems | `apps/web/lib/fhir/notes/renderText.ts`; the note written in `apps/web/app/api/patient/care-team/route.ts` | "clinician". Records already written stay as written | W4 |
| The demo seed | `apps/web/lib/demo/seed.ts` | The notices; a made-up patient's own "Can a doctor see me?" stays | C1 |
| The demo entry card | `apps/web/components/demo/EnterDemoCard.tsx` | Replaced by the wizard | B2 |
| Stays | "Other doctor" (a provider type on an anesthesia case: a physician who is not an anesthesiologist); "Doctors and nurses named in imported files."; "speaker must be doctor or patient" (a request's two values, X2) | | |

**Other languages** (Arabic, Pashto, Farsi, Turkish, Urdu, Spanish, French; D34):

- W4 and K4 change the English and nothing else that ships.
- For each changed sentence the worker writes a proposal per language into
  `docs/features/specialties-and-demo-entry/translations-to-confirm.md`: the key, today's text,
  the proposed text, and "not confirmed". The app keeps today's text in that language until a
  named person has confirmed the line (a reader of the language preferred, the owner may
  confirm); then a small commit moves it into the code and names who confirmed it.
- A language whose word for "doctor" is also the everyday word for whoever treats you may be
  right as it is. The file says so per line instead of forcing a change.
- The printed prescription mixes the two for a while: English "Prescriber", another language's
  old heading. That is accepted, and the file lists it at the top.

### What W3 built (docs and site, 22 Dec, `docs/clinician-word-2`)

The user docs say "clinician" wherever they name the account type or the person the app calls
a clinician: 42 pages under `apps/docs/content/docs`, five illustration titles, and two dialogs
on the site that no page shows. The section "Clinicians" is "Staff guides"; the addresses under
`/clinicians/` stay, because the app, the demo's guides and other pages link to them. Two
headings on the users page changed with the app's own section names, so their anchors changed
too; the links to them inside the docs follow. Every label was checked against the code.

One addition that is not a word: the staff guide on opening a chart, and the roles table, now
name the 24-hour look that the join dialog offers.

What still says "doctor" in the docs, and why:

| What | Where | Why | Changes in |
| --- | --- | --- | --- |
| Pages a patient reads: "your doctor" | `patients/video-call.mdx`, `patients/prescription-link.mdx`, `patients/for-patients.mdx`, one sentence in `leadership/how-patients-reach-you.mdx` | They follow the patient's screens and messages, which say "doctor" today | W4, with the screens |
| The check command | `command-line/*`, `self-hosting/running-your-server.mdx`, the site's install transcript | `firstline doctor` and `--doctor` are a command's name | Never |
| File names, picture ids, page addresses | `doctor-specialties.ts`, `DoctorSpecialtyList`, `doctor-01-dashboard`, `/clinicians/doctor/` | Names, not words a reader is told | X1, X2 for the code; the addresses stay |
| The 2025 report's column | `about/changes-since-2025.mdx` | What the report said, in its words | Never |
| Labels the app still shows | **Doctor Info**, the **Dr.** field, "Attending Physician (from care team lead)" | The docs quote the screen | K4 |
| OpenEMR's people and groups | `openemr/import.mdx`, `openemr/index.mdx`, `openemr/it-admin-guide.mdx` | "Doctors and nurses named in imported files" stays (above); **Physicians** and **Clinicians** are OpenEMR's group names | Never |
| The site's made-up people and a patient's words | "Dr. Roberts", "Dr. Sarah", "Dr. Khalil Ahmed"; "Thank you doctor" | A made-up person's title in a mock screen; a patient speaking | Never |

Where the admin's medication table and the chart export name who prescribed, the docs now say
"prescriber", the word K4 gives those screens.

**Screenshots to retake** (the picture shows a word the app no longer shows; found by reading
the text of all 164 pictures by machine, so small or blurred text may have been missed):

| Picture | Page | What it still shows |
| --- | --- | --- |
| `start-01-choose-role` | `clinicians/getting-started.mdx` | The role "Doctor" |
| `doctor-01-dashboard` | `clinicians/doctor.mdx` | The column "Doctor" |
| `doctor-02-join-dialog` | `clinicians/doctor.mdx` | "You will be assigned as lead doctor for this patient"; check it shows the 24-hour look |
| `roles-01-join-care-team` | `leadership/roles.mdx` | The same dialog |
| `triage-03-no-doctors` | `clinicians/triage.mdx` | "No Doctors Available" and its two sentences |
| `notes-03-edit-history` | `clinicians/notes.mdx` | "(Doctor / surgeon)" after a name |
| `msg-04-staff-messages` | `clinicians/messaging.mdx` | The group "All Triage and Doctors" |
| `admin-01-dashboard-grid` | `admin/index.mdx` | "Create New Doctor, Triage, or…", "Existing Doctors & Triage", "Denied Doctors & Triage" |
| `running-01-admin-dashboard` | `leadership/running-firstline.mdx` | The same three tiles |
| `users-01-new-signups` | `admin/users.mdx` | "Doctor", "Doctor Specialty", "Show Doctor Specialty" |
| `roles-02-new-signups` | `leadership/roles.mdx` | The same screen |
| `users-02-admin-edit` | `admin/users.mdx` | The account type "Doctor" |
| `users-03-profile-request` | `admin/users.mdx` | "Doctor Specialty" |
| `notify-01-send-announcement` | `admin/notifications.mdx` | "Notify Doctors" |
| `clinops-02-care-team-conflict` | `admin/clinical.mdx` | "Select the lead doctor for this patient:" |

Pictures that show "doctor" or "Dr." as the app still does, to retake with their phase:
`clinops-01-medical-orders`, `rx-01-new-prescription`, `rx-02-export-drawer`,
`rx-03-unavailable-request`, `limits-01-rx-form`, `rxlink-02-access-code` and
`video-03-call-history` (K4); `patient-02-intake-form`, `patient-03-intake-terms` and
`patient-05-medicines-allergies` (W4). The slot `stats-01-doctor-vs-patient` has no picture
yet. The docs and the site carry no page in another language.

### What W4 built (22 Dec, `feat/patient-words`)

The English texts a patient reads say "your clinician". Eleven sentences changed:

| Where a patient meets it | Before | Now |
| --- | --- | --- |
| The video call invitation in their chat | Your doctor is ready for a video call. Tap the link below to join: | Your clinician is ready for a video call. Tap the link below to join: |
| A prescription cancelled by the prescriber | Your doctor has cancelled your prescription. Please do not take it to a pharmacy. | Your clinician has cancelled your prescription. Please do not take it to a pharmacy. |
| The same message, and the pharmacy's: last line | If you still need this medication, please contact your doctor. | If you still need this medication, please contact your clinician. |
| A wrong or expired link code | Invalid or expired code. Please ask your doctor for a new one. | Invalid or expired code. Please ask your clinician for a new one. |
| The video call page, before the call | Waiting for your doctor to join… | Waiting for your clinician to join… |
| The video call page, the other side dropped out | Your doctor has left the call. Waiting for them to return… | Your clinician has left the call. Waiting for them to return… |
| The video call page, the call was ended | Your doctor has ended the call | Your clinician has ended the call |
| The video call page, banner while notes are written | Notes are being written on the doctor's phone | Notes are being written on the clinician's phone |
| The video call page, the question about photos | May your doctor save photos? | May your clinician save photos? |
| The video call page, banner after a photo | Your doctor saved a photo from this call. | Your clinician saved a photo from this call. |
| The intake form | Doctor Gender Preference | Clinician Gender Preference |

The confirmation after the intake form and the page a new patient reads first never said
"doctor"; nothing changed there.

**Two sentences wait, in English too.** A patient agrees to each, and each answer is recorded
with a version of the wording that goes up when the wording changes:

- the patient agreement's fourth box, "I agree that my doctor and other staff at … may contact
  me …" (`packages/shared/src/legal-content/templates/patient.ts`; the version is
  `LEGAL_TEMPLATE_VERSION`, one word for the four built-in documents);
- the question before notes are written from a video call, "Your doctor's phone can write down
  what is said …" (`video-call-patient-translations.ts`; the version is `PROMPT_VERSION` in
  the route that records the answer).

Changing either makes nobody agree again: a patient ticks the agreement once, on the intake
form, and answers the call's question once per call; nothing compares a recorded version with
today's. Each change is prepared with its version going up and is not in the repo: Kyle reads
the wording first. Until then the video call page asks about "your doctor's phone" and later
shows "the clinician's phone" in its banner. An organization that published its own agreement
keeps its text either way, until an admin edits it.

**Other languages** keep today's text, word for word. The proposals are in
[translations-to-confirm.md](./translations-to-confirm.md): 91 lines, every one machine-written
and marked "not confirmed". `apps/web/lib/patientWords.test.ts` holds the English sentences,
holds the file to the app, and compares the nine files a patient reads in their own language
with the main branch: a text of another language may not be gone or changed unless the file
names who confirmed it.

**Text written for other systems** (wording only; no resource type, code, field or stored value):

| Text | Before | Now |
| --- | --- | --- |
| A call transcript, as exported and as sent to OpenEMR: its languages line | Languages: doctor en-US, patient ps-AF | Languages: clinician en-US, patient ps-AF |
| The same text: the speaker's label | [0:01] Doctor: … | [0:01] Clinician: … |
| The note on a care-team conflict that ends when a lead steps down | Resolved automatically when a doctor yielded lead. | Resolved automatically when a clinician yielded lead. |

- A system that reads the transcript's text could have been matching on the two strings of the
  first column. Neither is an identifier: the speaker kept with each segment is still the value
  `doctor`, and the label is made when the text is written out.
- A transcript already sent to OpenEMR is not sent again: a send goes by the note's change
  time, not by its text. A transcript read through the export after this change has the new
  words, whenever the call was.
- Conflict notes already written stay as written; nothing compares that note.

**Still "doctor" or "physician" after W4**, on purpose:

| Text | Why | Changes in |
| --- | --- | --- |
| The prescription page a patient opens (`patient-rx-translations.ts`) | The prescription's wording changes in one piece | K4 |
| "Hello, this is Dr. {name}." in the prescription text a clinician copies or shares | "Dr." goes with the kind Doctor | K4 |
| "Attending physician" in a procedure note's text, on screen and as exported | The form's own field label; not a word for the kind of account | Not scheduled |
| The speaker and canceller values `doctor` | Values the code stores and compares | X2 |

**The phone** bundles the two shared files. At its next build, the video call screen shows the
new invitation in its preview, sends it to the patient's chat and shares it. No phone file
changed.

**Docs:** the 20 lines W3 kept on the patient pages say "your clinician", and their quotes are
the new sentences. Pictures that now show an old label, for the next screenshot round:
`patient-02-intake-form` and `patient-05-medicines-allergies` ("Doctor Gender Preference").
`patient-03-intake-terms` shows the agreement and waits with it; `rxlink-02-access-code` waits
for K4. The three pictures of the patient's video call page have not been taken yet.

## Edge cases

Cases for kinds of care provider that this plan does not change are in the kinds proposal.

| Case | Handling | Phase |
| --- | --- | --- |
| **Specialties and the cutover** | | |
| An array holds a name that matches no specialty | It becomes a specialty of the field `unsorted`, retired: not offered, kept, matched by the chart rule as before (D32). T6 lets an admin map it | G3 |
| Two names differ only by case or outer spaces | One specialty (D3) | G3 |
| An array holds a blank or the same name twice | No row for the blank, one row for the double; `specialties_in_step()` compares the specialties and their order | G3 |
| A route is sent a name that is not in the catalogue | Refused from G5 on (`assign.ts` accepts catalogue names and names the person or patient already holds) | G5 |
| A person or patient is written while the copy and the chart rule both listen | One statement: the array, then the rows, then the chart rule once. The copy writes no row when the set of names did not change | G3, G4 |
| A demo visitor's copy is made between G3 and the cutover | The copied patient rows carry their arrays; the copy trigger fills the copy's holdings, in the copy's space | G3 |
| A restore of a backup made before G3 | The arrays are restored and the copy fills the rows | G3 |
| A restore of a backup made before the cutover, into a server after it | The restore turns arrays into rows and `Doctor` into `Clinician` | C1 |
| A web tab open during the cutover | Signed out at its next request (D28) | C1 |
| A profile request open during the cutover | Rewritten in place: the field and the word | C1 |
| A patient's specialties changed offline on two phones | Each sends the whole set; the later one wins, as with today's edit of the row | C2 |
| A phone changes a patient's specialties and the server refuses (the rule in `denySpecialtyChange`) | The local rows are put back from the server's and the person is told with the message that exists | C2 |
| A phone holds a `user_specialties` row for a person it does not hold | Nothing is shown for it | C2 |
| The cutover build is installed before the server is updated, or is pointed at a server that has not updated | "This server has not been updated yet." on the server and sign-in screens; nothing is signed in | G7 |
| An old build after the cutover | Signed out; the sentence on sign-in; nothing uploaded | G2, C1 |
| An organization hosting its own server updates across the cutover | The deploy applies it (D30). The update notes say: dump first, every phone updates, every phone downloads once, everyone signs in again | C1 |
| A field is switched off while people hold its specialties | Nobody loses anything; the names are no longer offered; the admin section shows how many hold them | T2 |
| A person holds two fields | Allowed (Q36). The first decides "Start here" and the first screens | T2 |
| A specialty is renamed or retired | One catalogue row changes; holders keep it; chart access unchanged | T6 |
| **Kinds** | | |
| An account from before K1 | "Not stated"; never prompted (Q48) | K1 |
| A student asks for a Clinician account | One document of their school's; the admin reads what the account can do and decides (Q49) | K2, K3 |
| A person with "Not stated" writes a prescription | Name and specialty, no kind, no "Dr." | K4 |
| A kind is changed after prescriptions were written | They keep the words printed that day (`prescriber_kind`) | K4 |
| **"Anesthesia wanted"** | | |
| A clinician not on the care team tries to ask for anesthesia | Refused with the existing message | A1 |
| The tag is removed after an assessment exists | The assessment stays; the line no longer says "wanted" | A1 |
| **The demo** | | |
| A demo request with a specialty for Triage, an unknown word, a list, a number | 400, nobody is signed in | B1, done |
| A visitor with admin rights edits or approves a seeded colleague's type or specialties | Refused; declining a seeded request works | B1, done |
| One visitor tries several kinds | Each is one more account in the visitor's one space: the same patients from each | B1, done |
| One of a visitor's accounts goes a day without use while another is used | That account goes, the space stays; asking for its kind again makes a new account in the same space | B1, done |
| A visitor switches admin rights off, then wants another account type | The box in Profile says to switch admin rights on first | B2, B3 |
| A visitor switches admin rights on the phone | The phone reads its rights from the server again; what it stored at sign-in is stale | B3 |
| The seeded running case gets old during the day | It starts 40 minutes before the reset that wrote it, and its age shows | B4 |
| **Words** | | |
| A sentence in a language nobody has confirmed | Keeps today's text (D34) | W4, K4 |
| Notices and log entries already stored with the word "doctor" | Left as written | C1 |
| Docs screenshots still show "Doctor" | Listed in W3 and retaken with the next screenshot round | W3 |

## Phases

One phase is one worker run: the code, its tests, and one look in a browser or simulator where
a person could see a difference. Every phase starts with `git fetch` and a merge of `main`,
reruns the suites it touches against the numbers of that day's `main`, and says which files of
the other thread it changed. "Pushed alone" means the lead merges it by itself and looks at the
deploy before the next one.

### Before the cutover

**G1 · `feat/account-type-helper` · shared and web**

- **After it:** nothing a person can see. Every "is this a clinician" in shared and web code
  asks one function, and the stored word is written in one file.
- **Files:** new `packages/shared/src/user/accountTypes.ts` with its test; the 190 lines in 100
  files of F24 (web and shared), among them the account-type checks in `apps/web/lib/auth.ts`
  and `apps/web/lib/mobileSession.ts`; a guard test beside `clinicianWord.guard.test.ts`; new
  `apps/web/scripts/access-snapshot.ts`; test files take the word from the constant.
- **Tests:** [Tests that prove it](#tests-that-prove-it): the unit tests, the guard, the access
  snapshot equal before and after. Web and shared suites.
- **Migration, sync rules:** none. **Auth:** the two session files change one line each; the
  lead reads those. **Phone build:** no.
- **Other thread's files:** `packages/shared/src/care-team/chart-access.ts` and `utils.ts`,
  `packages/shared/src/user/profileChanges.ts`, `apps/web/lib/admin/doctorSpecialtyCounts.ts`,
  `apps/web/lib/demo/visitors.ts`, the profile request routes: one comparison each, no rule
  changed.
- **Built (22 Dec, one run):**
  - `packages/shared/src/user/accountTypes.ts`: `CLINICIAN`, `TRIAGE`, `CLINICIAN_WORDS` (both
    words), `STORED_ACCOUNT_TYPES`, `StoredAccountType`, `isClinician()`, `isTriage()`,
    `isKnownAccountType()`, `isStoredAccountType()` (what a writer may be handed: today's two
    words) and `sessionAccountType()`. Shared and web code spell neither word any more.
  - The guard is `apps/web/lib/accountWords.guard.test.ts` with its list in
    `apps/web/lib/accountWords.allow.ts` (a file, a kind of use, an exact count, a reason). It
    reads tests too. It also holds `Triage` to the helper in source files.
  - What writers store is held by `apps/web/lib/accountWords.writers.test.ts` and, on a real
    database, `apps/web/lib/accountWords.db.test.ts`. The hard fact is the enum: the database
    refuses every word but its two.
  - D23 in TypeScript: the chart rule refuses a word it does not know with the reason
    `unknown-account-type`, whatever care-team row or look the account has; a session and the
    phone's sign-in answer show such a word as `Unknown` instead of `Triage`. No account type
    at all (a screen asking before its session has loaded) is answered as before; the server
    always has one. The words `Coordinator`, `Admin`, `Nurse` and `Evac`, which only lists in
    the code know, count as unknown: no account can hold them.
  - SQL built in TypeScript (`eq(users.accountType, CLINICIAN)`) compares with the one word of
    the day, because Postgres refuses a word its enum does not hold. It follows the constant.
  - Left for the cutover, each on the guard's list: the enum in `apps/web/db/schema/users.ts`,
    raw SQL in three database tests, the staff CSV's cell, the exported chart's row label.
  - Found and left: `AdminSignupToken.tsx` compares the account type with a lower-case word
    the server never sends, so its licence step never shows for an account an admin made.
  - **The access snapshot**, from `apps/web`, with `DATABASE_URL` pointing at the database:
    `bun scripts/access-snapshot.ts --out before.txt`, the change, the same with `after.txt`,
    then `diff <(grep -v '^#' before.txt) <(grep -v '^#' after.txt)`. One read-only
    transaction; ids, counts and digests, no names; the last line is a digest of the compared
    lines. `--summary` gives one line per account and group. A 24-hour look that ends between
    the two runs is a real difference.
  - **For G4:** the snapshot's `scope=` and `bucket` lines are the SQL side. For a word nobody
    knows they still say every chart; G4 turns that to none, and the snapshot of a scratch
    copy with such a word (add a value to the enum there) shows it. Its guard should read the
    live `.sql` files the way this one reads TypeScript.
  - **For G5:** `apps/web/lib/auth.ts` still filters a session's specialties by the compiled
    list (F36); G1 did not touch it.
  - **For G7:** the phone gets `Unknown` at sign-in for a word the server does not know, and
    `apps/mobile/src/utils/sessionUser.ts` already drops words outside its own list. Import
    from `@firstline/shared/user`; the names above are what the web uses.
  - **For C1:** the rename is `CLINICIAN` in the helper, the enum in the schema file, and the
    entries of the guard's list that say "cutover". `CLINICIAN_WORDS[0]` is what the guard
    looks for: after the rename it must look for both words until X1.

**G2 · `feat/data-shape` · server · pushed alone**

- **After it:** nothing changes for anyone: the server's number is 1. The pieces of
  [Old apps](#old-apps-a-clean-break) exist and are tested with the number forced to 2.
- **Files:** `DATA_SHAPE` in `packages/shared/src/user/dataShape.ts`;
  `apps/web/lib/sessionToken.ts` (the claim and the check); `apps/web/lib/mobileSession.ts`;
  the sign-in routes under `apps/web/app/api/auth/` and `enterDemoFromBody` in
  `apps/web/lib/demo/session.ts` (read the number, answer 426);
  `packages/shared/src/user/sessionEnd.ts` (the code `APP_TOO_OLD`); the organization profile
  (`packages/shared/src/org/types.ts`).
- **Tests:** a token with no number, with 1 and with 2 against a server at 1 and at 2; each
  sign-in route with no number and a lower one; the role-alone status pass of B1 unchanged at
  number 1.
- **Migration, sync rules:** none. **Auth:** yes: where every phone token is read.
  **Phone build:** no. **Other thread's files:** `sessionEnd.ts`, `lib/demo/session.ts`.
- **Built (22 Dec):**
  - **The number:** `DATA_SHAPE = 1` in `packages/shared/src/user/dataShape.ts`, with the
    sentence. The server reads it through `serverDataShape()` in `apps/web/lib/dataShape.ts`.
    It is a constant: no setting, environment variable or request changes it. Tests stand in
    another number through `forceServerDataShapeForTests`, which throws in a production
    process and is named by no other source file (a test holds both).
  - **What a token carries (differs from the table above):** the claim `ds` is the *server's*
    number at the moment of signing, not the app's. The app's number is only compared at
    sign-in and never written anywhere, so nothing a client sends ends up inside a signed
    token. For a user the two are the same: an app passes sign-in only when its number is at
    least the server's, and every session ends at the cutover either way. A newer build that
    signed in to a server not yet updated is signed out once when the server's number rises.
  - **The one check:** `readSessionToken` returns nothing for a token whose `ds` is below the
    server's. No claim, or one that is not a whole number of 1 or more, counts as 1, so tokens
    from before this keep working; lifetime (30 days), algorithm and secret are unchanged.
    It has two callers: the session check of every route (`lib/dal.ts`) and the check by
    token alone (`lib/sessionTokenAccount.ts`: the sync token refresh, the approval check,
    the passkey list). A guard test lists every file that verifies or decodes a signed token
    of any kind, so a new reader has to be looked at.
  - **Sign-in:** `mobile-login`, its second step and `enterDemoFromBody` read `dataShape`
    from the JSON body and answer 426 with the sentence and `APP_TOO_OLD` before anything
    else. Anything that is not a whole number of 1 or more counts as no number, which is 1:
    never an error, never a refusal while the server is at 1. A passkey sign-in ends in
    `mobile-login` (the passkey routes only hand out a five-minute proof), so they need no
    check of their own. The web's sign-in is not asked for a number.
  - **The 401:** `GET /api/user/{id}` (where a phone asks why its session ended) answers
    `code: "APP_TOO_OLD"`. The code is not a key of `SESSION_END_CODES` yet: the phone keeps
    one message per key, so the key joins with the phone's message in G7. A build without it
    signs out with "Your session has ended. Sign in again to continue.", and its next sign-in
    shows the sentence as the error under the form.
  - **The profile:** `/api/org/profile` ends with `dataShape`. The phone's profile reader
    copies the fields it knows and drops the rest.
  - **Does not stop:** an app changed to state a higher number (the cutover's routes refuse
    old-shape fields, C1); a sync token already issued, good for up to 24 hours (the key id
    change, C); a browser's cookie session, which is not asked for a number (D28 ends those).
  - **For G7:** send `dataShape: DATA_SHAPE` in the body of `mobile-login`, `verify-2fa` and
    `/api/demo/session` (the demo entry refuses any other new field); add `too_old` to
    `SESSION_END_CODES` with its message; read `dataShape` from the profile.
  - **For C1:** raise `DATA_SHAPE` to 2 in the same merge. Nothing else in this phase's
    files changes.

**G3 · `feat/specialty-tables-2` · server · one migration · pushed alone**

- **After it:** the four tables exist and are equal to the arrays at every moment. Nothing
  reads them.
- **From `origin/feat/specialty-tables`:** the schema file, the built-in rows, the backfill,
  `specialties_in_step()`, the backup and reset support, the report script and the tests of
  the forward direction. **Left behind:** the reverse direction, the loop guard, its tests.
- **New:** `id` and `demo_space` on the two holdings tables, the trigger that fills
  `demo_space` from the person or patient; the copy makes `unsorted` specialties (D32); the
  copy writes nothing when the set of names is unchanged.
- **Files:** `apps/web/db/schema/specialties.ts`, `apps/web/db/migrations/specialties.sql`
  (listed in `POST_BASELINE_FILES`) and the generated migration, `apps/web/lib/specialties/`,
  `apps/web/lib/backup/tables.ts` and `columnMaps.ts`, `apps/web/lib/demo/resetPlan.ts`,
  `apps/web/scripts/specialty-report.ts`.
- **Tests:** in step after the seed, a reset, a visitor's copy, a restore; no row of `users` or
  `patients` rewritten by the migration (`xmin` and the change time before and after, on a
  database `main` built); the publication untouched and a primary key on every new table; the
  other thread's chart and space groups unchanged; a fresh install and an upgrade.
- **Migration:** one, additive: the deploy applies it by itself. **Sync rules:** none (F21).
  **Auth:** none. **Phone build:** no. **Other thread's files:** none; its triggers on the same
  two columns run beside the copy, and a database test holds the order.
- **Built (22 Dec, one run):**
  - The SQL is `apps/web/db/migrations/specialties.sql` (15 functions, 10 triggers, the
    built-in rows, the backfill), word for word at the end of the generated migration and in
    `POST_BASELINE_FILES` after the chart rule's and the spaces' files. Code calls into it
    through `apps/web/lib/specialties/copy.ts`; `builtin.ts` names the built-in rows.
  - **One way by construction:** no statement of the file writes `users` or `patients`, and no
    trigger on the four tables does. The triggers on `users` and `patients` write the four
    tables; the triggers on the four tables write the four tables or nothing. There is no
    switch and no setting. `migration.test.ts` and `copy.db.test.ts` hold both halves.
  - **Names are compared as the chart rule's SQL compares them:** lower case, outer spaces,
    tabs and line ends ignored. A blank gets no row, a double one row. The unique index is on
    the md5 of the compared name, so a name of any length is kept and no write that worked
    before fails for its length.
  - **`unsorted` (D32):** the copy makes the specialty the moment a name needs it: key
    `unsorted:` and the md5 of the compared name, id worked out from that key, retired from the
    start, spelled as first seen. It is never removed when its last holder lets go (the demo
    reset alone forgets those nobody holds). Not in the plan before: when a specialty that is
    not `unsorted` arrives under such a name (the catalogue restored after the people, a later
    built-in row), the `unsorted` one makes way and its holders hold the arriving one.
  - **Rows:** `id` is worked out from the pair (`firstline:user_specialty:<user>:<specialty>`,
    md5, as uuid), `demo_space` comes from the person or patient; one trigger per table fills
    both on every insert and update, so a write cannot choose either. `position` is an
    integer, in the array's order. An account given its space later takes its rows along.
  - **Beside the chart rule:** the copy's five triggers on `users` and `patients` start with
    `a_specialties_`, so they fire before `chart_access_users` and `chart_access_patients`.
    A test puts probes between them and sees the rows, then the chart rule.
  - **Spaces:** `SPACE_TABLES` is untouched (the cutover's). Until then a visitor's copy gets
    its rows because the copied patients carry their arrays; rows go with their person or
    patient (cascade); the reset empties both tables, puts the kept spaces back (their rows are
    made as the patients land) and ends with `specialties_rebuild_holdings()` for the
    accounts it kept.
  - **Backups:** the catalogue is backed up (`unsorted` specialties included), the holdings
    are not; a restore ends with the rebuild. Both orders end the same.
  - **Counts for whoever runs a server:** `cd apps/web && DATABASE_URL=... bun
    scripts/specialty-report.ts` (read-only, counts only). The deploy gate prints one line
    after applying: whether tables and names agree.
  - **Measured on a scratch database:** the migration with 22,000 people and patients holding
    28,000 names: 1.2 s. A write of a patient's names costs about a tenth of a millisecond
    more; a write of another column costs nothing.
  - **Undo**, tested once on a copy of an upgraded database (no row of `users` or `patients`
    written, the release before reports "up to date", applying again works):

    ```sql
    BEGIN;
    DROP TRIGGER IF EXISTS a_specialties_copy_user_insert ON users;
    DROP TRIGGER IF EXISTS a_specialties_copy_user_update ON users;
    DROP TRIGGER IF EXISTS a_specialties_space_of_user ON users;
    DROP TRIGGER IF EXISTS a_specialties_copy_patient_insert ON patients;
    DROP TRIGGER IF EXISTS a_specialties_copy_patient_update ON patients;
    DROP TABLE IF EXISTS patient_specialties, user_specialties, specialties, specialty_fields;
    DROP FUNCTION IF EXISTS
      specialties_rebuild_holdings(), specialties_in_step(),
      specialties_name_arrived(), specialties_name_arrives(),
      specialties_fill_patient_row(), specialties_fill_user_row(),
      specialties_space_of_user(), specialties_copy_patient(), specialties_copy_user(),
      specialties_set_patient_rows(uuid, text[]), specialties_set_user_rows(uuid, text[]),
      specialties_keep_unmatched(text[]), specialty_ids(text[]),
      specialty_unsorted_id(text), specialty_names(text[]);
    DELETE FROM drizzle.__drizzle_migrations
     WHERE created_at = <"when" of the specialty tables entry in meta/_journal.json>;
    COMMIT;
    ```
  - **For G4:** when the chart rule's triggers move onto the two holdings tables, an array
    write reaches the chart rule through the rows; a write that leaves the same names changes
    no row and so fires nothing. A row's `demo_space` is its owner's at all times. The test
    "the chart rule and the demo's spaces do not name them" in `migration.test.ts` is G3's
    state and changes with G4. The reset and the visitor copy defer the chart rule
    (`withChartAccessDeferred`); the copy is not deferred.
  - **For G5:** until `assign.ts` checks names, an invented name written by any route becomes
    an `unsorted` specialty. `assign.ts` should offer and accept only specialties that are
    not retired.
  - **For C1:** drop the five `a_specialties_` triggers and the copy's functions
    (`specialties_copy_*`, `specialties_set_*_rows`, `specialties_keep_unmatched`,
    `specialties_name_arrive*`, `specialties_rebuild_holdings`, `specialties_in_step`); keep
    `specialties_fill_row` on both holdings tables. From then on the holdings are the data:
    they join the backup lists, `SPACE_TABLES` and the reset's own handling, and the rebuild
    at the end of a restore and of a reset goes.
  - **The `restore` group on `main`:** it fails because `patient_access` (the chart rule's
    table) is made again during a restore with a new random `id` each time, and
    `restoreStream.db.test.ts` compares every table of two restores and hides ids only for
    rows that carry `created_at`. Hiding that table's `id` the same way makes all 7 pass, on
    `main` and on this branch. The file is the backup thread's and the table the chart
    thread's, so G3 left both.

**G4 · `feat/chart-rule-on-tables` · server · one migration · pushed alone**

- **After it:** the database decides which charts a phone syncs from the tables and through
  the two helpers. Every account holds exactly the charts it held.
- **Files:** new `apps/web/db/migrations/account_words.sql` (`account_is_clinician`,
  `account_gets_every_chart`), listed before `chart_sync_scope.sql`; in `chart_sync_scope.sql`
  the three comparisons call them, the two `unnest` joins become a join of the holdings, and
  the triggers on the two array columns move to the holdings tables; the generated migration;
  a guard test over the live SQL files.
- **Tests:** the access snapshot before and after; the mutation run; "names overlap equals
  rows overlap"; the other thread's database groups with no line changed.
- **Migration:** one: functions and triggers replaced, no data. **Sync rules:** none.
  **Auth:** this is access: the lead reviews it alone. **Phone build:** no.
- **Other thread's files:** `chart_sync_scope.sql` is theirs. Agreed with that thread before
  it starts ([the note](#a-note-for-the-other-thread)).
- **Built (22 Dec):**
  - **The helpers:** `apps/web/db/migrations/account_words.sql`, first in line before
    `chart_sync_scope.sql` in `POST_BASELINE_FILES`. They take the stored word as text
    (`users.account_type::text`), so a word the enum does not have is compared like any other.
    `STABLE` and written in SQL: the planner puts their body into the caller, and a test holds
    that no index, stored column, constraint, view or policy is built on them.
  - **The three places** in `chart_sync_scope.sql`: the scope (`chart_sync_scope_for`), a
    clinician's charts (`doctors` in `chart_access_wanted`), a demo visitor's own account
    (`space_rows`). A word neither helper knows gets scope `chart` and no row, with or without
    a care team place, a shared specialty or a look; an admin of any word still gets every
    chart. No account has such a word (the enum has two), so nobody is touched: the access
    snapshot is the same file before and after.
  - **The match:** `pat_spec` and `doc_spec` read `patient_specialties` and
    `user_specialties`; two that hold the same `specialty_id` in the same space match. The
    space still comes from the person and the patient, not from the rows.
  - **The triggers:** the chart rule no longer listens to the two columns of names. On each
    table of rows it has three: rows added and rows removed (once per statement, one pass per
    person or patient among the rows), and a row moved to another owner or specialty (nothing
    does that). The rule's functions name neither column of names any more.
  - **The copy writes new rows first, then removes the ones no longer named** (two functions
    of `specialties.sql`). The chart rule looks after each of the two statements; in this
    order it never sees a pair without a specialty the pair keeps, so a chart that stays keeps
    its row (same id, never taken away and given back).
  - **The migration** replaces functions and triggers, makes the rows equal to the names
    (`specialties_rebuild_holdings()`, which writes nothing when they are) and ends with the
    chart rule's own `chart_access_refresh(NULL, NULL)` (which writes nothing when the rule
    gives what it gave). On a database `main` built and seeded, with two demo visitors and
    made-up names: no row of `users`, `patients`, `patient_access`, `sync_scope` or the rows
    is written (id, `xmin`, row hash), and a replication slot sees one change, the migration
    ledger's. A phone syncing during it sees nothing. With rows deleted by hand first, the
    migration puts them back and the charts are still the same. With a word nobody knows
    forced onto one account of a scratch copy, that account alone changes: its scope goes from
    `all` to `chart` (one row of `sync_scope`) and it loses the five shared buckets.

  Where matching names and matching rows could differ (one test each in
  `apps/web/lib/specialties/chartRule.db.test.ts`):

  | Case | Names (before) | Rows (now) | Same? |
  | --- | --- | --- | --- |
  | Case; outer spaces, tabs, line ends | Ignored: `lower(btrim(x, E' \t\r\n'))` | The copy keys a row by the md5 of the same expression | Yes |
  | Inner spaces, `&`, quotes, a backslash, `%`, `_` | Compared as written | The same | Yes |
  | Other white space (a no-break space, a vertical tab) | Not trimmed: another name | The same | Yes |
  | An empty or blank name | Matches nothing, not even a blank | No row | Yes |
  | No list, an empty list, a missing element | Match nothing | No row | Yes |
  | A name twice, in one spelling or two | One name | One row | Yes |
  | A name that matches no specialty | Matches by name | Its `unsorted` specialty, retired and still held; the rule does not look at `retired_at` | Yes |
  | Letters outside ASCII | `lower()` of this database | The same `lower()`, at the time the row was written | Yes, unless a database's locale were changed under its rows |
  | A very long name | Compared in full | By md5 | Yes |
  | Person and patient in different demo spaces | No match | No match (the space is read from the person and the patient) | Yes |
  | Rows that are not what the names say (written by hand; a restore before its last step) | Not affected | The rule follows the rows | **No**, until `specialties_rebuild_holdings()`. Nothing writes rows but the copy before the cutover; `specialties_in_step()` names them; the migration and every restore end with the rebuild |

  The order in which things fire for one write of a person's names (a patient's is the same,
  with `patients` and `patient_specialties`):

  1. The row of `users` is written.
  2. `a_specialties_copy_user_update` (or `_insert`), when the names differ: the copy.
     1. New rows are inserted. Before each: `specialties_fill_row` (its id and space). After
        the statement: `chart_access_user_specialties_added`, one pass of the chart rule for
        that person.
     2. Rows no longer named are deleted. After the statement:
        `chart_access_user_specialties_removed`, one pass, when a row went.
  3. `a_specialties_space_of_user`, when the space changed (no chart changes by it).
  4. `chart_access_users`, when the statement set `authorized`, `account_type`, `email` or
     `demo_space`, and on every new account.
  5. `space_of_user_rows` (the demo's spaces).

  All inside the statement that wrote the names: when it ends, both tables are right.

  What a write costs, on 20,000 patients and 40 clinicians (scratch database, one run each):

  | Write | Before | Now |
  | --- | --- | --- |
  | 20,000 patients given one more name, one statement | 26.1 s | 29.6 s |
  | 20,000 patients given other names (rows added and removed) | 27.4 s | 60.9 s |
  | 20,000 patients written with the names they have, in another spelling | 27.5 s | 2.2 s |
  | 20,000 patients, another column | 0.4 s | 0.5 s |
  | 1,000 new patients with two names | 1.4 s | 3.0 s |
  | A clinician's names written in another spelling | 1.3 s | 0.003 s |
  | A clinician who holds all 20,000 charts given one other name | 11.5 s | 19.0 s |
  | A new, already approved clinician whose names give all 21,000 charts | 0.3 s | 14.3 s |

  So: one pass more (about 1.5 ms per patient) when a write both adds and removes names and
  for a new patient with names, none at all when the names stay, and never more than two
  passes for the names of one person or patient however many names change. A pass for a
  *clinician* who already holds charts was slow before and is as slow now: its cost grows
  with the square of the charts that clinician holds (2 s at 8,000 charts, 14 s at 21,000,
  in `chart_access_refresh`, not changed here). A clinician whose names change now gets up
  to two passes, and a new account that is approved from its first moment gets a second one
  after its charts are there, which is the last row of the table. Signing up is not that
  case (the account is not approved yet, and approving it is one pass, as before). At a
  mission's size (2,000 charts) a pass takes about a tenth of a second.

  - **Undo**, tested once on a copy of an upgraded database (no row written; every function
    and trigger then equals a database built by the release before; that release reports "up
    to date"; applying again works). As one transaction:

    ```sql
    BEGIN;
    DROP TRIGGER IF EXISTS chart_access_user_specialties_added ON user_specialties;
    DROP TRIGGER IF EXISTS chart_access_user_specialties_removed ON user_specialties;
    DROP TRIGGER IF EXISTS chart_access_user_specialties_moved ON user_specialties;
    DROP TRIGGER IF EXISTS chart_access_patient_specialties_added ON patient_specialties;
    DROP TRIGGER IF EXISTS chart_access_patient_specialties_removed ON patient_specialties;
    DROP TRIGGER IF EXISTS chart_access_patient_specialties_moved ON patient_specialties;
    DROP FUNCTION IF EXISTS chart_access_on_user_specialties(),
      chart_access_on_user_specialties_moved(), chart_access_on_patient_specialties(),
      chart_access_on_patient_specialties_moved();
    -- The two files as they were in the release before this phase
    -- (git show <that release>:apps/web/db/migrations/<file>), in this order:
    \i chart_sync_scope.sql
    \i specialties.sql
    DROP FUNCTION IF EXISTS account_is_clinician(text), account_gets_every_chart(text, boolean);
    DELETE FROM drizzle.__drizzle_migrations
     WHERE created_at = <"when" of the chart rule entry in meta/_journal.json>;
    COMMIT;
    ```
  - **For G5:** a write of rows is followed by the chart rule at once, so `assign.ts` needs
    no call of its own. Write a person's or a patient's rows the way the copy does (new rows
    in one statement, then the removals), or a pair that keeps its chart through another
    specialty loses its row for a moment and gets a new one.
  - **For C1:** the chart rule already reads no column of names; drop the copy and its
    triggers and nothing here changes. `account_words.sql` already knows `Clinician`: the
    rename needs the enum value and the line of the baseline, which
    `chartRuleSql.test.ts` holds. The tests of `chartRule.db.test.ts` that run the released
    rule on names beside the new one (taken from the migration that last applied it) end with
    the two columns;
    the others stay.
  - **For the chart access thread:** `chart_sync_scope.sql` changed in these places only:
    the header, the three comparisons, `doctors`, `pats`, `pat_spec` and `doc_spec`, the
    column lists and comparisons of `chart_access_users` and `chart_access_patients`, and the
    new block for the two tables of rows. Two comments in `apps/web/db/schema/chartSync.ts`
    still describe the rule by the word and the triggers without the two tables.

**G5 · `feat/specialty-module-web` · server and web · two pushes (readers, then writers)**

- **After it:** nothing a person can see. Server code reads specialties through
  `apps/web/lib/specialties/read.ts` (from the tables) and writes them through `assign.ts`
  (still the array; the copy follows). `assign.ts` accepts catalogue names only.
- **Files:** the 51 and 19 server files and seven raw filters of F28;
  `applyCurrentAccountState` in `apps/web/lib/dal.ts`; the two filters of F36; the seed and
  `apps/web/lib/demo/visitors.ts`; a guard test: no file outside the module names
  `users.doctorSpecialty` or `patients.specialties`.
- **Tests:** web suite and every database group; the access snapshot; a before-and-after
  comparison of the answers of the list, search, chart, directory and statistics routes on a
  seeded database.
- **Migration, sync rules:** none. **Auth:** the session's read in `dal.ts`: the lead reads
  it. **Phone build:** no. **Other thread's files:** `lib/patient/chartAccessDb.ts`,
  `lib/demo/visitors.ts`, `lib/admin/doctorSpecialtyCounts.ts`, the profile request routes.
- **Built, the readers (22 Dec; the writers are the second push, G5b):**
  - **The module:** `apps/web/lib/specialties/read.ts`. For a select list:
    `personSpecialtyNames()`, `patientSpecialtyNames()`. For a filter:
    `personHoldsSpecialty(name)`, `patientHoldsSpecialty(name)`. For one person or patient:
    `specialtyNamesOfPerson()`, `specialtyNamesOfPatient()`. For queries that returned whole
    rows: `personRowColumns()`, `patientRowColumns()`, `extras: personSpecialtiesExtra()`, and
    `patientRowWithSpecialties()` for a row a writing statement handed back. Each is one
    statement; a list is a sub-select per row inside it. It only reads.
  - **Decided there, once:**
    - A name comes out as the catalogue spells it, each name once, no blank. The tables keep
      no spelling of their own, so a list that said `" trauma "` reads as `Trauma`; a made-up
      name reads as its first holder wrote it. "Holds this specialty" compares with the
      catalogue's name exactly.
    - "No list" and "an empty list" keep their difference (null and `[]`) by one test of the
      column, the only use of the two columns in the module. The cutover decides what both
      become.
  - **Where a person could see the first of these:** only for a list that is spelled
    otherwise than the catalogue, names a specialty twice or holds a blank. The apps' pickers
    write none of these. `bun scripts/specialty-report.ts` counts such lists ("lists that read
    differently"); 0 means nobody sees anything. Where it is not 0:
    - the name shown changes to the catalogue's: the patient list and search, a chart, the
      chart export, the staff directory, a profile and the settings, participants of staff
      messages, the admin's lists of people;
    - a filter by the catalogue's name now finds such a person or patient (it did not), and
      one by the old spelling no longer does: patient search, the staff directory, "who holds
      this specialty" for notices;
    - the statistics count them under the catalogue's name, a double once;
    - the staff message groups "Specialty: …" are made and joined by the catalogue's name.
  - **The answers script:** `apps/web/scripts/specialty-answers.ts --url <server> --out <file>`
    asks 223 questions as an admin, a triage account, a clinician and a demo visitor's
    clinician (892 answers) and writes status and body of each. On a seeded database with two
    demo visitors, lists that are null and empty, a made-up name held by people and patients
    and a retired specialty: the same file before and after, byte for byte, and the access
    snapshot the same file. With six lists spelled otherwise added: 124 answers differ, 90
    only in the spelling shown, 33 in what a filter finds or a statistic counts, 1 in a staff
    message group; no chart moves. Local and rehearsal servers only: its file holds chart data.
    `GET /api/internal-messages` makes a person's message groups on first use, so ask once
    before the run that is compared.
  - **F36:** `lib/auth.ts` keeps what the person holds in the catalogue (the account is read
    with `extras: personSpecialtiesExtra()` at sign-in, and `lib/webSessions.ts` does the same
    on every later use of the cookie). No answer of the server changes by it: the server
    never read the cookie's list (`lib/dal.ts` reads the account on every request). In the
    browser, a person who holds `Anesthesia`, `Mental health` or a made-up name now:
    - opens from the patient list, and sees on the chart page, a patient who holds the same
      specialty (the browser put its "ask to join" prompt over a chart the server had sent);
    - sees the specialty on the home page and in the settings;
    - has it as the specialty a new medication order or prescription is written under (a
      prescription is refused without one, so such a person could not write one on the web).
    The six screens that read the session's list are named in
    `apps/web/lib/specialties/webSession.test.ts`. The session's type still says the
    compiled list; the pickers (T3) change it.
  - **A write, then a read, in one request:** `PATCH /api/patient/[id]`, its triage form,
    `POST /api/patient`, publishing a draft, taking a case, the intake form, and
    `PATCH /api/user/[id]` answer with the names read from the rows after the writing
    statement. A row handed back by `returning()` still holds the list as written (the
    database copies it into the rows after that), hence `patientRowWithSpecialties()`.
  - **Whole rows:** 109 queries return whole rows of `users` or `patients`. The ones whose
    list went on to an answer or a decision were moved by hand (above); the others read no
    list. The guard cannot see this kind; the compiler will, the day the columns go.
  - **The guard:** `readers.guard.test.ts` with `readers.allow.ts`: the Drizzle fields, a
    relational query's column list, SQL text, and the field in a `.set()` or `.values()`.
    The allow-list holds the schema, two same-named columns on orders, the backup's column
    map, the two tools that compare lists with rows, and the writers; `WRITERS_FOR_G5B`
    names all fifteen files that write a list, which is G5b's work list.

  Cost on 20,000 patients and 414 people (scratch database; the statement alone, and the
  route end to end on a development server, median of several):

  | Question | Before | Now |
  | --- | --- | --- |
  | A page of the patient list, 500 rows | 0.1 ms; route 11 ms | 1.0 ms; route 13 ms |
  | Patient search, no filter, 30 rows | under 0.1 ms; route 8 ms | 0.2 ms; route 8 ms |
  | Search by a specialty a third hold | under 0.1 ms; route 8 ms | 0.4 ms; route 8 ms |
  | Search by a specialty nobody holds | 1.2 ms; route 9 ms | 13.6 ms; route 23 ms |
  | Every patient's list (the specialty statistics) | 1.2 ms; route 19 ms | 20.8 ms; route 44 ms |
  | The staff directory by specialty | 0.3 ms; route 8 ms | 0.6 ms; route 8 ms |

  The plans: the same scan of `patients` as before, with one index lookup in
  `patient_specialties` per row shown (`patient_specialties_pair_idx`); a filter is a semi
  join on the same index. No new index is needed.

  - **For G5b:** done, see below.
  - **For the cutover:** in the module, the two `CASE WHEN … IS NULL` tests go with the
    columns; decide then whether "no list" stays null. `scripts/access-snapshot.ts` and
    `scripts/specialty-report.ts` still read the lists, to compare them with the rows.
  - **For the other thread:** a left join that selects a whole table (`user: users`,
    `patient: patients`) answers `null` for a row whose first column is null, and the first
    column of both tables is `demo_space`. `GET /api/admin/management` so answers
    `user: null` for every admin outside a demo space, before and after this phase; the same
    shape is in three helpers of `lib/telegram-db-helpers.ts`. Not changed here.
- **Built, the writers (22 Dec, `feat/specialty-module-writers`):**
  - **The module:** `apps/web/lib/specialties/assign.ts`, with its rules apart from the
    database in `rules.ts`. Two steps: `checkPersonSpecialties()` /
    `checkPatientSpecialties()` read only and answer the list as it will be stored;
    `writePersonSpecialties()` / `writePatientSpecialties()` write a list that came out of
    a check and refuse any other. `assign…Specialties()` does both for someone who exists.
    It still writes the two columns; the copy and the chart rule follow inside the statement.
    At the cutover the two write functions change, their callers do not.
  - **The rule, which replaces the compiled list of eight (`checkStoredValue`):**
    - a name the person or patient **already holds may stay**, whatever it is (made-up,
      retired, of a field not in use), and any name can be taken off: nobody is locked out
      of a save by a name they had;
    - a name **not held yet must be offered**: in the catalogue, not retired, of a field in
      use, and for a patient one that goes on patients. On every server today that is the
      eight orthopedic names. `Anesthesia` and `Mental health` can be given once their field
      is switched on (T2); a demo's entry offers them once it has their accounts (B3);
    - names are matched as the database's copy matches them (`specialty_names()`: no case,
      no outer spaces, tabs or line ends) and stored as the catalogue spells them, each
      once, in the order sent, without blanks;
    - a person holds **at most two** (`MAX_DOCTOR_SPECIALTIES`), as the profile routes
      held it; sign-up and an admin's create-user took up to ten before and now take two.
      A longer list passes only when it adds nothing (someone who held three can take one
      off);
    - `inputCap.ts` stays the first, cheap refusal on sign-up and create-user. The check
      itself asks the catalogue about at most ten names not held yet, none longer than
      eighty characters; names already held do not count against that.
  - **One sentence for a refused name:**
    `"Knee" is not on this organization's list of specialties`, status 400, with
    `code: "SPECIALTY_NOT_ON_THE_LIST"` where the route had no specialty check before. The
    phone shows it in its sync sheet ("A patient change wasn't saved on the server: …") and
    puts the server's list back. The web's and the phone's pickers offer only names the
    check accepts, so their screens do not meet it today; where one did, that screen's own
    message for a failed save applies (no screen changed here).
  - **Who may write is decided where it was**, before the check is called; a refused
    caller gets the status and body of the release before, also when the request names a
    specialty the catalogue lacks (`writers.rights.db.test.ts`, written and passing before
    any write moved).

  | Route | Who may write a list (decided in the route) | A name outside the catalogue, before | Now |
  | --- | --- | --- | --- |
  | `POST /api/auth/signup` | anyone, for the account being made (it waits for approval) | stored | 400, the sentence |
  | `POST /api/admin/POST/create-user` | an admin (`403` otherwise) | stored | 400, the sentence |
  | `POST /api/admin-signup/confirm-account` | the holder of the account's unused invitation | stored | 400, the sentence |
  | `PATCH /api/user/[id]` | an admin for anyone; a person only takes names off their own | 400 `Unknown specialty: …` | 400, the sentence |
  | `POST /api/profile-update-requests` | a signed-in person, for themselves (a request, no write) | 400 `Unknown specialty: …` | 400, the sentence |
  | `PATCH /api/admin/profile-update-requests/[requestId]` | an admin | 422 `This request can't be applied: Unknown specialty: … Decline it instead.` | 422 with the sentence in the same frame |
  | `POST /api/patient` | a signed-in account | stored | 400, the sentence |
  | `PATCH /api/patient/[id]` | triage, coordinators and admins (`denySpecialtyChange`) | stored; a list that was not a list failed with 500 | 400, the sentence; 400 for what is not a list |
  | `PATCH /api/patient/[id]/triage` | the same | stored | 400, the sentence |
  | `POST /api/patient/drafts/publish` | the draft's owner | stored | 400, the sentence; the draft stays |
  | The demo entry (`lib/demo/visitors.ts`) | a visitor, one of the entry's closed choices, on their own copy | refused by the closed choice | the same, and the check behind it |

  - **The write and the chart rule:** a route writes the list first and the row's other
    fields after it, in one transaction (an admin's edit of a person, the patient form and
    the triage form now make two statements where they made one). A list equal to the stored
    one writes nothing. When the request ends the list, its rows, `patient_access` and
    `sync_scope` agree; a transaction that fails afterwards leaves all of them as they were
    (`assign.db.test.ts`).
  - **The same for names that exist:** `apps/web/scripts/specialty-writes.ts --url <server>
    --out <file>` performs each writing route once as a caller who may (16 writes) and
    records every answer and, for what it made, the list, the rows, the charts held and the
    sync scope. Before and after on copies of one seeded database: the same file.
    `specialty-answers.ts` (892 answers): the same file. The access snapshot: the same file.
    It writes: a throwaway copy on a local or rehearsal server that is not a demo.
  - **What still writes a list itself**, each named with its reason in `readers.allow.ts`
    (`WRITES_NOT_THROUGH_ASSIGN`) and held by `readers.guard.test.ts`: the demo seed (names
    from the compiled list; a test holds that each is a specialty of a field in use), a demo
    visitor's copy of seeded rows (whole rows), a restore (it puts back what a backup held,
    D32), and one repair script that only removes. The guard now also finds an object
    built up for a statement (`something.specialties = …`) and a table under a namespace.
  - **Phones:** a patient change and a profile change upload as the same routes. The eight
    names released builds can send all pass, as an array or (builds before the upload fix,
    for a new patient) as JSON text. A refusal is dropped from the phone's queue and shown
    in its sync sheet with the server's sentence. **For G7:** the phone's own check of a
    change request (`checkGatedValue` in `packages/shared/src/user/profileChanges.ts`)
    still compares with the compiled eight; it is not changed here. `code` tells this
    refusal from another 400.
  - **For T2:** switching a field on is all it takes for its names to be accepted
    (`specialty_fields.in_use`); nothing in a route names a field. **For the cutover:** the
    two write functions write rows instead of the column, and the seed, the visitor copy and
    the restore change with the columns.
  - **For the other thread:** `profileChangeRequests.test.ts` runs the routes on a fake
    database; it now gets the same rules through
    `lib/specialties/__fixtures__/assignOnAFakeDatabase.ts`, and one of its tests expects
    two writes of the person where it expected one.

**G6 · `feat/phone-specialty-queries` · phone**

- **After it:** nothing a person can see. Every local query that names one of the two columns
  goes through `apps/mobile/src/db/specialtySql.ts`, which still reads the columns.
- **Files:** the 32 phone files with local SQL (F28); a guard test: no other file names the two
  columns in SQL.
- **Tests:** jest and types; the simulator, online and offline: the list with its specialty
  filter, a chart, the staff list, Profile.
- **Migration, sync rules, auth:** none. **Phone build:** none of its own; it rides the
  cutover build. **Other thread's files:** its chart-on-phone helpers, one query each.
- **Built (22 Dec, one run):**
  - `apps/mobile/src/db/specialtySql.ts` is the one file whose SQL names
    `users.doctor_specialty`, `patients.specialties` or `patient_list.specialties`. It gives a
    caller the column for a select list, whole rows, "has a specialty", the specialty filter,
    the patient list rows and their select list (it wraps the shared builders), the list row
    the chart rule reads, and the specialty column of a new patient row. Each function returns
    the SQL that stood in its caller, so the queries the app runs are the same text as before.
    Its header is the contract the cutover keeps: a row's specialties come back in one result
    column as a JSON array of names in text, or NULL.
  - Fourteen files take their SQL from it (the module's header lists them with what each
    asks). F28 counted 32 phone files with local SQL among those that touch the columns; in 14
    the SQL itself named a column or took whole rows of the three tables. The guard reads
    every source file and finds no other, beyond its listed exceptions. Code that reads the
    value from a row is untouched, and the contract keeps the row's shape.
  - The phone writes one of the three columns locally in one place only: publishing a new
    patient (`hooks/usePatientDraftViewModel.ts`), now through `newPatientSpecialtyColumns()`.
    A change of a patient's specialties is a request to the server and comes back through sync;
    a person's own specialties go through the profile and request routes; a draft keeps its own
    column in the local-only `patient_drafts`.
  - How the filter matches today is written in the module's header and pinned by tests,
    because the cutover replaces it with a join: `LIKE` on the JSON text with the name between
    double quotes. So it ignores the case of ASCII letters, treats `%` and `_` in a name as
    wildcards, and never finds a name that holds a double quote or a backslash. The dashboard
    checks the parsed list again in memory, so only the patient search in Messages shows these
    edges. The 13 catalogue names hold none of these characters.
  - Tests: `src/db/__tests__/specialtySql.rows.test.ts` builds the three tables in SQLite
    (Node's own) with specialties of every awkward shape and runs each moved query beside the
    SQL it replaced, written out word for word: the same text, parameters and rows.
    `specialtySql.guard.test.ts` reads every source file and fails for SQL outside the module
    that names a column, for `SELECT *` over the three tables, for a direct import of the
    shared list builders and for the column's name as a value. Its allow-list
    (`src/testing/specialtySql.allow.ts`) has 11 entries with reasons: the local schema's five
    definitions, the upload path's two lines that say which columns hold JSON, and four queries
    whose rows nobody reads. Seven of them are marked CUTOVER: they are the rest of C2's phone
    list after the module itself.
  - Other thread's files touched, each a query's text replaced by a call:
    `hooks/usePatients.ts`, `hooks/useMessagePatientSearch.ts`,
    `components/messages/PatientCardMessage.tsx`, `PatientDetailBottomSheet.tsx`,
    `PatientSearchModal.tsx`, `components/patient-chart/ChartLookBanner.tsx`.
  - Seen on the simulator (iPhone 18 Pro, a local demo stack, made-up patients): the base's
    JavaScript and the branch's in the same built app, each on a clean install with a new demo
    visit, through the same scripted steps, as the demo's clinician and as its admin. Online
    46 steps, and 43 with nothing answering (web server stopped, sync container off the
    network, both ports refusing before and after each pass; the admin's pass after a cold
    start). The steps: the list with each of the eight specialty filters and "Unassigned
    Specialty Only", patients with two specialties, a chart in the clinician's specialty and
    one outside it (the notice and the join-or-look sheet), Profile and a specialty change
    request, the send-patient sheet, the staff directory, the patient search in Messages with a
    specialty filter, the admin changing a patient's specialties and the list following, the
    admin's three staff lists and Statistics, a new patient with a specialty and the list
    following. What each screen says was the same in every step, compared as text from the
    accessibility tree, and by pixels where a screen holds still. The new patient reached the
    server with the same value from both.
  - One thing differed between the two visits and does not come from the code: the order of
    bars with equal counts in Statistics' "Patient Specialty Spread". The base's JavaScript put
    over the branch's local data shows the branch's order. That query has no `ORDER BY`, so
    ties follow the order in which rows arrived on the phone; the cutover's join can reorder
    them again and should say so or sort.
  - Not seen, tests only: names with a quote, `%`, `_`, a backslash or letters outside ASCII
    (the catalogue has none); the patient card in staff chat and its sheet; the 24-hour look
    banner; a small iPhone, dark mode, Android.
  - For C2: change `specialtySql.ts`, then the seven CUTOVER entries of the allow-list (local
    schema, upload path). Decide the filter's edges listed above: after the join the patient
    search in Messages matches a name exactly. `hooks/useAvailableSpecialties.ts` also holds
    the stored account word (`account_type = 'Doctor'`), which is G7's.

**G7 · `feat/phone-account-word` · phone (after G1 and G2)**

- **After it:** the phone asks `isClinician()` everywhere, sends its data shape when it signs
  in, and has the two sentences: "This server has not been updated yet." and a full screen for
  `APP_TOO_OLD`.
- **Files:** the 43 lines in 28 files of F24; `apps/mobile/src/utils/sessionUser.ts`;
  `apps/mobile/src/services/AuthService.ts` and the demo entry; `sessionEnded.ts`; a guard test
  beside W2's, and W2's stored-values test takes the word from the constant.
- **Tests:** jest and types; the simulator against a local server at shape 1 (signs in) and one
  forced to 2 (the sentence), and a build forced to 2 against a server at 1.
- **Migration, sync rules:** none. **Auth:** the phone's session handling. **Phone build:**
  rides the cutover build. **Other thread's files:** `sessionEnded.ts`, the demo panel.
- **Built (22 Dec, one run):**
  - **The word.** No phone file compares an account type with a written word. Code asks
    `isClinician()` or `isTriage()` and writes `CLINICIAN` or `TRIAGE`; two account types are
    compared through `sameAccountKind()` (`apps/mobile/src/utils/accountKind.ts`); local SQL
    takes its condition from `apps/mobile/src/db/accountTypeSql.ts`, which matches a clinician
    stored as `Doctor` and as `Clinician`. Two local queries compare the column (the
    specialties approved clinicians hold, the admin's two counts); every other query hands the
    row back with its word and the code asks the helper.
  - **Sent values are unchanged**: sign-up, an admin creating an account, a request to change
    the type and a switch of the type send the constant, which is the word the server stores;
    the demo's clinician entry sends a demo role. `accountWords.sent.test.tsx` runs each sender
    and reads the stored word from the server's schema file.
  - **The guard** (`src/config/__tests__/accountWords.guard.test.ts`, beside W2's) reads every
    phone file, tests included, and fails for a stored word spelled outside the shared helper:
    as a value, built from parts, as a name, quoted in SQL, in a pattern, or in another
    capitalisation beside an account type. Nine exceptions with a reason and an exact count
    (`src/testing/accountWords.allow.ts`): four texts people read that are the word "Triage",
    W2's scanner of the read word and its test, and a demo role in a test. None is a
    comparison. Its blind spot is the scanner's own: a word that reaches a comparison from a
    variable it cannot follow (a server answer, a key of an object built elsewhere).
  - **D23 on the phone.** The session keeps `Unknown` for a word it does not know, where it
    kept the type it held before; and the chart rule is never asked with no account type. What
    changes, for an account that is not an admin: with an unknown word it loses what a
    clinician has (the dashboard's status and priority choices, Add on the Meds tab, adding to
    an anesthesia record, the 24-hour look, the clinician's Start here page) where it used to
    keep them until the next sign-in; with a missing or empty type the patient list's open
    icon, the patient card in staff chat and its sheet, and the look banner no longer open a
    chart, where the shared rule opened every chart. No account has such a type today, and
    the server's session has said `Unknown` for an unknown word since G1.
  - **The data shape.** The phone states its number with a password or passkey sign-in and
    with the second step of a two-step sign-in, always: those routes ignore a field they do
    not know. With the demo entry it states the number only when the server's profile carries
    one, because a demo from before the number answers 400 to an unknown field; if such a
    request is answered "too old", the server knows the field and the request goes once more
    with it. A profile without the number counts as 1; no profile at all decides nothing.
  - **The two sentences**, English only (the phone has no translations of its own; for the
    languages file): "This server has not been updated yet." (the server's card, the sign-in
    form, above the demo's entries; nothing signs in) and "This app is too old for this
    server. Update the app." (the server's own sentence, `APP_TOO_OLD_MESSAGE`). The screen's
    one action reads "Use another server".
  - **The full screen** (`screens/AppTooOldScreen.tsx`, plain React Native) stands in place of
    the sign-in form while the server the app points at said "too old" to a request of this
    run, or its profile states a higher number. Nothing on it signs in, asks again or can be
    dismissed. The session ends once, through the path every ended session takes, without the
    alert. `too_old` is a key of `SESSION_END_CODES` in shared, with the phone's message.
  - **No loop.** An upload or a sync token refresh refused as not signed in asks for one check
    of the session (at most one every 30 seconds). By the code before, the sync SDK sent a
    refused change again until some other request noticed the ended session; that was not
    measured. The token refresh's line has no test (jest cannot load the file's late import).
  - **Local data, and where this differs from the plan.** The plan says an edit made on an old
    build and not yet sent is lost with that build's sign-out. The phone does what it does for
    every session the server ends: it closes the local database and keeps it. On the simulator
    a change queued when the server went to 2 was refused once, stayed on the phone, and went
    up after the same person signed in again to a server that took the app. After the real
    cutover that would be an old-shape row sent by the updated app: C2 decides whether the
    cutover build clears the queue on its first start, or the routes refuse such a row.
  - **Seen on the simulator** (iPhone 18 Pro, a local demo stack, made-up patients; pictures
    and reports in the lead's folder `shots-g7`):
    - Nothing changes today: the base's JavaScript and the branch's, each on a clean install,
      through the same 59 scripted steps online: a password sign-in, the demo's two entries,
      Home, the list with every specialty filter, a chart inside and outside the specialty,
      the Meds tab and the prescription form, Profile and a change request, the staff pickers,
      the admin's lists, Statistics and a new patient, and a case started by the triage admin
      ("Only clinicians can add to an anesthesia record. This account can read it."). 57 steps
      say the same. Two differ and come from the visit's data, not the code: two sign-ups
      seeded in the same second sort by their printed time (the base's JavaScript on the
      branch's data shows the branch's order), and a made-up date fell on the other side of
      midnight.
    - A stored `Clinician`: on the scratch database the enum got the value and two shared
      accounts and the visitor's own clinician were stored as `Clinician`, beside three
      stored as `Doctor`; the dev server's session was patched, for the look only, to say the
      row's own word, as it will after the cutover. The same 59 steps say the same as with
      `Doctor`: the list, the charts, prescribing, the staff pickers, Profile ("Clinician"),
      the admin's list (Clinicians 5) and Statistics (Clinicians 6, from local SQL). A
      clinician stored as `Clinician` started a case and the server held it.
    - The data shape: app 1 and server 1 signs in, and the three sign-ins each stated 1.
      Server forced to 2: from the demo entry and from a password sign-in, one request (426)
      and the full screen; from an open session with a change being sent, two requests in two
      and a half minutes (the refused upload, one check of the session) and the full screen;
      a cold start shows it at once. App forced to 2 against a server at 1: the sentence in
      the three places, and no sign-in request left the phone. A server from before the
      number: the demo entry and a password sign-in both work.
  - **Not seen, tests only:** an account of an unknown or missing type; the second step of a
    two-step sign-in and a passkey; the demo entry's one repeat. **Neither seen nor tested:**
    a sync token refresh refused; Android, a small iPhone, dark mode.
  - **Other thread's files touched:** `utils/sessionEnded.ts` (the message for `too_old`, and
    which reason has its own screen), `utils/sessionUser.ts` (`Unknown` kept; the type the
    rules are asked with), `contexts/AuthContext.tsx` (no alert for `too_old`; one check when
    the profile's number rises), `types/session.ts`, `services/AuthService.ts`,
    `screens/LoginScreen.tsx` and `components/org/ServerConfirmCard.tsx` (the number, the two
    sentences, the demo entry given the server's profile), `utils/orgProfile.ts` (the profile's
    number), `App.tsx` (the full screen), `hooks/useChartAccess.ts`,
    `navigation/MainNavigator.tsx` and `components/patient-chart/RequestChartAccessSheet.tsx`
    (the helper), and in the upload path `PowerSyncService.ts`, `uploadRoutes.ts`,
    `uploadOutcome.ts` and three upload files (a retry says which status asked for it).
  - **For C1 and C2:** change `CLINICIAN` in the shared helper and nothing on the phone
    changes with it but the nine listed exceptions' counts. The phone already reads both
    words. `DATA_SHAPE` 2 reaches the phone through the same shared constant. Decide the
    queued-change question above.

**K1 · `feat/provider-kinds` · server · one migration · pushed alone**

- **After it:** an account can carry a kind and a stage. Sign-up, the user route, admin
  create-user and profile requests accept and check them; nothing asks yet, so everyone reads
  "Not stated".
- **Files:** as the kinds proposal's K1 (the table with built-in rows, the three columns on
  `users`, `prescriber_kind` on the two order tables, the routes, the profile log, backup and
  demo lists, the seed). Built-in rows beyond the first six **need a clinician** named in the
  commit.
- **Tests:** the routes with each kind, stage and wrong shape; a kind never read by a chart
  function (a guard over `chart_sync_scope.sql` and `packages/shared/src/care-team/`).
- **Migration:** one, additive. **Sync rules:** none until the cutover (D29). **Auth:** none.
  **Phone build:** no. **Other thread's files:** `packages/shared/src/user/profileChanges.ts`
  and the profile request routes (two more gated fields).
- **Built (22 Dec, `feat/provider-kinds`):**
  - **The catalogue:** `provider_kinds`, with the first six rows of the proposal and no more,
    written by `apps/web/db/migrations/provider_kinds.sql` under ids worked out from their
    keys (`apps/web/lib/providerKinds/builtin.ts` lists the same rows for code; a test holds
    the two together): `doctor`, `clinical_officer`, `nurse`, `midwife`, `pharmacist`, and
    `nurse_anesthetist`, which belongs to the Anesthesia field and is offered only while the
    organization uses that field (on a new server: not yet). "Dr." goes with `doctor` alone
    (`providerKindTakesDr()`; nothing writes a title from it yet, K4 does).
  - **Not rows yet:** `other` (with a typed profession) and `not_health` (for triage
    accounts). Neither is a clinical name, but the brief for this phase was the first six
    only. Until `other` is a row no account can hold a typed profession, and a triage account
    is offered the same kinds as a clinician. K2 adds both with the screens that ask.
  - **On an account:** `users.provider_kind_id`, `provider_kind_other`, `training_stage`
    (`qualified`, `in_training`, `student`). All empty is "Not stated". The database itself
    refuses a stage or a typed profession without a kind, and a stage it does not know.
    `rx_orders.prescriber_kind` and `med_orders.prescriber_kind` exist and stay empty: no
    route writes them before K4.
  - **Who may set a kind and a stage** (one test per row,
    `apps/web/lib/providerKinds/providerKinds.db.test.ts`):

    | Route | Who | What happens |
    | --- | --- | --- |
    | `POST /api/auth/signup` | The person, for the account they make | Stored with the account, which waits for an admin: approving the account accepts what it states |
    | `POST /api/admin/POST/create-user` | An admin | Stored with the account. Anyone else: refused as before |
    | `PATCH /api/user/{id}` | An admin, for anyone and for themself | Stored, written to the profile log as an admin's change, and the person's open requests for it close |
    | `PATCH /api/user/{id}` | Anyone else, also for their own account | 403 with `ADMIN_APPROVAL_REQUIRED` and the fields, as for the account type; nothing in the same save is written. They may not take their own kind away either |
    | `POST /api/profile-update-requests` | Anyone, for their own account | A request (`providerKind` with `{ kind, stage }`, or `trainingStage` with the stage); the account does not change |
    | `PATCH /api/admin/profile-update-requests/{id}` | An admin | Approve: checked again, stored, logged. Decline: nothing changes |

    An invited person who confirms their account is not asked (the admin who made the account
    may have said). Existing accounts are never asked (Q48).
  - **The rules** (`decideProviderKind` in `packages/shared/src/user/providerKinds.ts`, read
    by the server through `apps/web/lib/providerKinds/statement.ts`): a kind not held yet
    must be in the catalogue, not retired, of a field in use, and offered to this type of
    account; a kind comes with its stage and a stage needs a kind; taking the kind away takes
    the stage with it; a typed profession goes only with `other`. A kind someone **holds**
    stays when it is no longer offered, its stage can still change, and an admin can take it
    away. Students and people in training can be clinicians (Q49): the stage is a label too.
  - **Wrong shapes:** each is answered 400 with `code: "PROVIDER_KIND_REFUSED"` and one
    sentence, and nothing is written, not the other fields of the save either. An approval of
    a request that can no longer be applied answers 422 and leaves it open to decline.
  - **Every request that exists is answered as before.** A body without the three fields
    reads and changes nothing. On the clean database `main` built, upgraded by this phase's
    migration, 854 of 892 recorded answers are the same bytes; the other 38 differ by new
    empty fields only: `GET /api/user/{id}` (13 answers; `providerKind`, `providerKindOther`,
    `trainingStage`), the chart export (24; `prescriberKind` on each order) and
    `GET /api/admin/management` (1; the three columns on each whole row of a person). The
    access snapshot is the same file, also after the write script.
  - **The migration** adds the table, the six rows, the five columns without a default, three
    checks and one link on `users`, and two values to the request field's list. On a copy of
    the database `main` built: every row of `users`, `rx_orders` and `med_orders` keeps its
    id, `xmin`, `ctid`, `updated_at` and a hash over the columns it had; each table keeps its
    file on disk; a second apply does nothing; a fresh install and an upgrade end with the
    same columns, constraints and rows. What a sync service is sent: the six new rows of a
    table no rule names.
  - **Sync:** no rule changed, and none selects `users` or an order table with `*`: each
    names its columns, so no phone is sent a new column before the cutover adds it. One
    thing does reach phones: a **request** for one of the two new fields is a row of a table
    admins' phones already hold. A released build shows such a row with the field's name as
    stored (`providerKind`) and the value as text (`{"kind":"nurse","stage":"student"}`), and
    can approve or decline it through the server. No such row exists until a screen asks (K2).
  - **Backup, restore, reset:** the catalogue is in every server backup and lands before the
    people; choosing the people brings it. A restore never empties it: `users` points at it,
    so `TRUNCATE … CASCADE` there would empty the accounts (the same reason
    `provider_kinds.field_id` is not a foreign key: a restore of the specialty catalogue
    would cascade through it). A backup from before this phase restores as it did; over a
    server it leaves what people state, on a new server everyone reads "Not stated". A demo
    reset keeps the six rows unwritten.
  - **The demo:** seeded staff state a kind (the surgeons `doctor`, one of them in training;
    a triage nurse; the account that waits for approval is a student), and a visitor with
    admin rights cannot change it. A visitor's own account states nothing, whichever seeded
    account it copies: the entry does not ask. The proposal's "one non-physician anesthesia
    provider" is not seeded: no seeded account works in anesthesia yet (T2).
  - **The guard** (`apps/web/lib/providerKinds/label.guard.test.ts`): the files that decide
    who opens a chart, what a phone is sent, who prescribes, who adds to an anesthesia
    record, who is signed in and what a demo allows never name a kind or a stage, comments
    included; no SQL file does but the two of this phase; every other file that names one is
    on a list with what it does with it. The same file holds that nothing this phase adds
    says that anyone was checked.
  - **For K2:** a route that lists the kinds a form may offer (the proposal puts it on the
    public organization profile); the rows `other` and `not_health`; the phone's and the
    web's forms can call `decideProviderKind` themselves, so they never offer what the server
    refuses. **For K3:** a log entry and a request keep a kind by its key
    (`{ kind, stage }`); `describeGatedValue` reads "nurse, in training" from it, and a
    screen that has the catalogue should show the name. **For K4:** write
    `prescriber_kind` beside `doctor_specialty`; the anonymous chart export empties the
    prescriber's name and must empty this too (it exports whole order rows). **For the
    cutover:** the kind's name "Doctor" is not the stored account word: the rename leaves
    `provider_kinds` and `builtin.ts` alone (both word guards list it as an exception).
  - **The other thread's files:** `packages/shared/src/user/profileChanges.ts` and
    `profileLog.ts` (a log line's label and text for the two fields;
    `ADMIN_GATED_PROFILE_FIELDS` is unchanged, so the request dialog and sheet offer what
    they offered), `apps/web/lib/profile/adminGatedChanges.ts` (the type of a field a log
    entry names), `apps/web/lib/profileUpdateHelpers.ts` (the two names in a notice), the two
    profile request routes and `apps/web/app/api/user/[id]/route.ts`,
    `apps/web/lib/demo/visitors.ts` (three lines), `resetPlan.ts`, the backup lists and
    `restoreService.ts`. No test of theirs changed. Three assertions of this plan's own
    earlier phases were extended, each for a word that means something else here: the kind's
    name "Doctor" in `provider_kinds.sql` and `builtin.ts` (the two word guards' lists, and
    `chartRuleSql.test.ts`), and the check on `provider_kinds.audience`, whose values
    `clinician` and `triage` are not account types (`chartRule.db.test.ts`).

### The cutover

**C1 · `feat/cutover` · server, sync rules and web · the one migration**

- **After it:** [The end state](#the-end-state).
- **Files:** the list under
  [The cutover: one merge](#the-cutover-one-merge-of-featcutover), items 1 to 4 and 6;
  `apps/web/scripts/cutover-down.sql`; `PUT /api/patient/{id}/specialties`; the update notes in
  `apps/docs/content/docs/self-hosting/updating.mdx`; the Go test's word.
- **First push, within the first hour:** the new sync rules and the schema names, so C2 can
  start from them; and the rules started once on the local sync service, because nobody has
  run these queries there yet ([Could not find out](#could-not-find-out)).
- **Tests:** the rehearsal list, run by the worker first and by the lead again.
- **Migration:** one, with the allow marker. **Sync rules:** yes: the one download.
  **Auth:** every session ends; the sync key id changes. **Phone build:** C2, the same merge.
- **Other thread's files:** `sync-rules.yaml`, `chart_sync_scope.sql`, `lib/demo/spaces.ts`
  (`SPACE_TABLES`), `lib/demo/visitors.ts`, `spaceSyncRules.test.ts` and `chartSyncRules.test.ts`
  (their column lists). That thread lands nothing while it is open.

**C2 · `feat/cutover-phone`, from C1's first push · phone**

- **After it:** the build that reads the new shape: the local schema with the four tables and
  `provider_kinds`, `specialtySql.ts` joining them, a patient's specialties written locally and
  sent as one request, `DATA_SHAPE` 2, the word, the renamed columns.
- **Tests:** jest and types (W2's stored-values test now holds the new names); two simulators
  against C1's stack: offline lists, an offline
  change of a patient's specialties sent later, a refused change, the staff list, a
  prescription. The old build against the same stack.
- **Phone build:** yes: archived and uploaded before the merge
  ([The day](#the-day)). The lead merges C2 into `feat/cutover` and pushes one merge.

### After the cutover

| Phase | Branch | After it | Files (main ones) | Migration · rules · auth | Phone build | Other thread's files |
| --- | --- | --- | --- | --- | --- | --- |
| K2 | `feat/kinds-web` | The web asks the two questions at sign-up; the document step follows the stage (Q49); Profile, New Signups, Existing users and admin create-user show and change the kind | The sign-up steps under `apps/web/components/auth/signup/`, the profile and admin sections | None | No | The profile request dialog |
| K3 | `feat/kinds-phone` | The same on the phone | The phone's sign-up flow, Profile, the admin sections | None | Yes | None |
| K4 | `feat/prescriber-words` | "Prescriber" with name, kind and specialty "as recorded by" the organization; "Dr." only for the kind Doctor; the kind written onto new orders; the banned-words test | The prescription strings of [The remaining words](#the-remaining-words-w4-and-other-languages); `apps/web/lib/delivery/staffBot.ts`; the phone's prescription screens in a second run | None | Yes, for the phone run | None |
| K5 | `docs/kinds` | User docs for kinds, with screenshots | `apps/docs/content/docs` | None | No | None |
| T2 | `feat/specialty-catalogue` | An admin switches Anesthesia and Mental health on (Beta); the organization profile carries the catalogue; the demo has all three in use | A **Specialties** admin section and its route (with its demo policy rule), `apps/web/lib/specialties/` | None (`in_use` exists since G3) | No | `lib/demo/policy.ts` (one rule) |
| T3 | `feat/specialty-pickers-web` | Web pickers in two levels; requests take ids | Sign-up, Profile, the patient form, the filters | None | No | The profile request dialog |
| T5 | `feat/specialty-pickers-phone` | The same on the phone, from the synced catalogue | The phone's pickers; `apps/mobile/src/data/doctorSpecialty.ts` goes | None | Yes | None |
| T6 | `feat/specialty-admin-edit` | Admins add, rename and retire specialties and map `unsorted` names | The admin section | None | No | None |
| B2 | `feat/demo-wizard-web` | The wizard, the fast path, "Welcome back" and the Profile box on the web | `apps/web/components/demo/EnterDemoCard.tsx` | None; sends B1's fields only | No | The entry card |
| B3 | `feat/demo-wizard-phone` | The same on the phone; admin rights read again after the switch | `ServerChoiceScreen.tsx`, `LoginScreen.tsx`, `demoEntry.ts`, `demoVisitor.ts` | None | Yes | The demo panel, the visitor id store |
| B4 | `feat/demo-anesthesia-seed` | A visitor who picks Anesthesia finds a signed case, a running one, one in recovery, a planned one with a **Ready** assessment, and a patient with "Anesthesia" wanted | `apps/web/lib/demo/seed.ts`, `anesthesiaSample.ts`, `SEED_VERSION`, the role word in `ROLE_TEMPLATE` | None | No | `lib/demo/visitors.ts`, `packages/shared/src/demo/types.ts` |
| B5 | `feat/demo-mental-health-seed` | A visitor who picks Mental health finds the made-up patient and a docs page that says what exists | The seed, `SEED_VERSION`, the role word, a docs page "Mental health (beta)" | None | No | The same two |
| B6 | `feat/start-here` | "Start here" for every kind, web then phone | Two runs | None | Yes, for the phone run | None |
| A1 | `feat/anesthesia-wanted` | **Not built. Carried by the anesthesia record's second round, Phases 9 and 10.** Was: triage or a care-team clinician marks a patient "Anesthesia wanted" on the web | `packages/shared/src/care-team/specialty-change.ts`, `denySpecialtyChange` in `apps/web/lib/patient/chartAccessDb.ts`, the chart's Anesthesia section | None · none · **widens who may change one specialty, and through it who opens the chart: pushed alone** | No | Both files; agreed with that thread first |
| A2 | `feat/anesthesia-wanted-phone` | **Not built. Carried by the anesthesia record's second round, Phases 9 and 10.** Was: the same on the phone, offline too | `AnesthesiaChartEntry.tsx`, `MobilePatientDashboardTable.tsx` | None; the server's rule decides | Yes | None |
| W3 | `docs/clinician-word` | The user docs and the site say "Clinician"; the section "Clinicians" becomes "Staff guides" | About 200 lines in 44 pages under `apps/docs/content/docs`, 17 on the site | None | No | Wording in its pages |
| W4 | `feat/patient-words` | English texts patients read say "clinician"; proposals for seven languages in the file to confirm | [The remaining words](#the-remaining-words-w4-and-other-languages) | None | Yes, for texts the phone carries | None |
| X1 | `chore/drop-old-word` | The helpers stop accepting `Doctor`; the down script is retired | `accountTypes.ts`, `account_words.sql` | One (functions) | No | None |
| X2 | Not scheduled | Names that are not stored: the routes under `/api/doctors`, the JSON field `doctorSpecialty`, identifiers, the demo's role word `doctor` | | | | |

The rules B4 keeps (F16): no new dose number, no limit table picked, readings plain made-up
numbers, every person invented. The made-up record **needs a clinician** to look at it.

### Waves

The two columns of a row can run at the same time: they share no file.

| Wave | Web/server worktree | Phone worktree |
| --- | --- | --- |
| 1 | G1, then G3 | G6 |
| 2 | G2, then G4 | G7 |
| 3 | G5, then K1 | B3 |
| The cutover | C1 | C2 |
| 4 | T2, then K2 | K3 |
| 5 | B4, B5, then B2 | T5 |
| 6 | W4, then K4 | K4 (phone run), then B6 (phone) |
| 7 | T3, W3 with K5 | |
| | A1: not built. Carried by the anesthesia record's second round, Phases 9 and 10 | A2: the same |
| Later | T6, B6 (web), X1 | |

- Pushed alone, one at a time: G2 (tokens), G3, G4 and K1 (a migration each), the cutover.
- What a build before the cutover sees at each stage: no difference through wave 3; from the
  cutover, the sentence.
- Phone builds: one for the cutover. After it, builds are ordinary updates with no download,
  because no later phase changes a sync rule.
- B3 runs before the cutover because it needs only B1; its build goes out with the cutover's.
- G7 starts with the word helper, which needs G1, and takes the data shape once G2 is pushed.
  A1 and A2 are not built: the request for anesthesia takes their place.

## First wave

Safe while the other thread keeps landing changes: no sync rule, no change to any rule of
theirs, one additive migration generated last.

| Phase | Worktree | Branch | Brief |
| --- | --- | --- | --- |
| G1 | Web/server | `feat/account-type-helper` | Put the stored account words in one new file, `packages/shared/src/user/accountTypes.ts`: `CLINICIAN` (still `'Doctor'`), `TRIAGE`, `isClinician()` (true for `Doctor` and `Clinician`), `isTriage()`, `isStoredAccountType()`. Replace every comparison with the literal in `packages/shared/src` and `apps/web` by a call, tests included; an unknown word gets no clinician right and no chart. Add a guard test that fails on the literal anywhere else, with a short list of reasons. Write `apps/web/scripts/access-snapshot.ts` (per account: sync scope, charts held with reason, each bucket's parameter query, the chart rule's verdict per patient) and show its output is the same before and after. No stored value, screen text, migration or sync rule changes |
| G3 | Web/server, after G1 | `feat/specialty-tables-2` | Bring the four specialty tables from `origin/feat/specialty-tables` onto today's `main` with a newly generated migration: schema, built-in rows, backfill, `specialties_in_step()`, backup and reset support, the forward tests. Replace the two-way mirror by a one-way copy (a trigger rewrites a person's or patient's rows when their array is written, and writes nothing when the names did not change). Add `id` and `demo_space` to the two holdings tables with a trigger that fills the space; names that match nothing become retired specialties of a field `unsorted`. Prove on a database `main` built and seeded: no row of `users` or `patients` rewritten, in step after seed, reset, a visitor's copy and a restore, the other thread's chart and space groups unchanged. Nothing reads the tables; no sync rule, phone or chart access change |
| G6 | Phone | `feat/phone-specialty-queries` | Move every local SQL query that names `users.doctor_specialty`, `patients.specialties` or `patient_list.specialties` behind one new module, `apps/mobile/src/db/specialtySql.ts`, which gives callers a list of names and still reads today's columns. Add a guard test that no other file names the columns in SQL. No screen changes: check on the simulator, online and offline, that the list with its specialty filter, a chart, the staff list and Profile show what they showed. No server change, no schema change, no build upload |

## A note for the other thread

For Kyle to paste to the edge-case audit agent:

> 1. Planned in `docs/features/specialties-and-demo-entry/README.md`: `users.doctor_specialty` and `patients.specialties` go, and the stored `Doctor` becomes `Clinician` (Kyle, Q41 and Q50).
> 2. Never compare with the literal `'Doctor'` again: use `isClinician()` from `packages/shared/src/user/accountTypes.ts` (lands with G1), in SQL `account_is_clinician()` (lands with G4). A guard test enforces it.
> 3. Add no new reader or writer of the two columns. After G5 use `apps/web/lib/specialties/`; on the phone `apps/mobile/src/db/specialtySql.ts`.
> 4. G4 edits your `chart_sync_scope.sql`: the three comparisons call the helper and the specialty match joins the new tables. Your tests must pass with no assertion changed. Say first if you plan to change that file.
> 5. The cutover edits `sync-rules.yaml`, `SPACE_TABLES` and `lib/demo/visitors.ts`. Land nothing in sync rules, chart access, spaces or profile requests while `feat/cutover` is open; the lead says when it opens and when it has merged.
> 6. Migrations: generate yours as the last step, after merging `main`; never write a migration number in a commit or a document. This plan takes four slots (G3, G4, K1, the cutover), one at a time.
> 7. A new chart table still needs `demo_space`, its trigger and a place in `SPACE_TABLES`.

## Coordinating with

| Other work | Where | What it means here |
| --- | --- | --- |
| The edge-case audit thread: chart access, the sync scope, demo spaces, profile requests | `docs/audits/edge-case-audit.md`, `docs/features/chart-access-sync.md`, `docs/features/demo-per-visitor.md` | It owns the files G4, G5, C1 and A1 edit. The note above. Each phase lists the files and the lead tells that thread first |
| Kinds of care provider | `docs/features/clinician-roles/` | The reasoning, research and screens. This plan holds the phases and Kyle's answers |
| The anesthesia plan | `docs/features/anesthesia/README.md` | The case form's provider type stays and gains a default from the kind. The Emergency manual is that thread's |
| W2 and the Emergency manual's move | On `main` since 22 Dec | G6 and G7 start from it. Its stored-values test asserts that sign-up sends `Doctor` and that the local schema keeps its column names: G7 moves the word to the constant there, and C2 changes the names it holds |

## Risks

| Risk | What limits it |
| --- | --- |
| A comparison left on the old word hands out every chart or locks clinicians out | [The one risk](#the-one-risk-a-comparison-left-on-doctor): helpers that know both words before the rename, the guards, the snapshot before and after, the mutation run |
| The copy and the arrays disagree before the cutover | The database keeps them; `specialties_in_step()` runs in tests, after the reset, and is the cutover migration's first statement |
| The cutover migration applies and something is wrong | It is one transaction; [Going back](#going-back) has a script, and the rehearsal runs it |
| The phone build and the server change do not meet | The build is uploaded first and says "This server has not been updated yet."; the old build says the other sentence |
| Sync rules nobody has run | C1's first hour starts them on the local sync service |
| Two threads in the same files | The note; the first wave touches no rule of theirs; G4, C and A1 start only after the lead has told that thread |
| A label reads as a credential | The kinds proposal's rules: "as recorded by", the banned-words test, no licence fields |
| Clinical: a field nobody reviewed looks finished | Beta on the field everywhere; no clinical content added; the lists of questions for clinicians |
| Wording shipped in a language nobody confirmed | D34 |
| Before outside testers or a store submission | Revisit: the wording of Beta fields and of the kind beside a prescription; a real minimum-version policy; whether going back must be possible for longer than a day |

## Decided by the plan, say if you disagree

- T1's two-way mirror is not rebuilt. A one-way copy bridges until the cutover (D24).
- Every stored and synced name that says "doctor" is renamed in the cutover, not only the
  account type (D22; Q52 asks).
- At the cutover, requests and answers keep lists of names; ids arrive with the pickers (D26).
- The cutover signs everyone out, on phones and in browsers (D28).
- The kinds' table and columns land before the cutover, their screens after (D29).
- An account type the code does not know gets no chart (D23).
- Names in the arrays that match no specialty are kept as retired `unsorted` specialties (D32).
- On the phone a patient's specialties change offline; a person's only online (D33).
- Texts in other languages keep today's wording until a named person confirms the new one
  (D34; a reader of the language preferred, the owner may confirm). The consent text's English changes and is listed for Kyle to read.
- Exports say `Clinician` and "Specialties". Log entries and notices already written stay.
- Fajr Mission EMR 1.2 gets nothing of its own.
- Existing accounts are never asked for a kind, so after K4 nobody is "Dr." until they state
  one. That includes Kyle's own account.
- Triage accounts upload no document (Q53 asks).
- Licence files stay stored per specialty name.
- The demo's role word `doctor`, the routes under `/api/doctors` and the JSON field
  `doctorSpecialty` keep their names (X2, not scheduled).
- The wizard never asks for a kind of care provider; seeded staff carry one.
- Kept from before: no admin switch for two fields per person; "Start fresh" lets the earlier
  account go at once; mental health in the demo keeps the surgical status and says so; the
  seeded anesthesia cases add no dose and pick no limit table; whoever may add the "Anesthesia
  wanted" tag may remove it; the docs section "Clinicians" becomes "Staff guides".

## Open questions

All answered ([Decisions from Kyle](#decisions-from-kyle)); the table keeps the questions as
they were asked.

| # | Question | Default |
| --- | --- | --- |
| Q51 | The cutover signs everyone out, old builds stop, and anything typed on an old build and not yet sent is lost. When? | As soon as the rehearsal has passed; the lead says so an hour before |
| Q52 | Rename every stored name that says "doctor" in the same download (the prescriber columns on orders, the "specialty without doctors" mark, the two group chat titles, one notice type), or only the account type? | All of them now: a later rename would be a second full download |
| Q53 | "Everyone uploads some document": Triage accounts too? | No: only Clinician accounts, as today |

Kyle took the default of each (22 Dec). Two more, asked by the audit of 2 Jan 2027 and not
yet put to him; `feat/cutover` takes the defaults and its pull request says so:

| Question | Default taken |
| --- | --- |
| `notes.last_editor_account_type` and `note_edits.editor_account_type` hold the word too (D22 did not list them): rewrite them in the one download, or treat them as history like the profile log? | History: left as written; every reader asks the helper that knows both words |
| The versions plan wants a window (its D3) and "add, move, then remove" migrations (its D4); neither is built. Is the clean break still the choice? | Yes, as Q41 and Q58 say: the number is raised by one with its `compat.json` row, oldest = current, no window |

## Could not find out

| What | Why it matters | How it gets answered |
| --- | --- | --- |
| The lines the sync service prints when it takes new rules, and how long the live demo's phones take to download again | The day's checklist names them | The rehearsal's sync step; copied into the checklist |
| Whether the sync service accepts the planned rules (holdings in `staff_directory` and the demo buckets) | The plan chose shapes without joins (`demo_space` and an `id` on the rows), but no rule was run | C1's first hour, on the local service |
| That a changed key id makes the sync service refuse every earlier token | "Sync stops at once" rests on reading the two config files | The rehearsal's old-build step |
| Which builds are in use on each server | Who meets the sentence | `select app_version, count(*) from push_devices group by 1`, by the lead, on the day |
| Which servers the installs of Fajr Mission EMR 1.2 talk to | Whether anyone meets the sentence there | Kyle knows; not a blocker (Q41) |
| Why the `restore` database group fails 6 of its 7 tests on `main` | C1 edits the restore of older backups and needs that group green first | Found in G3: the chart rule's table gets new random ids in each restore and the test hides ids only for rows with `created_at` (notes under G3). Not fixed there; the cutover's rehearsal says what the group does today |
| The counts of F24 and F28 at today's `main` | They were taken at `98f87dee`, before W2. A simpler search after W2 landed finds the quoted literal on 141 lines in 75 web files, 47 in 28 phone files and 24 in 13 shared files: the same order, not the same numbers | G1, G6 and G7 recount as their first step and say the numbers |

## Rules for agents working on this

- Read `docs/audits/edge-case-audit.md` and that thread's tracker item before each phase; merge
  `main` first; tell the lead before touching a file listed under "Other thread's files".
- Never write the literal `Doctor` or `Clinician` as a stored value outside
  `accountTypes.ts` and `account_words.sql`. Never name the two array columns outside the
  specialties modules.
- A kind never opens or closes a chart and is never read by the sync scope functions.
- Only the cutover changes `sync-rules.yaml` or the phone's local schema.
- A clinical name (a specialty, a kind beyond the first six) enters the built-in rows only with
  the name of the clinician who gave it, in the commit body.
- No screen, notice, export or docs page says "licensed", "verified", "certified" or "qualified
  to" about a person.
- A text in another language is never invented: propose it in the file to confirm.
- The demo's choices stay words from server lists. Tests send the wrong shapes.
- A new route under `apps/web/app/api/demo` or `/api/admin` needs its demo policy rule; a seed
  change needs `SEED_VERSION`; a new chart table needs `demo_space` and `SPACE_TABLES`.
- One migration per phase at most, generated as the last step, never numbered in a plan or a
  commit message.
- Made-up people only. No 32+ character literals. Never edit a `CLAUDE.md` or `AGENTS.md`.
- Nothing of the emergency manual's content is retyped anywhere.
- New edge cases go into the table above in the same branch.

## Tracking

| Phase | Status |
| --- | --- |
| W1, W2, Q42, E1, B1 | On `main` ([Done](#done)) |
| G1 one place for the stored account words | On `main` (22 Dec): the helper, every comparison in shared and web through it, a guard, the access snapshot |
| T1 | On `feat/specialty-tables` only; G3 reused it |
| G3 the specialty tables with a one-way copy | On `main` (22 Dec): four tables, the copy, `unsorted` names, spaces on the rows, backup, restore and reset, one additive migration |
| G6 the phone's specialty queries behind one module | On `main` (`feat/phone-specialty-queries`, 22 Dec): the module, 14 callers, the guard, the same rows as the old SQL in SQLite, the same screens before and after on the simulator, online and with nothing answering |
| G2 the data shape number | On `main` (22 Dec): the number (1), the claim in every session token, the one check, the 426 answer, the profile field |
| G4 the chart rule on the tables | On `main` (22 Dec): the two word helpers, the rule reads the rows, its triggers on the two tables of rows, an unknown word gets no chart |
| G7 the phone asks the helper, states its data shape, and has the two sentences | On `main` (`feat/phone-account-word`, 22 Dec): no phone file spells a stored word (a guard), local SQL from one module that reads both words, `Unknown` opens no chart, the number at sign-in, the two sentences and the full screen, seen with the server and the app each forced to 2 and with accounts stored as `Clinician` |
| G5 the readers | On `main` (22 Dec): one module reads specialties from the tables, every server reader asks it, the web session keeps the catalogue's names, a guard |
| G5 the writers | On `main` (`feat/specialty-module-writers`, 22 Dec): one module writes a list, catalogue names only, a name already held may stay; every writing route through it with its rights where they were; two scripts give the same files before and after |
| K1 the kinds of care provider on the server | On `main` (`feat/provider-kinds`, 22 Dec): the catalogue with six built-in kinds, the columns, the routes that accept and check a kind and a stage, the profile log, backup, restore and demo lists, the seed, a guard that a kind is never a right, one additive migration |
| B3 the demo's entry wizard on the phone | On `main` (`feat/demo-wizard-phone`, 22 Dec): two questions, the sheet for field and specialty, the fast path, "Welcome back", "Same as last time", the Profile box with the admin rights switch; words held against the web's by a test; no server change |
| C1, C2 | Built on `feat/cutover` (2 Jan 2027) and rehearsed once on a local stack with the sync service and a simulator ([what was built](#what-was-built-on-featcutover-2-jan-2027)): one branch for server, sync rules, web and phone, a draft pull request that stays parked. Kyle merges it on a day he picks, after `feat/languages` and `feat/known-languages` have landed (both change the sync rules and the phone's local schema, so the branch is merged with `main` and rehearsed again then) and after the phone build of that day is uploaded |
| T2 | Partly built by the organization-modules thread ([The catalogue and the pickers](#the-catalogue-and-the-pickers-t)) |
| K2, K3 | Not built. Q53 and Q54 are answered; K2 adds Q54's two kinds |
| B2 the demo's entry wizard on the web | On `main` (`feat/demo-wizard-web`, 22 Dec): two questions, the fast path, "Welcome back", "Same as last time", the Profile box with the admin rights switch; drawn only from what the server offers; S3 waits for B6 |
| B4, B5 | The demo's Anesthesia and Medicine entries are on `main` through the demo thread ([What the anesthesia kind built](#what-the-anesthesia-kind-built-31-dec-fixdemo-entry-anesthesia)); the richer seeds as planned here are not built |
| T3, T5 | Partly built by the organization-modules thread: the pickers read the fields in use; ids in requests are not built |
| W4 the English texts patients read say "clinician" | Built on `feat/patient-words`, 22 Dec: eleven sentences in the messages and pages a patient reads, three texts written for other systems, the 20 docs lines; the seven other languages unchanged, with 91 proposals to confirm and a test that holds them. Two consent sentences wait: Kyle's answer is "Change both, with their versions raised" (Q55), not done yet ([What W4 built](#what-w4-built-22-dec-featpatient-words)). On `main` |
| K4 | Not built |
| B6 "Start here" on the web | On `main` (`feat/start-here-web`, 22 Dec): the card after entering the demo when asked for, **Start here** in Profile for triage and clinician accounts on every server, the wizard's third question, the fast path's tick box, the Profile box's link; the anesthesia and mental-health rows built and not yet visible to anyone |
| B6 "Start here" on the phone | On `main` |
| W3 the docs and the site say "Clinician" | On `main` (`docs/clinician-word-2`, 22 Dec): 42 docs pages, the section title "Staff guides", five illustration titles, two site dialogs; what stays "doctor" and the 15 screenshots to retake are listed in [What W3 built](#what-w3-built-docs-and-site-22-dec-docsclinician-word-2) |
| K5 | Not built |
| A1, A2 | Not built. Carried by the anesthesia record's second round, Phases 9 and 10. |
| T6, X1 | Later |
| X2 | Not scheduled |

- 22 Dec 2026: third version written on `plan/cutover` (this file); the plan only, nothing built.
  What W2 built and saw is in this file's history (the second version's W2 section on `main`).
- 22 Dec 2026: G1 built (notes under its phase).
- 22 Dec 2026: G3 built (notes under its phase).
- 22 Dec 2026: G2 built (notes under its phase).
- 22 Dec 2026: G4 built (notes under its phase).
- 22 Dec 2026: G6 built (notes under its phase).
- 22 Dec 2026: G5's readers built (notes under its phase).
- 22 Dec 2026: G5's writers built (notes under its phase).
- 22 Dec 2026: G7 built (notes under its phase).
- 22 Dec 2026: K1 built (notes under its phase).
- 22 Dec 2026: B2 built (notes under "What B2 built").
- 22 Dec 2026: B3 built (notes under "What B3 built").
- 22 Dec 2026: B6's web run built (notes under "What B6 built on the web").
- 28 Dec 2026: Kyle's Q58: one clean break before 1.0.0, planned again once My cases is on
  `main`; a pull request that can be parked.
- 2 Jan 2027: an audit of `main` found every phase before the cutover merged, the cutover not
  built, and K2 to K5 not started. Kyle: build the whole switch on its own branch as a parked
  pull request. `feat/cutover` opened.

Next task: convert the sync rig and the database test groups that still write the two list
columns, run them, and leave `feat/cutover` as a draft pull request. On the
day Kyle picks: merge `main` into it, generate its migration again if the number was taken,
rehearse again, upload the phone build, merge, redeploy the sync service.

## What was built on `feat/cutover` (2 Jan 2027)

In four pushes: the plan's paperwork, the word, the columns on the server, the sync rules
with the phone. Then the way back.

| Piece | What is there |
| --- | --- |
| The migration | One, with the allow marker, in the order of [The cutover: one merge](#the-cutover-one-merge-of-featcutover). It stops unless the rows equal the lists, and again if a function still names a column it takes away. It carries `specialties.sql` and the patients' live-update function word for word. Read as text by `apps/web/lib/specialties/cutoverMigration.test.ts` |
| Rule 3 of `specialties.sql` | A catalogue name arriving over an `unsorted` one used to rebuild the holders from the lists. It now moves the holders itself, new rows before old ones |
| The server | `assign.ts` writes rows; the seed, the demo's visitors and spaces, backups, restores, the live-update function and the access snapshot read and write rows. A backup keeps its shape; a restore reads a backup from before (the word, the column names, the lists) |
| Chat titles, notice type | Renamed in the database; both apps still know the names from before (a row held from before the one download) |
| Sync rules | Data queries only: no parameter query changed. Where the rows go is held by `apps/web/lib/specialties/migration.test.ts` |
| The phone | The four tables; `specialtySql.ts` joins them; no screen changed. `DATA_SHAPE` 2 with its `compat.json` row |
| The way back | `apps/web/scripts/cutover-down.sql`, built from the SQL of the release before, held against the migration by `apps/web/lib/specialties/cutoverDown.test.ts` |

Where it differs from the plan above, and why:

1. **Kinds of care provider are not sent to phones.** The plan put the kind columns and
   `provider_kinds` in the one download. A guard on `main`
   (`apps/web/lib/providerKinds/label.guard.test.ts`) holds that the file saying what a phone
   is sent names no kind, and the cutover loosens no guard. K3 adds them; that is a download,
   not a new data shape.
2. **The phone does not write specialty rows, and `PUT /api/patient/{id}/specialties` is not
   built** (D33). A delete in the phone's upload queue carries the row's id and nothing
   else, so a removed specialty could not name its patient. Instead a pick made on the phone
   (a new patient, a change made offline) waits in a local column of the patient's own row,
   `specialties_pick`, and is sent as the field `specialties` to the two routes that always
   took the whole list. Reads let a waiting pick win over the rows.
3. **The sync key id is not changed.** Its value is part of a sentence on the phone's sync
   panel, which is the languages thread's. Every session still ends; a sync token issued
   before lives for at most a day and opens the same buckets.
4. **The specialty filter on the phone** matches a whole name; `%` and `_` are plain
   characters now, and a name with a double quote finds its patient.
5. **Three scripts are gone** (`specialty-report.ts`, `specialty-writes.ts`,
   `fix-malformed-patient-data.ts`): they compared or repaired the two list columns.

Rehearsed on 2 Jan 2027, on a local Postgres with made-up demo data only:

| Step | Seen |
| --- | --- |
| A database built and seeded by `main` (11 accounts, 16 patients), with a made-up name that matches no specialty, an open and a decided profile request | The rows equal the lists before (nothing out of step) |
| The migration applied by the deploy check | Applied on the first run; the check then reads "up to date" |
| Counts before and after | Equal: accounts, patients, admins, notes; 10 rows of people and 19 of patients, the sums of the list lengths before |
| Access before and after (`access-snapshot.ts`, 25 buckets, 26 parameter queries, 209 compared lines) | **Equal**: `main`'s script before, the branch's after, the same digest |
| What the migration rewrote | The word on 8 accounts; the made-up name is one retired `unsorted` specialty held by its patient; the open request asks for `Clinician`, the decided one reads as written |
| The way back, on a copy | `main`'s deploy check reads "up to date"; `main`'s snapshot equals the first file; titles, notice type, open request and the copy's triggers are back. With one specialty edited in between, only that patient's lines differ |
| A fresh install of the branch, seeded | 20 built-in specialties, `unsorted` empty, 6 kinds, no list column; its access equals the upgraded database's |
| The sync rules against both databases | Every column the data queries name exists |

Then the same day on a local stack with the sync service and one iPhone simulator, on a
database seeded by `main` with both missions' case lists and the anesthesia record:

| Step | Seen |
| --- | --- |
| Access before and after, on this second database (231 compared lines) | **Equal**, again with `main`'s script before and the branch's after |
| The sync service given the new rules on the upgraded database | Took them with no error, copied the tables again as a new stream and dropped the old one |
| The app from before (`main`'s phone code), signed in as a clinician, then the cutover | "This app is too old for this server. Update the app." and nothing else. Its one waiting upload was refused and wrote nothing |
| Two entries made offline on that app before the cutover (an allergy entry marked inactive, a priority) | Both sent once the new app was installed over it and the clinician signed in again |
| The new app as a clinician, a triage account and a clinician who is an admin | Charts open; a chart outside the clinician's specialty asks her to join or give a reason, as before; My cases, the Theatre list and a signed anesthesia record open |
| A specialty picked offline on the new app (triage account) | Shown at once from the waiting pick, sent on reconnect; the server's rows follow |

Not done: the sync rig (`scripts/sync-rig`) still makes accounts the old way and was not
run; the database test groups (`*.db.test.ts`, which run only with a scratch database)
still write the two list columns by hand and were not run; a specialty picked offline on
the app from before and sent after the update was not tried; two demo visitors and a
restore of an old backup onto a database were not part of the rehearsal (the restore is
held by unit tests only); Android; `CLAUDE.md`'s list of notice types.

## What 2 Jan 2027 changed

Read on `main` on 2 Jan 2027. The text above is the plan of 22 Dec and is left as written
where it records what was found or decided then; these points say where today differs.

1. **Waves 1 to 3 are merged.** So are B2, B3, B6, W3 and W4, which needed no new shape.
2. **The chart rule's helper calls.** "Three comparisons in `chart_sync_scope.sql`" (F22) are
   now five calls of `account_is_clinician()` and `account_gets_every_chart()` in two files:
   three in `chart_sync_scope.sql` and two in `my_cases.sql`, which replaced
   `chart_access_wanted` when My cases landed. The down script's "functions of the release
   before" and the access snapshot take `my_cases.sql` into account. `POST_BASELINE_FILES`
   lists 14 files; of those only `specialties.sql` names `doctor_specialty`.
3. **Numbers that are history.** The builds ("136 to 140"): `main` is numbered 1.0.155 (156).
   The sync rules have 25 buckets. The Go test that writes the word is
   `apps/telegram-bots/outbox_test.go`.
4. **The data shape.** "`DATA_SHAPE` 2" now comes with a row in
   `packages/shared/src/version/compat.json` (the versions plan's D5), and
   `compat.test.ts` fails without it. That plan's window (its D3) is not built; builds
   already out show the full screen whatever comes later (its F3). The cutover stays a clean
   break.
5. **The catalogue.** T2, T3 and T5 are partly built by the organization-modules thread, and
   the built-in catalogue has a Medicine field and more Mental health names, so "13 catalogue
   rows in three fields" is 20 specialties in four fields (plus `unsorted`).
6. **Two stored columns D22 did not list:** `notes.last_editor_account_type` and
   `note_edits.editor_account_type`. Treated as history (D22, as amended above).
7. **The seed** has new writers (`telehealthClinicians.ts`, the demo patient pool).
8. **K4's wording** now crosses the languages catalogs: "Prescribing Doctor", "Dr. {name}" and
   "Doctor" are keys with translated rows. The cutover changes none of them; D34 holds.
9. **The word alone could go without raising the number**, because builds with G7 read both
   words. Kyle's Q52 chose one download for everything, so the cutover does not split it.
10. **C1 and C2 are one branch.** The plan had C2 on `feat/cutover-phone`, merged by the lead
    into `feat/cutover`. On 2 Jan both are built on `feat/cutover`, in stages pushed one
    after the other: the word, the columns, the way back, the rehearsal.
11. **Profile requests.** D22 lists "the field name and values of open profile requests".
    The cutover rewrites the values of open requests (an open request for the old word would
    otherwise be refused by the renamed enum when approved). The field keeps its name
    `doctorSpecialty`: it is the JSON field D26 keeps, and Q52's list did not name it.
