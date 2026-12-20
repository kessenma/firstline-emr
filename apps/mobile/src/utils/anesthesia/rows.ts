// apps/mobile/src/utils/anesthesia/rows.ts
// The prototype's seven local-only tables (powerSyncSchema.ts): their names, the statements
// that write them and the mappers that read them. Pure: the statements are run by
// services/anesthesiaCases.ts, so screens never write SQL.
//
// The tables are shaped after the plan's data model (surgical_cases, case_staff, case_events,
// case_doses, case_fluids, case_checklist, and readings) so Phase 2 is a small step. They carry
// a `proto_` prefix so the real, synced tables can take the plain names later without meeting
// prototype rows on a phone that had the switch on.
//
// Entries are only ever inserted, or marked struck through. There is no DELETE in this file.
import { emptyMonitors, MONITORS } from './catalog';
import type { StrikePatch } from './entries';
import type { RoundValues } from './rounds';
import type { StartCaseValue } from './setup';
import type { EntryTable } from './summary';
import type {
  AnesCase,
  Author,
  CaseChecklist,
  CaseDose,
  CaseEvent,
  CaseFluid,
  CaseReading,
  CaseStaff,
  EntryBase,
  EventKind,
  FluidKind,
  Monitors,
  PauseKey,
  StaffRole,
  StaffingMode,
  StepKind,
} from './types';

export const ANES_TABLES = {
  CASES: 'proto_surgical_cases',
  STAFF: 'proto_case_staff',
  EVENTS: 'proto_case_events',
  DOSES: 'proto_case_doses',
  FLUIDS: 'proto_case_fluids',
  READINGS: 'proto_case_readings',
  CHECKLIST: 'proto_case_checklist',
} as const;

export const ENTRY_TABLE_NAMES: Record<EntryTable, string> = {
  events: ANES_TABLES.EVENTS,
  doses: ANES_TABLES.DOSES,
  fluids: ANES_TABLES.FLUIDS,
  readings: ANES_TABLES.READINGS,
  checklists: ANES_TABLES.CHECKLIST,
};

/** One SQL statement against a local table. */
export interface Statement {
  sql: string;
  params: unknown[];
}

type Row = Record<string, unknown>;

// --- Reads ---

export const CASE_SQL = `SELECT * FROM ${ANES_TABLES.CASES} WHERE id = ? LIMIT 1`;
export const ALL_CASES_SQL = `SELECT * FROM ${ANES_TABLES.CASES} ORDER BY created_at DESC`;
export const PATIENT_CASE_COUNT_SQL = `SELECT COUNT(*) AS n FROM ${ANES_TABLES.CASES} WHERE patient_id = ?`;
export const STAFF_SQL = `SELECT * FROM ${ANES_TABLES.STAFF} WHERE case_id = ? ORDER BY created_at ASC`;

export function entriesSql(table: EntryTable): string {
  return `SELECT * FROM ${ENTRY_TABLE_NAMES[table]} WHERE case_id = ? ORDER BY happened_at ASC, entered_at ASC`;
}

// --- Mappers (never throw: a row that can't be read is dropped or defaulted) ---

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function json<T>(v: unknown, fallback: T): T {
  if (typeof v !== 'string' || v === '') return fallback;
  try {
    const parsed = JSON.parse(v) as unknown;
    return parsed === null || typeof parsed !== 'object' ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

const MODES: readonly StaffingMode[] = ['provider', 'surgeon_led', 'local_only'];

function monitorsFromJson(v: unknown): Monitors {
  const raw = json<Record<string, { inUse?: unknown; reason?: unknown }>>(v, {});
  const out = emptyMonitors();
  for (const m of MONITORS) {
    const state = raw[m.key];
    if (state && typeof state === 'object') {
      out[m.key] = { inUse: state.inUse === true, reason: typeof state.reason === 'string' ? state.reason : '' };
    }
  }
  return out;
}

export function caseFromRow(row: Row | null | undefined): AnesCase | null {
  const id = text(row?.id);
  const patientId = text(row?.patient_id);
  if (!row || !id || !patientId) return null;
  const mode = MODES.find((m) => m === row.staffing_mode) ?? 'provider';
  const skipped = json<unknown[]>(row.skipped_steps, []);
  return {
    id,
    patientId,
    operation: text(row.operation) ?? '',
    staffingMode: mode,
    technique: text(row.technique) ?? '',
    templateKey: text(row.template_key) ?? '',
    monitors: monitorsFromJson(row.monitors),
    skippedSteps: (Array.isArray(skipped) ? skipped : []).filter((s): s is StepKind => typeof s === 'string'),
    noSeparateWatcher: row.no_separate_watcher === 1,
    status: row.status === 'signed' ? 'signed' : 'running',
    createdAt: text(row.created_at) ?? '',
    createdByName: text(row.created_by_name) ?? '',
    deviceId: text(row.device_id) ?? '',
    signedAt: text(row.signed_at),
    signedByName: text(row.signed_by_name),
  };
}

export function casesFromRows(rows: readonly Row[] | undefined): AnesCase[] {
  return (rows ?? []).map(caseFromRow).filter((c): c is AnesCase => c !== null);
}

const ROLES: readonly StaffRole[] = ['surgeon', 'anesthesia_provider', 'watcher'];

export function staffFromRows(rows: readonly Row[] | undefined): CaseStaff[] {
  const out: CaseStaff[] = [];
  for (const row of rows ?? []) {
    const id = text(row.id);
    const role = ROLES.find((r) => r === row.role);
    if (!id || !role) continue;
    out.push({
      id,
      caseId: text(row.case_id) ?? '',
      userId: text(row.user_id),
      name: text(row.name) ?? '',
      role,
      fromAt: text(row.from_at) ?? '',
      untilAt: text(row.until_at),
    });
  }
  return out;
}

function baseFromRow(row: Row): EntryBase | null {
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
  };
}

function mapRows<T>(rows: readonly Row[] | undefined, map: (row: Row, base: EntryBase) => T | null): T[] {
  const out: T[] = [];
  for (const row of rows ?? []) {
    const base = baseFromRow(row);
    const mapped = base ? map(row, base) : null;
    if (mapped) out.push(mapped);
  }
  return out;
}

export function eventsFromRows(rows: readonly Row[] | undefined): CaseEvent[] {
  return mapRows(rows, (row, base) => {
    const kind = text(row.kind);
    return kind ? { ...base, kind: kind as EventKind, detail: text(row.detail) } : null;
  });
}

export function dosesFromRows(rows: readonly Row[] | undefined): CaseDose[] {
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
      readBack: row.read_back === 1,
      withEpinephrine: row.with_epinephrine === 1,
      volumeMl: num(row.volume_ml),
      mgPerMl: num(row.mg_per_ml),
    };
  });
}

const FLUIDS: readonly FluidKind[] = ['fluid_in', 'blood_product', 'blood_loss', 'urine'];

export function fluidsFromRows(rows: readonly Row[] | undefined): CaseFluid[] {
  return mapRows(rows, (row, base) => {
    const kind = FLUIDS.find((k) => k === row.kind);
    const volumeMl = num(row.volume_ml);
    return kind && volumeMl !== null ? { ...base, kind, label: text(row.label), volumeMl } : null;
  });
}

export function readingsFromRows(rows: readonly Row[] | undefined): CaseReading[] {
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

export function checklistsFromRows(rows: readonly Row[] | undefined): CaseChecklist[] {
  return mapRows(rows, (row, base) => {
    const pause = PAUSE_KEYS.find((p) => p === row.pause);
    if (!pause) return null;
    const raw = json<Record<string, unknown>>(row.answers, {});
    const answers: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) if (typeof v === 'string' && v !== '') answers[k] = v;
    return { ...base, pause, answers };
  });
}

// --- Writes ---

function insert(table: string, id: string, columns: Record<string, unknown>): Statement {
  const names = Object.keys(columns);
  return {
    sql: `INSERT INTO ${table} (id, ${names.join(', ')}) VALUES (?, ${names.map(() => '?').join(', ')})`,
    params: [id, ...names.map((n) => columns[n] ?? null)],
  };
}

/** The columns every entry carries: both times, who typed it, on which device (plan D8). */
function entryColumns(caseId: string, happenedAt: string, author: Author, nowIso: string): Record<string, unknown> {
  return {
    case_id: caseId,
    happened_at: happenedAt,
    entered_at: nowIso,
    author_id: author.id,
    author_name: author.name,
    device_id: author.deviceId,
    status: 'final',
  };
}

/** A new case and the people on it. `newId` gives each row its id. */
export function startCaseStatements(input: {
  caseId: string;
  patientId: string;
  value: StartCaseValue;
  author: Author;
  nowIso: string;
  newId: () => string;
}): Statement[] {
  const { caseId, patientId, value, author, nowIso, newId } = input;
  const out: Statement[] = [
    insert(ANES_TABLES.CASES, caseId, {
      patient_id: patientId,
      operation: value.operation,
      staffing_mode: value.staffingMode,
      technique: value.technique,
      template_key: value.templateKey,
      monitors: JSON.stringify(value.monitors),
      skipped_steps: '[]',
      no_separate_watcher: value.noSeparateWatcher ? 1 : 0,
      status: 'running',
      created_at: nowIso,
      created_by_id: author.id,
      created_by_name: author.name,
      device_id: author.deviceId,
      updated_at: nowIso,
    }),
  ];
  for (const s of value.staff) {
    out.push(
      insert(ANES_TABLES.STAFF, newId(), {
        case_id: caseId,
        user_id: s.userId,
        name: s.name,
        role: s.role,
        from_at: nowIso,
        created_at: nowIso,
      }),
    );
  }
  return out;
}

export function eventStatement(input: {
  id: string;
  caseId: string;
  kind: EventKind;
  detail?: string | null;
  happenedAt: string;
  author: Author;
  nowIso: string;
}): Statement {
  return insert(ANES_TABLES.EVENTS, input.id, {
    ...entryColumns(input.caseId, input.happenedAt, input.author, input.nowIso),
    kind: input.kind,
    detail: input.detail?.trim() || null,
  });
}

export interface DoseValue {
  drug: string;
  drugKey: string | null;
  strength: string | null;
  dose: number;
  unit: string;
  route: string | null;
  calledOutBy?: string | null;
  readBack?: boolean;
  withEpinephrine?: boolean;
  volumeMl?: number | null;
  mgPerMl?: number | null;
}

export function doseStatement(input: {
  id: string;
  caseId: string;
  value: DoseValue;
  happenedAt: string;
  author: Author;
  nowIso: string;
}): Statement {
  const v = input.value;
  return insert(ANES_TABLES.DOSES, input.id, {
    ...entryColumns(input.caseId, input.happenedAt, input.author, input.nowIso),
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

export function fluidStatement(input: {
  id: string;
  caseId: string;
  kind: FluidKind;
  volumeMl: number;
  label: string | null;
  happenedAt: string;
  author: Author;
  nowIso: string;
}): Statement {
  return insert(ANES_TABLES.FLUIDS, input.id, {
    ...entryColumns(input.caseId, input.happenedAt, input.author, input.nowIso),
    kind: input.kind,
    label: input.label,
    volume_ml: input.volumeMl,
  });
}

export function readingStatement(input: {
  id: string;
  caseId: string;
  values: RoundValues;
  happenedAt: string;
  author: Author;
  nowIso: string;
}): Statement {
  const v = input.values;
  return insert(ANES_TABLES.READINGS, input.id, {
    ...entryColumns(input.caseId, input.happenedAt, input.author, input.nowIso),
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

export function checklistStatement(input: {
  id: string;
  caseId: string;
  pause: PauseKey;
  answers: Record<string, string>;
  happenedAt: string;
  author: Author;
  nowIso: string;
}): Statement {
  return insert(ANES_TABLES.CHECKLIST, input.id, {
    ...entryColumns(input.caseId, input.happenedAt, input.author, input.nowIso),
    pause: input.pause,
    answers: JSON.stringify(input.answers),
  });
}

/** A correction: the entry stays, marked struck through. */
export function strikeStatement(table: EntryTable, id: string, patch: StrikePatch): Statement {
  return {
    sql: `UPDATE ${ENTRY_TABLE_NAMES[table]} SET status = ?, struck_at = ?, struck_by_name = ? WHERE id = ?`,
    params: [patch.status, patch.struckAt, patch.struckByName, id],
  };
}

export function skippedStepsStatement(caseId: string, steps: readonly StepKind[], nowIso: string): Statement {
  return {
    sql: `UPDATE ${ANES_TABLES.CASES} SET skipped_steps = ?, updated_at = ? WHERE id = ?`,
    params: [JSON.stringify(steps), nowIso, caseId],
  };
}

/** The pretend "Sign record": marks the case signed on this phone. */
export function signStatement(caseId: string, author: Author, nowIso: string): Statement {
  return {
    sql: `UPDATE ${ANES_TABLES.CASES} SET status = 'signed', signed_at = ?, signed_by_id = ?, signed_by_name = ?, updated_at = ? WHERE id = ? AND status != 'signed'`,
    params: [nowIso, author.id, author.name, nowIso, caseId],
  };
}
