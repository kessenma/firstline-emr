// Docs: https://docs.firstline.care/clinicians/exporting/
// lib/export/chartPdf.ts
//
// What GET /api/patient/{id}/export sends for the printable chart (Full or Anonymous PDF).
// Pure: the route loads the rows, this file shapes them. No database, no clock.
//
// Anonymous (exporting.mdx → "What the anonymous PDF leaves out"): initials instead of the name,
// the birth year instead of the date of birth, and no phone, email, record number, city,
// hospital, staff names (prescribing doctor, triaged by, care team, coordinator, note authors),
// Telegram chat ID or Telegram message text (a count only). The view applies the same rules to
// the parts the chart loads itself (visits, list items): see ExportPatientChartView.

import { clean } from "@/lib/fhir/text";
import { TRANSCRIPT_NOTICE, noteSections, noteTitle } from "@/lib/fhir/notes/renderText";
import type { AnesthesiaRequestRow, CaseRecordResponse } from "@firstline/shared/anesthesia";
import { serializeAnesthesia } from "@/lib/anesthesia/export";
import {
  serializeAnesthesiaRequests,
  withRound2,
  type ExportAnesthesiaCaseRound2,
  type Round2ExportRows,
} from "@/lib/anesthesia/round2Export";
import { serializePlannedCases, type ExportPlannedCase } from "@/lib/my-cases/export";

export type ExportMode = "full" | "anon";

export type ExportTelegram = {
  /** Left out (null) in Anonymous. */
  chatId: string | null;
  /** How many messages the thread holds. The only Telegram fact Anonymous prints. */
  messageCount: number;
  /** Empty in Anonymous: messages can carry the patient's name and staff names. */
  messages: Array<{
    text: string;
    sender: string;
    timestamp: string;
    type: string;
    mediaUrl?: string;
  }>;
};

export type ExportPayload = {
  patient: any;
  medOrders: any[];
  rxOrders: any[];
  /** Finished notes only, printable (no raw rows). */
  notes: ExportNote[];
  telegram: ExportTelegram | null;
  /**
   * The anesthesia record of each case, oldest first. Empty when the patient has none. Each
   * case carries its drips (`infusionSteps`) and where the patient went after (`handoffs`).
   */
  anesthesia: ExportAnesthesiaCaseRound2[];
  /** Requests for anesthesia for this patient, oldest first. Anonymous: no names. */
  anesthesiaRequests: AnesthesiaRequestRow[];
  /** My cases: the patient's cases on a list (day, room, people). Anonymous: no people. */
  cases: ExportPlannedCase[];
};

type Row = Record<string, any>;

const iso = (v: unknown): string | undefined =>
  v ? new Date(v as string | number | Date).toISOString() : undefined;

export function initialsFrom(p: { firstName?: string | null; lastName?: string | null }) {
  const f = (p.firstName || "").trim();
  const l = (p.lastName || "").trim();
  const fi = f ? f[0].toUpperCase() + "." : "";
  const li = l ? l[0].toUpperCase() + "." : "";
  const name = [fi, li].filter(Boolean).join(" ");
  return { fi, li, name };
}

export function serializePatient(patient: Row | null | undefined, mode: ExportMode) {
  if (!patient) return null;

  const base: Row = { ...patient };
  // The patient's month names in date fields (PR-Q25) are a display choice, not part of the chart.
  delete base.monthNames;

  if (base.createdAt) base.createdAt = iso(base.createdAt);
  if (base.updatedAt) base.updatedAt = iso(base.updatedAt);
  if (base.dob) base.dob = iso(base.dob);
  if (base.scheduledVidChat) base.scheduledVidChat = iso(base.scheduledVidChat);
  if (base.surgeryDate) base.surgeryDate = iso(base.surgeryDate);

  if (mode === "anon") {
    const { fi, li } = initialsFrom(base);
    base.firstName = fi || base.firstName;
    base.lastName = li || base.lastName;
    base.email = null;
    base.phone = null;
    base.mrn = null;
    base.telegramChatId = null;
    base.telegramAccessHash = null;
    // Birth year only; no city or hospital (Q40). Language stays.
    base.birthYear = base.dob ? new Date(base.dob).getUTCFullYear() : null;
    base.dob = null;
    base.city = null;
    base.hospital = null;
    // No staff: who triaged, the care team, the coordinator, who created the record.
    base.triagedBy = null;
    base.careTeam = [];
    base.coordinatorId = null;
    base.createdById = null;
    // Staff's free-text dashboard note isn't part of the PDF.
    base.dashboardNotes = null;
  }

  return base;
}

/** Medication orders. Anonymous: no prescribing doctor, no patient name, phone or city. */
export function serializeMedOrders(
  orders: readonly Row[],
  patient: { firstName?: string | null; lastName?: string | null },
  mode: ExportMode,
) {
  return orders.map((order) => {
    const base: Row = {
      ...order,
      orderDate: iso(order.orderDate),
      medications: Array.isArray(order.medications)
        ? order.medications.map((m: Row) => ({ ...m, id: m.id || undefined }))
        : [],
    };
    if (mode === "anon") {
      if (typeof base.patientName === "string") base.patientName = initialsFrom(patient).name;
      if (typeof base.patientPhone === "string") base.patientPhone = "";
      if (typeof base.patientCity === "string") base.patientCity = "";
      base.prescribingDr = null;
      base.drEmail = null;
      base.drId = null;
    }
    return base;
  });
}

/** Prescriptions. Anonymous: no prescribing doctor, dispenser, city, notes or patient links. */
export function serializeRxOrders(orders: readonly Row[], mode: ExportMode) {
  return orders.map((rx) => {
    const base: Row = {
      ...rx,
      prescribedDate: iso(rx.prescribedDate),
      validTill: iso(rx.validTill),
    };
    if (mode === "anon") {
      base.prescribingDr = null;
      base.drEmail = null;
      base.drId = null;
      base.city = null;
      base.rxDispenserName = null;
      base.rxDispenserContact = null;
      base.partialRxNotes = null;
      base.patientRxUrl = null;
      base.pharmacyQrCode = null;
      base.pharmacyQrUrl = null;
      base.patientLinkSentBy = null;
      base.cancelledByUserId = null;
    }
    return base;
  });
}

/** The patient's Telegram thread. Anonymous keeps only how many messages there are. */
export function serializeTelegram(
  thread: { chatId?: string | null; messages?: Row[] | null } | null | undefined,
  mode: ExportMode,
  now: () => Date = () => new Date(),
): ExportTelegram | null {
  if (!thread) return null;
  const messages = Array.isArray(thread.messages) ? thread.messages : [];
  if (mode === "anon") {
    return { chatId: null, messageCount: messages.length, messages: [] };
  }
  return {
    chatId: thread.chatId || null,
    messageCount: messages.length,
    messages: messages.map((msg) => ({
      text: msg.text || "",
      sender: msg.sender || "Unknown",
      timestamp: iso(msg.timestamp) ?? now().toISOString(),
      type: msg.type || "text",
      mediaUrl: msg.mediaUrl || undefined,
    })),
  };
}

/** One finished note as the PDF prints it. */
export type ExportNote = {
  id: string;
  /** e.g. "SOAP note". */
  title: string;
  date: string | null;
  /** Full only. */
  author: string | null;
  /** Full only, and only when it isn't the author. */
  attending: string | null;
  /** The "machine transcript, not reviewed" line of a call transcript. */
  notice: string | null;
  /** The visit the note belongs to (the PDF prints its date and kind), or null. */
  encounterId: string | null;
  sections: Array<{ heading: string; text: string }>;
};

/**
 * Finished notes for the Notes part, in the order given (the route loads newest first). Drafts
 * are never printed. Anonymous keeps the note text (exporting.mdx lists Notes as included) and
 * leaves out who wrote it: author, attending physician, and a procedure note's attending
 * physician part.
 */
export function serializeNotes(rows: readonly Row[], mode: ExportMode): ExportNote[] {
  return rows
    .filter((note) => note.draft === false)
    .map((note) => {
      const anon = mode === "anon";
      let content = note.content;
      if (anon && content && typeof content === "object" && "attendingPhysician" in content) {
        const { attendingPhysician: _staff, ...rest } = content as Row;
        content = rest;
      }
      const author = anon ? null : clean(note.authorName) ?? null;
      const attending = anon ? null : clean(note.attendingPhysicianName) ?? null;
      return {
        id: String(note.id),
        title: noteTitle(String(note.noteType)),
        date: iso(note.date) ?? null,
        author,
        attending: attending && attending !== author ? attending : null,
        notice: note.noteType === "patient_call" ? TRANSCRIPT_NOTICE : null,
        encounterId: typeof note.encounterId === "string" ? note.encounterId : null,
        sections: noteSections({ id: String(note.id), noteType: note.noteType, date: note.date, content }),
      };
    });
}

export function buildExportPayload(
  rows: {
    patient: Row;
    medOrders: readonly Row[];
    rxOrders: readonly Row[];
    notes: readonly Row[];
    telegramThread: { chatId?: string | null; messages?: Row[] | null } | null;
    anesthesia?: readonly CaseRecordResponse[] | null;
    anesthesiaRound2?: Round2ExportRows | null;
    cases?: readonly ExportPlannedCase[] | null;
  },
  mode: ExportMode,
): ExportPayload {
  return {
    patient: serializePatient(rows.patient, mode),
    medOrders: serializeMedOrders(rows.medOrders, rows.patient, mode),
    rxOrders: serializeRxOrders(rows.rxOrders, mode),
    notes: serializeNotes(rows.notes, mode),
    telegram: serializeTelegram(rows.telegramThread, mode),
    anesthesia: withRound2(serializeAnesthesia(rows.anesthesia, mode), rows.anesthesiaRound2, mode),
    anesthesiaRequests: serializeAnesthesiaRequests(rows.anesthesiaRound2?.requests, mode),
    cases: serializePlannedCases(rows.cases, mode),
  };
}
