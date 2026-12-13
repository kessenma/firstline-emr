// lib/fhir/send/load.ts
// Reads one patient for sending, column by column (the export's column lists: Telegram ids,
// access hashes and pharmacy codes are never selected). Drafts are left out here and again in the
// plan.

import { and, asc, eq, isNull } from "drizzle-orm";
import {
  medOrders,
  notes,
  patientCareTeam,
  patientListItems,
  patients,
  rxOrders,
} from "@/db/schema";
import type { JobsDb } from "../jobs/runner";
import { LIST_ITEM_COLUMNS, MED_ORDER_COLUMNS, NOTE_COLUMNS, PATIENT_COLUMNS } from "../export/load";
import type { SendPatientData } from "./plan";

export async function loadSendData(db: JobsDb, patientId: string): Promise<SendPatientData | null> {
  const [patient] = await db
    .select({ ...PATIENT_COLUMNS, createdAt: patients.createdAt })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!patient) return null;

  const [listItems, noteRows, orderRows, rxRows, team] = await Promise.all([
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
    db.select({ id: rxOrders.id }).from(rxOrders).where(eq(rxOrders.patientId, patientId)),
    db
      .select({ id: patientCareTeam.id })
      .from(patientCareTeam)
      .where(and(eq(patientCareTeam.patientId, patientId), isNull(patientCareTeam.removedAt))),
  ]);

  return {
    patient,
    listItems,
    notes: noteRows,
    medOrders: orderRows,
    prescriptionIds: rxRows.map((r) => r.id),
    careTeamCount: team.length,
  };
}
