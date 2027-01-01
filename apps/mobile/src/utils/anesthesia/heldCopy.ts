// apps/mobile/src/utils/anesthesia/heldCopy.ts
// A plain-text copy of the anesthesia changes the server refused and the phone holds
// (`anesthesia_unsent`, utils/anesthesia/unsent.ts), for the question asked before the local
// database is cleared (services/LocalDataGuard.ts): "Share a copy" hands it to the system share
// sheet, so what was charted can be kept before it is discarded.
//
// Written for a clinician reading it in a message or a note: per change the patient (initials and
// record number, as the chart shows them), the case and section, what changed (field: value),
// when, and why the server refused it. No internal ids and no full names: the record number,
// the operation and the day are what finds the record. Pure, so it is tested.
import {
  ANESTHESIA_TABLES,
  CHECKLIST_PAUSES,
  STEP_LABELS,
  formatClock,
  formatDay,
  toMs,
} from '@firstline/shared/anesthesia';
import { formatMrn } from '@firstline/shared/clinical';
import { patientInitials } from './chartFacts';
import { flag, json, num, text, type Row } from './rows';
import { unsentWhat, unsentWhy, type UnsentChange } from './unsent';

/** The patients and cases the held changes belong to, as far as the phone has them. */
export interface HeldCopyContext {
  /** `patients` rows: id, first_name, last_name (for the initials), mrn. */
  patients: readonly Row[];
  /** `surgical_cases` rows: id, patient_id, operation, planned_on, started_at, created_at. */
  cases: readonly Row[];
  /** When the copy is made (ISO). */
  copiedAt: string;
}

export const HELD_COPY_TITLE = 'Refused anesthesia record changes';

/** The record's sections, by table, as a clinician would look for them. */
const SECTION: Record<string, string> = {
  [ANESTHESIA_TABLES.CASES]: 'Case',
  [ANESTHESIA_TABLES.STAFF]: 'People on the case',
  [ANESTHESIA_TABLES.EVENTS]: 'Events and notes',
  [ANESTHESIA_TABLES.DOSES]: 'Drugs',
  [ANESTHESIA_TABLES.FLUIDS]: 'Fluids',
  [ANESTHESIA_TABLES.READINGS]: 'Vital signs',
  [ANESTHESIA_TABLES.CHECKLIST]: 'Checklist',
  [ANESTHESIA_TABLES.CONTROLLED_DRUGS]: 'Controlled drugs',
  [ANESTHESIA_TABLES.ASSESSMENTS]: 'Pre-anesthesia assessment',
  // Round 2: the steps of a drip, and where the patient went.
  case_infusion_steps: 'Drips',
  case_handoffs: 'After the case',
};

/**
 * Columns that say nothing to a reader: ids, the phone and the server's bookkeeping. Columns
 * ending in `_id` are left out too (`*_name` beside them says who).
 */
const HIDDEN = new Set(['id', 'device_id', 'charting_device_id', 'received_at', 'updated_at', 'replaces', 'list_position']);

/** Labels that plain words from the column name would get wrong. */
const LABEL: Record<string, string> = {
  happened_at: 'Time',
  entered_at: 'Typed at',
  author_name: 'Entered by',
  addendum: 'Entered after signing',
  kind: 'Kind',
  spo2: 'SpO2',
  etco2: 'EtCO2',
  volume_ml: 'Volume (ml)',
  mg_per_ml: 'Strength (mg/mL)',
  asa_class: 'ASA class',
  asa_emergency: 'ASA emergency',
  struck_by_name: 'Struck through by',
  struck_at: 'Struck through at',
  signed_by_name: 'Signed by',
  charting_user_name: 'Charting',
  charting_since: 'Charting since',
  created_by_name: 'Started by',
  planned_on: 'Planned for',
};

/** 0/1 columns, shown as yes/no. */
const YES_NO = new Set([
  'addendum',
  'read_back',
  'with_epinephrine',
  'no_separate_watcher',
  'standby',
  'asa_emergency',
  'consent_noted',
  'ready',
]);

/** "3 Mar 2026, 14:05" on this phone's clock, or the text as stored when it isn't a time. */
export function heldTime(iso: string | null | undefined): string {
  if (!iso) return '';
  if (toMs(iso) === null) return iso;
  return `${formatDay(iso)}, ${formatClock(iso)}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A calendar day as stored ("2026-12-28") as "28 Dec 2026", without a time zone moving it. */
export function heldDay(day: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return day ?? '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

function labelFor(column: string): string {
  if (LABEL[column]) return LABEL[column];
  const words = column.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isTimeColumn(column: string): boolean {
  return column.endsWith('_at') || column === 'charting_since';
}

/** A JSON column (monitors, answers, airway, history, …) as short readable text. */
function jsonText(value: unknown): string {
  if (Array.isArray(value)) return value.map((v) => jsonText(v)).filter((v) => v !== '').join(', ');
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => {
        const shown = jsonText(v);
        return shown === '' ? '' : `${k.replace(/_/g, ' ')}: ${shown}`;
      })
      .filter((v) => v !== '')
      .join('; ');
  }
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return String(value).replace(/_/g, ' ');
}

function valueText(table: string, column: string, value: unknown): string {
  if (value === null || value === undefined) return '';
  if (YES_NO.has(column)) return flag(value) ? 'yes' : 'no';
  if (typeof value === 'number') return String(value);
  const s = String(value).trim();
  if (s === '') return '';
  if (isTimeColumn(column)) return heldTime(s);
  if (column === 'kind' && table === ANESTHESIA_TABLES.EVENTS) {
    if (s === 'note') return 'Note';
    if (s === 'help_called') return 'Call for help';
    return STEP_LABELS[s as keyof typeof STEP_LABELS] ?? s.replace(/_/g, ' ');
  }
  if (column === 'planned_on') return heldDay(s);
  if (column === 'pause') return CHECKLIST_PAUSES.find((p) => p.key === s)?.title ?? s.replace(/_/g, ' ');
  // A stored code ("local_only", "entered_in_error") reads as words.
  if (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(s)) return s.replace(/_/g, ' ');
  if (s.startsWith('{') || s.startsWith('[')) {
    const parsed = json<unknown>(s, undefined);
    if (parsed !== undefined) return jsonText(parsed);
  }
  return s;
}

/** What it is first, then what was charted, then when, who, and the yes/no marks. */
const LEADING = ['kind', 'pause', 'operation', 'name', 'role', 'drug', 'detail', 'label'];

function columnRank(column: string): number {
  const lead = LEADING.indexOf(column);
  if (lead >= 0) return lead;
  if (YES_NO.has(column)) return 400;
  if (column.endsWith('_name')) return 300;
  if (isTimeColumn(column)) return column === 'happened_at' ? 200 : 201;
  return 100;
}

/** "- Field: value" lines for what the change holds, in a fixed reading order. */
export function heldFields(u: Pick<UnsentChange, 'table' | 'data'>): string[] {
  const lines: string[] = [];
  const columns = Object.entries(u.data)
    .map(([column, value], i) => ({ column, value, i }))
    .sort((a, b) => columnRank(a.column) - columnRank(b.column) || a.i - b.i);
  for (const { column, value } of columns) {
    if (HIDDEN.has(column) || column.endsWith('_id')) continue;
    // A new entry is "final"; only a strike's status says something.
    if (column === 'status' && value === 'final') continue;
    const shown = valueText(u.table, column, value);
    if (shown !== '') lines.push(`- ${labelFor(column)}: ${shown}`);
  }
  return lines;
}

/** "L.B., record number 000042": initials and record number, as the chart names the patient. */
export function heldPatient(patient: Row | undefined): string {
  const initials = patient ? patientInitials(patient.first_name, patient.last_name) : 'N/A';
  const who = initials === 'N/A' ? '' : initials;
  const mrn = formatMrn(num(patient?.mrn));
  if (who && mrn) return `${who}, record number ${mrn}`;
  if (who) return who;
  if (mrn) return `Record number ${mrn}`;
  return 'A patient whose chart is not on this phone';
}

/** "Hernia repair, 3 Mar 2026": the case's operation and day, from the case or a held new case. */
function caseLabel(caseRow: Row | undefined): string {
  if (!caseRow) return '';
  const operation = text(caseRow.operation);
  const planned = text(caseRow.planned_on);
  const day = planned
    ? heldDay(planned)
    : formatDay(text(caseRow.started_at)) || formatDay(text(caseRow.created_at)) || null;
  return [operation, day].filter(Boolean).join(', ');
}

interface Located {
  u: UnsentChange;
  patient: string;
  caseText: string;
}

function locate(u: UnsentChange, held: readonly UnsentChange[], ctx: HeldCopyContext): Located {
  const caseRow =
    ctx.cases.find((c) => text(c.id) === u.caseId) ??
    // A case the server never took is itself held: its own columns name it.
    held.find((h) => h.table === ANESTHESIA_TABLES.CASES && h.op === 'PUT' && h.rowId === u.caseId)?.data;
  const patientId = u.patientId ?? text(caseRow?.patient_id) ?? null;
  const patient = ctx.patients.find((p) => text(p.id) === patientId);
  return { u, patient: heldPatient(patient), caseText: caseLabel(caseRow) };
}

/**
 * The whole copy. Grouped by patient and case, oldest refusal first within them, so one
 * patient's changes read together.
 */
export function heldCopyText(held: readonly UnsentChange[], ctx: HeldCopyContext): string {
  const head = [
    HELD_COPY_TITLE,
    `Copied from this phone on ${heldTime(ctx.copiedAt)}. The server did not take these changes, so they are not in the record.`,
  ];
  if (held.length === 0) return [...head, '', 'No refused changes could be read from this phone.'].join('\n');

  const located = held
    .map((u, i) => ({ ...locate(u, held, ctx), i, at: toMs(u.refusedAt) ?? 0 }))
    .sort((a, b) => a.patient.localeCompare(b.patient) || a.caseText.localeCompare(b.caseText) || a.at - b.at || a.i - b.i);

  const blocks = located.map(({ u, patient, caseText }, n) => {
    const lines = [`${n + 1}. ${patient}`];
    if (caseText) lines.push(`Case: ${caseText}`);
    lines.push(`What: ${unsentWhat(u)} (${SECTION[u.table] ?? u.table.replace(/_/g, ' ')})`);
    const fields = heldFields(u);
    if (fields.length > 0) lines.push('Changed:', ...fields);
    const when = heldTime(u.refusedAt);
    lines.push(`Refused${when ? ` ${when}` : ''}: ${unsentWhy(u)}`);
    return lines.join('\n');
  });
  return [...head, '', blocks.join('\n\n')].join('\n');
}
