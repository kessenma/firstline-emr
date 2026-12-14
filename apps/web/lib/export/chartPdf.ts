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
  notes: any[];
  telegram: ExportTelegram | null;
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

/** Note rows as the route sent them before the Notes part used them. Anonymous: no staff. */
export function serializeNoteRows(rows: readonly Row[], mode: ExportMode) {
  return rows.map((note) => {
    const base: Row = {
      ...note,
      date: iso(note.date),
      createdAt: iso(note.createdAt),
      updatedAt: iso(note.updatedAt),
    };
    if (mode === "anon") {
      base.email = null;
      base.authorName = null;
      base.authorId = null;
      base.attendingPhysicianName = null;
      base.attendingPhysicianId = null;
      base.lastEditorId = null;
      base.lastEditorName = null;
    }
    return base;
  });
}

export function buildExportPayload(
  rows: {
    patient: Row;
    medOrders: readonly Row[];
    rxOrders: readonly Row[];
    notes: readonly Row[];
    telegramThread: { chatId?: string | null; messages?: Row[] | null } | null;
  },
  mode: ExportMode,
): ExportPayload {
  return {
    patient: serializePatient(rows.patient, mode),
    medOrders: serializeMedOrders(rows.medOrders, rows.patient, mode),
    rxOrders: serializeRxOrders(rows.rxOrders, mode),
    notes: serializeNoteRows(rows.notes, mode),
    telegram: serializeTelegram(rows.telegramThread, mode),
  };
}
