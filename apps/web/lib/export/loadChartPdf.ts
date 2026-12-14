// lib/export/loadChartPdf.ts
//
// The rows GET /api/patient/{id}/export shapes into the printable chart (chartPdf.ts): the
// patient, medicine orders, prescriptions, finished notes (newest first; drafts stay out, as in
// the FHIR export) and the Telegram thread. The caller checks access first.

import { and, desc, eq } from "drizzle-orm";
import type { db as appDb } from "@/db";
import { medOrders, notes, patients, rxOrders, telegramThreads } from "@/db/schema";

type Db = Pick<typeof appDb, "select">;

export async function loadChartPdfRows(db: Db, patientId: string) {
  const [patient] = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
  if (!patient) return null;

  const [patientMedOrders, patientRxOrders, finishedNotes] = await Promise.all([
    db.select().from(medOrders).where(eq(medOrders.patientId, patientId)),
    db.select().from(rxOrders).where(eq(rxOrders.patientId, patientId)),
    db
      .select()
      .from(notes)
      .where(and(eq(notes.patientId, patientId), eq(notes.draft, false)))
      .orderBy(desc(notes.date), desc(notes.id)),
  ]);

  // The thread for the patient's chat ID, else one linked to the patient.
  let [telegramThread] = patient.telegramChatId
    ? await db
        .select()
        .from(telegramThreads)
        .where(eq(telegramThreads.chatId, patient.telegramChatId))
        .limit(1)
    : [];
  if (!telegramThread) {
    [telegramThread] = await db
      .select()
      .from(telegramThreads)
      .where(eq(telegramThreads.patientId, patientId))
      .limit(1);
  }

  return {
    patient,
    medOrders: patientMedOrders,
    rxOrders: patientRxOrders,
    notes: finishedNotes,
    telegramThread: telegramThread ?? null,
  };
}
