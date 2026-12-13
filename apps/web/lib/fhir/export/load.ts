// lib/fhir/export/load.ts
//
// Reads what the FHIR export needs from the database, column by column: Telegram ids, access
// hashes, patient links and pharmacy codes are never selected, so they can't reach a file even
// by mistake. Used by the chart route (one patient) and by export-all's sources.

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  medOrders,
  notes,
  patientCareTeam,
  patientListItems,
  patients,
  rxOrders,
  users,
} from "@/db/schema";
import type { PatientExportData } from "./patientBundle";
import type { CareTeamMemberInput } from "../mappers/careTeam";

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
  updatedAt: rxOrders.updatedAt,
};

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

  const [listItems, noteRows, medOrderRows, rxRows, teams] = await Promise.all([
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
  ]);

  return {
    patient,
    listItems,
    notes: noteRows,
    careTeam: teams.get(patientId) ?? [],
    medOrders: medOrderRows,
    prescriptions: rxRows,
  };
}
