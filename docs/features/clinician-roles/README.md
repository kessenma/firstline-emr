# "What kind of care provider are you?": a proposal

Status: proposal, 22 Dec 2026, written on `research/care-provider-kinds` from `main` at `6fe5eaab`.
`main` moved on to `0e9cf866` while it was written; the files named below were compared with that
commit, and the one difference that matters is noted at F13. Nothing here is built.

The research behind it is in [research.md](research.md); "research §3" below means section 3 of
that file. No clinician and no lawyer has read either file.

**This is not legal or professional advice.** Who may practise or prescribe is national and local
law, and it differs everywhere.

## Goal

At sign-up a person says what kind of care provider they are, an admin of the organization sees
and accepts that, and the app then shows it where it matters, first of all on prescriptions.
Nurse anesthetists, anesthetic officers, clinical officers, psychologists, counsellors, trainees
and students all have a truthful place, without the app ever saying who is licensed or deciding
what anyone may do.

## The recommendation in ten lines

1. Ask **two short questions**, not one long list: the profession (six choices and "Other", plus
   a few that appear only when the organization uses anesthesia or mental health), then the
   stage: qualified, in supervised training, or student.
2. **One list for all fields**, held in a table. Field-specific names are rows of the same table.
3. A kind is **the person's own statement, accepted by an admin**. Screens say "Doctor, in
   training", never "licensed" or "verified".
4. First version: the kind is a **label only**. It changes no permission.
5. Second version: **rules the organization switches on** in an admin screen (who writes
   prescriptions, who needs a countersignature, who charts the anesthesia record). Off by
   default; the app ships no rule of its own.
6. **Triage staff are asked too**, with one more choice: "Not a health professional". Admin
   rights are a right, not a kind.
7. On a **prescription**: "Prescriber", the name, the kind as it was that day, and "as recorded
   by" the organization. "Dr." only for accounts whose kind is Doctor.
8. The kind sits **beside** the account type and the specialty tables. The account type says
   which work a person does in the app; store it as `Clinician` in the same change that removes
   the old specialty columns.
9. Changing a kind later works like changing a specialty today: an admin directly, anyone else
   by a request, every change in the profile log.
10. Left out at first: countersigning, controlled-drug rules, checking licences against a
    register, a role per mission, kinds for people without an account.

## What a kind is, and is not

| A kind is | A kind is not |
| --- | --- |
| The person's own answer to "what kind of care provider are you?", read and accepted by an admin of the organization | A licence, or a sign that anyone checked one |
| A profession and a stage of training | A specialty (that stays in the specialty tables) |
| The same wherever the person works in the app | The part someone plays on one case (surgeon, watcher): that stays on the case |
| Words on a profile, a staff list, a prescription | A permission. It opens no chart and, in the first version, allows and forbids nothing |
| Kept on each prescription as it was that day | A fact the app vouches for. The words always say who recorded it |

## Why this is needed: how it works today

| What | Today | Where |
| --- | --- | --- |
| Account type | Two stored values, `Doctor` and `Triage`. `Doctor` is read as "Clinician" on screen | `accountTypeEnum` in `apps/web/db/schema/users.ts`; `ACCOUNT_TYPE_WORDS` and `accountTypeWord()` in `packages/shared/src/patient/enums.ts` |
| Kind of provider on an account | **None.** A nurse anesthetist, a resident and a student all sign up as "Clinician" and look the same | |
| Admin | A row in a table of its own, beside any account type | `apps/web/db/schema/admins.ts` |
| Sign-up steps | Account type, credentials, two-factor, profile (with specialties), medical licence (Doctor only), missions | `packages/shared/src/signup/steps.ts`; web `apps/web/components/auth/signup/`; phone `apps/mobile/src/screens/signup/steps/` |
| Sign-up words about the role | Web: two buttons, "Clinician" and "Triage", then "Please have your medical license ready". Phone: "Choose Your Role", where the clinician card reads "Consulting physician or surgeon" | `1UserTypeForm.tsx`; `UserTypeStep.tsx` |
| Licences | One uploaded file per specialty, kept on the account. An admin opens them from the approval screen. The web form does not finish without them | `users.medical_licenses`; `apps/web/lib/licenseUploadAccess.ts`; `apps/web/app/api/admin/get-medical-license/route.ts`; `4MedicalLicenseUpload.tsx`, `container/Submit.tsx` |
| Approving a new account | An admin sees name, e-mail, "User Type", and **View License** for Doctor accounts, then **Approve Selected** or **Deny Selected** | `apps/web/components/adminDashboard/sections/new-signups/NewSignupsView.tsx`; phone `apps/mobile/src/components/admin/sections/newSignups/` |
| Changing type or specialties | An admin directly; anyone else sends a request an admin decides; each change is logged | `ADMIN_GATED_PROFILE_FIELDS` in `packages/shared/src/user/profileChanges.ts`; `docs/audits/edge-case-audit.md`, Phase 6 |
| Who writes and sends a prescription | Every `Doctor` account, and nobody else. The server puts the signed-in person's name on it | `PRESCRIBER_ACCOUNT_TYPES` and `canPrescribe` in `packages/shared/src/medications/prescribing.ts`, called by the two routes under `apps/web/app/api/patient/[id]/medications/rx-order/`; `apps/web/lib/rx/prescriber.ts` |
| What a prescription says about the prescriber | A name and a specialty: "Prescribing Doctor" and "Doctor Specialty", kept as text on the order | `rx_orders.prescribing_dr`, `rx_orders.doctor_specialty` in `apps/web/db/schema/patients.ts`; `apps/web/components/rxQrCode/PharmacyView.tsx`, `PatientRxView.tsx`; eight languages in `packages/shared/src/medications/patient-rx-translations.ts` |
| Who charts the anesthesia record | Every `Doctor` account | `packages/shared/src/anesthesia/rules.ts` |
| Kind of provider on an anesthesia case | Asked per case, from five values: anesthesiologist, nurse anesthetist, anesthetic officer, other doctor, surgeon | `PROVIDER_TYPES` in `packages/shared/src/anesthesia/api.ts`; `case_staff.provider_type` |
| Chart access and what a phone holds | By account type, specialty and care team. The database function that decides what each phone syncs compares the stored type with `Doctor` | `packages/shared/src/care-team/chart-access.ts`; `apps/web/db/migrations/chart_sync_scope.sql` (migration `0088_chart_sync_scope`) |
| The demo's roles | `admin`, `doctor`, `triage`; the planned entry wizard asks triage or clinician, then field | `packages/shared/src/demo/types.ts`; `docs/features/specialties-and-demo-entry/README.md`, D14 |
| Data exchange | Going out, only a staff member's name. Coming in, the other system's qualification text is kept as a "role" on an imported person, never on a user | `apps/web/lib/fhir/practitioner.ts` |

## Findings that shape the proposal

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Standards keep apart what a person is trained as, what they do for an organization, their specialty, and what software lets them do. Firstline's account type is the second and the fourth at once | research §1 | The kind is a new, third thing. It must not quietly become a permission |
| F2 | A qualification does "not imply" permission at any given place, in FHIR's own words | research §1 | The app shows a statement; the organization decides |
| F3 | Who may prescribe differs by country, state, employer and stage of training | research §3 | No built-in rule per kind. Rules are the organization's, or absent |
| F4 | A trainee is a stage of a profession, not a profession | research §2, §3 | Two questions: profession, then stage |
| F5 | "Attending" and "resident" are United States words | research §6 | The list says "Doctor" and "in training", with local words as examples |
| F6 | Clinical officers and non-physician anesthesia providers are a large part of the workforce where missions go | research §2, §3 | In the list from the first day |
| F7 | Mission standards make the organization responsible for checking licences and knowing scope, and the host country for admitting the team | research §4 | The admin's approval is the place where the kind is accepted. The app's words say who accepted it |
| F8 | Checking a licence means asking the body that issued it. A typed answer is "self-asserted" | research §5 | Never "verified". The licence file stays a document an admin looks at |
| F9 | The licence step is tied to specialties, and the web form cannot be finished without a file per specialty | `4MedicalLicenseUpload.tsx`, `Submit.tsx` | A student or a counsellor may have no such file. The step needs a way through (Q49) |
| F10 | The app already claims professions nobody stated: a Triage account's formal name is "Triage Nurse", and prescription and call texts put "Dr." before every prescriber's name | `ACCOUNT_TYPE_LABELS` in `packages/shared/src/patient/enums.ts`; `packages/shared/src/medications/prescription-message.ts`, `utils.ts`; `packages/shared/src/video-call/utils.ts`; `apps/mobile/src/components/patient-chart/medications/RxOrderDetailSheet.tsx` | Both become untrue the day a nurse anesthetist or a clinical officer holds a Clinician account. Fixed by reading the kind (Q47) |
| F11 | Prescriptions keep the prescriber's specialty as text, "a record of what was printed" | `docs/features/specialties-and-demo-entry/README.md`, Data model | The kind is kept on the order the same way, so a later change of kind does not rewrite old prescriptions |
| F12 | The anesthesia plan already wants "a provider type" on accounts, and the specialties plan puts it in a table "per field, not synced" | `docs/features/anesthesia/README.md`, D11 and Q7; `docs/features/specialties-and-demo-entry/README.md`, D13 and phase P1 | This proposal replaces "per field" by one kind per account. See [Coordinating with](#coordinating-with) |
| F13 | The sync scope functions give every chart to any approved account whose stored type is not `Doctor`. They compare with that word in two places at `6fe5eaab` and in three at `0e9cf866` | `apps/web/db/migrations/chart_sync_scope.sql` | Renaming the stored value must change every one of them in the same migration: count them on the day, not from this table. A kind must never be read there |
| F14 | The phone hides the prescribing buttons by comparing the account type with `Doctor` | `apps/mobile/src/components/patient-chart/medications/MedicationsView.tsx` | Rules that depend on the kind need a new app build; the server decides in any case |
| F15 | The user docs tell a new clinician: "An admin checks them before approving you" (the licences) | `apps/docs/content/docs/clinicians/getting-started.mdx` | The same sentence fits the kind. The docs change in the phase that ships it |
| F16 | Half of surveyed volunteers abroad had been asked to work outside their training, trainees most often | research §4 | Showing "student" or "in training" where colleagues see it is useful by itself, before any rule exists |

## The two rules, and how each option keeps them

The app must never claim someone is licensed. The app must never be the thing that decides scope
of practice.

| Option | "Never claims licensed" | "Never decides scope" |
| --- | --- | --- |
| Label only | The label is shown as the person's statement, with who accepted it. The words "licensed", "verified", "certified" and "qualified to" are banned from these screens by a test, the way the Beta wording is | Nothing is decided: permissions stay as they are |
| Label, plus rules the organization switches on | Same | The app ships the switch off and no rule filled in for trainees and students. A rule exists only after an admin saved it, and the screen and the log say who and when |
| Rules built into the app (not offered) | Same | **Breaks it.** Any table shipped by the app is wrong somewhere (F3) |
| Checking licences against registers (not offered) | Would let the app say "verified", for a few countries only | Not affected. Left out: no register covers the countries missions go to (research §5) |

## Options, one point at a time

### A. The list

| Option | What it is | For | Against | Verdict |
| --- | --- | --- | --- | --- |
| A1. One flat list | Kyle's sketch: "Doctor, attending", "Doctor, resident", "Nurse", "Student" and so on | One tap | Profession and stage multiplied out: ten professions and three stages make thirty rows, or the list is unfair to nurses in training. United States words | No |
| A2. Two questions | Profession, then stage | Short on screen (six to ten rows, then three). Each answer maps to a standard. A new profession is one row | Two taps | **Recommended** |
| A3. A list per field | Orthopedics, anesthesia and mental health each have their own list (the specialties plan's D13) | Exact words per field | Three lists to keep; a nurse is a nurse in all three; a person in two fields answers twice | No, but A2 borrows its good part: some rows show only for a field |

"Other" with a text box: yes, 60 characters, shown to admins as typed. An admin can later turn a
common answer into a row (not in the first version).

### B. What a kind does

| Option | What it is | Cost | Verdict |
| --- | --- | --- | --- |
| B1. A label only | Shown on the profile, the staff list, the approval screen, prescriptions, the anesthesia case form's default | Small. One migration, no rule changes | **First version** |
| B2. A label, plus rules the organization switches on | An admin screen "Who may do what": per kind and stage, who writes prescriptions, who needs a countersignature, who may countersign, who charts the anesthesia record | Larger: a new prescription state (waiting for a countersignature) on web and phone, offline included | **Second version**, after a clinician and a partner organization have seen the first |
| B3. The app decides | Built-in rules per kind | | **Never** |

### C. Who is asked

| Option | Verdict |
| --- | --- |
| C1. Only clinicians | No: the person at the triage desk is often a nurse, and today the app calls every one of them "Triage Nurse" whether they are or not (F10) |
| C2. Clinicians and triage, the same question; triage gets one more choice, "Not a health professional" | **Recommended** |
| C3. Admins get a kind for being admins | No. Admin is a right on top of an account. An admin's kind is whatever their own account says |

### D. Where in sign-up

| Option | Verdict |
| --- | --- |
| D1. On the first screen, under "Clinician or Triage" | No: the anesthesia and mental-health rows depend on the field, which is chosen later |
| D2. A step of its own, after Profile and before the licence step | **Recommended.** The list can follow the person's field, and the next step can adapt to the answer |
| D3. Inside the Profile step | Possible, cheaper by one screen. The Profile step is already the longest |

### E. The prescription

| Option | Verdict |
| --- | --- |
| E1. Name only, as today, with "Prescriber" instead of "Prescribing Doctor" | The minimum. Kyle's answer to Q40 already asks for the wording change |
| E2. Name, kind and specialty, and "as recorded by" the organization | **Recommended.** A pharmacist sees who wrote it, in the organization's words, with no claim by the app |
| E3. Kind shown only for trainees and students | No: silence would then read as "fully qualified", which is a claim |

### F. Where the kind is stored

| Option | Verdict |
| --- | --- |
| M1. A new account type per kind (`Nurse`, `Student`, ...) | No. Account type drives chart access, sync and every "is this a clinician" check. Ten new values would have to be taught to each of them, and a mistake opens or closes charts |
| M2. Account type as it is, with a kind beside it | **Recommended** |
| M3. Kind per field, per person (the specialties plan's D13) | No, see A3 |

## The list to start with

One table. Every clinical name beyond the first six needs a clinician of that field to confirm
it, the same rule the specialties plan has.

| Key | Words on screen | Shown | WHO's ISCO-08 group (research §2) | Default on an anesthesia case |
| --- | --- | --- | --- | --- |
| `doctor` | Doctor · physician or surgeon | Always | 2211 and 2212, medical doctors | Asked on the case, as today |
| `clinical_officer` | Clinical officer or physician assistant | Always | 2240, paramedical practitioners (clinical officers; where physician assistants belong was not confirmed) | None |
| `nurse` | Nurse | Always | 2221, nursing professionals | None |
| `midwife` | Midwife | Always | 2222, midwifery professionals | None |
| `pharmacist` | Pharmacist | Always | 2262, pharmacists | None |
| `nurse_anesthetist` | Nurse anesthetist | The organization uses Anesthesia | 2221; WHO lists "Nurse anaesthetist" there | Nurse anesthetist |
| `anesthetic_officer` | Anesthetic officer or anesthesia technician | The organization uses Anesthesia | Not confirmed | Anesthetic officer |
| `psychologist` | Psychologist | The organization uses Mental health | 2634, psychologists | |
| `counsellor` | Counsellor or therapist | The organization uses Mental health | 2635, social work and counselling professionals | |
| `support_worker` | Community or peer support worker | The organization uses Mental health | 3253, community health workers | |
| `other` | Other, with a text box | Always | | None |
| `not_health` | Not a health professional · coordinator, interpreter, logistics | Triage accounts only | Health management and support personnel | |

- WHO's standard for emergency teams says an anaesthetic technician's "qualifications are not
  recognized in many countries", so on a deployment they work under a licensed anaesthesiologist
  (research §4). That is a reason to show this kind plainly, and a rule for the organization to
  make, not the app.
- A psychiatrist is `doctor` with the Mental health field. An anesthesiologist is `doctor` with
  the Anesthesia field. A surgeon is `doctor` with an orthopedic specialty.
- Candidates left for a clinician to rule on: physiotherapist (the Red Cross lists one among the
  key people of a surgical hospital, research §4), dentist, paramedic, laboratory and X-ray
  technician, social worker as a row of its own.
- For data exchange the kind would travel as FHIR's role code, never as a qualification
  (research §1). Not in the first version.

The stage, asked of everyone except "Not a health professional":

| Key | Words on screen | Shown after the name as |
| --- | --- | --- |
| `qualified` | **Qualified** · I have completed the training for this profession. | Nothing: "Doctor" |
| `in_training` | **In training** · I work under supervision in a training post (resident, registrar, intern, house officer). | "Doctor, in training" |
| `student` | **Student** · I am still studying for this profession. | "Doctor, student" |

"Qualified" here is the person's answer to a question. The profile and every screen that shows a
kind can open one sentence: "Stated by Jane Doe at sign-up. Accepted by an admin of {Organization}
on 22 Dec 2026. Firstline does not check licences."

## Sign-up, screen by screen

The same words on web and phone. On the web each screen is a step of the existing form; on the
phone, a step of the existing sign-up flow. Step counts are for a clinician.

**1 of 7 · Account type** (exists; one sentence changes)

> **How will you use Firstline?**
> ( ) **Clinician** · Treats patients: notes, prescriptions and the anesthesia record.
> ( ) **Triage** · Registers new patients and sorts them: status, priority and specialty.
>
> Next we ask what kind of care provider you are. An admin of {Organization} reads your answers
> before your account is approved.

- The phone's card text "Consulting physician or surgeon" goes; both cards use the sentences
  above (they are the demo wizard's, `docs/features/specialties-and-demo-entry/README.md`, S2).
- "Please have your medical license ready" moves to screen 5, where it is known whether it
  applies.

**2 of 7 · Credentials**, **3 of 7 · Two-factor**, **4 of 7 · Profile**: unchanged. Profile is
where the field and specialties are chosen.

**5 of 7 · Your profession** (new)

> **What kind of care provider are you?**
> Pick the one that fits best.
>
> ( ) Doctor · physician or surgeon
> ( ) Clinical officer or physician assistant
> ( ) Nurse
> ( ) Midwife
> ( ) Pharmacist
> ( ) Nurse anesthetist
> ( ) Anesthetic officer or anesthesia technician
> ( ) Other
>
> **Where are you in your training?**
> ( ) **Qualified** · I have completed the training for this profession.
> ( ) **In training** · I work under supervision in a training post (resident, registrar, intern,
>     house officer).
> ( ) **Student** · I am still studying for this profession.
>
> An admin of {Organization} sees both answers. Firstline does not check licences and does not
> decide what you may do: your organization and the law where you work do.
> [ Back ] [ **Next** ]

- Nothing is selected at first. **Next** works once both are answered.
- The anesthesia rows show only when the organization uses Anesthesia; the mental-health rows
  only when it uses Mental health. An orthopedic organization sees six rows.
- **Other** opens one box under it: "Your profession", 60 characters, required.
- The second question appears once the first is answered, on the same screen (a short related
  question may be revealed in place; a long one belongs on its own screen, research §5).
- A Triage account sees the same screen with a first row "Not a health professional ·
  coordinator, interpreter, logistics". Choosing it hides the second question.

On the phone:

- Each choice is a full-width card with a radio mark, the component the role cards of screen 1
  use. The list scrolls; **Next** stays in the sticky footer the other steps have.
- **Other** opens its text field under the card. The keyboard must not cover **Next**.
- The steps bar reads "Profession".
- A build from before this step keeps its six steps and sends no kind. The server accepts that:
  the kind is empty and the person is asked later (see the edge cases).

**6 of 7 · Licence or registration** (exists; words follow screen 5)

| Answer on screen 5 | Heading | Sentence | Needed to go on |
| --- | --- | --- | --- |
| Qualified or in training | Licence or registration | "Upload your licence or registration. An admin of {Organization} looks at it before approving you." | As today |
| Student | Proof of enrolment | "If you have a letter or card from your school, upload it. An admin of {Organization} looks at it before approving you." | Nothing: **Skip** is offered |
| Other | Licence or registration | "If your profession has a licence or registration, upload it." | Nothing: **Skip** is offered |

Today the files are asked for once per specialty. That stays in the first version (Q49).

**7 of 7 · Missions**: unchanged.

### What the approving admin sees

In **New Signups**, web and phone, each person gains one line and the screen one sentence.

> **Jane Doe** · Clinician · Hand & Upper Extremity
> Says: **Doctor, in training**
> [ View licence ]
>
> Approving means {Organization} accepts this person as described. Firstline has not checked any
> licence.

- "Other" reads **Says: Other, "orthopaedic technologist"**, the text as typed.
- An admin can change the kind and the stage before approving, the way they change an account
  type. The change is logged as the admin's.
- A student who asked for a Clinician account gets one more line, in the first version only:
  "A Clinician account can write and send prescriptions. Triage accounts cannot." The admin
  approves, changes the account type, or denies. That is the organization deciding with the one
  lever that exists today.
- No field for a licence number, an issuing body or an expiry date. Typed into this app they
  would look checked and be nothing of the kind (F8).

### After sign-up

| Where | What shows |
| --- | --- |
| Profile | "Doctor, in training", with **Request a change** for non-admins, exactly as account type and specialties work today. Words while waiting: "Requested: Doctor. Waiting for an admin." |
| Staff lists, care team, message headers | The kind after the name where there is room |
| An anesthesia case's staff form | The provider type is filled in from the kind when the table above has a default; it stays editable per case, because a case records what the person was that day |
| Accounts that existed before | The kind is empty and reads "Not stated". At the next sign-in they get screen 5 as a single page titled "One question about you"; the answer goes to an admin as a request (Q48) |
| The demo | Seeded staff get kinds, including one non-physician anesthesia provider. The entry wizard keeps its three questions and does not ask for a kind |

## The prescription

Today: "Prescribing Doctor: Jane Doe" and "Doctor Specialty: Hand & Upper Extremity".

Proposed, wherever a prescription is shown or printed to staff and pharmacists:

> **Prescriber**
> Jane Doe
> Doctor, in training · Hand & Upper Extremity
> As recorded by {Organization}

- The second line is the kind **as it was when the prescription was written**, kept on the order
  as text (F11). A prescriber with no kind stated has no second line, as today.
- "As recorded by" is the claim the app can stand behind: the organization recorded it.
- "Dr." comes before a name only when that account's kind is `doctor`. Everyone else is named
  without a title (Q47). This covers the message to the patient (in eight languages), the
  call screen, the phone's prescription sheet and the shared summary (F10).
- What a patient reads is in eight languages. The label becomes "Prescriber" with Kyle's Q40
  change. The kind is added there only once each kind's name has been translated by someone who
  reads the language; until then the patient's view shows the name alone.
- A pharmacist's view shows the kind from the first version: it is in English and it is where
  the question "who wrote this" is asked.

**A trainee or a student, first version (label only):** nothing is blocked. The prescription
says "Doctor, in training" or "Doctor, student" in plain sight, and the admin was told at
approval what a Clinician account can do.

**Second version, when the organization has switched rules on:**

| The organization's rule for this kind and stage | What happens |
| --- | --- |
| Writes and sends | As today |
| Writes; someone else countersigns | The prescription is saved as **Waiting for a countersignature**. It has no pharmacy code and nothing goes to the patient. A person the organization allows to countersign opens it, reads it, and chooses **Countersign and send** or **Send back** with a note. It then reads "Written by Sam Lee (Doctor, student). Countersigned by Jane Doe (Doctor)." |
| Does not prescribe | The buttons are hidden, and the server refuses with "{Organization} has not set up prescribing for your kind of account. Ask an admin." |
| No rule saved, or rules switched off | As today |

Controlled drugs get no rule in either version (research §3 shows they are a separate decision
in every country read). They come back when prescriptions can mark a medicine as controlled.

### The admin screen of the second version

> **Who may do what**
> Your organization decides this. Firstline does not know the law where you work and checks no
> licence. While this is off, every Clinician account writes and sends prescriptions and charts
> the anesthesia record, as before.
>
> [ switch ] **Use these rules**
>
> | Kind | Prescriptions | May countersign | Anesthesia record |
> | --- | --- | --- | --- |
> | Doctor | Writes and sends | Yes | Charts |
> | Doctor, in training | Choose | Choose | Choose |
> | Nurse anesthetist | Choose | Choose | Choose |
> | Doctor, student | Choose | Choose | Choose |
> | Not stated | Choose | Choose | Choose |
>
> Last saved by Amal Haddad on 3 Jan 2027.

- One row per kind and stage that an account of this organization holds, plus "Not stated".
- Rows for qualified kinds that could prescribe before start at "Writes and sends" and "Charts",
  which is what happens today. Every other cell starts at **Choose**.
- The switch cannot be turned on while a cell reads **Choose**. So no rule takes effect that an
  admin of the organization did not pick.
- Triage accounts are not in the table: they cannot prescribe or chart today, and this screen
  only narrows.

## Data model, in outline

```
provider_kinds            id, key (unique), name, field_id (null: every field),
                          audience (clinician | triage | both), who_group, sort,
                          retired_at, created_at
users.provider_kind_id    -> provider_kinds; null = not stated
users.provider_kind_other text, 60 characters, only with the kind "other"
users.training_stage      qualified | in_training | student; null = not stated
rx_orders.prescriber_kind text: the words shown that day; null on old rows
med_orders.prescriber_kind  the same

-- second version
practice_rules            provider_kind_id (null: not stated), training_stage,
                          prescribing (send | countersign | none), may_countersign,
                          anesthesia_chart, set_by, set_at
organization setting      practice rules on or off, default off
rx_orders                 countersigned_by, countersigned_at, countersigner_kind,
                          and a state "waiting for a countersignature"
```

- **Beside the specialty tables.** `provider_kinds.field_id` points at `specialty_fields`, so a
  row can belong to a field. A person has one kind, whatever fields they hold. Built-in rows
  have fixed keys and are written by the same kind of file as the built-in specialties
  (`docs/features/specialties-and-demo-entry/README.md`, D4).
- **Beside the account type.** Account type: which work a person does in the app, and through it
  chart access and sync. Kind: what the person says they are. Nothing that opens a chart reads
  the kind (F13).
- **The stored account type becomes `Clinician`**, in the change that removes the old specialty
  columns and already makes every phone download again (Kyle's answer to Q41). In that same
  migration: every comparison with `Doctor` in `chart_sync_scope.sql`,
  `PRESCRIBER_ACCOUNT_TYPES`, the anesthesia rule, and the list in `profileChanges.ts`. Done one
  at a time, a clinician would be
  handed every chart or lose the prescribing buttons (F13, F14). If that change slips, the kind
  does not wait for it: it reads nothing from the account type's spelling.
- **Phones.** The sync rules name the columns of `users` they send, so new columns reach no
  phone by themselves. In the first version the phone reads the signed-in person's kind from
  the profile it already loads, and the list of kinds from the public organization profile (the
  specialties plan's D7). Colleagues' kinds on the phone's staff list wait for the sync rule
  change above.
- **Changing a kind** uses the request flow that exists: two more entries beside `accountType`
  and `doctorSpecialty` in `ADMIN_GATED_PROFILE_FIELDS`, the same log.

Side lists a builder must visit: the baseline and `apps/web/scripts/check-migrations.ts`;
`apps/web/lib/backup/columnMaps.ts` and `tables.ts`; `apps/web/lib/demo/resetPlan.ts`, the seed
and `SEED_VERSION`; the demo policy table for any new admin route;
`apps/web/db/schema/shared-types.contract.ts`; the user export; the profile log's field names.
Not the sync rules and not the phone's database schema, until the change above.

## Edge cases

| Case | Handling | Version |
| --- | --- | --- |
| Someone picks a kind the organization later stops using (a field is switched off) | They keep it; it is no longer offered | 1 |
| Two professions (a nurse who is also a midwife) | One kind: "the one that fits best". The other can go in the profile text. A second kind per person is not built | 1 |
| A resident finishes training during a mission | A request to change the stage; an admin accepts; old prescriptions keep "in training" | 1 |
| A kind is renamed by a later release | Stored prescriptions keep the words printed that day | 1 |
| An old app build signs someone up without the new step | The kind is empty, "Not stated"; the person is asked at next sign-in on a build that has the step | 1 |
| An admin creates an account for someone | The create form has both questions, optional; empty reads "Not stated" | 1 |
| A person without an account on an anesthesia case | As today: a typed name and a provider type on the case | 1 |
| The typed "Other" text is rude or a joke | It is shown only to admins until accepted; an admin edits it or denies the account | 1 |
| A student is approved as a Clinician | Allowed if the admin chooses so, having read what that account can do. The kind shows on everything they write | 1 |
| Rules are switched on while prescriptions are half written on phones offline | The server applies the rule when the prescription arrives. One that now needs a countersignature becomes "Waiting for a countersignature"; none is dropped | 2 |
| The only person who may countersign leaves | Waiting prescriptions stay visible to admins with a count on the dashboard; an admin can change the rule, which is logged | 2 |
| A person countersigns their own prescription | Refused | 2 |
| An account with admin rights and the kind "student" | Admin rights do not change the rule for prescribing; the table goes by kind | 2 |
| A kind someone holds is retired, or its field is switched off | They keep it, and their stage can still change. Once an admin takes it away it is not given again | 1 (K1) |
| A request for a kind that stops being offered before an admin decides | It cannot be approved and stays open; the admin declines it | 1 (K1) |
| An admin sets a kind while the person's request for one is open | The request closes, marked with whether the person got what they asked | 1 (K1) |
| A stage without a kind, or a kind without a stage | Refused: a stage is a statement about a profession | 1 (K1) |
| A backup from before kinds is restored | Over a server, what people state stays; on a new server everyone reads "Not stated". A restore never empties the list of kinds | 1 (K1) |
| An admin's phone on a build from before kinds is sent a request for a kind | It shows the field by its stored name and the value as text, and can approve or decline | 1 (K1) |
| A demo visitor | Their own account states nothing (the entry does not ask); the seeded staff's kinds cannot be changed | 1 (K1) |

## What it costs

In worker runs of the size the specialties plan uses. One branch each.

| Phase | What | Runs | Migration | New app build |
| --- | --- | --- | --- | --- |
| K1 | The table with built-in rows, the three columns, the order column; sign-up, user and request routes accept and check the answers; profile log; backup, demo lists and seed; tests | 1 to 2 | One | No |
| K2 | Web: sign-up step, profile, request dialog, New Signups and Existing users, admin create user | 1 | None | No |
| K3 | Phone: the same screens | 1 | None | Yes |
| K4 | Prescription and "Dr." wording on web, phone and in server texts; the kind written onto new orders; a test that bans "licensed", "verified", "certified" from these screens | 1 | None | Yes, for the phone part |
| K5 | User docs, in the phase that ships it; screenshots | 1 | None | No |
| Second version | Rules screen, the waiting state, countersigning on web and phone, offline included | 3 to 4 | One | Yes |

K1 and K2 touch files of the edge-case audit thread (the profile request files). K1's migration
is pushed alone.

## Risks

| Risk | What limits it |
| --- | --- |
| A label reads as a credential ("the app says she is a doctor") | The words "as recorded by", the sentence on every screen that shows a kind, the banned-words test, no licence fields |
| A student prescribes because nothing stops a Clinician account | The admin is told at approval, in words, and can approve as Triage. The kind is printed on what they write. Rules follow in the second version |
| The list is wrong for a country or a field | Built-in rows need a clinician's name in the commit; "Other" always exists; the mental-health rows are a draft until that organization answers |
| The kind creeps into access checks | A rule for agents and a test: no file under `packages/shared/src/care-team/` and no sync function reads it |
| The rename of the stored account type is done in pieces | One migration for the value and everything that compares with it (F13, F14) |
| Before outside testers or a store submission | Revisit whether showing a profession beside a prescription, or the second version's rules, changes how a regulator or a store reviewer reads the app. Not a blocker while Kyle is the only tester |

## Left out of the first version

- Any rule that depends on the kind, and countersigning (second version).
- Controlled-drug rules.
- Licence numbers, issuers, expiry dates, and any check against a register.
- A role per mission or per country, although host countries license per visit (research §4).
- A supervisor named on the account. Two record systems have the field (research §2); here it
  would matter only with countersigning.
- Kinds in the data exchange with other systems.
- More than one kind per person.
- Changing how licence files are stored (they stay one per specialty).
- Kinds the organization adds itself.

## To ask before anything is built

Of a clinician who has been on missions (about ten minutes):

1. Read the list of kinds. Which word is wrong where you work, and who is missing?
2. Is "Qualified / In training / Student" the right cut? Where would a first-year doctor after
   medical school put themselves?
3. On a mission, who writes prescriptions in practice, and does anyone sign for someone else?
4. Would you want to see "Doctor, in training" on a colleague's name and on a prescription?
5. Should a pharmacist see the prescriber's kind? Should the patient?
6. Is "Dr." before a nurse anesthetist's or a clinical officer's name a problem where you work?
7. Do students come on your missions? What do they do in the record today?
8. For anesthesia: is "Nurse anesthetist" and "Anesthetic officer or anesthesia technician"
   enough, and which of them chart alone?

Of each partner organization:

1. Which countries do you work in, and who there decides who may prescribe?
2. How do you check a volunteer's licence today, and who keeps the proof?
3. Do you register each mission and its staff with the host country? Would a list from the app
   help?
4. Which staff titles do you use? Send us the list from a recent mission.
5. Do you take trainees or students, and what are they not allowed to do?
6. Does the host country ask that a prescription carry the prescriber's profession or a
   registration number?
7. For mental health: who are the staff by title, and which of them write in a record? (This is
   question 1 of the specialties plan's list for that organization.)

## Coordinating with

| Other work | Where | What it means here |
| --- | --- | --- |
| The specialties plan, revised on 22 Dec 2026 into the work order for the cutover and the kinds | `docs/features/specialties-and-demo-entry/README.md` | **It holds the phases (K1 to K5), their order and Kyle's answers to Q43 to Q50; where it differs from this file, it wins** (existing accounts are never prompted, every Clinician account uploads a document, the stored account type is renamed in the cutover, the kinds reach phones with the cutover's sync rules). Its earlier D13 read: "Non-physician staff: account type stays `Doctor` (shown as Clinician) with a **provider type** on the account, per field, not synced." This proposal keeps the first half and changes the second: one kind per account, a stage beside it, rows that may belong to a field. Its phase P1 becomes K1 to K4. Its data model lines `provider_types` and `users.provider_type_id` become the lines above |
| The anesthesia plan | `docs/features/anesthesia/README.md`, D11 and Q7 | Consistent: "A Doctor account with an Anesthesia specialty and a provider type". The case form's provider type stays; it gains a default |
| The edge-case audit thread | `docs/audits/edge-case-audit.md` | Owns the profile request files and chart access. K1 and K2 add two request fields; chart access is not touched |
| "Clinician" as the word | `feat/clinician-word`, phases W1 to W3 | The guard test there is the model for the banned-words test in K4. Q40's wording change and K4 edit the same prescription strings: do them in one branch |

## Open questions

For the board, section "Care provider kinds". Each has a default, so nothing waits.

| # | Question | Default |
| --- | --- | --- |
| Q43 | One list, or two short questions (profession, then stage)? | Two short questions |
| Q44 | Should the kind change what people may do? | A label first; rules the organization switches on, later |
| Q45 | Are Triage accounts asked too? | Yes, with "Not a health professional" as a choice |
| Q46 | What does a prescription say about the prescriber? | Name, kind, specialty, "as recorded by" the organization |
| Q47 | "Dr." before names in texts the app writes | Only when the account's kind is Doctor |
| Q48 | Accounts that exist already | Asked at next sign-in; an admin accepts the answer |
| Q49 | Students and others with no licence to upload | They may skip the upload; the admin sees that they did |
| Q50 | Store the account type as `Clinician` when the old specialty columns go | Yes, in that same change |

## Rules for agents working on this

- Read `docs/audits/edge-case-audit.md` first and rebase on `main`. Tell the lead before
  touching the profile request files or anything under `packages/shared/src/care-team/`.
- A kind never opens or closes a chart and is never read by the sync scope function.
- No screen, notice, e-mail, export or docs page says "licensed", "verified", "certified" or
  "qualified to" about a person. "Qualified" appears only as the name of the stage the person
  chose.
- No rule about who may do what ships filled in for trainees or students. No migration seeds
  `practice_rules`.
- A clinical name enters the built-in rows only with the name of the clinician who confirmed it,
  in the commit body.
- One migration per phase at most, generated, never numbered in a plan or a commit message.
- User docs describe a kind only in the phase that ships it.
- Made-up people only in seeds and tests. Never edit a `CLAUDE.md` or `AGENTS.md`.
- New edge cases go into the table above in the same branch.

## Tracking

| Phase | Status |
| --- | --- |
| Research and proposal | Written 22 Dec 2026 on `research/care-provider-kinds`. Kyle answered Q43 to Q50 the same day |
| K1 | Built on `feat/provider-kinds`, 22 Dec 2026: the server side (the catalogue with the first six kinds, the columns, the routes, the guard). What it built and what later phases need from it is in `docs/features/specialties-and-demo-entry/README.md` under K1. Nothing asks yet |
| K2 to K5 | Not started. Scheduled in `docs/features/specialties-and-demo-entry/README.md`: K2 and K3 in wave 4, K4 in wave 6, K5 in wave 7 |
| Second version | Not started. Waits for a clinician's and a partner organization's answers |

Next task: none here. The phases are dispatched from the specialties plan.
