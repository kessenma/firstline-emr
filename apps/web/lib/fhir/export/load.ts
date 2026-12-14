// lib/fhir/export/load.ts
//
// Reads what the FHIR export needs from the database, column by column: Telegram ids, access
// hashes, patient links and pharmacy codes are never selected, so they can't reach a file even
// by mistake. Used by the chart route (one patient) and by export-all's sources.

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  medOrders,
  missions,
  notes,
  patientCareTeam,
  patientEncounters,
  patientListItems,
  patientObservations,
  patients,
  rxOrderItems,
  rxOrders,
  users,
} from "@/db/schema";
import type { PatientExportData, PrescriptionExportInput } from "./patientBundle";
import type { CareTeamMemberInput } from "../mappers/careTeam";
import {
  itemsFromJson,
  type PrescriptionLineInput,
  type RxOrderItemInput,
} from "../mappers/prescription";

export const PATIENT_COLUMNS = {
  id: patients.id,
  firstName: patients.firstName,
  lastName: patients.lastName,
  phone: patients.phone,
  email: patients.email,
  dob: patients.dob,
  gender: patients.gender,
  city: patients.city,
  country: patients.country,
  language: patients.language,
  mrn: patients.mrn,
  diagnosis: patients.diagnosis,
  icd10: patients.icd10,
  chiefComplaint: patients.chiefComplaint,
  smokeCount: patients.smokeCount,
  drinkCount: patients.drinkCount,
  otherDrugs: patients.otherDrugs,
  updatedAt: patients.updatedAt,
};

export const LIST_ITEM_COLUMNS = {
  id: patientListItems.id,
  patientId: patientListItems.patientId,
  kind: patientListItems.kind,
  text: patientListItems.text,
  codeSystem: patientListItems.codeSystem,
  code: patientListItems.code,
  codeDisplay: patientListItems.codeDisplay,
  status: patientListItems.status,
  startDate: patientListItems.startDate,
  endDate: patientListItems.endDate,
  reaction: patientListItems.reaction,
  severity: patientListItems.severity,
  doseText: patientListItems.doseText,
  relation: patientListItems.relation,
  note: patientListItems.note,
  recordedByName: patientListItems.recordedByName,
  createdAt: patientListItems.createdAt,
  updatedAt: patientListItems.updatedAt,
};

export const NOTE_COLUMNS = {
  id: notes.id,
  patientId: notes.patientId,
  noteType: notes.noteType,
  date: notes.date,
  authorName: notes.authorName,
  attendingPhysicianName: notes.attendingPhysicianName,
  content: notes.content,
  draft: notes.draft,
  encounterId: notes.encounterId,
  updatedAt: notes.updatedAt,
};

export const MED_ORDER_COLUMNS = {
  id: medOrders.id,
  patientId: medOrders.patientId,
  prescribingDr: medOrders.prescribingDr,
  orderDate: medOrders.orderDate,
  medications: medOrders.medications,
  updatedAt: medOrders.updatedAt,
};

export const RX_ORDER_COLUMNS = {
  id: rxOrders.id,
  patientId: rxOrders.patientId,
  rxOrderId: rxOrders.rxOrderId,
  prescribingDr: rxOrders.prescribingDr,
  prescribedDate: rxOrders.prescribedDate,
  validTill: rxOrders.validTill,
  prescriptions: rxOrders.prescriptions,
  rxStatus: rxOrders.rxStatus,
  cancelledAt: rxOrders.cancelledAt,
  encounterId: rxOrders.encounterId,
  updatedAt: rxOrders.updatedAt,
};

export const RX_ITEM_COLUMNS = {
  id: rxOrderItems.id,
  rxOrderId: rxOrderItems.rxOrderId,
  position: rxOrderItems.position,
  medicationText: rxOrderItems.medicationText,
  codeSystem: rxOrderItems.codeSystem,
  code: rxOrderItems.code,
  codeDisplay: rxOrderItems.codeDisplay,
  dosage: rxOrderItems.dosage,
  frequency: rxOrderItems.frequency,
  diagnosisText: rxOrderItems.diagnosisText,
};

export const ENCOUNTER_COLUMNS = {
  id: patientEncounters.id,
  patientId: patientEncounters.patientId,
  class: patientEncounters.class,
  status: patientEncounters.status,
  startAt: patientEncounters.startAt,
  endAt: patientEncounters.endAt,
  reasonText: patientEncounters.reasonText,
  missionId: patientEncounters.missionId,
  recordedByName: patientEncounters.recordedByName,
  updatedAt: patientEncounters.updatedAt,
};

export const OBSERVATION_COLUMNS = {
  id: patientObservations.id,
  patientId: patientObservations.patientId,
  encounterId: patientObservations.encounterId,
  category: patientObservations.category,
  codeSystem: patientObservations.codeSystem,
  code: patientObservations.code,
  codeDisplay: patientObservations.codeDisplay,
  text: patientObservations.text,
  valueNum: patientObservations.valueNum,
  unit: patientObservations.unit,
  valueText: patientObservations.valueText,
  components: patientObservations.components,
  referenceRangeText: patientObservations.referenceRangeText,
  effectiveAt: patientObservations.effectiveAt,
  status: patientObservations.status,
  note: patientObservations.note,
  recordedByName: patientObservations.recordedByName,
  updatedAt: patientObservations.updatedAt,
};

/** Item rows of the given prescriptions, keyed by rx order id, in `position` order. */
export async function loadRxItems(rxOrderIds: string[]): Promise<Map<string, RxOrderItemInput[]>> {
  const out = new Map<string, RxOrderItemInput[]>();
  for (let i = 0; i < rxOrderIds.length; i += 1000) {
    const rows = await db
      .select(RX_ITEM_COLUMNS)
      .from(rxOrderItems)
      .where(inArray(rxOrderItems.rxOrderId, rxOrderIds.slice(i, i + 1000)))
      .orderBy(asc(rxOrderItems.rxOrderId), asc(rxOrderItems.position));
    for (const r of rows) {
      const list = out.get(r.rxOrderId) ?? [];
      list.push(r);
      out.set(r.rxOrderId, list);
    }
  }
  return out;
}

/**
 * Prescriptions with their item rows. An order whose rows aren't written yet (written by code
 * that doesn't call `writeRxItems`, e.g. an older seed) exports its JSON lines instead: same
 * rule and same ids as the rows (`itemsFromJson`), so the file is the same either way.
 */
export async function withRxItems<T extends { id: string; prescriptions?: unknown }>(
  orders: T[],
): Promise<Array<T & { items: RxOrderItemInput[] }>> {
  const items = await loadRxItems(orders.map((o) => o.id));
  return orders.map((o) => ({
    ...o,
    items:
      items.get(o.id) ??
      itemsFromJson({ id: o.id, prescriptions: (o.prescriptions ?? null) as PrescriptionLineInput[] | null }),
  }));
}

/** Current care-team members of the given patients, with names, keyed by patient id. */
export async function loadCareTeams(
  patientIds: string[],
): Promise<Map<string, CareTeamMemberInput[]>> {
  const out = new Map<string, CareTeamMemberInput[]>();
  if (patientIds.length === 0) return out;
  const rows = await db
    .select({
      patientId: patientCareTeam.patientId,
      firstName: users.firstName,
      lastName: users.lastName,
      role: patientCareTeam.role,
      isLead: patientCareTeam.isLead,
      assignedAt: patientCareTeam.assignedAt,
      updatedAt: patientCareTeam.updatedAt,
    })
    .from(patientCareTeam)
    .innerJoin(users, eq(users.id, patientCareTeam.userId))
    .where(and(inArray(patientCareTeam.patientId, patientIds), isNull(patientCareTeam.removedAt)))
    .orderBy(asc(patientCareTeam.isLead), asc(patientCareTeam.assignedAt), asc(patientCareTeam.id));
  for (const { patientId, ...member } of rows) {
    const list = out.get(patientId) ?? [];
    list.push(member);
    out.set(patientId, list);
  }
  // Leads first.
  for (const list of out.values()) list.sort((a, b) => Number(!!b.isLead) - Number(!!a.isLead));
  return out;
}

/** Everything one patient's Bundle needs, or null when the patient doesn't exist. */
export async function loadPatientExportData(patientId: string): Promise<PatientExportData | null> {
  const [patient] = await db
    .select(PATIENT_COLUMNS)
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!patient) return null;

  const [listItems, noteRows, medOrderRows, rxRows, teams, encounterRows, observationRows] = await Promise.all([
    db
      .select(LIST_ITEM_COLUMNS)
      .from(patientListItems)
      .where(eq(patientListItems.patientId, patientId))
      .orderBy(asc(patientListItems.createdAt), asc(patientListItems.id)),
    db
      .select(NOTE_COLUMNS)
      .from(notes)
      .where(and(eq(notes.patientId, patientId), eq(notes.draft, false)))
      .orderBy(asc(notes.date), asc(notes.id)),
    db
      .select(MED_ORDER_COLUMNS)
      .from(medOrders)
      .where(eq(medOrders.patientId, patientId))
      .orderBy(asc(medOrders.orderDate), asc(medOrders.id)),
    db
      .select(RX_ORDER_COLUMNS)
      .from(rxOrders)
      .where(eq(rxOrders.patientId, patientId))
      .orderBy(asc(rxOrders.prescribedDate), asc(rxOrders.id)),
    loadCareTeams([patientId]),
    db
      .select(ENCOUNTER_COLUMNS)
      .from(patientEncounters)
      .where(eq(patientEncounters.patientId, patientId))
      .orderBy(asc(patientEncounters.startAt), asc(patientEncounters.id)),
    db
      .select(OBSERVATION_COLUMNS)
      .from(patientObservations)
      .where(eq(patientObservations.patientId, patientId))
      .orderBy(asc(patientObservations.effectiveAt), asc(patientObservations.id)),
  ]);
  const missionIds = [...new Set(encounterRows.map((e) => e.missionId).filter((m): m is string => !!m))];
  const locations = missionIds.length
    ? await db.select().from(missions).where(inArray(missions.id, missionIds))
    : [];
  const prescriptions: PrescriptionExportInput[] = await withRxItems(rxRows);

  return {
    patient,
    listItems,
    notes: noteRows,
    careTeam: teams.get(patientId) ?? [],
    medOrders: medOrderRows,
    prescriptions,
    encounters: encounterRows,
    observations: observationRows,
    locations,
  };
}
