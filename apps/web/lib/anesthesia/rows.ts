// lib/anesthesia/rows.ts
// Database rows of the anesthesia record → the shapes the routes send
// (@firstline/shared/anesthesia, api.ts). Pure: dates become ISO text, nothing else changes.
import type {
  AnesthesiaAssessmentRow,
  CaseChecklistRow,
  CaseControlledDrugRow,
  CaseDoseRow,
  CaseEventRow,
  CaseFluidRow,
  CaseReadingRow,
  CaseStaffRow,
  CaseTemplateRow,
  DrugListRow,
  LimitTableChoiceRow,
  ServerEntryFields,
  SurgicalCaseRow,
  EntryBase,
} from "@firstline/shared/anesthesia";
import type {
  AnesthesiaAssessment,
  CaseChecklistRecord,
  CaseControlledDrugRecord,
  CaseDoseRecord,
  CaseEventRecord,
  CaseFluidRecord,
  CaseReadingRecord,
  CaseStaffMember,
  CaseTemplateRecord,
  DrugListRecord,
  LaLimitTableChoice,
  SurgicalCase,
} from "@/db/schema";

const iso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();
const isoOrNull = (v: Date | string | null | undefined): string | null => (v ? iso(v) : null);

export function toCaseRow(r: SurgicalCase): SurgicalCaseRow {
  return {
    id: r.id,
    patientId: r.patientId,
    encounterId: r.encounterId,
    missionId: r.missionId,
    hospital: r.hospital,
    operation: r.operation,
    staffingMode: r.staffingMode,
    technique: r.technique,
    templateKey: r.templateKey,
    monitors: r.monitors,
    skippedSteps: r.skippedSteps ?? [],
    noSeparateWatcher: r.noSeparateWatcher,
    status: r.status,
    chartingUserId: r.chartingUserId,
    chartingUserName: r.chartingUserName,
    chartingDeviceId: r.chartingDeviceId,
    chartingSince: isoOrNull(r.chartingSince),
    createdAt: iso(r.createdAt),
    createdById: r.createdById,
    createdByName: r.createdByName,
    deviceId: r.deviceId,
    signedAt: isoOrNull(r.signedAt),
    signedById: r.signedById,
    signedByName: r.signedByName,
    receivedAt: iso(r.receivedAt),
    updatedAt: iso(r.updatedAt),
  };
}

export function toStaffRow(r: CaseStaffMember): CaseStaffRow {
  return {
    id: r.id,
    caseId: r.caseId,
    patientId: r.patientId,
    userId: r.userId,
    name: r.name,
    role: r.role,
    providerType: r.providerType,
    fromAt: iso(r.fromAt),
    untilAt: isoOrNull(r.untilAt),
    createdAt: iso(r.createdAt),
    authorId: r.authorId,
    authorName: r.authorName,
    deviceId: r.deviceId,
    status: r.status,
    struckAt: isoOrNull(r.struckAt),
    struckById: r.struckById,
    struckByName: r.struckByName,
    uploadedById: r.uploadedById,
    receivedAt: iso(r.receivedAt),
    updatedAt: iso(r.updatedAt),
  };
}

/** The columns every entry table shares. */
type EntryRecord = Pick<
  CaseEventRecord,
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

export function toEventRow(r: CaseEventRecord): CaseEventRow {
  return { ...entryFields(r), kind: r.kind, detail: r.detail };
}

export function toDoseRow(r: CaseDoseRecord): CaseDoseRow {
  return {
    ...entryFields(r),
    drug: r.drug,
    drugKey: r.drugKey,
    strength: r.strength,
    dose: r.dose,
    unit: r.unit,
    route: r.route,
    calledOutBy: r.calledOutBy,
    readBack: r.readBack,
    withEpinephrine: r.withEpinephrine,
    volumeMl: r.volumeMl,
    mgPerMl: r.mgPerMl,
  };
}

export function toFluidRow(r: CaseFluidRecord): CaseFluidRow {
  return { ...entryFields(r), kind: r.kind, label: r.label, volumeMl: r.volumeMl };
}

export function toReadingRow(r: CaseReadingRecord): CaseReadingRow {
  return {
    ...entryFields(r),
    pulse: r.pulse,
    systolic: r.systolic,
    diastolic: r.diastolic,
    spo2: r.spo2,
    etco2: r.etco2,
    respiration: r.respiration,
    temperature: r.temperature,
    respondsToVoice: r.respondsToVoice,
  };
}

export function toChecklistRow(r: CaseChecklistRecord): CaseChecklistRow {
  return { ...entryFields(r), pause: r.pause, answers: r.answers ?? {} };
}

export function toControlledDrugRow(r: CaseControlledDrugRecord): CaseControlledDrugRow {
  return {
    ...entryFields(r),
    drug: r.drug,
    drugKey: r.drugKey,
    drawnUp: r.drawnUp,
    wasted: r.wasted,
    unit: r.unit,
    witnessUserId: r.witnessUserId,
    witnessName: r.witnessName,
  };
}

export function toAssessmentRow(r: AnesthesiaAssessment): AnesthesiaAssessmentRow {
  return {
    id: r.id,
    patientId: r.patientId,
    caseId: r.caseId,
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
    asaClass: r.asaClass,
    asaEmergency: r.asaEmergency,
    airway: r.airway ?? {},
    lastSolidsAt: isoOrNull(r.lastSolidsAt),
    lastClearFluidsAt: isoOrNull(r.lastClearFluidsAt),
    history: r.history ?? {},
    plan: r.plan,
    consentNoted: r.consentNoted,
    ready: r.ready,
    note: r.note,
    updatedAt: iso(r.updatedAt),
  };
}

export function toTemplateRow(r: CaseTemplateRecord): CaseTemplateRow {
  return {
    id: r.id,
    key: r.key,
    name: r.name,
    technique: r.technique,
    steps: r.steps ?? [],
    drugButtons: r.drugButtons ?? [],
    reminders: r.reminders ?? [],
    active: r.active,
    position: r.position,
    updatedById: r.updatedById,
    updatedByName: r.updatedByName,
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
  };
}

export function toDrugRow(r: DrugListRecord): DrugListRow {
  return {
    id: r.id,
    key: r.key,
    name: r.name,
    strengths: r.strengths ?? [],
    unit: r.unit,
    route: r.route,
    drugClass: r.drugClass,
    controlled: r.controlled,
    antibiotic: r.antibiotic,
    active: r.active,
    position: r.position,
    updatedById: r.updatedById,
    updatedByName: r.updatedByName,
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
  };
}

export function toLimitChoiceRow(r: LaLimitTableChoice): LimitTableChoiceRow {
  return {
    id: r.id,
    tableId: r.tableId ?? null,
    ownRows: r.ownRows ?? [],
    pickedById: r.pickedById,
    pickedByName: r.pickedByName,
    pickedAt: iso(r.pickedAt),
  };
}
