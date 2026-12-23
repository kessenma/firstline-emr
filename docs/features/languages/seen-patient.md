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
