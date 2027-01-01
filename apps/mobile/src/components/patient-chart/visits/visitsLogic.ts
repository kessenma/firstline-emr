// apps/mobile/src/components/patient-chart/visits/visitsLogic.ts
// Pure rules for the phone's visits, vitals and lab results (OpenEMR plan, Phase 4, P4-E):
// synced rows → typed rows, visits with what hangs off them, display text, "the day's visit"
// (Q73), and the SQL each vitals write runs against the local PowerSync tables. No React, no
// database: tested in __tests__/visitsLogic.test.ts.
//
// Writes are local PowerSync writes (offline-first, Q80). The upload connector
// (services/powersync/visitUpload.ts) sends them to /api/patient/{id}/encounters and
// /observations, visit first. Rows are never deleted on the phone: "remove" sets
// status = entered_in_error, and the sync rule then drops the row from devices. Lab results
// stay read-only on the phone (Q80).
//
// Heights, weights and temperatures (Q74) are stored as entered with their UCUM unit. They are
// shown in the viewer's units (`UnitSystem`, their user setting) and converted only for display,
// BMI and the form's unit toggles (shared visits/units.ts, the same rules as the web).
import {
  ENCOUNTER_CLASSES,
  ENCOUNTER_SOURCES,
  ENCOUNTER_STATUSES,
  FEET_INCHES,
  LOINC_SYSTEM,
  OBSERVATION_CATEGORIES,
  OBSERVATION_SOURCES,
  OBSERVATION_STATUSES,
  VITAL_SIGNS,
  bmiForVisit,
  computeBmi,
  displayMeasure,
  emptyMeasureEntry,
  heightInMetres,
  isOutsideRange,
  isUnclearNumber,
  measureEntryOf,
  measureKindOf,
  typedNumberHelp,
  readMeasureEntry,
  readTypedNumber,
  validateCreateObservations,
  validateUpdateObservation,
  vitalSignByCode,
  weightInKg,
  type EncounterClass,
  type EncounterRow,
  type EncounterStatus,
  type MeasureDisplay,
  type MeasureEntry,
  type MeasureKind,
  type ObservationComponent,
  type ObservationInput,
  type ObservationRow,
  type UnitSystem,
  type UpdateObservationRequest,
  type VitalSignKey,
} from '@firstline/shared/visits';
import { shown } from '../../../i18n/words';
import { currentI18n, displayNumber, t } from '@firstline/shared/i18n';
import { newListItemId, syncTimestamp } from '@firstline/shared/clinical';
import { numberTyping } from '../../../utils/numberTyping';

export const ENCOUNTERS_TABLE = 'patient_encounters';
export const OBSERVATIONS_TABLE = 'patient_observations';

// ---------------------------------------------------------------------------------------------
// Synced rows → typed rows
// ---------------------------------------------------------------------------------------------

type SyncRow = Record<string, unknown>;

function text(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

function oneOf<T extends string>(allowed: readonly T[], v: unknown): T | null {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null;
}

/**
 * A number column as a number. PowerSync streams Postgres `numeric` as text ("36.8"); the
 * local column is REAL, so reads normally give a number, but text is accepted too.
 */
export function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}

/** `components` (JSON text on the phone, D14) → parts, or null when empty or unreadable. */
export function parseComponents(v: unknown): ObservationComponent[] | null {
  let raw: unknown = v;
  if (typeof v === 'string') {
    if (v.trim() === '' || v.trim() === 'null') return null;
    try {
      raw = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: ObservationComponent[] = [];
  for (const c of raw) {
    if (!c || typeof c !== 'object') continue;
    const o = c as SyncRow;
    if (typeof o.code !== 'string' || o.code === '') continue;
    out.push({ code: o.code, value: toNumber(o.value), unit: text(o.unit) });
  }
  return out.length ? out : null;
}

/** A local patient_encounters row → EncounterRow, or null without an id. Never throws. */
export function encounterFromSyncRow(row: SyncRow): EncounterRow | null {
  const id = text(row.id);
  if (!id) return null;
  const createdAt = syncTimestamp(row.created_at) ?? '';
  return {
    id,
    patientId: text(row.patient_id) ?? '',
    class: (oneOf(ENCOUNTER_CLASSES, row.class) ?? 'AMB') as EncounterClass,
    status: (oneOf(ENCOUNTER_STATUSES, row.status) ?? 'in_progress') as EncounterStatus,
    startAt: syncTimestamp(row.start_at) ?? createdAt,
    endAt: syncTimestamp(row.end_at),
    reasonText: text(row.reason_text),
    missionId: text(row.mission_id),
    videoCallSessionId: text(row.video_call_session_id),
    source: oneOf(ENCOUNTER_SOURCES, row.source) ?? 'clinician',
    recordedById: text(row.recorded_by_id),
    recordedByName: text(row.recorded_by_name),
    note: text(row.note),
    createdAt,
    updatedAt: syncTimestamp(row.updated_at) ?? createdAt,
  };
}

/** A local patient_observations row → ObservationRow, or null without an id or category. */
export function observationFromSyncRow(row: SyncRow): ObservationRow | null {
  const id = text(row.id);
  const category = oneOf(OBSERVATION_CATEGORIES, row.category);
  if (!id || !category) return null;
  const createdAt = syncTimestamp(row.created_at) ?? '';
  return {
    id,
    patientId: text(row.patient_id) ?? '',
    encounterId: text(row.encounter_id),
    category,
    codeSystem: text(row.code_system),
    code: text(row.code),
    codeDisplay: text(row.code_display),
    text: text(row.text) ?? text(row.code_display) ?? text(row.code) ?? '',
    valueNum: toNumber(row.value_num),
    unit: text(row.unit),
    valueText: text(row.value_text),
    components: parseComponents(row.components),
    referenceRangeText: text(row.reference_range_text),
    effectiveAt: syncTimestamp(row.effective_at) ?? createdAt,
    status: oneOf(OBSERVATION_STATUSES, row.status) ?? 'final',
    note: text(row.note),
    source: oneOf(OBSERVATION_SOURCES, row.source) ?? 'clinician',
    recordedById: text(row.recorded_by_id),
    recordedByName: text(row.recorded_by_name),
    createdAt,
    updatedAt: syncTimestamp(row.updated_at) ?? createdAt,
  };
}

export function encountersFromSyncRows(rows: readonly SyncRow[] | undefined): EncounterRow[] {
  return (rows ?? [])
    .map(encounterFromSyncRow)
    .filter((e): e is EncounterRow => !!e && e.status !== 'entered_in_error');
}

export function observationsFromSyncRows(rows: readonly SyncRow[] | undefined): ObservationRow[] {
  return (rows ?? [])
    .map(observationFromSyncRow)
    .filter((o): o is ObservationRow => !!o && o.status !== 'entered_in_error');
}

/** Note ids per visit, from `SELECT id, encounter_id FROM notes …`. */
export function noteIdsByEncounter(rows: readonly SyncRow[] | undefined): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const r of rows ?? []) {
    const id = text(r.id);
    const enc = text(r.encounter_id);
    if (!id || !enc) continue;
    (out[enc] ??= []).push(id);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------------------------

export const CLASS_LABELS: Record<EncounterClass, string> = {
  AMB: 'In person',
  VR: 'Video',
  HH: 'Home visit',
  FLD: 'Field visit',
};

/** The visit in a sentence: "today's in-person visit". */
export const VISIT_NOUNS: Record<EncounterClass, string> = {
  AMB: 'in-person visit',
  VR: 'video visit',
  HH: 'home visit',
  FLD: 'field visit',
};

export const STATUS_LABELS: Record<EncounterStatus, string> = {
  planned: 'Planned',
  in_progress: 'Open',
  finished: 'Finished',
  cancelled: 'Cancelled',
  entered_in_error: 'Removed',
};

/** Vitals in form and list order (BMI is worked out, never entered). */
export const VITAL_ORDER: readonly VitalSignKey[] = [
  'temperature',
  'heart_rate',
  'respiratory_rate',
  'blood_pressure',
  'oxygen_saturation',
  'height',
  'weight',
];

export const VITAL_SHORT_LABELS: Record<VitalSignKey, string> = {
  temperature: 'Temp',
  heart_rate: 'Pulse',
  respiratory_rate: 'Resp',
  blood_pressure: 'BP',
  oxygen_saturation: 'SpO2',
  height: 'Ht',
  weight: 'Wt',
  bmi: 'BMI',
};

/**
 * A clinical number as shown: 36.80 → "36.8", 98 → "98", 1.234 → "1.23", in the person's
 * number format (docs/features/languages README D21).
 */
export function formatNumber(n: number): string {
  return displayNumber(Number(n.toFixed(2)));
}

/** The same number for an edit field: Latin digits and a point, which the reader always takes. */
export function editNumber(n: number): string {
  return String(Number(n.toFixed(2)));
}

/**
 * A UCUM code as shown: the vitals' own labels (°C, lb, …); a bare annotation such as `{INR}`
 * shows nothing (INR has no unit); `10*3/uL` reads ×10³/µL; anything else as it is.
 */
export function unitLabel(ucum: string | null): string {
  if (!ucum) return '';
  for (const def of Object.values(VITAL_SIGNS)) {
    const u = def.units.find((x) => x.ucum === ucum);
    if (u) return u.label;
  }
  if (/^\{[^}]*\}$/.test(ucum)) return '';
  return ucum
    .replace(/^10\*(\d+)\//, (_, e: string) => `×10${e === '3' ? '³' : e === '6' ? '⁶' : `^${e}`}/`)
    .replace(/uL$/, 'µL');
}

function withUnit(value: string, ucum: string | null): string {
  const label = unitLabel(ucum);
  if (!label) return value;
  return label === '%' || label.startsWith('°') ? `${value}${label}` : `${value} ${label}`;
}

/** Vitals with a unit toggle: shown in the viewer's units (Q74). */
export const MEASURE_VITALS: readonly MeasureKind[] = ['temperature', 'height', 'weight'];

export function isMeasureVital(key: VitalSignKey | null | undefined): key is MeasureKind {
  return !!key && (MEASURE_VITALS as readonly string[]).includes(key);
}

type DisplayObs = Pick<ObservationRow, 'category' | 'code' | 'valueNum' | 'unit' | 'valueText' | 'components'>;

/**
 * A height, weight or temperature reading as `system` reads it (text, and the value as
 * entered), or null for other rows and for units the shared helper doesn't convert.
 */
export function observationMeasure(o: DisplayObs, system: UnitSystem): MeasureDisplay | null {
  if (!isMeasureVital(vitalKeyOf(o)) || o.valueNum === null || !measureKindOf(o.unit)) return null;
  return displayMeasure(o.valueNum, o.unit, system);
}

/**
 * The value as shown: "36.8°C", "128/82 mmHg", "98%", or the text of a qualitative result.
 * With `system`, heights, weights and temperatures read in the viewer's units ("5 ft 9.3 in",
 * "179.7 lb"); without it, as entered.
 */
export function formatObservationValue(o: DisplayObs, system?: UnitSystem): string {
  if (system) {
    const m = observationMeasure(o, system);
    if (m) return m.text;
  }
  if (o.components && o.components.length) {
    const bp = VITAL_SIGNS.blood_pressure.components!;
    const sys = o.components.find((c) => c.code === bp[0].code);
    const dia = o.components.find((c) => c.code === bp[1].code);
    if (sys || dia) {
      const v = (c?: ObservationComponent) => (c && c.value !== null ? formatNumber(c.value) : '–');
      return withUnit(`${v(sys)}/${v(dia)}`, (sys ?? dia)?.unit ?? 'mm[Hg]');
    }
    return o.components
      .map((c) => withUnit(c.value !== null ? formatNumber(c.value) : '–', c.unit))
      .join(', ');
  }
  if (o.valueNum !== null) return withUnit(formatNumber(o.valueNum), o.unit);
  return o.valueText ?? '';
}

/** The vital's key (temperature, …) when the row is a vital the phone knows, else null. */
export function vitalKeyOf(o: Pick<ObservationRow, 'category' | 'code'>): VitalSignKey | null {
  if (o.category !== 'vital_signs') return null;
  const def = vitalSignByCode(o.code);
  return def && !def.computed ? def.key : null;
}

/** True for a row the phone wrote that the server hasn't answered for yet. */
export function isWaitingToSync(o: Pick<ObservationRow, 'source' | 'recordedById'>): boolean {
  return o.source === 'clinician' && !o.recordedById;
}

function byTimeDesc(a: string, b: string): number {
  return a < b ? 1 : a > b ? -1 : 0;
}

function vitalRank(o: ObservationRow): number {
  const key = vitalKeyOf(o);
  const i = key ? VITAL_ORDER.indexOf(key) : -1;
  return i < 0 ? VITAL_ORDER.length : i;
}

/** Vitals in form order, newest first within one vital. */
export function sortVitals(vitals: readonly ObservationRow[]): ObservationRow[] {
  return [...vitals].sort((a, b) => vitalRank(a) - vitalRank(b) || byTimeDesc(a.effectiveAt, b.effectiveAt));
}

/** The newest reading of each vital, in form order. */
export function latestPerVital(vitals: readonly ObservationRow[]): ObservationRow[] {
  const seen = new Set<string>();
  const out: ObservationRow[] = [];
  for (const o of sortVitals(vitals)) {
    const k = o.code ?? o.text;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(o);
  }
  return out;
}

/** "BP 128/82 mmHg · Pulse 84 /min · Temp 36.8°C" from the newest reading of each vital. */
export function vitalsLine(vitals: readonly ObservationRow[], max = 4, system?: UnitSystem): string {
  const preferred: VitalSignKey[] = ['blood_pressure', 'heart_rate', 'temperature', 'oxygen_saturation', 'respiratory_rate', 'weight', 'height'];
  const latest = latestPerVital(vitals);
  const rank = (o: ObservationRow) => {
    const k = vitalKeyOf(o);
    const i = k ? preferred.indexOf(k) : -1;
    return i < 0 ? preferred.length : i;
  };
  return [...latest]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, max)
    .map((o) => {
      const k = vitalKeyOf(o);
      return `${k ? VITAL_SHORT_LABELS[k] : o.text} ${formatObservationValue(o, system)}`;
    })
    .join(' · ');
}

export interface VisitView {
  encounter: EncounterRow;
  vitals: ObservationRow[];
  labs: ObservationRow[];
  noteIds: string[];
  /** BMI worked out from the visit's latest height and weight (never stored or sent). */
  bmi: number | null;
}

export interface VisitsData {
  /** Newest first. */
  visits: VisitView[];
  /** Results with no visit (imported labs), newest first. */
  unlinked: ObservationRow[];
}

/** Visits newest first with their vitals, labs and notes; observations without a visit apart. */
export function buildVisits(
  encounters: readonly EncounterRow[],
  observations: readonly ObservationRow[],
  notesByEncounter: Record<string, string[]> = {},
): VisitsData {
  const byEnc = new Map<string, ObservationRow[]>();
  const unlinked: ObservationRow[] = [];
  const known = new Set(encounters.map((e) => e.id));
  for (const o of observations) {
    if (o.encounterId && known.has(o.encounterId)) {
      const list = byEnc.get(o.encounterId);
      if (list) list.push(o);
      else byEnc.set(o.encounterId, [o]);
    } else {
      unlinked.push(o);
    }
  }
  const visits = [...encounters]
    .sort((a, b) => byTimeDesc(a.startAt, b.startAt) || a.id.localeCompare(b.id))
    .map((encounter) => {
      const rows = byEnc.get(encounter.id) ?? [];
      const vitals = sortVitals(rows.filter((o) => o.category === 'vital_signs'));
      const labs = rows
        .filter((o) => o.category === 'laboratory')
        .sort((a, b) => byTimeDesc(a.effectiveAt, b.effectiveAt) || a.text.localeCompare(b.text));
      return {
        encounter,
        vitals,
        labs,
        noteIds: notesByEncounter[encounter.id] ?? [],
        bmi: bmiForVisit(encounter.id, rows)?.value ?? null,
      };
    });
  unlinked.sort((a, b) => byTimeDesc(a.effectiveAt, b.effectiveAt));
  return { visits, unlinked };
}

export interface VisitsSummary {
  count: number;
  lastVisitAt: string | null;
  /** The newest visit that has vitals: its date and readings line. */
  latestVitalsAt: string | null;
  latestVitalsLine: string;
}

/** Dashboard card: number of visits, the last visit's date, the latest vitals (viewer's units). */
export function summarizeVisits(data: VisitsData, system?: UnitSystem): VisitsSummary {
  const withVitals = data.visits.find((v) => v.vitals.length > 0);
  return {
    count: data.visits.length,
    lastVisitAt: data.visits[0]?.encounter.startAt ?? null,
    latestVitalsAt: withVitals?.encounter.startAt ?? null,
    latestVitalsLine: withVitals ? vitalsLine(withVitals.vitals, 3, system) : '',
  };
}

// ---------------------------------------------------------------------------------------------
// The day's visit (Q73): the client's own local date
// ---------------------------------------------------------------------------------------------

/** The local date (YYYY-MM-DD) of a moment, in the phone's time zone. */
export function localDateOf(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Minutes east of UTC at that moment (`-getTimezoneOffset()`, as the routes expect). */
export function utcOffsetMinutesAt(date: Date): number {
  const off = -date.getTimezoneOffset();
  return off === 0 ? 0 : off; // never -0
}

const OPEN_STATUSES: readonly EncounterStatus[] = ['planned', 'in_progress'];

/**
 * The patient's open visit of the phone's local day (the server's rule, `pickDayVisit`):
 * among planned or in-progress visits that started that day, the latest one started at or
 * before `now`, else the earliest one after it. Null when there is none.
 */
export function findDayVisit(encounters: readonly EncounterRow[], now: Date): EncounterRow | null {
  const day = localDateOf(now);
  const onDay = encounters.filter((e) => {
    if (!OPEN_STATUSES.includes(e.status)) return false;
    const t = new Date(e.startAt);
    return !Number.isNaN(t.getTime()) && localDateOf(t) === day;
  });
  if (!onDay.length) return null;
  const nowMs = now.getTime();
  const ms = (e: EncounterRow) => new Date(e.startAt).getTime();
  const before = onDay.filter((e) => ms(e) <= nowMs).sort((a, b) => ms(b) - ms(a) || a.id.localeCompare(b.id));
  if (before.length) return before[0];
  return [...onDay].sort((a, b) => ms(a) - ms(b) || a.id.localeCompare(b.id))[0];
}

// ---------------------------------------------------------------------------------------------
// The vitals form
// ---------------------------------------------------------------------------------------------

/** Vitals with one value (blood pressure has two parts and its own fields). */
export type ScalarVitalKey = Exclude<VitalSignKey, 'blood_pressure' | 'bmi'>;
export const SCALAR_VITALS: readonly ScalarVitalKey[] = [
  'temperature',
  'heart_rate',
  'respiratory_rate',
  'oxygen_saturation',
  'height',
  'weight',
];

/**
 * One field: the typed number and the unit its toggle shows (a UCUM code). Heights may be typed
 * as feet + inches (unit "ft_in", stored as total inches). Same shape as the web form (Q74).
 */
export type VitalFieldDraft = MeasureEntry;

export type VitalsDraft = Record<ScalarVitalKey, VitalFieldDraft> & {
  systolic: string;
  diastolic: string;
};

/** An empty form; heights, weights and temperatures start in `system`'s units (Q74). */
export function emptyVitalsDraft(system: UnitSystem = 'metric'): VitalsDraft {
  const field = (key: ScalarVitalKey): VitalFieldDraft =>
    isMeasureVital(key) ? emptyMeasureEntry(key, system) : { value: '', unit: VITAL_SIGNS[key].units[0].ucum };
  return {
    temperature: field('temperature'),
    heart_rate: field('heart_rate'),
    respiratory_rate: field('respiratory_rate'),
    oxygen_saturation: field('oxygen_saturation'),
    height: field('height'),
    weight: field('weight'),
    systolic: '',
    diastolic: '',
  };
}

/**
 * A typed number: null when empty, 'invalid' when the strict reader refuses it. Reads 36,8,
 * ٣٦٫٨ and 36.8 alike; refuses 2,500 (2.5 or 2500?) and 2.5.1 (`readTypedNumber`).
 */
export function parseDecimal(input: string): number | null | 'invalid' {
  const read = readTypedNumber(input);
  return read.ok ? read.value : 'invalid';
}

/** What a vitals field keeps as it is typed: digits as 0-9, every point and comma (read on save). */
export function cleanDecimalTyping(input: string): string {
  return numberTyping(input);
}

/** The sentence for a typed number the strict reader can't read for sure, or null. */
function unclearNumber(label: string, ...typed: string[]): string | null {
  return typed.some((text) => isUnclearNumber(readTypedNumber(text))) ? typedNumberHelp(shown(label), currentI18n()) : null;
}

type FieldRead = { ok: true; value: number | null; unit: string } | { ok: false; error: string };

/**
 * A field's number and the UCUM unit to store it in. Feet + inches give total inches; a unit the
 * vital doesn't know falls back to its first unit. Empty gives `value: null`.
 */
export function readVitalField(key: ScalarVitalKey, field: VitalFieldDraft): FieldRead {
  const def = VITAL_SIGNS[key];
  if (field.unit === FEET_INCHES) {
    const read = readMeasureEntry(field, def.label);
    if (!read.ok) {
      const error = read.error.replace('above zero', 'above 0');
      return { ok: false, error: error.endsWith('.') ? error : `${error}.` };
    }
    return read;
  }
  const unit = def.units.some((u) => u.ucum === field.unit) ? field.unit : def.units[0].ucum;
  const unclear = unclearNumber(def.label, field.value);
  if (unclear) return { ok: false, error: unclear };
  const v = parseDecimal(field.value);
  if (v === null) return { ok: true, value: null, unit };
  if (v === 'invalid') return { ok: false, error: t('{label}: enter a number.', { label: shown(def.label) }) };
  if (v <= 0) return { ok: false, error: t('{label}: enter a number above 0.', { label: shown(def.label) }) };
  return { ok: true, value: v, unit };
}

function rangeOf(key: ScalarVitalKey, ucum: string) {
  const units = VITAL_SIGNS[key].units;
  return units.find((u) => u.ucum === ucum) ?? units[0];
}

/** Values outside the usual range: a warning each, never a block (P4-D rule). */
export function draftWarnings(draft: VitalsDraft): string[] {
  const out: string[] = [];
  for (const key of SCALAR_VITALS) {
    const read = readVitalField(key, draft[key]);
    if (!read.ok || read.value === null) continue;
    if (isOutsideRange(key, read.value, read.unit)) {
      const u = rangeOf(key, read.unit);
      out.push(
        t('{label} {value} is outside the usual range ({min}–{max}).', {
          label: shown(VITAL_SIGNS[key].label),
          value: withUnit(formatNumber(read.value), u.ucum),
          min: String(u.min),
          max: String(u.max),
        }),
      );
    }
  }
  const bp = VITAL_SIGNS.blood_pressure.components!;
  const sys = parseDecimal(draft.systolic);
  const dia = parseDecimal(draft.diastolic);
  const parts: [number | null | 'invalid', (typeof bp)[number]][] = [[sys, bp[0]], [dia, bp[1]]];
  for (const [v, part] of parts) {
    if (typeof v === 'number' && (v < part.unit.min || v > part.unit.max)) {
      out.push(
        t('{label} {value} is outside the usual range ({min}–{max}).', {
          label: part.key === 'systolic' ? t('Systolic') : t('Diastolic'),
          value: `${formatNumber(v)} mmHg`,
          min: String(part.unit.min),
          max: String(part.unit.max),
        }),
      );
    }
  }
  if (typeof sys === 'number' && typeof dia === 'number' && sys <= dia) {
    out.push('Systolic is usually higher than diastolic.');
  }
  return out;
}

/** BMI from the form's height and weight (any unit), or null. */
export function draftBmi(draft: VitalsDraft): number | null {
  const h = readVitalField('height', draft.height);
  const w = readVitalField('weight', draft.weight);
  if (!h.ok || !w.ok || h.value === null || w.value === null) return null;
  const m = heightInMetres(h.value, h.unit);
  const kg = weightInKg(w.value, w.unit);
  return m !== null && kg !== null ? computeBmi(m, kg) : null;
}

/** One SQL statement against a local table. */
export interface LocalStatement {
  sql: string;
  params: (string | number | null)[];
}

function insertStatement(table: string, row: Record<string, string | number | null>): LocalStatement {
  const columns = Object.keys(row);
  return {
    sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    params: columns.map((c) => row[c]),
  };
}

function updateStatement(table: string, id: string, columns: Record<string, string | number | null>): LocalStatement {
  const names = Object.keys(columns);
  return {
    sql: `UPDATE ${table} SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`,
    params: [...names.map((n) => columns[n]), id],
  };
}

type ItemResult = { ok: true; items: ObservationInput[] } | { ok: false; error: string };

/** The form's entries → observation inputs (shared shapes), or the first problem. */
export function itemsFromDraft(draft: VitalsDraft, effectiveAt: string, newId: () => string): ItemResult {
  const items: ObservationInput[] = [];
  for (const key of VITAL_ORDER) {
    const def = VITAL_SIGNS[key];
    if (key === 'blood_pressure') {
      const sys = parseDecimal(draft.systolic);
      const dia = parseDecimal(draft.diastolic);
      if (sys === null && dia === null) continue;
      const unclearBp = unclearNumber(def.label, draft.systolic, draft.diastolic);
      if (unclearBp) return { ok: false, error: unclearBp };
      if (sys === 'invalid' || dia === 'invalid') return { ok: false, error: t('Blood pressure: enter numbers only.') };
      if (sys === null || dia === null) {
        return { ok: false, error: t('Blood pressure: enter both numbers (systolic and diastolic).') };
      }
      if (sys <= 0 || dia <= 0) return { ok: false, error: t('Blood pressure: enter numbers above 0.') };
      const [s, d] = def.components!;
      items.push({
        id: newId(),
        category: 'vital_signs',
        codeSystem: LOINC_SYSTEM,
        code: def.code,
        codeDisplay: def.display,
        text: def.label,
        components: [
          { code: s.code, value: sys, unit: s.unit.ucum },
          { code: d.code, value: dia, unit: d.unit.ucum },
        ],
        effectiveAt,
      });
      continue;
    }
    if (key === 'bmi') continue;
    // Stored in the unit the field's toggle shows; feet + inches as total inches (Q74).
    const read = readVitalField(key as ScalarVitalKey, draft[key as ScalarVitalKey]);
    if (!read.ok) return read;
    if (read.value === null) continue;
    items.push({
      id: newId(),
      category: 'vital_signs',
      codeSystem: LOINC_SYSTEM,
      code: def.code,
      codeDisplay: def.display,
      text: def.label,
      valueNum: read.value,
      unit: read.unit,
      effectiveAt,
    });
  }
  if (!items.length) return { ok: false, error: t('Enter at least one vital sign.') };
  return { ok: true, items };
}

export type VitalsPlan =
  | { ok: true; statements: LocalStatement[]; encounterId: string; newVisit: boolean; count: number }
  | { ok: false; error: string };

export interface AddVitalsContext {
  patientId: string;
  encounters: readonly EncounterRow[];
  /** A visit the clinician chose; otherwise the day's visit, else a new one (Q73). */
  targetEncounterId?: string | null;
  now: Date;
  newId?: () => string;
}

function observationRow(item: ObservationInput, patientId: string, encounterId: string, nowIso: string) {
  return {
    id: item.id!,
    patient_id: patientId,
    encounter_id: encounterId,
    category: item.category,
    code_system: item.codeSystem ?? null,
    code: item.code ?? null,
    code_display: item.codeDisplay ?? null,
    text: item.text,
    value_num: item.valueNum ?? null,
    unit: item.unit ?? null,
    value_text: item.valueText ?? null,
    components: item.components ? JSON.stringify(item.components) : null,
    effective_at: item.effectiveAt,
    status: 'final',
    source: 'clinician',
    created_at: nowIso,
    updated_at: nowIso,
  };
}

/**
 * Add vitals: checked with the shared create rules, then one local insert per reading into the
 * chosen visit, the day's open visit, or a new in-person visit made on the phone (client uuid,
 * AMB, in progress, starting now). The visit's insert comes first, so it uploads first.
 */
export function planAddVitals(draft: VitalsDraft, ctx: AddVitalsContext): VitalsPlan {
  const newId = ctx.newId ?? newListItemId;
  const nowIso = ctx.now.toISOString();
  const built = itemsFromDraft(draft, nowIso, newId);
  if (!built.ok) return built;
  const checked = validateCreateObservations({ items: built.items, localDate: localDateOf(ctx.now) });
  if (!checked.ok) return { ok: false, error: checked.errors.join('; ') };

  const statements: LocalStatement[] = [];
  let encounterId: string;
  let newVisit = false;
  if (ctx.targetEncounterId) {
    const target = ctx.encounters.find((e) => e.id === ctx.targetEncounterId);
    if (!target) return { ok: false, error: t('That visit is no longer on this phone.') };
    if (target.status === 'cancelled') return { ok: false, error: t('That visit was cancelled.') };
    encounterId = target.id;
  } else {
    const day = findDayVisit(ctx.encounters, ctx.now);
    if (day) encounterId = day.id;
    else {
      encounterId = newId();
      newVisit = true;
      statements.push(
        insertStatement(ENCOUNTERS_TABLE, {
          id: encounterId,
          patient_id: ctx.patientId,
          class: 'AMB',
          status: 'in_progress',
          start_at: nowIso,
          source: 'clinician',
          created_at: nowIso,
          updated_at: nowIso,
        }),
      );
    }
  }
  for (const item of built.items) {
    statements.push(insertStatement(OBSERVATIONS_TABLE, observationRow(item, ctx.patientId, encounterId, nowIso)));
  }
  return { ok: true, statements, encounterId, newVisit, count: built.items.length };
}

/** The form filled with one vital, for editing it. Null for rows the phone can't edit. */
export function draftFromVital(o: ObservationRow): { key: VitalSignKey; draft: VitalsDraft } | null {
  const key = vitalKeyOf(o);
  if (!key) return null;
  const draft = emptyVitalsDraft();
  if (key === 'blood_pressure') {
    const [s, d] = VITAL_SIGNS.blood_pressure.components!;
    const sys = o.components?.find((c) => c.code === s.code)?.value;
    const dia = o.components?.find((c) => c.code === d.code)?.value;
    draft.systolic = sys != null ? editNumber(sys) : '';
    draft.diastolic = dia != null ? editNumber(dia) : '';
    return { key, draft };
  }
  // The edit form starts from what was entered, in its own unit; the toggle converts from there.
  const k = key as ScalarVitalKey;
  const known = VITAL_SIGNS[k].units.some((u) => u.ucum === o.unit);
  draft[k] = measureEntryOf(o.valueNum, known ? o.unit : VITAL_SIGNS[k].units[0].ucum);
  return { key, draft };
}

export type EditPlan =
  | { ok: true; statement: LocalStatement | null }
  | { ok: false; error: string };

/** Edit one vital: only changed columns are written. `statement: null` = nothing changed. */
export function planEditVital(o: ObservationRow, draft: VitalsDraft, nowIso: string): EditPlan {
  const key = vitalKeyOf(o);
  if (!key) return { ok: false, error: t('Only vital signs can be changed on the phone.') };
  const def = VITAL_SIGNS[key];
  let patch: UpdateObservationRequest;
  let columns: Record<string, string | number | null>;
  if (key === 'blood_pressure') {
    const sys = parseDecimal(draft.systolic);
    const dia = parseDecimal(draft.diastolic);
    const unclearBp = unclearNumber(def.label, draft.systolic, draft.diastolic);
    if (unclearBp) return { ok: false, error: unclearBp };
    if (sys === 'invalid' || dia === 'invalid') return { ok: false, error: t('Blood pressure: enter numbers only.') };
    if (sys === null || dia === null) {
      return { ok: false, error: t('Blood pressure: enter both numbers, or remove the reading instead.') };
    }
    if (sys <= 0 || dia <= 0) return { ok: false, error: t('Blood pressure: enter numbers above 0.') };
    const [s, d] = def.components!;
    const components: ObservationComponent[] = [
      { code: s.code, value: sys, unit: s.unit.ucum },
      { code: d.code, value: dia, unit: d.unit.ucum },
    ];
    if (JSON.stringify(components) === JSON.stringify(o.components)) return { ok: true, statement: null };
    patch = { components };
    columns = { components: JSON.stringify(components) };
  } else {
    const k = key as ScalarVitalKey;
    const read = readVitalField(k, draft[k]);
    if (!read.ok) return read;
    if (read.value === null) return { ok: false, error: t('{label}: enter a value, or remove the reading instead.', { label: shown(def.label) }) };
    const v = read.value;
    const unit = read.unit;
    patch = {};
    columns = {};
    if (v !== o.valueNum) {
      patch.valueNum = v;
      columns.value_num = v;
    }
    if (unit !== o.unit) {
      patch.unit = unit;
      columns.unit = unit;
    }
    if (!Object.keys(columns).length) return { ok: true, statement: null };
  }
  const checked = validateUpdateObservation(patch);
  if (!checked.ok) return { ok: false, error: checked.errors.join('; ') };
  return { ok: true, statement: updateStatement(OBSERVATIONS_TABLE, o.id, { ...columns, updated_at: nowIso }) };
}

/** Remove = entered in error (never a DELETE). Lab results stay read-only on the phone. */
export function planRemoveVital(o: ObservationRow, nowIso: string): EditPlan {
  if (!vitalKeyOf(o)) return { ok: false, error: t('Only vital signs can be removed on the phone.') };
  return {
    ok: true,
    statement: updateStatement(OBSERVATIONS_TABLE, o.id, { status: 'entered_in_error', updated_at: nowIso }),
  };
}

/**
 * Remove a visit = entered in error. The upload sends it as the visit route's PATCH; the server
 * removes the visit's vitals and labs with it, and they can come back together with the undo
 * (Q95) for RESTORE_WINDOW_MINUTES.
 */
export function planRemoveVisit(e: EncounterRow, nowIso: string): EditPlan {
  if (e.status === 'entered_in_error') return { ok: true, statement: null };
  return {
    ok: true,
    statement: updateStatement(ENCOUNTERS_TABLE, e.id, { status: 'entered_in_error', updated_at: nowIso }),
  };
}

/** Observations whose visit was removed on this phone leave the chart with it. */
export function withoutRemovedVisits(
  observations: readonly ObservationRow[],
  removedEncounterIds: ReadonlySet<string>,
): ObservationRow[] {
  if (removedEncounterIds.size === 0) return [...observations];
  return observations.filter((o) => !o.encounterId || !removedEncounterIds.has(o.encounterId));
}
