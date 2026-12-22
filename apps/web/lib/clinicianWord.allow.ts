// The texts that still say "doctor" on purpose (see clinicianWord.guard.test.ts, which fails
// for a text that is not listed here and for an entry that no longer exists).
//
// `text` is the text, or a part of it that is enough to tell it apart within the file.
// `kind` says which rule keeps it:
//   patient       a patient reads it. Kyle's open question (Q40) decides these together.
//   prescription  the prescription and the order behind it: "Prescribing Doctor" on screen as
//                 on paper, and what the pharmacy reads.
//   physician     it means a physician, not the kind of account.
//   stored        a value that is stored, sent, exported or kept as a record. Stored values do
//                 not change; where people read one, a display map gives the word.
//   request       it names values a request may send.
//   other-thread  a file of the other work thread that this phase's section does not name.
//   seed          demo seed text; the seed does not change in this phase.

export type AllowedKind =
  | "patient"
  | "prescription"
  | "physician"
  | "stored"
  | "request"
  | "other-thread"
  | "seed";

export interface AllowedDoctorText {
  file: string;
  text: string;
  kind: AllowedKind;
  why: string;
}

const RX_TRANSLATIONS = "packages/shared/src/medications/patient-rx-translations.ts";
const RX_MESSAGE = "packages/shared/src/medications/prescription-message.ts";
const CALL_TRANSLATIONS = "apps/web/components/patient-chart/videocall/video-call-patient-translations.ts";
const GROUP_HELPERS = "apps/web/lib/internal-messages-helpers.ts";
const SEED = "apps/web/lib/demo/seed.ts";

const PATIENT_RX_PAGE = "The prescription page a patient opens from their chat (English row of a translated table).";
const PATIENT_CALL = "The video call page a patient sees (English row of a translated table).";
const GROUP_TITLE =
  "A group chat title as stored in internal_message_threads.title; the server finds the chat by it. People read it through groupChatTitleWord().";

export const ALLOWED_DOCTOR_TEXTS: readonly AllowedDoctorText[] = [
  // ── A patient reads it (Q40) ──────────────────────────────────────────────────────────
  { file: RX_TRANSLATIONS, text: "If you still need this medication, please contact your doctor.", kind: "patient", why: PATIENT_RX_PAGE },
  { file: RX_TRANSLATIONS, text: "Please contact your doctor to refill your prescription.", kind: "patient", why: PATIENT_RX_PAGE },
  { file: RX_TRANSLATIONS, text: "Doctor Information", kind: "patient", why: PATIENT_RX_PAGE },
  { file: RX_TRANSLATIONS, text: "Doctor Specialty", kind: "patient", why: PATIENT_RX_PAGE },
  { file: RX_TRANSLATIONS, text: "Prescribing Doctor", kind: "patient", why: PATIENT_RX_PAGE },
  { file: RX_TRANSLATIONS, text: "Patient and Doctor Information", kind: "patient", why: PATIENT_RX_PAGE },
  { file: RX_TRANSLATIONS, text: "Your doctor sent a 6-digit code in your chat", kind: "patient", why: PATIENT_RX_PAGE },
  { file: RX_TRANSLATIONS, text: "Ask your doctor to send a new code.", kind: "patient", why: PATIENT_RX_PAGE },
  { file: RX_MESSAGE, text: "Your doctor has cancelled your prescription.", kind: "patient", why: "The chat message a patient gets when a prescription is cancelled." },
  { file: RX_MESSAGE, text: "If you still need this medication, please contact your doctor.", kind: "patient", why: "The closing line of the same chat message to a patient." },
  { file: "packages/shared/src/video-call/invite-message.ts", text: "Your doctor is ready for a video call.", kind: "patient", why: "The video call invitation sent to a patient." },
  { file: "packages/shared/src/legal-content/templates/patient.ts", text: "I agree that my doctor and other staff at", kind: "patient", why: "The consent text a patient agrees to; legal wording." },
  { file: "apps/web/utils/telegram/linkCodeMessages.ts", text: "Please ask your doctor for a new one.", kind: "patient", why: "The patient bot's answer to a wrong or expired code." },
  { file: "apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts", text: "Doctor Gender Preference", kind: "patient", why: "A question on the intake form a patient fills in." },
  { file: CALL_TRANSLATIONS, text: "Your doctor has ended the call", kind: "patient", why: PATIENT_CALL },
  { file: CALL_TRANSLATIONS, text: "Your doctor has left the call.", kind: "patient", why: PATIENT_CALL },
  { file: CALL_TRANSLATIONS, text: "Your doctor's phone can write down what is said", kind: "patient", why: PATIENT_CALL },
  { file: CALL_TRANSLATIONS, text: "Notes are being written on the doctor's phone", kind: "patient", why: PATIENT_CALL },
  { file: CALL_TRANSLATIONS, text: "May your doctor save photos?", kind: "patient", why: PATIENT_CALL },
  { file: CALL_TRANSLATIONS, text: "Your doctor saved a photo from this call.", kind: "patient", why: PATIENT_CALL },
  { file: CALL_TRANSLATIONS, text: "Waiting for your doctor to join", kind: "patient", why: PATIENT_CALL },

  // ── The prescription and its order ────────────────────────────────────────────────────
  { file: "apps/web/components/rxQrCode/PharmacyView.tsx", text: "Prescribing Doctor", kind: "prescription", why: "The prescription as the pharmacy reads it." },
  { file: "apps/web/components/rxQrCode/PharmacyView.tsx", text: "Doctor Specialty", kind: "prescription", why: "The prescription as the pharmacy reads it." },
  { file: "apps/web/components/patient-chart/Medications/rx/RxOrderDrawerView.tsx", text: "Prescribing Doctor", kind: "prescription", why: "The prescription on the chart, worded as on the printed and the pharmacy's copy." },
  { file: "apps/web/components/patient-chart/Medications/med/MedOrderView.tsx", text: "Doctor and Patient Details", kind: "prescription", why: "The medication order on the chart: the prescriber's details, as on the prescription." },
  { file: "apps/web/components/adminDashboard/sections/med-orders/MedOrdersView.tsx", text: "Doctor Info", kind: "prescription", why: "The admin list of medication orders: the columns that hold the prescriber kept on each order." },
  { file: "apps/web/lib/fhir/support.ts", text: "prescribing doctor, pharmacy details and a patient link", kind: "prescription", why: "Says what a prescription needs before it can be imported." },

  // ── It means a physician ──────────────────────────────────────────────────────────────
  { file: "packages/shared/src/anesthesia/webRecord.ts", text: "Other doctor", kind: "physician", why: "A provider type on the anesthesia record: a physician who is not an anesthesiologist (anesthesia plan, D11)." },
  { file: "apps/web/lib/providerKinds/builtin.ts", text: "Doctor", kind: "physician", why: "The name of a kind of care provider: a physician or surgeon, as the person states it (clinician-roles, the list to start with). Not the kind of account." },
  { file: "apps/web/components/adminDashboard/MedicalLicenseModal.tsx", text: "this doctor", kind: "physician", why: "About a medical licence, which a physician holds." },
  { file: "apps/web/components/adminDashboard/MedicalLicenseModal.tsx", text: "Doctor", kind: "physician", why: "The licence viewer's title when the holder's name is missing; a medical licence is a physician's." },
  { file: "apps/web/components/adminDashboard/sections/data-exchange/PeoplePanel.tsx", text: "Doctors and nurses named in imported files.", kind: "physician", why: "Practitioners named in files from another system, by their profession there." },

  // ── Stored, sent, exported or kept as a record ───────────────────────────────────────
  { file: "packages/shared/src/user/accountTypes.ts", text: "Doctor", kind: "stored", why: "The stored account word, in the one file that spells it (accountWords.guard.test.ts holds every other file to it)." },
  { file: GROUP_HELPERS, text: "All Doctors", kind: "stored", why: GROUP_TITLE },
  { file: GROUP_HELPERS, text: "All Triage and Doctors", kind: "stored", why: GROUP_TITLE },
  { file: "apps/web/components/messages/InternalMessagesView.tsx", text: "All Doctors", kind: "stored", why: "Compared with the stored title to tell a system group; never shown." },
  { file: "apps/web/components/messages/InternalMessagesView.tsx", text: "All Triage and Doctors", kind: "stored", why: "Compared with the stored title to tell a system group; never shown." },
  { file: "packages/shared/src/messaging/groupChatTitles.ts", text: "All Doctors", kind: "stored", why: "The stored title, as the key of the display map." },
  { file: "packages/shared/src/messaging/groupChatTitles.ts", text: "All Triage and Doctors", kind: "stored", why: "The stored title, as the key of the display map." },
  { file: "apps/web/app/api/patient/care-team/route.ts", text: "Resolved automatically when a doctor yielded lead.", kind: "stored", why: "A note written on the conflict record; old and new records keep the same wording." },
  { file: "apps/web/lib/admin/existingUsersCsv.ts", text: "Doctor Specialty", kind: "stored", why: "A column heading of the exported staff list (CSV); export values do not change." },
  { file: "apps/web/components/patient-chart/export/ExportPatientChartView.tsx", text: "Doctor", kind: "stored", why: "A row label of the exported chart, which may leave the organization; export values do not change." },
  { file: "apps/web/lib/fhir/notes/renderText.ts", text: "Languages: doctor ${}, patient ${}", kind: "stored", why: "Text of a note as exported to another system (FHIR)." },
  { file: "apps/web/lib/fhir/notes/renderText.ts", text: "Doctor", kind: "stored", why: "The speaker's name in an exported call transcript (FHIR)." },

  // ── It names values a request may send ───────────────────────────────────────────────
  { file: "apps/web/app/api/video-call/[sessionId]/upload-audio/route.ts", text: "speaker must be doctor or patient", kind: "request", why: "Names the two values the request field accepts." },

  // ── The other thread's files, not named in this phase ────────────────────────────────
  { file: "apps/web/components/demo/EnterDemoCard.tsx", text: "A doctor, not an admin.", kind: "other-thread", why: "The demo entry card. Phase B2 replaces it with the entry wizard, which asks Triage or Clinician." },
  { file: "apps/web/components/demo/EnterDemoCard.tsx", text: "Enter as a doctor", kind: "other-thread", why: "The demo entry card's button; replaced with the card in phase B2. The docs and the contract quote it." },

  // ── Demo seed ─────────────────────────────────────────────────────────────────────────
  { file: SEED, text: "Can a doctor see me?", kind: "seed", why: "A made-up patient's own words in a seeded chat." },
  { file: SEED, text: "No doctors with this specialty yet.", kind: "seed", why: "A seeded notice. The seed changes with its version, in a seed phase." },
  { file: SEED, text: "New sign-up waiting for approval: Nadia Fares (Doctor)", kind: "seed", why: "A seeded notice. The seed changes with its version, in a seed phase." },
];
