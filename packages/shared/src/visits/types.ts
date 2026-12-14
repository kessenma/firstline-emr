// Visits, measurements and prescription lines as rows (OpenEMR compatibility Phase 4, D14, D15).
// Rows as the API returns them: timestamps are ISO strings. The Drizzle enums in
// apps/web/db/schema/encounters.ts list the same values (shared-types.contract.ts there fails
// to compile when they differ).

/** FHIR v3 ActCode values: in person, video, home, field. */
export const ENCOUNTER_CLASSES = ["AMB", "VR", "HH", "FLD"] as const;
export type EncounterClass = (typeof ENCOUNTER_CLASSES)[number];

export const ENCOUNTER_STATUSES = [
  "planned",
  "in_progress",
  "finished",
  "cancelled",
  "entered_in_error",
] as const;
export type EncounterStatus = (typeof ENCOUNTER_STATUSES)[number];

export const ENCOUNTER_SOURCES = ["clinician", "video_call", "import", "legacy_visits"] as const;
export type EncounterSource = (typeof ENCOUNTER_SOURCES)[number];

export const OBSERVATION_CATEGORIES = ["vital_signs", "laboratory"] as const;
export type ObservationCategory = (typeof OBSERVATION_CATEGORIES)[number];

export const OBSERVATION_STATUSES = ["final", "amended", "entered_in_error"] as const;
export type ObservationStatus = (typeof OBSERVATION_STATUSES)[number];

export const OBSERVATION_SOURCES = ["clinician", "import", "legacy_visits"] as const;
export type ObservationSource = (typeof OBSERVATION_SOURCES)[number];

/** One part of a reading with parts (blood pressure: systolic and diastolic). */
export interface ObservationComponent {
  /** LOINC code of the part, e.g. 8480-6 systolic. */
  code: string;
  value: number | null;
  /** UCUM code, e.g. `mm[Hg]`. */
  unit: string | null;
}

/** A visit (`patient_encounters`). */
export interface EncounterRow {
  id: string;
  patientId: string;
  class: EncounterClass;
  status: EncounterStatus;
  startAt: string;
  endAt: string | null;
  reasonText: string | null;
  missionId: string | null;
  /** The video call this visit was made for (one visit per call). */
  videoCallSessionId: string | null;
  source: EncounterSource;
  recordedById: string | null;
  recordedByName: string | null;
  note: string | null;
  /** When it was removed (entered_in_error), for the undo window (Q95). Older servers omit it. */
  removedAt?: string | null;
  /** Who removed it. Older servers omit it. */
  removedById?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A vital sign or lab result (`patient_observations`). */
export interface ObservationRow {
  id: string;
  patientId: string;
  /** Null only for imported results that came without a visit. */
  encounterId: string | null;
  category: ObservationCategory;
  /** FHIR system URI (LOINC: http://loinc.org). */
  codeSystem: string | null;
  code: string | null;
  codeDisplay: string | null;
  /** The label as shown, e.g. "Temperature". Always set. */
  text: string;
  valueNum: number | null;
  /** UCUM code as entered, e.g. `Cel`, `[degF]`, `kg`. */
  unit: string | null;
  /** Qualitative results (type and screen, COVID, urinalysis) or a value that isn't a number. */
  valueText: string | null;
  components: ObservationComponent[] | null;
  referenceRangeText: string | null;
  effectiveAt: string;
  status: ObservationStatus;
  note: string | null;
  source: ObservationSource;
  recordedById: string | null;
  recordedByName: string | null;
  /** When it was removed (entered_in_error), for the undo window (Q108). Older servers omit it. */
  removedAt?: string | null;
  /** Who removed it. Older servers omit it. */
  removedById?: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * One prescribed drug (`rx_order_items`, server-only). Written only from the
 * `rx_orders.prescriptions` JSON, in the same transaction. Status comes from the order.
 */
export interface RxOrderItemRow {
  /** uuid v5 of `<rx order id>:<position>`: the id exported files already used. */
  id: string;
  rxOrderId: string;
  patientId: string;
  /** Index of the line in `rx_orders.prescriptions`. */
  position: number;
  medicationText: string;
  codeSystem: string | null;
  code: string | null;
  codeDisplay: string | null;
  dosage: string | null;
  frequency: string | null;
  diagnosisText: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Video call statuses (`video_call_sessions.status`). */
export type VideoCallStatus = "pending" | "active" | "completed" | "missed" | "expired";

/**
 * The status of a call's visit: completed → finished, active → in progress, pending →
 * planned, missed or expired → cancelled. The migration uses the same rule in SQL.
 */
export function encounterStatusForCall(status: VideoCallStatus | string): EncounterStatus {
  switch (status) {
    case "completed":
      return "finished";
    case "active":
      return "in_progress";
    case "pending":
      return "planned";
    default:
      return "cancelled";
  }
}
