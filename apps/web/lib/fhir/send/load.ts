// lib/fhir/send/load.ts
// Reads one patient for sending, column by column (the export's column lists: Telegram ids,
// access hashes and pharmacy codes are never selected). Drafts are left out here and again in the
// plan. Phase 4 adds the patient's visits, vital signs and lab results, and prescriptions with
// their item rows.

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import {
  medOrders,
  notes,
  patientCareTeam,
  patientEncounters,
  patientListItems,
  patientObservations,
  patients,
  rxOrderItems,
  rxOrders,
} from "@/db/schema";
import type { JobsDb } from "../jobs/runner";
import { LIST_ITEM_COLUMNS, MED_ORDER_COLUMNS, NOTE_COLUMNS, PATIENT_COLUMNS } from "../export/load";
import type { SendPatientData } from "./plan";
import { prescriptionItems, type SendPrescriptionRow } from "./visits";

const ENCOUNTER_COLUMNS = {
  id: patientEncounters.id,
  patientId: patientEncounters.patientId,
  class: patientEncounters.class,
  status: patientEncounters.status,
  startAt: patientEncounters.startAt,
  endAt: patientEncounters.endAt,
  reasonText: patientEncounters.reasonText,
  recordedByName: patientEncounters.recordedByName,
  createdAt: patientEncounters.createdAt,
  updatedAt: patientEncounters.updatedAt,
};

const OBSERVATION_COLUMNS = {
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
  createdAt: patientObservations.createdAt,
  updatedAt: patientObservations.updatedAt,
};

/** The order columns send reads; the patient link, QR code and access code are never selected. */
const RX_COLUMNS = {
  id: rxOrders.id,
  patientId: rxOrders.patientId,
  rxOrderId: rxOrders.rxOrderId,
  prescribingDr: rxOrders.prescribingDr,
  prescribedDate: rxOrders.prescribedDate,
  prescriptions: rxOrders.prescriptions,
  rxStatus: rxOrders.rxStatus,
  cancelledAt: rxOrders.cancelledAt,
  encounterId: rxOrders.encounterId,
  updatedAt: rxOrders.updatedAt,
};

const RX_ITEM_COLUMNS = {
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
  updatedAt: rxOrderItems.updatedAt,
};

export async function loadSendData(db: JobsDb, patientId: string): Promise<SendPatientData | null> {
  const [patient] = await db
    .select({ ...PATIENT_COLUMNS, createdAt: patients.createdAt })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!patient) return null;

  const [listItems, noteRows, orderRows, rxRows, team, encounterRows, observationRows] = await Promise.all([
    db
      .select(LIST_ITEM_COLUMNS)
      .from(patientListItems)
      .where(eq(patientListItems.patientId, patientId))
      .orderBy(asc(patientListItems.createdAt), asc(patientListItems.id)),
    db
      .select({ ...NOTE_COLUMNS, encounterId: notes.encounterId })
      .from(notes)
      .where(and(eq(notes.patientId, patientId), eq(notes.draft, false)))
      .orderBy(asc(notes.date), asc(notes.id)),
    db
      .select(MED_ORDER_COLUMNS)
      .from(medOrders)
      .where(eq(medOrders.patientId, patientId))
      .orderBy(asc(medOrders.orderDate), asc(medOrders.id)),
    db.select(RX_COLUMNS).from(rxOrders).where(eq(rxOrders.patientId, patientId)),
    db
      .select({ id: patientCareTeam.id })
      .from(patientCareTeam)
      .where(and(eq(patientCareTeam.patientId, patientId), isNull(patientCareTeam.removedAt))),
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

  const itemRows = rxRows.length
    ? await db
        .select(RX_ITEM_COLUMNS)
        .from(rxOrderItems)
        .where(inArray(rxOrderItems.rxOrderId, rxRows.map((r) => r.id)))
        .orderBy(asc(rxOrderItems.rxOrderId), asc(rxOrderItems.position))
    : [];

  const prescriptions: SendPrescriptionRow[] = rxRows.map(({ prescriptions: lines, ...order }) => ({
    ...order,
    items: prescriptionItems(
      { ...order, items: itemRows.filter((i) => i.rxOrderId === order.id) },
      Array.isArray(lines) ? lines : null,
    ),
  }));

  return {
    patient,
    listItems,
    notes: noteRows,
    medOrders: orderRows,
    prescriptionIds: rxRows.map((r) => r.id),
    careTeamCount: team.length,
    encounters: encounterRows,
    observations: observationRows,
    prescriptions,
  };
}
