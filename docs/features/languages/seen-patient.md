# The patient's pages, right to left and in German: what was seen

Package 1B (`lang-p1-patient-pages`), 2026-12-23. Base: `feat/languages` at f63b3b1c.
Seen on a scratch stack with made-up patients, one per language, `PATIENT_DRAFT_LANGUAGES=de`,
`UI_LANGUAGES` unset. Pictures and their readings are outside the repository. Nobody who reads
Arabic, Farsi, Urdu, Pashto or German as a first language has looked at any of this.

## Every page a patient or a pharmacist can see

"Texts from" names where the words come from. "Patient table" means one of the hand-kept tables
in `recon.md` R2; "written in" means English written straight into the component.

| Route | Who | Component | Texts from | Languages | Language picked by |
|---|---|---|---|---|---|
| `/telegram-patient/<token>` (intake form) | patient | `components/telegram-patient/TelegramPatientFormContainer.tsx` and `container/intake-form/**` | `patient-form-translations.ts`; written in: "Patient ID", "Select an option", the empty-field messages, "MM/DD/YYYY", "Submitting form..." | 8 + German when on | the patient's buttons at the top; kept in the browser (`language-storage`) |
| same, confirmation drawer | patient | `container/intake-form/confirmation/confirmation-content.tsx` | `confirmation-drawer-translations.ts`; the registration terms from `GET /api/org/legal/patient_agreement` (`packages/shared/src/legal-content/templates/patient.ts` or the admin's text) | 8 + German | the form's language |
| same, link already used ("form sent") | patient | `container/existing-patient/SubmittedPatientView.tsx` | `patient-form-translations.ts`; written in: "Patient ID:", "Name:" | 8 + German | the form's language |
| `/telegram-patient/access-denied`, `/new-patient/telegram/access-denied` | patient | `container/access-denied.tsx` | `access-denied-translations.ts` | 8 + German | its own buttons; always starts in English |
| `/new-patient/telegram/<id>` | patient | `app/new-patient/telegram/[id]/page.tsx` | none: sends on to the access-denied page | - | - |
| `/new-patient` (about registering) | patient | `aboutPage/NewPatientTimeline.tsx`, `StepItem.tsx`, `LanguagePopover.tsx` in the top bar | `NewPatientTranslations.ts` | English, Arabic, Pashto, Farsi + German when on; the others see English | the top bar's menu; the page resets the kept language to English on every open |
| `/rx-order/patient/<id>` (prescription page), access-code step, locked step | patient | `components/rxQrCode/PatientRxView.tsx`, `AccessCodeGate.tsx`, `PatientCancelSection.tsx`, `prescriptionTable.ts` | `packages/shared/src/medications/patient-rx-translations.ts`, `cancellation.ts`; drug, dose, how often and diagnosis as the clinician typed them | 8 + German | `?lang=` on the link, then the page's menu |
| `/rx-order/pharmacy/<id>` (pharmacy page) and its identity step | pharmacist | `rxQrCode/PharmacyView.tsx`, `PharmacyIdentityGate.tsx`, staff's `CancelPrescriptionDialog.tsx` | written in, English | English | none (the staff language marker may translate it when `UI_LANGUAGES` is set: not looked at) |
| `/call?invite=<token>` (video call) | patient | `components/patient-chart/videocall/PatientVideoCall.tsx` and the `Patient*` parts beside it | `video-call-patient-translations.ts` | 8 + German | the patient's stored language (join answer), before that `?lang=` |
| `/patient-privacy?lang=` | patient | `app/patient-privacy/page.tsx`, `components/legal/LegalDocumentView.tsx` | published document or `legal-content/templates/patient.ts`; `components/org/legalTranslations.ts` | 8 + German | `?lang=` |
| footer of every page above | patient | `components/org/PatientFooter.tsx` | `patientFooterTranslations.ts`; the organization's name, e-mail and phone | 8 + German | the language kept in the browser, not the page's own |
| `/about` | anyone | `app/about/page.tsx` | none: sends to firstline.care | - | - |
| patient portal (`/portal/…`) | patient | not on this branch or on `main`: only its tables (migration `0094_patient_portal`), `packages/shared/src/patient-portal/` (rules, notice texts) and the guard `lib/portal/portalBoundary.test.ts` | - | - | not served here; nothing to walk |

Error and expiry states inside these pages: wrong code, too many attempts, locked link, a
cancelled or dispensed prescription, an invalid or expired call link, a link already used.

### Texts the bot and the server send (listed, not changed)

| What | Where it is made | Languages |
|---|---|---|
| Link to the intake form | `apps/web/utils/telegram/registrationLinkMessage.ts` | 8 + German |
| "Thank you, registered" | `apps/web/utils/telegram/postRegistrationConfirmation.ts` | 8 + German |
| Link code for staff-started chats | `apps/web/utils/telegram/linkCodeMessages.ts` | 8 + German |
| Record deleted | `apps/web/utils/telegram/sendPatientDeletionMessage.ts` | its own 4 + German |
| Prescription link and access code | `packages/shared/src/medications/prescription-message.ts` | 8 + German |
| Prescription cancelled, with the reason | `packages/shared/src/medications/cancellation.ts` | 8 + German |
| Video-call invitation | `packages/shared/src/video-call/invite-message.ts` | 8 + German |
| Intake prompts an admin can edit | `adminDashboard/sections/patient-intake/default-telegram-prompts.ts` | 8 + German |
| Portal notices (unmerged portal) | `packages/shared/src/patient-portal/texts/notices.ts` | 8 |
| The Go bot's own replies | `apps/notifications-server/` (18 literals, `phases/1-patient-side.md` C) | English and some Arabic |
| Chat messages translated by the service | `apps/web/app/api/translate/route.ts` | Arabic and English only |

## What the walk found

Walked twice ("before" on f63b3b1c, "after" on this branch): every page above, all nine
patient languages, 390 and 1280 wide, light colours. 144 states before, 156 after. The pharmacy
page only in Arabic and German (it has one language). Pictures read by eye.

| # | What a patient saw before | Also on `main` | Now |
|---|---|---|---|
| 1 | Intake form in Arabic, Farsi, Urdu, Pashto: no direction at all. Labels at the left, colons and question marks at the wrong end, yes and no and the radio buttons in left-to-right order | yes (no `dir` in the form on `main`) | right to left, with its `lang`; Radix parts follow |
| 2 | Date of birth on the intake form: typed day first (`10.01.1992`, as in Germany and most of the Arab world) it is read month first and kept as 1 October 1992. Arabic-Indic digits are dropped without a word: the field stays empty | yes (same field on `main`) | **not changed**: listed for the owner (it changes what is stored) |
| 3 | Prescription page dates: the date of birth always month first (`1/10/1992`), the two other dates in the phone's own form: Solar Hijri on a Farsi phone (`۱۴۰۵/۹/۱۰`), `1.12.2026` on a German one | yes | **not changed**: listed for the owner (English would change too) |
| 4 | Page about registering in Arabic, Farsi, Pashto: right aligned on a left-to-right base, so full stops and names sat at the wrong end; German title cut at 390 | yes, and on `main` German is drawn right to left too | right to left with its `lang`; German title whole |
| 5 | Access-denied card, "form sent" view, confirmation drawer and footer: no direction; the `/url` command could read `url/` | yes | right to left with `lang`; `/url` and record ids are clinical runs |

Smaller things fixed: table headers of the prescription page left-aligned on a right-to-left
page; icons beside text with physical margins; the QR dialog had no direction; the cancel note
and the pharmacy name field had no `dir="auto"`; the pharmacy date field had no `dir="ltr"`.

Added by this branch's first fix and then put right: with `lang="ur"` browsers draw Urdu in
Nastaliq, which needs taller lines; titles and labels touched or overlapped until the Urdu
boxes got more line room (`URDU_LINE_ROOM`).

English, Spanish, French, Turkish and German: the same text on every page before and after
(compared by script); no picture showed a layout change.

## The pharmacy's date-of-birth check

Tried on the scratch stack against made-up patients (stored date of birth 10 January 1992).
Nothing stored or compared was changed.

- The pharmacist's date field is a browser date field. Typed on a browser set to Arabic (Egypt)
  or German, it sends `1992-01-10`, and the check opens. So the field itself is fine.
- Sent by hand, the check opens for `1992-01-10`, `1992-1-10`, `01/10/1992`, `10 Jan 1992` and
  ISO with a time; it refuses `10.01.1992`, `10/01/1992` and Arabic-Indic or Persian digits.
  It refuses a day off and day and month swapped. Family name: capitals and spaces are fine.
- The risk is upstream (finding 2): a patient who types the date day first on the intake form
  is stored with day and month swapped. The pharmacist then enters the true date from the
  patient's papers and is refused, and every refusal counts towards the lock.
- The prescription page shows the date of birth month first (`1/10/1992`): a pharmacist who
  reads day first would type 1 October and be refused.

## T7 and T9

- T7 (page translation leaves `translate="no"` alone): **partly**. On the Arabic prescription
  page the drug, the dose, the date of birth and both dates carry `translate="no"`. "How often"
  (`Once daily at 22:00`) and the diagnosis do not: they are the clinician's words. A browser's
  translation itself was not run (it cannot be driven in the test browser).
- T9 (Arabic print keeps doses left to right): **yes**. Printed to PDF from the Arabic page:
  `500 mg`, `0.5 g`, `12.5 units`, `2 puffs`, the dates and `Once daily at 22:00` read left to
  right. The print is the screen as it is (grey background, dark details box); no print layout.

## Texts that look wrong, for a native reader (not changed)

Each comes from a patient text table; the guard in `apps/web/lib/patientWords.test.ts` keeps
them until a named reader confirms new wording.

| Where | Language | Text | Why it looks wrong | Seen in |
|---|---|---|---|---|
| intake form, date of birth label | Arabic | العمر | means "age" | picture `dob-typed-ar-latin-1` |
| same | Farsi, Pashto | (the brief says "age" too) | not read by me | walk pictures `after-intake-fa/ps-390-1` |
| intake form, family name label | Arabic | العائلة اسم | the two words in reversed order (اسم العائلة) | picture `after-intake-ar-390-1` |
| intake form, gender preference "No Preference" | Arabic, Farsi, Pashto | (per the brief: reads "No" or "None") | not read by me | walk pictures `after-intake-*-390-2` |
| intake form | all | `MM/DD/YYYY`, `ft/in`, "Patient ID", "Not available", "Select an option", "Submitting..." | English on every language's form | walk pictures |
| confirmation drawer | all | "Could not load the registration terms ..." | English | code only |
| prescription page | all | "Invalid or missing UUID" | English | code only |
| pharmacy page | all | the whole page | English only (it is for staff) | `after-pharmacy-*` |
| page about registering | Urdu, Turkish, Spanish, French | the whole page | English: the page has four languages | walk pictures |

## Merging

- `main` does not hold `ClinicalValue.tsx`; merging `main` into this branch touches none of these
  files.
- `fix/patient-rx-dose-direction` (not merged) conflicts in `PatientRxView.tsx`: keep this
  branch's `Clinical` cells and leave out its `ClinicalValue.tsx`.
