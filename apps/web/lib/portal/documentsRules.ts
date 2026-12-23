// apps/web/lib/portal/documentsRules.ts
//
// Documents and My health for the patient portal, the pure part (docs/features/patient-portal/
// phases/7-documents-and-health.md): the answer shapes, and how stored rows become what a patient
// sees. No database here; lib/portal/documents.ts reads the rows and calls these.
//
// What a patient never gets from here (D14, F30): a visit's `note`, clinical notes, lab results,
// a list item's `note`, items marked inactive or removed, the prescription access code (only its
// hash is stored, F17; the signed-in patient needs none, D22).
//
// The four answer types below are meant for packages/shared/src/patient-portal/types.ts (the
// lead's file; the report's "Needs from lead" has the lines). Until they move, they live here.

import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import type { PatientLanguage } from "@firstline/shared/org";
import {
  portalText,
  type PortalHealthAnswer,
  type PortalListItem,
  type PortalTextKey,
} from "@firstline/shared/patient-portal";
import {
  VITAL_SIGNS,
  formatMeasureNumber,
  measureUnitLabel,
  vitalSignByCode,
  type EncounterClass,
  type VitalSignKey,
} from "@firstline/shared/visits";

// ── Answer shapes (for types.ts) ───────────────────────────────────────────────────────────

/** A prescription's state in the patient's words. */
export const PORTAL_PRESCRIPTION_STATUSES = ["ready", "partly_collected", "collected", "cancelled"] as const;
export type PortalPrescriptionStatus = (typeof PORTAL_PRESCRIPTION_STATUSES)[number];

/** One prescription the care team sent to the patient, as the Documents list shows it. */
export interface PortalPrescription {
  id: string;
  status: PortalPrescriptionStatus;
  prescribedAt: string;
  validUntil: string;
  /** When the care team sent it to the patient. */
  sentAt: string;
  prescriber: string | null;
  /** Medicine names in the order written. */
  medicines: string[];
}

/** GET `/api/portal/prescriptions/{id}`: no access code asked, the session is the proof (D22). */
export interface PortalPrescriptionDetail extends PortalPrescription {
  specialty: string | null;
  city: string | null;
  items: { medicine: string; dose: string; frequency: string; diagnosis: string }[];
  /** The pharmacy QR the patient prescription page shows (`data:image/…`); null when there is none to show. */
  pharmacyQr: string | null;
  cancelledAt: string | null;
}

/** One reading of a visit, units as stored. */
export interface PortalReading {
  /** LOINC code, when the reading has one. */
  code: string | null;
  /** The label as stored ("Temperature"); pages show their own word for a known code. */
  label: string;
  valueNum: number | null;
  valueText: string | null;
  /** UCUM unit as entered. */
  unit: string | null;
  components: { code: string; value: number | null; unit: string | null }[] | null;
}

/** A visit summary: date, kind, reason, who, vital signs. Never the note (D14, F30). */
export interface PortalVisit {
  id: string;
  date: string;
  kind: EncounterClass;
  reason: string | null;
  clinician: string | null;
  readings: PortalReading[];
}

/** The intake form (health questions). */
export interface PortalIntake {
  /** When the patient first got a link to the form (from the bot or the portal); null when never. */
  sentAt: string | null;
  /** When the patient last sent answers; null when never. */
  submittedAt: string | null;
  /**
   * The care team has the patient's answers (`patients.has_submitted_info`): the form then shows
   * only "thanks for submitting", as it does from Telegram, so the portal offers no button.
   */
  answered: boolean;
}

/** The status lines of the health-questions card, in order (text keys of the documents texts). */
export type IntakeLine =
  | { key: "intakeSentOn"; date: string }
  | { key: "intakeNotSent" }
  | { key: "intakeAnsweredOn"; date: string }
  | { key: "intakeAnswered" };

/**
 * What the card says. A patient whose answers arrived without a recorded link (registered
 * before links were recorded, or answered on paper) is not told "You haven't had this form yet"
 * next to "You have sent your answers".
 */
export function intakeLines(intake: PortalIntake): IntakeLine[] {
  const lines: IntakeLine[] = [];
  if (intake.sentAt) lines.push({ key: "intakeSentOn", date: intake.sentAt });
  else if (!intake.answered) lines.push({ key: "intakeNotSent" });
  if (intake.answered) {
    lines.push(intake.submittedAt ? { key: "intakeAnsweredOn", date: intake.submittedAt } : { key: "intakeAnswered" });
  }
  return lines;
}

/** GET `/api/portal/documents`. */
export interface PortalDocumentsAnswer {
  prescriptions: PortalPrescription[];
  visits: PortalVisit[];
  intake: PortalIntake;
}

/** POST `/api/portal/intake`. */
export interface PortalIntakeAnswer {
  url: string;
}

/** The pages this phase adds (for PORTAL_ROUTES.pages; the lead's file). */
export const DOCUMENT_PAGES = {
  documents: "/portal/documents",
  prescription: (id: string) => `/portal/documents/prescriptions/${encodeURIComponent(id)}`,
  health: "/portal/health",
  /** Where "Open the form" sits on the Documents page. */
  healthQuestions: "/portal/documents#health-questions",
} as const;

// ── Prescriptions ──────────────────────────────────────────────────────────────────────────

export interface RxOrderFacts {
  id: string;
  rxStatus: string | null;
  submitted: boolean | null;
  cancelledAt: Date | string | null;
  prescribedDate: Date | string;
  validTill: Date | string;
  patientLinkSentAt: Date | string | null;
  prescribingDr: string | null;
  doctorSpecialty: string | null;
  city: string | null;
  prescriptions: unknown;
  pharmacyQrCode: string | null;
}

const iso = (v: Date | string) => (v instanceof Date ? v : new Date(v)).toISOString();
const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/**
 * The patient's word for a prescription's state. Cancellation wins (it is terminal, as on the
 * staff chart); a pharmacy's "completed" (which also sets `submitted`) is collected; "partially
 * filled" is partly collected; anything else ("not reviewed", "declined", none) can still be
 * taken to a pharmacy, so it is ready.
 */
export function prescriptionStatus(
  o: Pick<RxOrderFacts, "rxStatus" | "submitted" | "cancelledAt">,
): PortalPrescriptionStatus {
  if (o.cancelledAt) return "cancelled";
  if (o.rxStatus === "completed" || o.submitted === true) return "collected";
  if (o.rxStatus === "partially filled") return "partly_collected";
  return "ready";
}

/** The drug lines of an order, as written (the JSON column may hold anything). */
export function prescriptionItems(value: unknown): PortalPrescriptionDetail["items"] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p) => ({
      medicine: clean(p.medication),
      dose: clean(p.dosage),
      frequency: clean(p.frequency),
      diagnosis: clean(p.diagnosis),
    }))
    .filter((p) => p.medicine || p.dose || p.frequency);
}

/**
 * The QR to show: the one the patient prescription page shows, only while the prescription can
 * still be taken to a pharmacy (that page hides it once cancelled or completed, and the pharmacy
 * route clears it on completion).
 */
export function pharmacyQrToShow(o: Pick<RxOrderFacts, "rxStatus" | "submitted" | "cancelledAt" | "pharmacyQrCode">): string | null {
  const status = prescriptionStatus(o);
  if (status === "cancelled" || status === "collected") return null;
  const qr = o.pharmacyQrCode;
  return typeof qr === "string" && qr.startsWith("data:image/") ? qr : null;
}

/** A list row. Only orders sent to the patient reach this (the query asks for that). */
export function toPortalPrescription(o: RxOrderFacts): PortalPrescription {
  return {
    id: o.id,
    status: prescriptionStatus(o),
    prescribedAt: iso(o.prescribedDate),
    validUntil: iso(o.validTill),
    sentAt: iso(o.patientLinkSentAt ?? o.prescribedDate),
    prescriber: clean(o.prescribingDr) || null,
    medicines: prescriptionItems(o.prescriptions)
      .map((i) => i.medicine)
      .filter(Boolean),
  };
}

export function toPortalPrescriptionDetail(o: RxOrderFacts): PortalPrescriptionDetail {
  return {
    ...toPortalPrescription(o),
    specialty: clean(o.doctorSpecialty) || null,
    city: clean(o.city) || null,
    items: prescriptionItems(o.prescriptions),
    pharmacyQr: pharmacyQrToShow(o),
    cancelledAt: o.cancelledAt ? iso(o.cancelledAt) : null,
  };
}

export const PRESCRIPTION_STATUS_TEXT: Record<PortalPrescriptionStatus, PortalTextKey<"documents">> = {
  ready: "statusReady",
  partly_collected: "statusPartlyCollected",
  collected: "statusCollected",
  cancelled: "statusCancelled",
};

// ── Visits ─────────────────────────────────────────────────────────────────────────────────

export const VISIT_KIND_TEXT: Record<EncounterClass, PortalTextKey<"documents">> = {
  AMB: "visitClinic",
  VR: "visitVideo",
  HH: "visitHome",
  FLD: "visitField",
};

const VITAL_TEXT: Record<VitalSignKey, PortalTextKey<"documents">> = {
  temperature: "vitalTemperature",
  heart_rate: "vitalPulse",
  respiratory_rate: "vitalBreathing",
  blood_pressure: "vitalBloodPressure",
  oxygen_saturation: "vitalOxygen",
  height: "vitalHeight",
  weight: "vitalWeight",
  bmi: "vitalBmi",
};

/** The patient's word for a reading: the portal's own for a known vital sign, else as stored. */
export function readingLabel(reading: Pick<PortalReading, "code" | "label">, language: PatientLanguage): string {
  const def = vitalSignByCode(reading.code);
  return def ? portalText("documents", VITAL_TEXT[def.key], language) : reading.label;
}

const VITAL_UNIT_LABELS = new Map<string, string>(
  Object.values(VITAL_SIGNS).flatMap((v) => [
    ...v.units.map((u) => [u.ucum, u.label] as const),
    ...(v.components ?? []).map((c) => [c.unit.ucum, c.unit.label] as const),
  ]),
);

/** Short label of a stored unit ("mm[Hg]" → "mmHg", "[lb_av]" → "lb"); unknown codes as they are. */
export function unitLabel(ucum: string | null): string {
  if (!ucum) return "";
  return VITAL_UNIT_LABELS.get(ucum) ?? measureUnitLabel(ucum);
}

function withUnit(value: string, ucum: string | null): string {
  const label = unitLabel(ucum);
  if (!label) return value;
  return label === "%" ? `${value}%` : `${value} ${label}`;
}

/**
 * A reading's value with its unit as stored, never converted: "37.2 °C", "120/80 mmHg",
 * "98%". Parts (blood pressure) join with "/" and share the first part's unit. Null when the
 * reading holds no value.
 */
export function formatReading(reading: Pick<PortalReading, "valueNum" | "valueText" | "unit" | "components">): string | null {
  const parts = (reading.components ?? []).filter((c) => c.value !== null && Number.isFinite(c.value));
  if (parts.length > 0) {
    const joined = parts.map((c) => formatMeasureNumber(c.value as number)).join("/");
    return withUnit(joined, parts[0]!.unit ?? reading.unit);
  }
  if (reading.valueNum !== null && Number.isFinite(reading.valueNum)) {
    return withUnit(formatMeasureNumber(reading.valueNum), reading.unit);
  }
  const text = clean(reading.valueText);
  return text ? text : null;
}

export interface EncounterFacts {
  id: string;
  class: EncounterClass;
  status: string;
  startAt: string;
  reasonText: string | null;
  recordedByName: string | null;
}

export interface ObservationFacts {
  encounterId: string | null;
  category: string;
  status: string;
  code: string | null;
  text: string;
  valueNum: number | null;
  valueText: string | null;
  unit: string | null;
  components: { code: string; value: number | null; unit: string | null }[] | null;
}

/**
 * Visit summaries from the rows `listEncounters` and `listObservations` give: removed visits
 * and readings left out, vital signs only (no lab results in v1), never the note. The order of
 * `encounters` is kept (newest first).
 */
export function toPortalVisits(encounters: readonly EncounterFacts[], observations: readonly ObservationFacts[]): PortalVisit[] {
  const byVisit = new Map<string, PortalReading[]>();
  for (const o of observations) {
    if (!o.encounterId || o.category !== "vital_signs" || o.status === "entered_in_error") continue;
    const reading: PortalReading = {
      code: o.code,
      label: o.text,
      valueNum: o.valueNum,
      valueText: o.valueText,
      unit: o.unit,
      components: o.components ? o.components.map((c) => ({ code: c.code, value: c.value, unit: c.unit })) : null,
    };
    if (formatReading(reading) === null) continue;
    const list = byVisit.get(o.encounterId) ?? [];
    list.push(reading);
    byVisit.set(o.encounterId, list);
  }
  return encounters
    .filter((e) => e.status !== "entered_in_error")
    .map((e) => ({
      id: e.id,
      date: e.startAt,
      kind: e.class,
      reason: clean(e.reasonText) || null,
      clinician: clean(e.recordedByName) || null,
      readings: byVisit.get(e.id) ?? [],
    }));
}

// ── Intake ─────────────────────────────────────────────────────────────────────────────────

/** The form's own address for an intake token (what the bot sends, without the host). */
export function intakeFormPath(token: string): string {
  return `/telegram-patient/${encodeURIComponent(token)}`;
}

// ── My health ──────────────────────────────────────────────────────────────────────────────

export interface ListItemFacts {
  id: string;
  kind: string;
  text: string;
  code: string | null;
  codeSystem: string | null;
  status: string;
  reaction: string | null;
  doseText: string | null;
  source: string;
  updatedAt: string;
}

export function isNoKnownAllergiesRow(row: Pick<ListItemFacts, "code" | "codeSystem">): boolean {
  return row.code === NO_KNOWN_ALLERGIES.code && row.codeSystem === NO_KNOWN_ALLERGIES.codeSystem;
}

const HEALTH_KINDS = { allergy: "allergies", medication: "medications", problem: "problems" } as const;

/**
 * My health from a patient's list rows: active allergies (the "no known allergies" row in the
 * patient's language), active medicines and active problems, in the order the chart keeps.
 * Inactive and removed rows, other kinds (surgeries, family history) and notes stay out.
 */
export function toPortalHealth(rows: readonly ListItemFacts[], language: PatientLanguage): PortalHealthAnswer {
  const out: PortalHealthAnswer = { allergies: [], medications: [], problems: [] };
  for (const row of rows) {
    if (row.status !== "active") continue;
    if (!(row.kind in HEALTH_KINDS)) continue;
    const kind = row.kind as keyof typeof HEALTH_KINDS;
    const nka = kind === "allergy" && isNoKnownAllergiesRow(row);
    const item: PortalListItem = {
      id: row.id,
      kind,
      text: nka ? portalText("health", "noKnownAllergies", language) : row.text,
      reaction: kind === "allergy" && !nka ? clean(row.reaction) || null : null,
      doseText: kind === "medication" ? clean(row.doseText) || null : null,
      status: row.status,
      fromPatient: row.source === "patient",
      updatedAt: row.updatedAt,
    };
    out[HEALTH_KINDS[kind]].push(item);
  }
  return out;
}
