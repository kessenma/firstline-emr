// Docs: https://docs.firstline.care/openemr/what-moves/
// lib/fhir/support.ts
//
// What moves between Firstline and other systems: the code version of the "What moves" table in
// docs/features/openemr-compatibility/fhir-mapping.md (D11). The admin screen's "not sent" list
// and the docs read from here.
//
// Single-writer file: only the phase lead edits it. support.test.ts fails when this constant and
// the Markdown table disagree on any row's File export, Import or Send to OpenEMR status, so
// change the table first, then this file, in the same commit.

/**
 * - `yes`: moves (possibly with a condition, see `detail`).
 * - `no`: doesn't move; `reason` says why.
 * - `never`: must never move (privacy or policy); `reason` says why.
 * - `verify`: planned, waiting on a check against the test server.
 * - `later`: planned for the phase in `phase`.
 */
export type SupportStatus = "yes" | "no" | "never" | "verify" | "later";

export interface DirectionSupport {
  status: SupportStatus;
  /** Phase that adds it, for `later`. */
  phase?: number;
  /** Condition or detail shown with the status, e.g. "if ready (see rules)". */
  detail?: string;
}

/** Which of OpenEMR's two APIs a record is sent through (D20). */
export type SendPath = "fhir" | "openemr-api";

export interface SupportRow {
  /** Stable key for code. */
  key: string;
  /** The "Firstline record" cell of the Markdown table, verbatim. */
  record: string;
  /** FHIR resource type(s) it maps to; null when it has none. */
  resources: string[] | null;
  fileExport: DirectionSupport;
  import: DirectionSupport;
  sendToOpenEmr: DirectionSupport;
  /** How a record is sent once sending is `yes` or `verify`. */
  sendPath: SendPath | null;
  /** Why it doesn't move, for every `no` and `never` (a reader can check it: a finding or decision). */
  reason?: string;
  /**
   * Markdown cells whose wording doesn't start with a status word, keyed by direction. The test
   * compares these verbatim instead of parsing them.
   */
  markdownCells?: Partial<Record<SupportDirection, string>>;
}

export type SupportDirection = "fileExport" | "import" | "sendToOpenEmr";

const yes = (detail?: string): DirectionSupport =>
  detail ? { status: "yes", detail } : { status: "yes" };
const no = (detail?: string): DirectionSupport =>
  detail ? { status: "no", detail } : { status: "no" };
const never: DirectionSupport = { status: "never" };
const later = (phase: number): DirectionSupport => ({ status: "later", phase });
const verify = (detail: string): DirectionSupport => ({ status: "verify", detail });

export const SUPPORT: readonly SupportRow[] = [
  {
    key: "patient",
    record: "Patient (demographics, record number)",
    resources: ["Patient"],
    fileExport: yes(),
    import: yes(),
    sendToOpenEmr: yes("if ready (see rules)"),
    sendPath: "fhir",
  },
  {
    key: "problem",
    record: "Problem (`kind = problem`)",
    resources: ["Condition"],
    fileExport: yes(),
    import: yes(),
    sendToOpenEmr: yes(),
    sendPath: "fhir",
  },
  {
    key: "diagnosis",
    record: "Diagnosis + ICD-10 on the patient row",
    resources: ["Condition"],
    fileExport: yes(),
    import: no("imports become problems"),
    sendToOpenEmr: yes(),
    sendPath: "fhir",
    reason: "Imported conditions become problem-list items, not the patient-row diagnosis (D3).",
  },
  {
    key: "chief_complaint",
    record: "Chief complaint on the patient row",
    resources: ["Condition"],
    fileExport: yes(),
    import: no("health concerns become problems"),
    sendToOpenEmr: yes('in the "Firstline summary" document (V10: OpenEMR would file a health concern as a problem; Q17)'),
    sendPath: "openemr-api",
    reason: "Incoming health concerns become problem-list items, not the patient-row chief complaint (D3).",
  },
  {
    key: "allergy",
    record: "Allergy",
    resources: ["AllergyIntolerance"],
    fileExport: yes(),
    import: yes(),
    sendToOpenEmr: yes(),
    sendPath: "fhir",
  },
  {
    key: "medication",
    record: "Medicine the patient takes",
    resources: ["MedicationRequest"],
    fileExport: yes(),
    import: yes(),
    sendToOpenEmr: yes("through OpenEMR's own medication list (O7, V3: over FHIR it would show as a filled prescription)"),
    sendPath: "openemr-api",
  },
  {
    key: "surgery",
    record: "Surgery",
    resources: ["Procedure"],
    fileExport: yes(),
    import: yes(),
    sendToOpenEmr: yes("through OpenEMR's own API (O11)"),
    sendPath: "openemr-api",
  },
  {
    key: "family_history",
    record: "Family history",
    resources: ["FamilyMemberHistory"],
    fileExport: yes(),
    import: yes("from other systems; OpenEMR has none"),
    sendToOpenEmr: yes('in the "Firstline summary" document (O5: OpenEMR has no family history record; Q17)'),
    sendPath: "openemr-api",
  },
  {
    key: "social_history",
    record: "Smoking, drinking, other drugs",
    resources: ["Observation"],
    fileExport: yes(),
    import: no(),
    sendToOpenEmr: yes('in the "Firstline summary" document (O6: OpenEMR refuses them as records; Q17)'),
    sendPath: "openemr-api",
    reason: "Import doesn't fill them: they are text fields on the patient row (D3).",
  },
  {
    key: "note",
    record: "Note (finished)",
    resources: ["DocumentReference"],
    fileExport: yes(),
    import: yes("clinical notes; documents on pull only"),
    sendToOpenEmr: yes("as a document through OpenEMR's own API (O11, D6)"),
    sendPath: "openemr-api",
  },
  {
    key: "call_transcript",
    record: "Call transcript",
    resources: ["DocumentReference"],
    fileExport: yes(),
    import: no(),
    sendToOpenEmr: yes('as a document labelled "machine transcript, not reviewed" (D6)'),
    sendPath: "openemr-api",
    reason: "Transcripts are made by Firstline's own calls; an incoming document is never one.",
  },
  {
    key: "care_team",
    record: "Care team",
    resources: ["CareTeam"],
    fileExport: yes(),
    import: no(),
    sendToOpenEmr: no(),
    sendPath: null,
    reason:
      "Care team members are Firstline users; staff never cross automatically (D9), so names " +
      "and roles travel as text in files only.",
  },
  {
    key: "prescription",
    record: "Prescription",
    resources: ["MedicationRequest"],
    fileExport: yes("one order per drug"),
    import: no("imported prescriptions become medicines"),
    sendToOpenEmr: yes("one order per drug, tied to its visit when the visit was sent"),
    sendPath: "fhir",
    reason:
      "Imported prescriptions become medicine list items: a Firstline prescription needs a " +
      "prescribing doctor, pharmacy details and a patient link (Q78).",
  },
  {
    key: "visit",
    record: "Visit",
    resources: ["Encounter"],
    fileExport: yes(),
    import: yes(),
    sendToOpenEmr: yes("finished and in-progress visits"),
    sendPath: "fhir",
  },
  {
    key: "vitals",
    record: "Vitals",
    resources: ["Observation"],
    fileExport: yes(),
    import: yes(),
    sendToOpenEmr: yes("inside their visit, no BMI (O6)"),
    sendPath: "fhir",
  },
  {
    key: "labs",
    record: "Labs",
    resources: ["Observation"],
    fileExport: yes(),
    import: yes(),
    sendToOpenEmr: yes("as one text document per visit (O6: refused as records; Q76)"),
    sendPath: "openemr-api",
  },
  {
    key: "organization",
    record: "Organization, missions",
    resources: ["Organization", "Location"],
    fileExport: yes(),
    import: no(),
    sendToOpenEmr: no(),
    sendPath: null,
    reason:
      "Each server describes its own organization and missions; OpenEMR answers Location " +
      'writes with "not yet supported" (O1).',
  },
  {
    key: "staff",
    record: "Staff",
    resources: ["Practitioner"],
    fileExport: yes("name only"),
    import: yes("to `imported_practitioners`"),
    sendToOpenEmr: never,
    sendPath: null,
    reason: "Firstline never creates staff in OpenEMR; it requires a US NPI (O8, D9).",
  },
  {
    key: "med_order",
    record: "Mission medicine order line (`med_orders`)",
    resources: ["MedicationRequest"],
    fileExport: yes(),
    import: no("imported orders become medicines"),
    sendToOpenEmr: yes(),
    sendPath: "fhir",
    reason: "Incoming MedicationRequests become medicine list items, not mission orders.",
  },
  {
    key: "media",
    record: "Photos and other media",
    resources: null,
    fileExport: no(),
    import: no(),
    sendToOpenEmr: no(),
    sendPath: null,
    reason: "Not part of the exchange yet; photos stay in Firstline's own storage.",
  },
  {
    key: "messaging",
    record: "Telegram, video calls, staff chat",
    resources: null,
    fileExport: never,
    import: never,
    sendToOpenEmr: never,
    sendPath: null,
    reason: "Messaging ids, access hashes and chats never leave Firstline (privacy).",
  },
  {
    key: "firstline_only",
    record: "Status, priority, specialties, hospital, ambulation",
    resources: null,
    fileExport: no("Firstline-only"),
    import: no("mission picked by the admin; the rest default"),
    sendToOpenEmr: no(),
    sendPath: null,
    reason: "Firstline workflow fields with no FHIR or OpenEMR equivalent.",
    markdownCells: { import: "mission picked by the admin; the rest default" },
  },
];

/** The row for a key; throws for an unknown key so typos fail loudly. */
export function getSupport(key: string): SupportRow {
  const row = SUPPORT.find((r) => r.key === key);
  if (!row) throw new Error(`Unknown support key: ${key}`);
  return row;
}

/** Rows that are not sent to OpenEMR, with the reason (for the admin "not sent" list). */
export function notSentToOpenEmr(): SupportRow[] {
  return SUPPORT.filter(
    (r) => r.sendToOpenEmr.status === "no" || r.sendToOpenEmr.status === "never",
  );
}

/**
 * Reads one status cell of the Markdown table. Returns null for wording it doesn't recognise
 * (those cells are listed verbatim in `markdownCells`).
 */
export function parseSupportCell(cell: string): DirectionSupport | null {
  const text = cell.trim();
  if (/\*\*verify\*\*/i.test(text)) return { status: "verify" };
  const phase = /^Phase\s+(\d+)/i.exec(text);
  if (phase) return { status: "later", phase: Number(phase[1]) };
  if (/^yes\b/i.test(text)) return { status: "yes" };
  if (/^never\b/i.test(text)) return { status: "never" };
  if (/^no\b/i.test(text)) return { status: "no" };
  // "to `imported_practitioners`", "from other systems; …": moves, to or from a named place.
  if (/^(to|from)\s/i.test(text)) return { status: "yes" };
  return null;
}
