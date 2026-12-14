// lib/fhir/export/patientBundle.ts
//
// One patient → a FHIR `collection` Bundle (C1; fhir-mapping.md → What moves). Pure: the caller
// loads the rows (export/load.ts) and passes a clock in the context.
//
// What the file leaves out (photos and other media, Telegram, video calls, staff chat, draft
// notes) is said in the export dialog (EXPORT_LEAVES_OUT_SENTENCE), not inside the file.

import type { MapperContext } from "../jobs/types";
import type { Bundle, FhirResource } from "../types";
import { buildCollectionBundle } from "../bundle";
import { patientToFhir, type PatientRowInput } from "../patient";
import type { ListItemRowInput } from "../mappers/common";
import * as listItem from "../mappers/listItem";
import * as patientConditions from "../mappers/patientConditions";
import * as socialHistory from "../mappers/socialHistory";
import * as note from "../mappers/note";
import * as careTeam from "../mappers/careTeam";
import * as medOrder from "../mappers/medOrder";
import * as prescription from "../mappers/prescription";
import * as encounter from "../mappers/encounter";
import * as observation from "../mappers/observation";
import { locationToFhir, type MissionInput } from "../location";
import { parseTimestamp } from "../dates";
import { visitBmiObservations } from "./visits";

/** A prescription with its item rows (Phase 4); without `items` its JSON lines are read. */
export type PrescriptionExportInput = prescription.PrescriptionInput & {
  encounterId?: string | null;
  items?: prescription.RxOrderItemInput[];
};

export interface PatientExportData {
  patient: PatientRowInput &
    patientConditions.PatientConditionsInput &
    socialHistory.SocialHistoryInput;
  listItems: ListItemRowInput[];
  /** Drafts may be passed; they are left out. */
  notes: note.NoteRowInput[];
  /** Current care-team members (removed ones left out by the loader). */
  careTeam: careTeam.CareTeamMemberInput[];
  medOrders: medOrder.MedOrderInput[];
  prescriptions: PrescriptionExportInput[];
  /** Visits (Phase 4), removed ones included (status entered-in-error). */
  encounters?: encounter.EncounterRowInput[];
  /** Vital signs and lab results of the patient. */
  observations?: observation.ObservationRowInput[];
  /** Missions the visits name, so their `location` resolves inside the file. */
  locations?: MissionInput[];
}

/** Record types a FHIR download never holds, in the words the export dialog uses. */
export const EXPORT_LEAVES_OUT = [
  "photos and other media",
  "Telegram messages",
  "video calls",
  "staff chat",
  "draft notes",
] as const;

/** The sentence for the chart export dialog's FHIR option; kept in a client-safe module. */
export { EXPORT_LEAVES_OUT_SENTENCE } from "./leavesOut";

/** Order of list-item kinds in the output, by resource type. */
const KIND_ORDER: Record<ListItemRowInput["kind"], number> = {
  problem: 0,
  allergy: 1,
  medication: 2,
  surgery: 3,
  family_history: 4,
};

function byCreated<T extends { id: string; createdAt?: Date | string | null }>(a: T, b: T): number {
  const ta = parseTimestamp(a.createdAt ?? null)?.getTime() ?? 0;
  const tb = parseTimestamp(b.createdAt ?? null)?.getTime() ?? 0;
  return ta - tb || a.id.localeCompare(b.id);
}

/**
 * Every resource of one patient, grouped by type: Patient, Condition, AllergyIntolerance,
 * MedicationRequest (medicines taken, then medicine-order lines, then prescription lines),
 * Procedure, FamilyMemberHistory, Location (missions of visits), Encounter, Observation (social
 * history, then vitals and labs, then each visit's computed BMI), DocumentReference, CareTeam.
 */
export function patientResources(data: PatientExportData, ctx: MapperContext): FhirResource[] {
  const items = data.listItems
    .filter((i) => i.patientId === data.patient.id)
    .slice()
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || byCreated(a, b));
  const of = (kind: ListItemRowInput["kind"]) =>
    items.filter((i) => i.kind === kind).map((i) => listItem.toFhir(i, ctx));

  const notes = data.notes
    .slice()
    .sort((a, b) => {
      const ta = parseTimestamp(a.date)?.getTime() ?? 0;
      const tb = parseTimestamp(b.date)?.getTime() ?? 0;
      return ta - tb || a.id.localeCompare(b.id);
    })
    .map((n) => note.toFhir(n, ctx))
    .filter((d) => d !== null);

  const team = careTeam.toFhir({ patientId: data.patient.id, members: data.careTeam }, ctx);

  const encounters = (data.encounters ?? [])
    .filter((e) => e.patientId === data.patient.id)
    .slice()
    .sort((a, b) => byTime(a.startAt, b.startAt) || a.id.localeCompare(b.id));
  const observations = (data.observations ?? [])
    .filter((o) => o.patientId === data.patient.id)
    .slice()
    .sort(
      (a, b) =>
        Number(a.category !== "vital_signs") - Number(b.category !== "vital_signs") ||
        byTime(a.effectiveAt, b.effectiveAt) ||
        a.id.localeCompare(b.id),
    );
  const missionIds = new Set(encounters.map((e) => e.missionId).filter(Boolean));
  const locations = (data.locations ?? [])
    .filter((m) => missionIds.has(m.id))
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));

  return [
    patientToFhir(data.patient, ctx),
    ...patientConditions.toFhir(data.patient, ctx),
    ...of("problem"),
    ...of("allergy"),
    ...of("medication"),
    ...data.medOrders.slice().sort(byCreatedOrder).flatMap((o) => medOrder.toFhir(o, ctx)),
    ...data.prescriptions
      .slice()
      .sort(byPrescribed)
      .flatMap((r) => (r.items ? prescription.toFhirItems({ ...r, items: r.items }, ctx) : prescription.toFhir(r, ctx))),
    ...of("surgery"),
    ...of("family_history"),
    ...locations.map((m) => visitLocation(m, ctx)),
    ...encounters.map((e) => encounter.toFhir(e, ctx)),
    ...socialHistory.toFhir(data.patient, ctx),
    ...observations.map((o) => observation.toFhir(o, ctx)),
    ...visitBmiObservations(encounters, observations, ctx),
    ...notes,
    ...(team ? [team] : []),
  ] as FhirResource[];
}

/**
 * A mission as the chart download carries it: its Location without `managingOrganization` (the
 * Organization is in export-all, not in one chart's file, and every reference must resolve).
 */
function visitLocation(mission: MissionInput, ctx: MapperContext) {
  const { managingOrganization: _org, ...location } = locationToFhir(mission, ctx);
  void _org;
  return location;
}

function byTime(a: Date | string | null | undefined, b: Date | string | null | undefined): number {
  return (parseTimestamp(a ?? null)?.getTime() ?? 0) - (parseTimestamp(b ?? null)?.getTime() ?? 0);
}

function byCreatedOrder(a: medOrder.MedOrderInput, b: medOrder.MedOrderInput): number {
  const ta = parseTimestamp(a.orderDate ?? null)?.getTime() ?? 0;
  const tb = parseTimestamp(b.orderDate ?? null)?.getTime() ?? 0;
  return ta - tb || a.id.localeCompare(b.id);
}

function byPrescribed(a: prescription.PrescriptionInput, b: prescription.PrescriptionInput): number {
  const ta = parseTimestamp(a.prescribedDate ?? null)?.getTime() ?? 0;
  const tb = parseTimestamp(b.prescribedDate ?? null)?.getTime() ?? 0;
  return ta - tb || a.id.localeCompare(b.id);
}

/** The patient's `collection` Bundle, timestamped with `ctx.now()`. */
export function buildPatientBundle(data: PatientExportData, ctx: MapperContext): Bundle {
  return buildCollectionBundle(patientResources(data, ctx), {
    serverUrl: ctx.serverUrl,
    clock: ctx.now,
  });
}

/** Entries per resource type, e.g. `{ Patient: 1, Condition: 3 }` (for data_exchange_log). */
export function countByType(resources: readonly FhirResource[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const r of resources) counts[r.resourceType] = (counts[r.resourceType] ?? 0) + 1;
  return counts;
}

/** Entries per resource type of a Bundle. */
export function countBundle(bundle: Bundle): Record<string, number> {
  return countByType((bundle.entry ?? []).map((e) => e.resource).filter(Boolean) as FhirResource[]);
}
