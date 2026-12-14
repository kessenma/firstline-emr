// lib/fhir/send/visits.ts
// Visits, vital signs and prescription lines as OpenEMR takes them (Phase 4, P4-C;
// fhir-mapping.md → Visits, vitals and labs, Prescriptions). Pure: no database, no network.
//
// What OpenEMR 8.6.0 does with them (V19–V25, checked on the test server 2026-12-13):
// - Encounter: class from `_ActEncounterCode` (AMB, VR, HH, FLD all on it), a full `period.start`
//   and `reasonCode[0].text` are kept; `period.end` and a participant without a Practitioner
//   reference are dropped, and the OpenEMR user who signed in for sending becomes the visit's
//   provider (Q86). So the Firstline clinician's name travels in the reason text. Reads answer
//   `status: finished` whatever was sent. A PUT can change the reason (Q38 rename).
// - Vitals: one Observation per value, LOINC only, category vital-signs, `encounter` and a full
//   `effectiveDateTime`; units are converted (Cel→degF, kg→lb, cm→in); zero, negative and values
//   over OpenEMR's column maximum are refused; BMI and the vital-signs panel are refused (V22).
//   Vitals of one visit at one time share one vitals form; a second POST of a vital already on it
//   is refused and names the stored Observation (V21). A PUT can change the value but not the time,
//   and its `status` is ignored: an entered-in-error vital can't be marked or removed (V24).
// - MedicationRequest keeps `encounter` (the visit must exist) and category community (V25).
//
// The export mappers (lib/fhir/mappers/encounter.ts, observation.ts, prescription.ts → P4-B) were
// stubs when this was written, so the few fields send needs are built here; the lead reconciles
// them at merge.

import type { Encounter, MedicationRequest, Observation } from "fhir/r4";
import type { EncounterClass, EncounterStatus, ObservationComponent, ObservationStatus } from "@firstline/shared/visits";
import { LOINC_SYSTEM, UCUM_SYSTEM, VITAL_SIGNS } from "@firstline/shared/visits";
import type { MapperContext } from "../jobs/types";
import type { Timestamp } from "../types";
import { CATEGORY } from "../systems";
import { derivedUuid, rxLineId } from "../ids";
import { parseTimestamp, toFhirDate, toFhirInstant } from "../dates";
import { clean } from "../text";
import { conceptOf, displayReference, patientReference } from "../mappers/common";
import { ENCOUNTER_CLASS_DISPLAY, ENCOUNTER_CLASS_SYSTEM } from "../mappers/encounter";
import { prescriptionStatus, rxOrderGroupSystem } from "../mappers/prescription";
import { UNNAMED_MEDICINE } from "../mappers/medOrder";

// ── Rows send reads (load.ts selects exactly these columns) ──

export interface SendEncounterRow {
  id: string;
  patientId: string;
  class: EncounterClass;
  status: EncounterStatus;
  startAt: Timestamp;
  endAt?: Timestamp | null;
  reasonText?: string | null;
  recordedByName?: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SendObservationRow {
  id: string;
  patientId: string;
  encounterId: string | null;
  category: "vital_signs" | "laboratory";
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay?: string | null;
  text: string;
  valueNum?: number | null;
  unit?: string | null;
  valueText?: string | null;
  components?: ObservationComponent[] | null;
  referenceRangeText?: string | null;
  effectiveAt: Timestamp;
  status: ObservationStatus;
  note?: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SendRxItemRow {
  id: string;
  position: number;
  medicationText: string;
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay?: string | null;
  dosage?: string | null;
  frequency?: string | null;
  diagnosisText?: string | null;
  updatedAt?: Timestamp | null;
}

export interface SendPrescriptionRow {
  id: string;
  patientId: string;
  rxOrderId?: string | null;
  prescribingDr?: string | null;
  prescribedDate?: Timestamp | null;
  rxStatus?: string | null;
  cancelledAt?: Timestamp | null;
  encounterId?: string | null;
  updatedAt?: Timestamp | null;
  /** `rx_order_items` rows in position order. */
  items: SendRxItemRow[];
}

// ── Visits ──

/** Visits with these statuses go; planned and cancelled ones never (phase 4 → P4-C). */
export function visitIsSendable(status: EncounterStatus): boolean {
  return status === "finished" || status === "in_progress";
}

/** Reason prefix of a sent visit later removed in Firstline (Q38: renamed, never deleted). */
export const VISIT_REMOVED_PREFIX = "Removed in Firstline (entered in error): ";
/** Reason prefix of a sent visit later cancelled in Firstline. */
export const VISIT_CANCELLED_PREFIX = "Cancelled in Firstline: ";

const CLASS_WORDS: Record<EncounterClass, string> = {
  AMB: "In-person visit",
  VR: "Video visit",
  HH: "Home visit",
  FLD: "Field visit",
};

/**
 * The reason OpenEMR stores: the visit's reason (or what kind of visit it was) and who recorded
 * it in Firstline, since OpenEMR keeps no participant name (V19, Q86).
 */
export function visitReason(row: SendEncounterRow): string {
  const reason = clean(row.reasonText) ?? CLASS_WORDS[row.class] ?? "Visit";
  const by = clean(row.recordedByName);
  const base = by ? `${reason} (recorded in Firstline by ${by})` : reason;
  if (row.status === "entered_in_error") return `${VISIT_REMOVED_PREFIX}${base}`;
  if (row.status === "cancelled") return `${VISIT_CANCELLED_PREFIX}${base}`;
  return base;
}

function encounterStatus(status: EncounterStatus): Encounter["status"] {
  switch (status) {
    case "in_progress":
      return "in-progress";
    case "planned":
      return "planned";
    case "cancelled":
      return "cancelled";
    case "entered_in_error":
      return "entered-in-error";
    default:
      return "finished";
  }
}

/** The Encounter to write (no id, no meta; `subject` names the Firstline patient until sent). */
export function encounterForSend(row: SendEncounterRow): Encounter {
  const start = toSeconds(row.startAt);
  const end = toSeconds(row.endAt ?? null);
  const e: Encounter = {
    resourceType: "Encounter",
    status: encounterStatus(row.status),
    class: { system: ENCOUNTER_CLASS_SYSTEM, code: row.class, display: ENCOUNTER_CLASS_DISPLAY[row.class] },
    subject: patientReference(row.patientId),
    period: { ...(start ? { start } : {}), ...(end ? { end } : {}) },
    reasonCode: [{ text: visitReason(row) }],
  };
  const by = displayReference(row.recordedByName);
  // Dropped by OpenEMR (no Practitioner reference, D9), kept for other receivers.
  if (by) e.participant = [{ individual: by }];
  return e;
}

// ── Vitals ──

/** OpenEMR's storage unit and largest accepted value per vital (VITALS_WRITE_COLUMNS, V22). */
const OPENEMR_LIMITS: Record<string, { unit: "degF" | "in" | "lb" | "/min" | "%" | "mm[Hg]"; max: number }> = {
  "8310-5": { unit: "degF", max: 120 },
  "8867-4": { unit: "/min", max: 500 },
  "9279-1": { unit: "/min", max: 200 },
  "8302-2": { unit: "in", max: 120 },
  "29463-7": { unit: "lb", max: 2000 },
  "59408-5": { unit: "%", max: 100 },
  "2708-6": { unit: "%", max: 100 },
};
const BP_LIMITS: Record<string, number> = { "8480-6": 400, "8462-4": 300 };

/** Codes OpenEMR stores as vitals (E2, V20); anything else isn't sent. */
export const WRITABLE_VITAL_CODES = new Set([...Object.keys(OPENEMR_LIMITS), VITAL_SIGNS.blood_pressure.code]);

export const VITAL_REASONS = {
  bmi: "BMI isn't sent: OpenEMR works it out itself from height and weight, and refuses one sent to it",
  notStorable: "OpenEMR has no place for this vital sign",
  noValue: "No value to send",
  notPositive: "OpenEMR can't store a zero or negative value (it reads 0 as \"not recorded\"); edit it in the chart",
  tooLarge: "Higher than OpenEMR accepts for this vital sign; check the value and unit in the chart",
  unknownUnit: "OpenEMR can't convert this unit; edit the vital sign in the chart",
  visitNotSent: "Not sent: its visit wasn't sent to OpenEMR",
  noVisit: "Not sent: vital signs go to OpenEMR only inside a visit",
  removedThere:
    "Removed in Firstline, but OpenEMR can't remove or mark a vital sign; it stays in the visit there. Remove it in OpenEMR if needed",
} as const;

/** `value` in `unit` converted to OpenEMR's storage unit, or null when the unit isn't known. */
export function toOpenEmrUnit(value: number, unit: string | null | undefined, target: string): number | null {
  const u = (clean(unit) ?? "").toLowerCase();
  switch (target) {
    case "degF":
      if (u === "[degf]" || u === "degf") return value;
      if (u === "cel" || u === "c") return (value * 9) / 5 + 32;
      return null;
    case "in":
      if (u === "[in_i]" || u === "in") return value;
      if (u === "cm") return value / 2.54;
      if (u === "m") return (value * 100) / 2.54;
      return null;
    case "lb":
      if (u === "[lb_av]" || u === "lb") return value;
      if (u === "kg") return value * 2.20462262185;
      if (u === "g") return (value / 1000) * 2.20462262185;
      return null;
    case "/min":
      return u === "/min" || u === "1/min" || u === "" ? value : null;
    case "%":
      return u === "%" || u === "" ? value : null;
    case "mm[Hg]":
      return u === "mm[hg]" || u === "" ? value : null;
    default:
      return null;
  }
}

/** Why a vital can't go to OpenEMR (a skipped value, never the whole visit), or null. */
export function vitalProblem(row: SendObservationRow): string | null {
  const code = clean(row.code);
  if (code === VITAL_SIGNS.bmi.code) return VITAL_REASONS.bmi;
  if (!code || !WRITABLE_VITAL_CODES.has(code) || (row.codeSystem && row.codeSystem !== LOINC_SYSTEM)) {
    return VITAL_REASONS.notStorable;
  }
  if (code === VITAL_SIGNS.blood_pressure.code) {
    const parts = (row.components ?? []).filter((c) => c.code in BP_LIMITS && typeof c.value === "number");
    if (!parts.length) return VITAL_REASONS.noValue;
    for (const p of parts) {
      if (toOpenEmrUnit(p.value as number, p.unit ?? "mm[Hg]", "mm[Hg]") === null) return VITAL_REASONS.unknownUnit;
      if ((p.value as number) <= 0) return VITAL_REASONS.notPositive;
      if ((p.value as number) > BP_LIMITS[p.code]) return VITAL_REASONS.tooLarge;
    }
    return null;
  }
  if (typeof row.valueNum !== "number" || !Number.isFinite(row.valueNum)) return VITAL_REASONS.noValue;
  const limit = OPENEMR_LIMITS[code];
  const converted = toOpenEmrUnit(row.valueNum, row.unit, limit.unit);
  if (converted === null) return VITAL_REASONS.unknownUnit;
  if (converted <= 0) return VITAL_REASONS.notPositive;
  if (converted > limit.max) return VITAL_REASONS.tooLarge;
  return null;
}

/**
 * A full date-time to the second: OpenEMR keeps vitals times in seconds, and a PUT naming another
 * time than the stored one is refused (V24), so the value sent never carries milliseconds.
 */
export function toSeconds(value: Timestamp | null | undefined): string | undefined {
  const iso = toFhirInstant(value ?? null);
  return iso ? iso.replace(/\.\d{3}Z$/, "Z") : undefined;
}

const VITAL_CATEGORY = [
  { coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "vital-signs", display: "Vital Signs" }] },
];

function quantity(value: number, unit: string | null | undefined) {
  const u = clean(unit);
  return { value, ...(u ? { unit: u, system: UCUM_SYSTEM, code: u } : {}) };
}

/**
 * The vitals Observation to write. `encounter` names the Firstline visit (`Encounter/<visit id>`)
 * and `subject` the Firstline patient until execute.ts points them at OpenEMR's ids.
 */
export function vitalForSend(row: SendObservationRow): Observation {
  const code = clean(row.code) as string;
  const display = clean(row.codeDisplay) ?? undefined;
  const o: Observation = {
    resourceType: "Observation",
    status: "final",
    category: VITAL_CATEGORY,
    code: { coding: [{ system: LOINC_SYSTEM, code, ...(display ? { display } : {}) }], text: clean(row.text) ?? display },
    subject: patientReference(row.patientId),
    encounter: { reference: `Encounter/${row.encounterId}` },
    effectiveDateTime: toSeconds(row.effectiveAt),
  };
  if (code === VITAL_SIGNS.blood_pressure.code) {
    o.component = (row.components ?? [])
      .filter((c) => c.code in BP_LIMITS && typeof c.value === "number")
      .map((c) => ({
        code: { coding: [{ system: LOINC_SYSTEM, code: c.code }] },
        valueQuantity: quantity(c.value as number, c.unit ?? "mm[Hg]"),
      }));
  } else {
    o.valueQuantity = quantity(row.valueNum as number, row.unit);
  }
  return o;
}

/** A label for finding a vital after an interrupted create: code, visit and time. */
export function vitalKey(o: Pick<Observation, "code" | "encounter" | "effectiveDateTime">): string {
  const code = o.code?.coding?.find((c) => c.system === LOINC_SYSTEM)?.code ?? o.code?.coding?.[0]?.code ?? "";
  const t = Date.parse(o.effectiveDateTime ?? "");
  return `${code}|${o.encounter?.reference ?? ""}|${Number.isFinite(t) ? t : o.effectiveDateTime ?? ""}`;
}

// ── Prescriptions ──

/**
 * Items of an order: the `rx_order_items` rows, or (an order written before the rows existed)
 * its JSON lines with the same ids (`rxLineId`, P4-0 contract).
 */
export function prescriptionItems(
  row: Omit<SendPrescriptionRow, "items"> & { items?: SendRxItemRow[] | null },
  jsonLines: ReadonlyArray<{ medication?: string | null; dosage?: string | null; frequency?: string | null; diagnosis?: string | null }> | null,
): SendRxItemRow[] {
  if (row.items && row.items.length) return row.items.slice().sort((a, b) => a.position - b.position);
  return (jsonLines ?? []).map((line, index) => ({
    id: rxLineId(row.id, index),
    position: index,
    medicationText: clean(line?.medication) ?? UNNAMED_MEDICINE,
    dosage: clean(line?.dosage) ?? null,
    frequency: clean(line?.frequency) ?? null,
    diagnosisText: clean(line?.diagnosis) ?? null,
    updatedAt: row.updatedAt ?? null,
  }));
}

/** One MedicationRequest order per item (category community, encounter when the order has a visit). */
export function prescriptionItemForSend(order: SendPrescriptionRow, item: SendRxItemRow, ctx: MapperContext): MedicationRequest {
  const code = clean(item.code);
  const r: MedicationRequest = {
    resourceType: "MedicationRequest",
    status: prescriptionStatus(order),
    intent: "order",
    category: [conceptOf(CATEGORY.community)],
    medicationCodeableConcept: {
      text: clean(item.medicationText) ?? UNNAMED_MEDICINE,
      ...(code && item.codeSystem ? { coding: [{ system: item.codeSystem, code, ...(clean(item.codeDisplay) ? { display: clean(item.codeDisplay)! } : {}) }] } : {}),
    },
    subject: patientReference(order.patientId),
    groupIdentifier: { system: rxOrderGroupSystem(ctx.serverUrl), value: clean(order.rxOrderId) ?? order.id },
  };
  const authoredOn = toFhirInstant(order.prescribedDate ?? null);
  if (authoredOn) r.authoredOn = authoredOn;
  const requester = displayReference(order.prescribingDr);
  if (requester) r.requester = requester;
  const reason = clean(item.diagnosisText);
  if (reason) r.reasonCode = [{ text: reason }];
  const dose = [clean(item.dosage), clean(item.frequency)].filter(Boolean).join(", ");
  if (dose) r.dosageInstruction = [{ text: dose }];
  if (order.encounterId) r.encounter = { reference: `Encounter/${order.encounterId}` };
  return r;
}

/** How many positions past the last item a removed line's id is looked for (3 lines → 2). */
export const REMOVED_LINE_LOOKAHEAD = 16;

/** Ids a removed line of this order may have had (positions after the current last item). */
export function removedLineIds(order: Pick<SendPrescriptionRow, "id">, itemCount: number): string[] {
  const out: string[] = [];
  for (let i = itemCount; i < itemCount + REMOVED_LINE_LOOKAHEAD; i++) out.push(rxLineId(order.id, i));
  return out;
}

// ── Labs (Q76: one text document per visit) ──

/** `external_identifiers.local_id` of a visit's lab document: uuid v5 of `<visit id>:labs`. */
export function labsLocalId(encounterId: string): string {
  return derivedUuid(`${encounterId.toLowerCase()}:labs`);
}

/** The visit's date as OpenEMR shows it in file names (UTC date of its start). */
export function visitDate(row: Pick<SendEncounterRow, "startAt">): string {
  return toFhirDate(parseTimestamp(row.startAt ?? null)) ?? "undated";
}
