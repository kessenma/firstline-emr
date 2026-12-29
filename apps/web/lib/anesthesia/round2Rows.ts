// lib/anesthesia/round2Rows.ts
// Database rows of the anesthesia record's second round → the shapes the routes and the export
// send (@firstline/shared/anesthesia; docs/features/anesthesia/round-2/contract.md). Pure: dates
// become ISO text, nothing else changes. The first round's are in rows.ts.
import type {
  AnesthesiaRequestEventRow,
  AnesthesiaRequestRow,
  CaseHandoffRow,
  CaseInfusionStepRow,
  EntryBase,
  MissionAnesthesiaSettingsRow,
  ServerEntryFields,
} from "@firstline/shared/anesthesia";
import type {
  AnesthesiaRequestDb,
  AnesthesiaRequestEventDb,
  CaseHandoffDb,
  CaseInfusionStepDb,
  MissionAnesthesiaSettingsDb,
} from "@/db/schema";

const iso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();
const isoOrNull = (v: Date | string | null | undefined): string | null => (v ? iso(v) : null);

/** The columns every entry table shares (the seventeen of the first contract). */
type EntryRecord = Pick<
  CaseInfusionStepDb,
  | "id"
  | "caseId"
  | "patientId"
  | "happenedAt"
  | "enteredAt"
  | "receivedAt"
  | "authorId"
  | "authorName"
  | "deviceId"
  | "uploadedById"
  | "status"
  | "struckAt"
  | "struckById"
  | "struckByName"
  | "replaces"
  | "addendum"
  | "updatedAt"
>;

function entryFields(r: EntryRecord): EntryBase & ServerEntryFields {
  return {
    id: r.id,
    caseId: r.caseId,
    patientId: r.patientId,
    happenedAt: iso(r.happenedAt),
    enteredAt: iso(r.enteredAt),
    receivedAt: iso(r.receivedAt),
    authorId: r.authorId,
    authorName: r.authorName,
    deviceId: r.deviceId,
    uploadedById: r.uploadedById,
    status: r.status,
    struckAt: isoOrNull(r.struckAt),
    struckById: r.struckById,
    struckByName: r.struckByName,
    replaces: r.replaces,
    addendum: r.addendum,
    updatedAt: iso(r.updatedAt),
  };
}

export function toInfusionStepRow(r: CaseInfusionStepDb): CaseInfusionStepRow {
  return {
    ...entryFields(r),
    infusionId: r.infusionId,
    step: r.step,
    drug: r.drug,
    drugKey: r.drugKey,
    strength: r.strength,
    route: r.route,
    rate: r.rate,
    rateUnit: r.rateUnit,
    total: r.total,
    totalUnit: r.totalUnit,
    totalSource: r.totalSource,
  };
}

export function toHandoffRow(r: CaseHandoffDb): CaseHandoffRow {
  return {
    ...entryFields(r),
    wentTo: r.wentTo,
    wentToLabel: r.wentToLabel,
    wentToNote: r.wentToNote,
    receiverUserId: r.receiverUserId,
    receiverName: r.receiverName,
    receiverRole: r.receiverRole,
  };
}

export function toRequestRow(r: AnesthesiaRequestDb): AnesthesiaRequestRow {
  return {
    id: r.id,
    patientId: r.patientId,
    missionId: r.missionId,
    scopeKey: r.scopeKey,
    reason: r.reason,
    reasonOther: r.reasonOther,
    urgency: r.urgency,
    wantedOn: r.wantedOn,
    askedById: r.askedById,
    askedByName: r.askedByName,
    askedAt: iso(r.askedAt),
    heldById: r.heldById,
    heldByName: r.heldByName,
    heldSince: isoOrNull(r.heldSince),
    toldAgainAt: isoOrNull(r.toldAgainAt),
    closedAt: isoOrNull(r.closedAt),
    closedById: r.closedById,
    closedByName: r.closedByName,
    closeReason: r.closeReason,
    caseId: r.caseId,
    recipientCount: r.recipientCount,
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
  };
}

export function toRequestEventRow(r: AnesthesiaRequestEventDb): AnesthesiaRequestEventRow {
  return {
    id: r.id,
    requestId: r.requestId,
    what: r.what,
    byId: r.byId,
    byName: r.byName,
    toId: r.toId,
    toName: r.toName,
    at: iso(r.at),
  };
}

export function toMissionSettingsRow(r: MissionAnesthesiaSettingsDb): MissionAnesthesiaSettingsRow {
  return {
    id: r.id,
    missionId: r.missionId,
    scopeKey: r.scopeKey,
    dripFigure: r.dripFigure,
    listLastRound: r.listLastRound,
    recoveryRoundMinutes: r.recoveryRoundMinutes,
    destinations: r.destinations ?? [],
    sheetKeepers: r.sheetKeepers,
    updatedById: r.updatedById,
    updatedByName: r.updatedByName,
    updatedAt: iso(r.updatedAt),
    createdAt: iso(r.createdAt),
  };
}
