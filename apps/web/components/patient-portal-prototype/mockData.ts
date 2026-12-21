// apps/web/components/patient-portal-prototype/mockData.ts
//
// Made-up data for the patient portal prototype (/portal-prototype). Nothing
// here is real and nothing is saved. Every screen of the prototype reads from
// this one file, so the story stays the same from screen to screen.

export const CLINIC = "Firstline Demo Clinic"
export const MISSION = "Mosul Surgical Mission 2027"

export const PATIENT = {
  firstName: "Amira",
  lastName: "Haddad",
  firstNameAr: "أميرة",
  dateOfBirth: "3 March 1991",
  phone: "+964 700 000 0123",
  language: "English",
  recordNumber: "P-10234",
}

export const STAFF = {
  lena: { name: "Dr. Lena Brandt", role: "Surgeon", initials: "LB" },
  omar: { name: "Nurse Omar Saleh", role: "Nurse", initials: "OS" },
} as const

export type StaffKey = keyof typeof STAFF

/** Number shown on the other device and repeated by the bot. Made up. */
export const SIGN_IN_NUMBER = "482 913"
/** Short code the pharmacy asks for. Made up. */
export const PRESCRIPTION_CODE = "731 205"

export const NEW_MESSAGES = 2
export const VIDEO_CALL = { day: "tomorrow", time: "10:00", opensAt: "9:55", with: STAFF.lena.name }

/** Static voice-note waveform: bar heights in percent. */
export const WAVEFORM = [
  30, 45, 60, 80, 55, 40, 70, 90, 65, 50, 35, 60, 85, 75, 45, 30, 55, 70, 40, 25, 50, 65, 80, 60, 35, 45,
  30, 20,
]

// ---------------------------------------------------------------------------
// The conversation. Texts exist in English and Arabic; `translated` marks a
// staff message written in another language and translated for the patient.
// ---------------------------------------------------------------------------

export type Lang = "English" | "Arabic"

type Text = Record<Lang, string>

export type PortalMessage =
  | { id: string; kind: "day"; label: Text }
  | { id: string; kind: "staff"; from: StaffKey; time: string; text: Text; translated?: { original: Text; fromLang: Text } }
  | { id: string; kind: "patient"; time: string; text: Text }
  | { id: string; kind: "photo"; time: string; caption: Text }
  | { id: string; kind: "voice"; time: string; duration: string }
  | { id: string; kind: "call"; from: StaffKey; time: string }
  | { id: string; kind: "prescription"; from: StaffKey; time: string; medicine: string; dose: Text }

export const CONVERSATION: PortalMessage[] = [
  { id: "d1", kind: "day", label: { English: "Yesterday", Arabic: "أمس" } },
  {
    id: "m1",
    kind: "staff",
    from: "lena",
    time: "09:12",
    text: {
      English: "Good morning Amira. How is the wound today? Can you send a photo?",
      Arabic: "صباح الخير يا أميرة. كيف الجرح اليوم؟ هل يمكنك إرسال صورة؟",
    },
  },
  {
    id: "m2",
    kind: "patient",
    time: "09:20",
    text: {
      English: "Good morning. It is a bit red. Here is a photo.",
      Arabic: "صباح الخير. فيه احمرار قليل. هذه صورة.",
    },
  },
  { id: "m3", kind: "photo", time: "09:21", caption: { English: "Photo", Arabic: "صورة" } },
  { id: "m4", kind: "voice", time: "09:23", duration: "0:42" },
  { id: "d2", kind: "day", label: { English: "Today", Arabic: "اليوم" } },
  {
    id: "m5",
    kind: "staff",
    from: "omar",
    time: "08:05",
    // In the English screen Omar wrote in Arabic; in the Arabic screen Lena's
    // English note is the original. Either way the patient reads their language.
    text: {
      English: "The photo looks good. Keep the wound dry and change the dressing every day.",
      Arabic: "الصورة تبدو جيدة. حافظي على الجرح جافاً وغيّري الضماد كل يوم.",
    },
    translated: {
      original: {
        English: "الصورة تبدو جيدة. حافظي على الجرح جافاً وغيّري الضماد كل يوم.",
        Arabic: "The photo looks good. Keep the wound dry and change the dressing every day.",
      },
      fromLang: { English: "Arabic", Arabic: "الإنجليزية" },
    },
  },
  { id: "m6", kind: "call", from: "lena", time: "08:10" },
  {
    id: "m7",
    kind: "prescription",
    from: "lena",
    time: "08:12",
    medicine: "Amoxicillin 500 mg",
    dose: { English: "3 times a day for 7 days", Arabic: "٣ مرات في اليوم لمدة ٧ أيام" },
  },
]

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

export type DocKind = "prescription" | "pdf" | "form" | "summary"

export type PortalDocument = {
  id: string
  kind: DocKind
  title: string
  detail?: string
  sharedBy: string
  date: string
  status?: "ready" | "collected"
}

export const DOCUMENTS: PortalDocument[] = [
  {
    id: "rx1",
    kind: "prescription",
    title: "Amoxicillin 500 mg",
    detail: "3 times a day for 7 days",
    sharedBy: STAFF.lena.name,
    date: "Today",
    status: "ready",
  },
  {
    id: "rx2",
    kind: "prescription",
    title: "Paracetamol 500 mg",
    detail: "When needed, up to 4 a day",
    sharedBy: STAFF.lena.name,
    date: "10 Dec",
    status: "collected",
  },
  { id: "plan", kind: "pdf", title: "Care plan after surgery", detail: "PDF · 2 pages", sharedBy: STAFF.lena.name, date: "14 Dec" },
  { id: "form", kind: "form", title: "Health questions", detail: "Filled on 12 Dec", sharedBy: "You", date: "12 Dec" },
  { id: "visit", kind: "summary", title: "Visit summary", detail: "Check-up before surgery", sharedBy: STAFF.omar.name, date: "10 Dec" },
]

// ---------------------------------------------------------------------------
// Me
// ---------------------------------------------------------------------------

export const DEVICES = [
  { id: "phone", kind: "phone" as const, name: "This phone", detail: "Signed in now", current: true },
  { id: "laptop", kind: "laptop" as const, name: "A laptop", detail: "Chrome · 2 days ago", current: false },
]

/** A guardian's children (design only, states page). */
export const CHILDREN = [
  { id: "c1", name: "Yusuf", age: 7 },
  { id: "c2", name: "Lina", age: 4 },
]

// ---------------------------------------------------------------------------
// Staff side
// ---------------------------------------------------------------------------

export const MISSION_PATIENTS_ON_TELEGRAM = 34

export type StaffChatMessage = {
  id: string
  self: boolean
  initials: string
  text: string
  time: string
  translated?: boolean
}

/** The doctor's view of the same conversation (no patient name: staff screens use initials). */
export const STAFF_CHAT: StaffChatMessage[] = [
  { id: "s1", self: true, initials: "LB", text: "Good morning. How is the wound today? Can you send a photo?", time: "Yesterday 09:12" },
  { id: "s2", self: false, initials: "AH", text: "صباح الخير. فيه احمرار قليل. هذه صورة.", time: "Yesterday 09:20", translated: true },
  { id: "s3", self: false, initials: "AH", text: "Photo · wound, left arm", time: "Yesterday 09:21" },
  { id: "s4", self: false, initials: "AH", text: "Voice note · 0:42", time: "Yesterday 09:23" },
  { id: "s5", self: true, initials: "LB", text: "Video call invite sent: tomorrow 10:00", time: "Today 08:10" },
]
