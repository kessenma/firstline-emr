// lib/export/loadChartPdf.ts
//
// The rows GET /api/patient/{id}/export shapes into the printable chart (chartPdf.ts): the
// patient, medicine orders, prescriptions, finished notes (newest first; drafts stay out, as in
// the FHIR export), the Telegram thread, and the anesthesia record of each of the patient's
// operations. The caller checks access first.

import { and, asc, desc, eq } from "drizzle-orm";
import type { db as appDb } from "@/db";
import { medOrders, notes, patients, rxOrders, surgicalCases, telegramThreads } from "@/db/schema";
import { getCaseRecord, type AnesthesiaDbOrTx } from "@/lib/anesthesia/service";
import { loadRound2ForExport } from "@/lib/anesthesia/round2Export";
import { loadPlannedCases } from "@/lib/my-cases/export";
import type { CaseRecordResponse } from "@firstline/shared/anesthesia";
import { patientRowColumns } from "@/lib/specialties/read";

type Db = Pick<typeof appDb, "select">;

export async function loadChartPdfRows(db: Db, patientId: string) {
  const [patient] = await db
    .select(patientRowColumns())
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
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

  // The anesthesia record: one entry per operation, oldest first. Empty for a patient with none.
  const cases = await db
    .select({ id: surgicalCases.id })
    .from(surgicalCases)
    .where(eq(surgicalCases.patientId, patientId))
    .orderBy(asc(surgicalCases.createdAt), asc(surgicalCases.id));
  const anesthesia: CaseRecordResponse[] = [];
  for (const c of cases) {
    const record = await getCaseRecord(db as AnesthesiaDbOrTx, c.id);
    if (record) anesthesia.push(record);
  }

  // My cases: the patient's cases on a list, with the people on them.
  const plannedCases = await loadPlannedCases(db as AnesthesiaDbOrTx, patientId);

  // Anesthesia round 2: the drips and handoffs of those cases, and the patient's requests.
  const anesthesiaRound2 = await loadRound2ForExport(db, patientId);

  return {
    patient,
    anesthesia,
    anesthesiaRound2,
    cases: plannedCases,
    medOrders: patientMedOrders,
    rxOrders: patientRxOrders,
    notes: finishedNotes,
    telegramThread: telegramThread ?? null,
  };
}
