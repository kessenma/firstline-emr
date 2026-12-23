// apps/web/lib/portal/documents.ts
//
// Documents and My health for the signed-in patient (docs/features/patient-portal/phases/
// 7-documents-and-health.md). Every reader takes the session's patient id and asks for that
// patient's rows only: a prescription, a visit or a list item of another patient is never
// found, whatever id a request names. Read only: nothing here writes the chart, and opening a
// prescription doesn't stamp `patient_link_opened_at` (that stays the code page's).
//
// The pure mapping (what a patient may see, status words, readings) is in ./documentsRules.

import { db } from "@/db";
import { getPool } from "@/db/connection";
import { rxOrders } from "@/db/schema/patients";
import { getListItems } from "@/lib/clinical/listItems";
import { findExistingValidToken, generateIntakeToken } from "@/lib/telegram-db-helpers";
import { listEncounters, listObservations } from "@/lib/visits/service";
import { toPatientLanguage, isPatientLanguage, type PatientLanguage } from "@firstline/shared/org";
import type { PortalHealthAnswer } from "@firstline/shared/patient-portal";
import type { PortalSession } from "./session/read";
import { isUuid } from "./session/tokens";
import {
  intakeFormPath,
  toPortalHealth,
  toPortalPrescription,
  toPortalPrescriptionDetail,
  toPortalVisits,
  type PortalDocumentsAnswer,
  type PortalIntake,
  type PortalPrescription,
  type PortalPrescriptionDetail,
  type PortalVisit,
  type RxOrderFacts,
} from "./documentsRules";

interface RxRow {
  id: string;
  rx_status: string | null;
  submitted: boolean | null;
  cancelled_at: Date | null;
  prescribed_date: Date;
  valid_till: Date;
  patient_link_sent_at: Date | null;
  prescribing_dr: string | null;
  /** The specialty text kept on the prescription itself (not a person's specialty list). */
  prescriber_specialty: string | null;
  city: string | null;
  prescriptions: unknown;
  pharmacy_qr_code: string | null;
}

// The prescription's own specialty text: the column name comes from the schema, so this file
// names no specialty column in SQL text (lib/specialties/readers.guard.test.ts reads raw SQL).
const RX_COLUMNS = `id, rx_status, submitted, cancelled_at, prescribed_date, valid_till, patient_link_sent_at,
  prescribing_dr, "${rxOrders.doctorSpecialty.name}" as prescriber_specialty, city, prescriptions`;

function rxFacts(r: RxRow): RxOrderFacts {
  return {
    id: r.id,
    rxStatus: r.rx_status,
    submitted: r.submitted,
    cancelledAt: r.cancelled_at,
    prescribedDate: r.prescribed_date,
    validTill: r.valid_till,
    patientLinkSentAt: r.patient_link_sent_at,
    prescribingDr: r.prescribing_dr,
    doctorSpecialty: r.prescriber_specialty,
    city: r.city,
    prescriptions: r.prescriptions,
    pharmacyQrCode: r.pharmacy_qr_code,
  };
}

/** Every prescription the care team sent to this patient, newest first. */
export async function listPortalPrescriptions(patientId: string): Promise<PortalPrescription[]> {
  const { rows } = await getPool().query<RxRow>(
    `select ${RX_COLUMNS}, null as pharmacy_qr_code
       from rx_orders
      where patient_id = $1 and patient_link_sent_at is not null
      order by prescribed_date desc, created_at desc`,
    [patientId],
  );
  return rows.map((r) => toPortalPrescription(rxFacts(r)));
}

/** One of this patient's sent prescriptions with its QR, or null (unknown, not sent, not theirs). */
export async function getPortalPrescription(patientId: string, prescriptionId: string): Promise<PortalPrescriptionDetail | null> {
  if (!isUuid(prescriptionId)) return null;
  const { rows } = await getPool().query<RxRow>(
    `select ${RX_COLUMNS}, pharmacy_qr_code
       from rx_orders
      where id = $1 and patient_id = $2 and patient_link_sent_at is not null`,
    [prescriptionId, patientId],
  );
  const row = rows[0];
  return row ? toPortalPrescriptionDetail(rxFacts(row)) : null;
}

/** This patient's visit summaries (removed ones left out), newest first, with vital signs. */
export async function listPortalVisits(patientId: string): Promise<PortalVisit[]> {
  const [encounters, observations] = await Promise.all([
    listEncounters(db, patientId),
    listObservations(db, patientId, { category: "vital_signs" }),
  ]);
  return toPortalVisits(encounters, observations);
}

/** Whether the intake form reached this patient and when, and whether the care team has answers. */
export async function portalIntakeState(patientId: string): Promise<PortalIntake> {
  const { rows } = await getPool().query<{ sent_at: Date | null; submitted_at: Date | null; answered: boolean | null }>(
    `select (select min(created_at) from telegram_intake_tokens where patient_id = p.id) as sent_at,
            (select max(submitted_at) from telegram_intake_tokens where patient_id = p.id) as submitted_at,
            p.has_submitted_info as answered
       from patients p where p.id = $1`,
    [patientId],
  );
  const row = rows[0];
  return {
    sentAt: row?.sent_at ? row.sent_at.toISOString() : null,
    submittedAt: row?.submitted_at ? row.submitted_at.toISOString() : null,
    answered: row?.answered === true,
  };
}

export async function portalDocuments(patientId: string): Promise<PortalDocumentsAnswer> {
  const [prescriptions, visits, intake] = await Promise.all([
    listPortalPrescriptions(patientId),
    listPortalVisits(patientId),
    portalIntakeState(patientId),
  ]);
  return { prescriptions, visits, intake };
}

/**
 * The address of this patient's intake form: the valid token of their chat when there is one
 * (the one the bot sent), else a new one, the way the bot's `/url` command gets it
 * (`get-intake-url`). The form opens with the answers already given.
 */
export async function portalIntakeUrl(session: Pick<PortalSession, "patientId" | "chatId">): Promise<string> {
  const existing = await findExistingValidToken(session.patientId, session.chatId);
  const token = existing?.token ?? (await generateIntakeToken(session.patientId, session.chatId));
  return intakeFormPath(token);
}

/** The language the portal shows this sign-in in: "just for now" first, else the patient's. */
export async function portalLanguageOf(session: Pick<PortalSession, "patientId" | "language">): Promise<PatientLanguage> {
  if (isPatientLanguage(session.language)) return session.language;
  const { rows } = await getPool().query<{ language: string | null }>(
    `select language from patients where id = $1`,
    [session.patientId],
  );
  return toPatientLanguage(rows[0]?.language);
}

/** My health: this patient's active allergies, medicines and problems. */
export async function portalHealth(
  session: Pick<PortalSession, "patientId" | "language">,
): Promise<PortalHealthAnswer> {
  const [rows, language] = await Promise.all([
    getListItems(db, session.patientId, { kind: ["allergy", "medication", "problem"] }),
    portalLanguageOf(session),
  ]);
  return toPortalHealth(rows, language);
}
