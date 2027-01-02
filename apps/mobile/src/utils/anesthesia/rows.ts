// apps/mobile/src/utils/anesthesia/rows.ts
// The anesthesia record's synced tables on the phone (db/anesthesiaSchema.ts): their names, the
// statements that write them and the mappers that read them. Pure: the statements are run by
// services/anesthesiaCases.ts, so screens never write SQL.
//
// The tables and columns are the server's (docs/features/anesthesia/contract.md). A local write
// is queued by PowerSync and uploaded by services/powersync/anesthesiaUpload.ts.
//
// Entries are only ever inserted, or marked struck through. There is no DELETE in this file.
// Reads carry no ORDER BY on a time column: a time written here and one delivered by sync are
// different text forms of the same moment, so entries are sorted in code (`byHappened`).
import {
  ANESTHESIA_TABLES,
  CASE_STAFF_ROLES,
  HANDOFFS_TABLE,
  INFUSION_STEPS_TABLE,
  INFUSION_STEP_KINDS,
  INFUSION_TOTAL_SOURCES,
  CHARTING_EVENT_KINDS,
  SURGICAL_CASE_STATUSES,
  byHappened,
  caseShape,
  isShortCase,
  monitorsOrNone,
  MONITORS,
  shortCaseKindOf,
} from '@firstline/shared/anesthesia';
import type {
  AnesCase,
  Author,
  CaseChecklist,
  CaseDose,
  CaseEvent,
  CaseFluid,
  CaseHandoff,
  CaseInfusionStep,
  CaseReading,
  CaseStaffRole,
  DoseValue,
  EntryBase,
  EntryStatus,
  EventKind,
  FluidKind,
  InfusionTotalSource,
  Monitors,
  PauseKey,
  RoundValues,
  ShortCaseKind,
  StaffingMode,
  StartCaseValue,
  StepKind,
  StrikePatch,
  SurgicalCaseStatus,
} from '@firstline/shared/anesthesia';

export const ANES_TABLES = ANESTHESIA_TABLES;

/** Changes the server refused, kept on the phone (local-only; utils/anesthesia/unsent.ts). */
export const UNSENT_TABLE = 'anesthesia_unsent';

/** The entry tables a screen can chart into or strike from. */
export type PhoneEntryTable =
  | 'events'
  | 'doses'
  | 'fluids'
  | 'readings'
  | 'checklists'
  | 'controlledDrugs'
  // Round 2: the steps of a drip, and where the patient went after the case.
  | 'infusionSteps'
  | 'handoffs';

export const ENTRY_TABLE_NAMES: Record<PhoneEntryTable, string> = {
  events: ANES_TABLES.EVENTS,
  doses: ANES_TABLES.DOSES,
  fluids: ANES_TABLES.FLUIDS,
  readings: ANES_TABLES.READINGS,
  checklists: ANES_TABLES.CHECKLIST,
  controlledDrugs: ANES_TABLES.CONTROLLED_DRUGS,
  infusionSteps: INFUSION_STEPS_TABLE,
  handoffs: HANDOFFS_TABLE,
};

/** The screen's name for a synced entry table, or null for any other table. */
export function entryTableOf(tableName: string): PhoneEntryTable | null {
  const found = (Object.keys(ENTRY_TABLE_NAMES) as PhoneEntryTable[]).find((k) => ENTRY_TABLE_NAMES[k] === tableName);
  return found ?? null;
}

/** One SQL statement against a local table. */
export interface Statement {
  sql: string;
  params: unknown[];
}

export type Row = Record<string, unknown>;

// --- Reads ---

export const CASE_SQL = `SELECT * FROM ${ANES_TABLES.CASES} WHERE id = ? LIMIT 1`;
export const ALL_CASES_SQL = `SELECT * FROM ${ANES_TABLES.CASES}`;
export const PATIENT_CASES_SQL = `SELECT * FROM ${ANES_TABLES.CASES} WHERE patient_id = ?`;
export const PATIENT_CASE_COUNT_SQL = `SELECT COUNT(*) AS n FROM ${ANES_TABLES.CASES} WHERE patient_id = ?`;
export const STAFF_SQL = `SELECT * FROM ${ANES_TABLES.STAFF} WHERE case_id = ?`;
export const LIMIT_CHOICES_SQL = `SELECT * FROM ${ANES_TABLES.LIMIT_TABLES}`;
export const TEMPLATE_ROWS_SQL = `SELECT * FROM ${ANES_TABLES.TEMPLATES}`;
export const DRUG_ROWS_SQL = `SELECT * FROM ${ANES_TABLES.DRUG_LIST}`;

export function entriesSql(table: PhoneEntryTable): string {
  return `SELECT * FROM ${ENTRY_TABLE_NAMES[table]} WHERE case_id = ?`;
}

// --- Mappers (never throw: a row that can't be read is dropped or defaulted) ---

export const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

export function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** A 0/1 column. Sync may deliver a boolean as 1, '1' or true. */
export const flag = (v: unknown): boolean => v === 1 || v === true || v === '1' || v === 'true';

export function json<T>(v: unknown, fallback: T): T {
  if (v !== null && typeof v === 'object') return v as T;
  if (typeof v !== 'string' || v === '') return fallback;
  try {
    const parsed = JSON.parse(v) as unknown;
    return parsed === null || typeof parsed !== 'object' ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

const MODES: readonly StaffingMode[] = ['provider', 'surgeon_led', 'local_only'];

/** The mode as stored; null when none is stored, or one this app does not know. */
function storedMode(v: unknown): StaffingMode | null {
  return MODES.find((m) => m === v) ?? null;
}

/**
 * The monitors as stored, every monitor answered; null when none are stored or the text
 * cannot be read. What a case without them reads is caseShape's answer, not this file's.
 */
function storedMonitors(v: unknown): Monitors | null {
  const raw = json<Record<string, { inUse?: unknown; reason?: unknown }> | null>(v, null);
  if (raw === null || Array.isArray(raw)) return null;
  const out = monitorsOrNone(null);
  for (const m of MONITORS) {
    const state = raw[m.key];
    if (state && typeof state === 'object') {
      out[m.key] = { inUse: state.inUse === true, reason: typeof state.reason === 'string' ? state.reason : '' };
    }
  }
  return out;
}

/**
 * A case as the phone holds it: the prototype's shape plus what the server's table adds. The
 * status is the server's wider list (`planned`, `running`, `recovery`, `signed`).
 */
export interface PhoneCase extends Omit<AnesCase, 'status'> {
  status: SurgicalCaseStatus;
  /**
   * False while no staffing mode is stored (a case the case list planned): `staffingMode` is
   * then what the record's rules count with, and the words say "Staffing not chosen yet".
   * The row reader always sets it; a case built by hand may leave it out (read as chosen).
   */
  staffingChosen?: boolean;
  /** False while the monitors question is not stored: `monitors` then has none in use. */
  monitorsAnswered?: boolean;
  /**
   * Round 2: set on a short case only (anesthesia work outside an operation), with what it was
   * for. Left out on an operation, so a row from before round 2 reads exactly as it did. The
   * kind is set when the case is made and never changes.
   */
  kind?: 'short';
  shortKind?: ShortCaseKind | null;
  encounterId: string | null;
  missionId: string | null;
  hospital: string | null;
  /** Who is charting now, and on which device (plan D2). */
  chartingUserId: string | null;
  chartingUserName: string | null;
  chartingDeviceId: string | null;
  chartingSince: string | null;
  createdById: string | null;
  /** Null until the server has stored the case. */
  receivedAt: string | null;
}

export function caseFromRow(row: Row | null | undefined): PhoneCase | null {
  const id = text(row?.id);
  const patientId = text(row?.patient_id);
  if (!row || !id || !patientId) return null;
  // One place answers for a case whose staffing or monitors are not stored (caseShape.ts).
  const shape = caseShape({ staffingMode: storedMode(row.staffing_mode), monitors: storedMonitors(row.monitors) });
  const skipped = json<unknown[]>(row.skipped_steps, []);
  const status = SURGICAL_CASE_STATUSES.find((s) => s === row.status) ?? 'running';
  return {
    id,
    patientId,
    operation: text(row.operation) ?? '',
    staffingMode: shape.staffingMode,
    staffingChosen: shape.staffingChosen,
    technique: text(row.technique) ?? '',
    templateKey: text(row.template_key) ?? '',
    monitors: shape.monitors,
    monitorsAnswered: shape.monitorsAnswered,
    skippedSteps: (Array.isArray(skipped) ? skipped : []).filter((s): s is StepKind => typeof s === 'string'),
    noSeparateWatcher: flag(row.no_separate_watcher),
    status,
    createdAt: text(row.created_at) ?? '',
    createdByName: text(row.created_by_name) ?? '',
    deviceId: text(row.device_id) ?? '',
    signedAt: text(row.signed_at),
    signedByName: text(row.signed_by_name),
    encounterId: text(row.encounter_id),
    missionId: text(row.mission_id),
    hospital: text(row.hospital),
    chartingUserId: text(row.charting_user_id),
    chartingUserName: text(row.charting_user_name),
    chartingDeviceId: text(row.charting_device_id),
    chartingSince: text(row.charting_since),
    createdById: text(row.created_by_id),
    receivedAt: text(row.received_at),
    // A value this build does not know reads as an operation (caseKindOf).
    ...(isShortCase(row) ? { kind: 'short' as const, shortKind: shortCaseKindOf({ kind: row.kind, shortKind: row.short_kind }) } : {}),
  };
}

export function casesFromRows(rows: readonly Row[] | undefined): PhoneCase[] {
  return (rows ?? []).map(caseFromRow).filter((c): c is PhoneCase => c !== null);
}

/**
 * The case as the staffing words read it (staffingLabelOfCase, staffingLineOfCase): no mode
 * while none is chosen, so a planned case is never worded as staffed.
 */
export function staffingAsStored(
  c: Pick<PhoneCase, 'staffingMode' | 'noSeparateWatcher'> & { staffingChosen?: boolean },
): { staffingMode: StaffingMode | null; noSeparateWatcher: boolean } {
  return { staffingMode: c.staffingChosen === false ? null : c.staffingMode, noSeparateWatcher: c.noSeparateWatcher };
}

/**
 * The case for the screens built on the prototype's shape: `recovery` and `planned` read as
 * running there (they take entries), `signed` as signed.
 */
export function toAnesCase(c: PhoneCase): AnesCase {
  return { ...c, status: c.status === 'signed' ? 'signed' : 'running' };
}

/** A person on the case. `role` is the server's wider list. */
export interface PhoneStaff {
  id: string;
  caseId: string;
  userId: string | null;
  name: string;
  role: CaseStaffRole;
  fromAt: string;
  untilAt: string | null;
  status: EntryStatus;
  receivedAt: string | null;
}

export function staffFromRows(rows: readonly Row[] | undefined): PhoneStaff[] {
  const out: PhoneStaff[] = [];
  for (const row of rows ?? []) {
    const id = text(row.id);
    const role = CASE_STAFF_ROLES.find((r) => r === row.role);
    if (!id || !role) continue;
    out.push({
      id,
      caseId: text(row.case_id) ?? '',
      userId: text(row.user_id),
      name: text(row.name) ?? '',
      role,
      fromAt: text(row.from_at) ?? '',
      untilAt: text(row.until_at),
      status: row.status === 'entered_in_error' ? 'entered_in_error' : 'final',
      receivedAt: text(row.received_at),
    });
  }
  return out.sort((a, b) => a.fromAt.localeCompare(b.fromAt) || a.id.localeCompare(b.id));
}

/** What the synced tables add to every entry. */
export interface EntryExtras {
  /** Null until the server has stored the entry: the "waiting to sync" mark. */
  receivedAt: string | null;
  /** The entry this one corrects. */
  replaces: string | null;
  /** Entered after the case was signed. */
  addendum: boolean;
}

export type PhoneEvent = CaseEvent & EntryExtras;
export type PhoneDose = CaseDose & EntryExtras;
export type PhoneFluid = CaseFluid & EntryExtras;
export type PhoneReading = CaseReading & EntryExtras;
export type PhoneChecklist = CaseChecklist & EntryExtras;

/** One line of the controlled-drug log (plan D18). The amount given is added up from doses. */
export interface PhoneControlledDrug extends EntryBase, EntryExtras {
  drug: string;
  drugKey: string | null;
  drawnUp: number | null;
  wasted: number | null;
  /** Unit as typed. Never converted. */
  unit: string;
  witnessUserId: string | null;
  witnessName: string | null;
}

function baseFromRow(row: Row): (EntryBase & EntryExtras) | null {
  const id = text(row.id);
  const happenedAt = text(row.happened_at);
  if (!id || !happenedAt) return null;
  return {
    id,
    caseId: text(row.case_id) ?? '',
    happenedAt,
    enteredAt: text(row.entered_at) ?? happenedAt,
    authorId: text(row.author_id),
    authorName: text(row.author_name) ?? '',
    deviceId: text(row.device_id) ?? '',
    status: row.status === 'entered_in_error' ? 'entered_in_error' : 'final',
    struckAt: text(row.struck_at),
    struckByName: text(row.struck_by_name),
    receivedAt: text(row.received_at),
    replaces: text(row.replaces),
    addendum: flag(row.addendum),
  };
}

function mapRows<T extends Pick<EntryBase, 'happenedAt' | 'enteredAt'>>(
  rows: readonly Row[] | undefined,
  map: (row: Row, base: EntryBase & EntryExtras) => T | null,
): T[] {
  const out: T[] = [];
  for (const row of rows ?? []) {
    const base = baseFromRow(row);
    const mapped = base ? map(row, base) : null;
    if (mapped) out.push(mapped);
  }
  return byHappened(out);
}

/** Every event row, the server's charting events included (see `splitChartingEvents`). */
export function eventsFromRows(rows: readonly Row[] | undefined): PhoneEvent[] {
  return mapRows(rows, (row, base) => {
    const kind = text(row.kind);
    return kind ? { ...base, kind: kind as EventKind, detail: text(row.detail) } : null;
  });
}

/**
 * Steps, notes and calls for help on one side; the events the server writes when charting
 * passes from one person or device to another on the other. The timeline's sums and timers
 * read only the first.
 */
export function splitChartingEvents(events: readonly PhoneEvent[]): { charted: PhoneEvent[]; charting: PhoneEvent[] } {
  const charted: PhoneEvent[] = [];
  const charting: PhoneEvent[] = [];
  for (const e of events) (CHARTING_EVENT_KINDS.includes(e.kind) ? charting : charted).push(e);
  return { charted, charting };
}

export function dosesFromRows(rows: readonly Row[] | undefined): PhoneDose[] {
  return mapRows(rows, (row, base) => {
    const drug = text(row.drug);
    const dose = num(row.dose);
    const unit = text(row.unit);
    if (!drug || dose === null || !unit) return null;
    return {
      ...base,
      drug,
      drugKey: text(row.drug_key),
      strength: text(row.strength),
      dose,
      unit,
      route: text(row.route),
      calledOutBy: text(row.called_out_by),
      readBack: flag(row.read_back),
      withEpinephrine: flag(row.with_epinephrine),
      volumeMl: num(row.volume_ml),
      mgPerMl: num(row.mg_per_ml),
    };
  });
}

const FLUIDS: readonly FluidKind[] = ['fluid_in', 'blood_product', 'blood_loss', 'urine'];

export function fluidsFromRows(rows: readonly Row[] | undefined): PhoneFluid[] {
  return mapRows(rows, (row, base) => {
    const kind = FLUIDS.find((k) => k === row.kind);
    const volumeMl = num(row.volume_ml);
    return kind && volumeMl !== null ? { ...base, kind, label: text(row.label), volumeMl } : null;
  });
}

export function readingsFromRows(rows: readonly Row[] | undefined): PhoneReading[] {
  return mapRows(rows, (row, base) => ({
    ...base,
    pulse: num(row.pulse),
    systolic: num(row.systolic),
    diastolic: num(row.diastolic),
    spo2: num(row.spo2),
    etco2: num(row.etco2),
    respiration: num(row.respiration),
    temperature: num(row.temperature),
    respondsToVoice: row.responds_to_voice === 'yes' ? 'yes' : row.responds_to_voice === 'no' ? 'no' : null,
  }));
}

const PAUSE_KEYS: readonly PauseKey[] = ['checklist_1', 'checklist_2', 'checklist_3'];

export function checklistsFromRows(rows: readonly Row[] | undefined): PhoneChecklist[] {
  return mapRows(rows, (row, base) => {
    const pause = PAUSE_KEYS.find((p) => p === row.pause);
    if (!pause) return null;
    const raw = json<Record<string, unknown>>(row.answers, {});
    const answers: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) if (typeof v === 'string' && v !== '') answers[k] = v;
    return { ...base, pause, answers };
  });
}

export function controlledDrugsFromRows(rows: readonly Row[] | undefined): PhoneControlledDrug[] {
  return mapRows(rows, (row, base) => {
    const drug = text(row.drug);
    const unit = text(row.unit);
    if (!drug || !unit) return null;
    return {
      ...base,
      drug,
      drugKey: text(row.drug_key),
      drawnUp: num(row.drawn_up),
      wasted: num(row.wasted),
      unit,
      witnessUserId: text(row.witness_user_id),
      witnessName: text(row.witness_name),
    };
  });
}

export type PhoneInfusionStep = CaseInfusionStep & EntryExtras;
export type PhoneHandoff = CaseHandoff & EntryExtras;

/**
 * The steps of a case's drips, as stored: the rate, the total and their units exactly as
 * they were typed. A row whose step is not one this build knows, or that names no drip or
 * no drug, is left out rather than guessed at.
 */
export function infusionStepsFromRows(rows: readonly Row[] | undefined): PhoneInfusionStep[] {
  return mapRows(rows, (row, base) => {
    const step = INFUSION_STEP_KINDS.find((k) => k === row.step);
    const infusionId = text(row.infusion_id);
    const drug = text(row.drug);
    if (!step || !infusionId || !drug) return null;
    const source = INFUSION_TOTAL_SOURCES.find((s) => s === row.total_source) ?? null;
    return {
      ...base,
      infusionId,
      step,
      drug,
      drugKey: text(row.drug_key),
      strength: text(row.strength),
      route: text(row.route),
      rate: num(row.rate),
      rateUnit: text(row.rate_unit),
      total: num(row.total),
      totalUnit: text(row.total_unit),
      totalSource: source,
    };
  });
}

/** Where the patient went and who took over, as stored. A row without a place is left out. */
export function handoffsFromRows(rows: readonly Row[] | undefined): PhoneHandoff[] {
  return mapRows(rows, (row, base) => {
    const wentTo = text(row.went_to);
    const wentToLabel = text(row.went_to_label);
    if (!wentTo || !wentToLabel) return null;
    return {
      ...base,
      wentTo,
      wentToLabel,
      wentToNote: text(row.went_to_note),
      receiverUserId: text(row.receiver_user_id),
      receiverName: text(row.receiver_name),
      receiverRole: text(row.receiver_role),
    };
  });
}

// --- Writes ---

export function insert(table: string, id: string, columns: Record<string, unknown>): Statement {
  const names = Object.keys(columns);
  return {
    sql: `INSERT INTO ${table} (id, ${names.join(', ')}) VALUES (?, ${names.map(() => '?').join(', ')})`,
    params: [id, ...names.map((n) => columns[n] ?? null)],
  };
}

/** What every new entry is stamped with (plan D8, contract "Entry columns"). */
export interface EntryStamp {
  id: string;
  caseId: string;
  patientId: string;
  /** When it happened (ISO). */
  happenedAt: string;
  author: Author;
  /** When it is typed (ISO): the phone's clock now. */
  nowIso: string;
  /** The entry this one corrects, when it is a correction. */
  replaces?: string | null;
  /** True once the case is signed: the entry is an addendum. */
  addendum?: boolean;
}

function entryColumns(s: EntryStamp): Record<string, unknown> {
  return {
    case_id: s.caseId,
    patient_id: s.patientId,
    happened_at: s.happenedAt,
    entered_at: s.nowIso,
    author_id: s.author.id,
    author_name: s.author.name,
    device_id: s.author.deviceId,
    status: 'final',
    replaces: s.replaces ?? null,
    addendum: s.addendum ? 1 : 0,
  };
}

function staffInsert(input: {
  id: string;
  caseId: string;
  patientId: string;
  userId: string | null;
  name: string;
  role: CaseStaffRole;
  author: Author;
  nowIso: string;
}): Statement {
  return insert(ANES_TABLES.STAFF, input.id, {
    case_id: input.caseId,
    patient_id: input.patientId,
    user_id: input.userId,
    name: input.name,
    role: input.role,
    from_at: input.nowIso,
    created_at: input.nowIso,
    author_id: input.author.id,
    author_name: input.author.name,
    device_id: input.author.deviceId,
    status: 'final',
  });
}

/**
 * A new case and the people on it. `newId` gives each row its id. The person who starts it is
 * the first to chart it, on this device (contract, "Starting and changing a case").
 */
export function startCaseStatements(input: {
  caseId: string;
  patientId: string;
  value: StartCaseValue;
  author: Author;
  nowIso: string;
  newId: () => string;
  /**
   * The mission the case goes on (@firstline/shared/anesthesia caseMission.ts): the one the
   * patient is planned on, or the one the person picked. Null or left out: no mission, and the
   * row is written as it was before a case could take one.
   */
  missionId?: string | null;
}): Statement[] {
  const { caseId, patientId, value, author, nowIso, newId } = input;
  const out: Statement[] = [
    insert(ANES_TABLES.CASES, caseId, {
      patient_id: patientId,
      ...(input.missionId ? { mission_id: input.missionId } : {}),
      operation: value.operation,
      staffing_mode: value.staffingMode,
      technique: value.technique,
      template_key: value.templateKey,
      monitors: JSON.stringify(value.monitors),
      skipped_steps: '[]',
      no_separate_watcher: value.noSeparateWatcher ? 1 : 0,
      status: 'running',
      charting_user_id: author.id,
      charting_user_name: author.name,
      charting_device_id: author.deviceId,
      charting_since: nowIso,
      created_at: nowIso,
      created_by_id: author.id,
      created_by_name: author.name,
      device_id: author.deviceId,
    }),
  ];
  for (const s of value.staff) {
    out.push(staffInsert({ id: newId(), caseId, patientId, userId: s.userId, name: s.name, role: s.role, author, nowIso }));
  }
  return out;
}

export function eventStatement(stamp: EntryStamp, value: { kind: string; detail?: string | null }): Statement {
  return insert(ANES_TABLES.EVENTS, stamp.id, {
    ...entryColumns(stamp),
    kind: value.kind,
    detail: value.detail?.trim() || null,
  });
}

export type { DoseValue };

export function doseStatement(stamp: EntryStamp, v: DoseValue): Statement {
  return insert(ANES_TABLES.DOSES, stamp.id, {
    ...entryColumns(stamp),
    drug: v.drug,
    drug_key: v.drugKey,
    strength: v.strength,
    dose: v.dose,
    unit: v.unit,
    route: v.route,
    called_out_by: v.calledOutBy ?? null,
    read_back: v.readBack ? 1 : 0,
    with_epinephrine: v.withEpinephrine ? 1 : 0,
    volume_ml: v.volumeMl ?? null,
    mg_per_ml: v.mgPerMl ?? null,
  });
}

export interface FluidValue {
  kind: FluidKind;
  volumeMl: number;
  label: string | null;
}

export function fluidStatement(stamp: EntryStamp, v: FluidValue): Statement {
  return insert(ANES_TABLES.FLUIDS, stamp.id, {
    ...entryColumns(stamp),
    kind: v.kind,
    label: v.label,
    volume_ml: v.volumeMl,
  });
}

export function readingStatement(stamp: EntryStamp, v: RoundValues): Statement {
  return insert(ANES_TABLES.READINGS, stamp.id, {
    ...entryColumns(stamp),
    pulse: v.pulse,
    systolic: v.systolic,
    diastolic: v.diastolic,
    spo2: v.spo2,
    etco2: v.etco2,
    respiration: v.respiration,
    temperature: v.temperature,
    responds_to_voice: v.respondsToVoice,
  });
}

export function checklistStatement(stamp: EntryStamp, v: { pause: PauseKey; answers: Record<string, string> }): Statement {
  return insert(ANES_TABLES.CHECKLIST, stamp.id, {
    ...entryColumns(stamp),
    pause: v.pause,
    answers: JSON.stringify(v.answers),
  });
}

export interface ControlledDrugValue {
  drug: string;
  drugKey: string | null;
  drawnUp: number | null;
  wasted: number | null;
  unit: string;
  witnessUserId: string | null;
  witnessName: string | null;
}

export function controlledDrugStatement(stamp: EntryStamp, v: ControlledDrugValue): Statement {
  return insert(ANES_TABLES.CONTROLLED_DRUGS, stamp.id, {
    ...entryColumns(stamp),
    drug: v.drug,
    drug_key: v.drugKey,
    drawn_up: v.drawnUp,
    wasted: v.wasted,
    unit: v.unit,
    witness_user_id: v.witnessUserId,
    witness_name: v.witnessName?.trim() || null,
  });
}

/**
 * One step of a drip: its start (the entry's own id is the drip's id), a change of rate, or
 * its stop. The rate, the total and their units are stored as they were typed: nothing is
 * converted or rounded here. A stop's total is optional; with one it says whether the person
 * typed it or took the figure the form showed.
 */
export type InfusionStepValue =
  | { step: 'start'; drug: string; drugKey: string | null; strength: string | null; route: string | null; rate: number; rateUnit: string }
  | { step: 'rate'; infusionId: string; drug: string; drugKey: string | null; strength: string | null; route: string | null; rate: number; rateUnit: string }
  | {
      step: 'stop';
      infusionId: string;
      drug: string;
      drugKey: string | null;
      strength: string | null;
      route: string | null;
      total: { amount: number; unit: string; source: InfusionTotalSource } | null;
    };

export function infusionStepStatement(stamp: EntryStamp, v: InfusionStepValue): Statement {
  return insert(INFUSION_STEPS_TABLE, stamp.id, {
    ...entryColumns(stamp),
    infusion_id: v.step === 'start' ? stamp.id : v.infusionId,
    step: v.step,
    drug: v.drug,
    drug_key: v.drugKey,
    strength: v.strength,
    route: v.route,
    rate: v.step === 'stop' ? null : v.rate,
    rate_unit: v.step === 'stop' ? null : v.rateUnit,
    total: v.step === 'stop' && v.total ? v.total.amount : null,
    total_unit: v.step === 'stop' && v.total ? v.total.unit : null,
    total_source: v.step === 'stop' && v.total ? v.total.source : null,
  });
}

export interface HandoffValue {
  /** The destination's key, and its label as the form showed it. */
  wentTo: string;
  wentToLabel: string;
  wentToNote: string | null;
  /** The account that took over, or null for a typed name or nobody. */
  receiverUserId: string | null;
  receiverName: string | null;
  /** As typed. A label, never a right. */
  receiverRole: string | null;
}

export function handoffStatement(stamp: EntryStamp, v: HandoffValue): Statement {
  const name = v.receiverName?.trim() || null;
  return insert(HANDOFFS_TABLE, stamp.id, {
    ...entryColumns(stamp),
    went_to: v.wentTo,
    went_to_label: v.wentToLabel,
    went_to_note: v.wentToNote?.trim() || null,
    // An account and a role are kept only beside a name (the server's rule too).
    receiver_user_id: name ? v.receiverUserId : null,
    receiver_name: name,
    receiver_role: name ? v.receiverRole?.trim() || null : null,
  });
}

/** A strike: the entry stays, marked struck through. Only a final entry is changed. */
export function strikeStatement(table: PhoneEntryTable, id: string, patch: StrikePatch): Statement {
  return {
    sql: `UPDATE ${ENTRY_TABLE_NAMES[table]} SET status = ?, struck_at = ?, struck_by_name = ? WHERE id = ? AND status != 'entered_in_error'`,
    params: [patch.status, patch.struckAt, patch.struckByName, id],
  };
}

/**
 * A correction (contract, "Entries are append-only"): the new entry, carrying `replaces`, and
 * the old one marked struck at the correction's time by its author. Run both in one
 * transaction. `write` must be the statement of a stamp whose `replaces` is `oldId`.
 */
export function correctionStatements(table: PhoneEntryTable, oldId: string, write: Statement, stamp: EntryStamp): Statement[] {
  return [
    write,
    strikeStatement(table, oldId, { status: 'entered_in_error', struckAt: stamp.nowIso, struckByName: stamp.author.name }),
  ];
}

export function skippedStepsStatement(caseId: string, steps: readonly StepKind[]): Statement {
  return {
    sql: `UPDATE ${ANES_TABLES.CASES} SET skipped_steps = ? WHERE id = ? AND status != 'signed'`,
    params: [JSON.stringify(steps), caseId],
  };
}

/** After "Anesthesia end": the case is in recovery. A status only ever moves forward. */
export function recoveryStatement(caseId: string): Statement {
  return {
    sql: `UPDATE ${ANES_TABLES.CASES} SET status = 'recovery' WHERE id = ? AND status IN ('planned', 'running')`,
    params: [caseId],
  };
}

/** Sign record: uploaded as a change of the case, before that batch's entries. */
export function signStatement(caseId: string, author: Author, nowIso: string): Statement {
  return {
    sql: `UPDATE ${ANES_TABLES.CASES} SET status = 'signed', signed_at = ?, signed_by_id = ?, signed_by_name = ? WHERE id = ? AND status != 'signed'`,
    params: [nowIso, author.id, author.name, caseId],
  };
}

/**
 * Who charts from `sinceIso` on, and on which device (plan D2): a handover, or taking charting
 * over. The four columns go together. The server writes the event that records it; the phone
 * never writes that event itself.
 */
export function chartingStatement(
  caseId: string,
  holder: { userId: string | null; userName: string; deviceId: string },
  sinceIso: string,
): Statement {
  return {
    sql: `UPDATE ${ANES_TABLES.CASES} SET charting_user_id = ?, charting_user_name = ?, charting_device_id = ?, charting_since = ? WHERE id = ? AND status != 'signed'`,
    params: [holder.userId, holder.userName, holder.deviceId, sinceIso, caseId],
  };
}

/** A person joins the case (a handover names the incoming person). */
export function staffStatement(input: {
  id: string;
  caseId: string;
  patientId: string;
  userId: string | null;
  name: string;
  role: CaseStaffRole;
  author: Author;
  nowIso: string;
}): Statement {
  return staffInsert(input);
}

/** A person leaves the case: their row gets its end time, once. */
export function staffEndStatement(staffId: string, untilIso: string): Statement {
  return {
    sql: `UPDATE ${ANES_TABLES.STAFF} SET until_at = ? WHERE id = ? AND until_at IS NULL`,
    params: [untilIso, staffId],
  };
}
