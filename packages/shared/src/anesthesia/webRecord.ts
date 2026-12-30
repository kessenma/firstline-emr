// packages/shared/src/anesthesia/webRecord.ts
// A case as the server sends it (CaseRecordResponse), prepared for reading: the web chart's
// case view and the printed page are drawn from what this file returns. Pure: no React, no
// database. It rearranges and labels; every sum, the page's columns and the Missing list come
// from totals.ts, grid.ts and missing.ts, never from a second copy here.
//
// It judges nothing: a struck entry is shown struck beside what replaced it, a gap is listed
// as a gap, and no number is compared with anything.
//
// Round 2 (webRound2.ts): a case's drips, where the patient went and who took over, and the
// short case join here once, so screen, print and export read the same. Each new part is LEFT
// OUT of what this file returns when the record has none of it: a record from before round 2
// reads exactly as it did.
import { allergyState, type ListItemRow } from '../clinical';
import type { MarkerOfPerson } from '../my-cases/missionRoleLabels';
import { weightInKg } from '../visits';
import {
  CHARTING_EVENT_KINDS,
  type AnesthesiaAssessmentRow,
  type CaseControlledDrugRow,
  type CaseRecordResponse,
  type CaseStaffRole,
  type CaseStaffRow,
  type CaseTemplateRow,
  type ProviderType,
  type SurgicalCaseRow,
  type SurgicalCaseStatus,
} from './api';
import {
  FLUID_KINDS,
  MONITORS,
  NO_SEPARATE_WATCHER,
  STEP_LABELS,
  drugListInUse,
  templateByKey,
  type CaseTemplate,
  type DrugMark,
} from './catalog';
import { caseShape, monitorsOrNone, staffingLabelOfCase, staffingLineOfCase } from './caseShape';
import { CHECKLIST_PAUSES, pauseSummary, type ChecklistPause } from './checklist';
import { entryTimeLabel, formatClock, formatDay, toMs } from './clock';
import { active, byHappened, isStruck } from './entries';
import { buildPage, type PageModel } from './grid';
import type { CaseHandoff } from './handoffs';
import type { CaseInfusionStep } from './infusions';
import { missingList, type MissingItem } from './missing';
import { isShortCase, shortCaseKindLabel, shortCaseKindOf } from './shortCase';
import { newestAssessment } from './webAssessment';
import { lineOfEntry, recordLines, type EntryTable, type RecordLine } from './summary';
import { doseTotals, drugId, fluidTotals, formatAmount, totalForDrug, totalText } from './totals';
import type { CaseEvent, CaseRecord, EntryBase, EventKind } from './types';
import {
  afterLines,
  dripTotalLines,
  dripTotalsForDrug,
  handoffEntryLine,
  infusionLines,
  infusionStepLine,
  shortCaseLines,
  type AfterLines,
  type InfusionLine,
  type ShortCaseLines,
} from './webRound2';

// --- Labels for the lists the server holds wider than the prototype did ---

export const CASE_STATUS_LABELS: Readonly<Record<SurgicalCaseStatus, string>> = {
  planned: 'Planned',
  running: 'Running',
  recovery: 'In recovery',
  signed: 'Signed',
};

export const STAFF_ROLE_LABELS: Readonly<Record<CaseStaffRole, string>> = {
  surgeon: 'Surgeon',
  anesthesia_provider: 'Anesthesia provider',
  watcher: 'Watching the patient',
  supervisor: 'Supervisor',
  nurse: 'Nurse',
};

export const PROVIDER_TYPE_LABELS: Readonly<Record<ProviderType, string>> = {
  anesthesiologist: 'Anesthesiologist',
  nurse_anesthetist: 'Nurse anesthetist',
  anesthetic_officer: 'Anesthetic officer',
  other_doctor: 'Other doctor',
  surgeon: 'Surgeon',
};

// --- The record ---

/**
 * The server's rows as the record the shared logic reads. A charting change the server wrote
 * (a handover, a take-over) is read as a note, so it shows on the timeline in its own words and
 * counts as nothing else.
 */
export function recordOf(
  response: Pick<CaseRecordResponse, 'events' | 'doses' | 'fluids' | 'readings' | 'checklists'>,
): CaseRecord {
  const events: CaseEvent[] = response.events.map((e) => {
    const known = e.kind in STEP_LABELS || e.kind === 'note' || e.kind === 'help_called';
    if (known) return { ...e, kind: e.kind as EventKind };
    const detail = CHARTING_EVENT_KINDS.includes(e.kind) ? (e.detail ?? 'Charting changed hands') : `${e.kind}${e.detail ? `: ${e.detail}` : ''}`;
    return { ...e, kind: 'note', detail };
  });
  return {
    events,
    doses: response.doses,
    fluids: response.fluids,
    readings: response.readings,
    checklists: response.checklists,
  };
}

/**
 * The template a case was started from: the organization's row with that key (also a retired
 * one, since the case used it), else the built-in draft, else an empty one.
 */
export function templateOfCase(
  templateKey: string,
  organizationTemplates: readonly CaseTemplateRow[],
): Pick<CaseTemplate, 'key' | 'name' | 'steps' | 'reminders'> {
  const own = organizationTemplates.find((t) => t.key === templateKey);
  if (own) return { key: own.key, name: own.name, steps: own.steps, reminders: own.reminders };
  const builtIn = templateByKey(templateKey);
  if (builtIn) return builtIn;
  return { key: templateKey, name: templateKey || 'No template', steps: [], reminders: [] };
}

// --- What the header reads from the chart (never copied into the case) ---

export interface ChartWeight {
  kg: number;
  /** When it was measured (ISO); null for the weight typed on Patient Info, which has no date. */
  measuredAt: string | null;
}

const numberOf = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * The weight to show: the latest weight reading of a visit (it has a date), else the weight
 * typed on Patient Info. Pounds are shown in kilograms.
 */
export function chartWeightOf(
  typed: { value?: unknown; unit?: unknown } | null | undefined,
  readings: readonly { valueNum?: unknown; unit?: unknown; effectiveAt?: unknown }[],
): ChartWeight | null {
  let best: { kg: number; at: string; ms: number } | null = null;
  for (const r of readings) {
    const value = numberOf(r.valueNum);
    const kg = value === null ? null : weightInKg(value, typeof r.unit === 'string' ? r.unit : null);
    const at = typeof r.effectiveAt === 'string' ? r.effectiveAt : null;
    const ms = toMs(at);
    if (kg === null || at === null || ms === null) continue;
    if (!best || ms > best.ms) best = { kg, at, ms };
  }
  if (best) return { kg: best.kg, measuredAt: best.at };
  const value = numberOf(typed?.value);
  const kg = value === null ? null : weightInKg(value, typeof typed?.unit === 'string' ? typed.unit : null);
  return kg === null ? null : { kg, measuredAt: null };
}

/** "62 kg, weighed 17 Dec 2026", "62 kg, date not recorded" or "No weight on the chart". */
export function chartWeightLine(weight: ChartWeight | null): string {
  if (!weight) return 'No weight on the chart';
  const kg = `${formatAmount(Math.round(weight.kg * 10) / 10)} kg`;
  return weight.measuredAt ? `${kg}, weighed ${formatDay(weight.measuredAt)}` : `${kg}, date not recorded`;
}

/** "Allergy: penicillin, latex", "No known allergies" or "Allergies: not recorded". */
export function chartAllergyLine(items: readonly ListItemRow[]): string {
  const state = allergyState(items);
  if (state.realActive.length > 0) {
    const names = state.realActive.map((a) => a.text.trim()).filter(Boolean);
    return `${names.length === 1 ? 'Allergy' : 'Allergies'}: ${names.join(', ')}`;
  }
  if (state.activeNka) return 'No known allergies';
  return 'Allergies: not recorded';
}

// --- The case list ---

export interface CaseListLine {
  id: string;
  operation: string;
  day: string;
  mode: string;
  status: string;
  chartedBy: string;
  /** Only on a short case: what it was for ("Line placement"). */
  short?: string;
}

export function caseListLine(c: SurgicalCaseRow): CaseListLine {
  return {
    ...(isShortCase(c) ? { short: shortCaseKindLabel(shortCaseKindOf(c)) } : {}),
    id: c.id,
    operation: c.operation,
    day: formatDay(c.createdAt),
    // "Surgeon-led" with the plan's sentence beside it when nobody separate watched; "Staffing
    // not chosen yet" on a case the list planned (caseShape.ts).
    mode: staffingLineOfCase(c),
    status: CASE_STATUS_LABELS[c.status] ?? c.status,
    chartedBy: c.chartingUserName?.trim() || c.createdByName?.trim() || 'not recorded',
  };
}

// --- The header ---

export interface StaffLine {
  id: string;
  role: string;
  name: string;
  /** "14:00 to 15:10", or "from 14:00". */
  when: string;
  struck: boolean;
}

export function staffLines(staff: readonly CaseStaffRow[]): StaffLine[] {
  return [...staff]
    .sort((a, b) => (toMs(a.fromAt) ?? 0) - (toMs(b.fromAt) ?? 0))
    .map((s) => {
      const type = s.providerType ? PROVIDER_TYPE_LABELS[s.providerType] : null;
      const role = STAFF_ROLE_LABELS[s.role] ?? s.role;
      return {
        id: s.id,
        role: type && type !== role ? `${role} (${type.toLowerCase()})` : role,
        name: s.name,
        when: s.untilAt ? `${formatClock(s.fromAt)} to ${formatClock(s.untilAt)}` : `from ${formatClock(s.fromAt)}`,
        struck: s.status === 'entered_in_error',
      };
    });
}

export interface MonitorLine {
  key: string;
  label: string;
  inUse: boolean;
  /** Why it isn't in use; '' when in use or when no reason was given. */
  reason: string;
}

export function monitorLines(monitors: SurgicalCaseRow['monitors']): MonitorLine[] {
  // Null on a case the list planned: caseShape.ts says what is read then (none in use).
  const stored = monitorsOrNone(monitors);
  return MONITORS.map((m) => {
    const state = stored?.[m.key];
    return { key: m.key, label: m.label, inUse: state?.inUse === true, reason: state?.inUse ? '' : (state?.reason ?? '').trim() };
  });
}

/** "Signed by Dr Omar Farouk on 19 Dec 2026 at 15:40", or "Not signed". */
export function signedLine(c: Pick<SurgicalCaseRow, 'status' | 'signedAt' | 'signedByName'>): string {
  if (c.status !== 'signed' || !c.signedAt) return 'Not signed';
  const who = c.signedByName?.trim() ? ` by ${c.signedByName.trim()}` : '';
  return `Signed${who} on ${formatDay(c.signedAt)} at ${formatClock(c.signedAt)}`;
}

export interface CaseHeader {
  operation: string;
  day: string;
  status: string;
  mode: string;
  technique: string;
  template: string;
  hospital: string | null;
  /** NO_SEPARATE_WATCHER when the surgeon is also the one watching, else null. */
  watcherNote: string | null;
  monitors: MonitorLine[];
  staff: StaffLine[];
  chartedBy: string;
  signed: string;
}

export function caseHeader(
  response: Pick<CaseRecordResponse, 'case' | 'staff'>,
  template: Pick<CaseTemplate, 'name'>,
): CaseHeader {
  const c = response.case;
  return {
    operation: c.operation,
    day: formatDay(c.createdAt),
    status: CASE_STATUS_LABELS[c.status] ?? c.status,
    mode: staffingLabelOfCase(c),
    technique: c.technique.trim() || 'not recorded',
    template: template.name,
    hospital: c.hospital?.trim() || null,
    watcherNote: c.noSeparateWatcher ? NO_SEPARATE_WATCHER : null,
    monitors: monitorLines(c.monitors),
    staff: staffLines(response.staff),
    chartedBy: c.chartingUserName?.trim() || c.createdByName?.trim() || 'not recorded',
    signed: signedLine(c),
  };
}

// --- The entries, top to bottom ---

/** The record's tables as the web reads them: the first round's five, and round 2's drips and handoffs. */
export type WebEntryTable = EntryTable | 'infusionSteps' | 'handoffs';
export type WebRecordLine = Omit<RecordLine, 'table'> & { table: WebEntryTable };

export interface EntryLine extends WebRecordLine {
  /** Entered after the case was signed. */
  addendum: boolean;
  /** For a struck entry: the entry that replaced it, when one did. */
  replacedBy: WebRecordLine | null;
  /** For a correction: the time and text of the entry it replaced. */
  corrects: string | null;
}

type ServerEntry = EntryBase & { replaces?: string | null; addendum?: boolean };

/**
 * Every entry on the record, struck ones included, oldest first. A struck entry carries the
 * entry that replaced it, so a screen can show the two side by side.
 */
export function entryLines(
  response: Pick<CaseRecordResponse, 'events' | 'doses' | 'fluids' | 'readings' | 'checklists'> & Partial<Pick<CaseRecordResponse, 'infusionSteps' | 'handoffs'>>,
  /** The marker rows of the case's mission, for a receiver's lead label on a handoff line. */
  leads?: readonly MarkerOfPerson[] | null,
): EntryLine[] {
  const steps = response.infusionSteps ?? [];
  const handoffs = response.handoffs ?? [];
  const first: WebRecordLine[] = recordLines(recordOf(response));
  // Round 2's entries, when the record has any: sorted in with the rest, oldest first. A record
  // without them keeps the first round's list untouched.
  const lines: WebRecordLine[] =
    steps.length === 0 && handoffs.length === 0
      ? first
      : [
          ...first,
          ...steps.map((e) => lineOfEntry('infusionSteps' as const, e, infusionStepLine(e))),
          ...handoffs.map((e) => lineOfEntry('handoffs' as const, e, handoffEntryLine(e, leads))),
        ]
          .map((l, i) => ({ l, i, ms: toMs(l.happenedAt) ?? 0 }))
          .sort((a, b) => a.ms - b.ms || a.i - b.i)
          .map((x) => x.l);
  const rows: Record<WebEntryTable, readonly ServerEntry[]> = {
    events: response.events as readonly ServerEntry[],
    doses: response.doses,
    fluids: response.fluids,
    readings: response.readings,
    checklists: response.checklists,
    infusionSteps: steps,
    handoffs,
  };
  const lineOf = (table: WebEntryTable, id: string) => lines.find((l) => l.table === table && l.id === id) ?? null;
  return lines.map((line) => {
    const row = rows[line.table].find((r) => r.id === line.id);
    const replacement = line.struck ? rows[line.table].find((r) => r.replaces === line.id) : undefined;
    const replaced = row?.replaces ? lineOf(line.table, row.replaces) : null;
    return {
      ...line,
      addendum: row?.addendum === true,
      replacedBy: replacement ? lineOf(line.table, replacement.id) : null,
      corrects: replaced ? `${replaced.time} ${replaced.text}` : null,
    };
  });
}

// --- Totals ---

export interface TotalLine {
  id: string;
  label: string;
  total: string;
  /** For a drug: the routes it was given by, as typed, in the order they first appear. */
  routes: string[];
}

export interface CaseTotals {
  drugs: TotalLine[];
  fluids: TotalLine[];
  /**
   * Round 2, only when the case has a drip: one line per drip with the total a person entered
   * ("120 mg (typed)"), or that none was entered. Never added to the drug's doses (plan D19).
   */
  drips?: TotalLine[];
}

/**
 * One line per drug (a drug charted in two units shows both sums) and per kind of fluid; with
 * drips, one line per drip, each under its own unit.
 */
export function totalLines(record: Pick<CaseRecord, 'doses' | 'fluids'>, infusionSteps: readonly CaseInfusionStep[] = []): CaseTotals {
  const given = byHappened(record.doses.filter((d) => !isStruck(d)));
  const drugs = doseTotals(record.doses).map((t) => {
    const routes: string[] = [];
    for (const d of given) {
      const route = d.route?.trim();
      if (route && drugId(d) === t.id && !routes.includes(route)) routes.push(route);
    }
    return { id: t.id, label: t.drug, total: totalText(t), routes };
  });
  const sums = fluidTotals(record.fluids);
  const fluids = FLUID_KINDS.filter((k) => sums[k.key] > 0).map((k) => ({
    id: k.key,
    label: k.total,
    total: `${formatAmount(sums[k.key])} ml`,
    routes: [],
  }));
  const drips = dripTotalLines(infusionSteps).map((d) => ({ ...d, routes: [] }));
  return { drugs, fluids, ...(drips.length > 0 ? { drips } : {}) };
}

// --- The checklist pauses ---

export interface PauseItemLine {
  key: string;
  text: string;
  /** "Done", the answer chosen, or null when the item was left unticked. */
  answer: string | null;
}

export interface PauseLine {
  key: string;
  title: string;
  when: string;
  /** Null when the pause was not done. */
  time: string | null;
  by: string | null;
  /** "5 of 7 ticked"; null when the pause was not done. */
  summary: string | null;
  struck: boolean;
  items: PauseItemLine[];
}

function pauseItems(pause: ChecklistPause, answers: Readonly<Record<string, string>>): PauseItemLine[] {
  return pause.items.map((item) => {
    const a = answers[item.key];
    return { key: item.key, text: item.text, answer: !a ? null : a === 'done' ? 'Done' : a };
  });
}

/** The three pauses in order: each with its items and what was ticked, or marked as not done. */
export function pauseLines(checklists: CaseRecord['checklists']): PauseLine[] {
  const out: PauseLine[] = [];
  for (const pause of CHECKLIST_PAUSES) {
    const rows = byHappened(checklists.filter((c) => c.pause === pause.key));
    if (rows.length === 0) {
      out.push({ key: pause.key, title: pause.title, when: pause.when, time: null, by: null, summary: null, struck: false, items: pauseItems(pause, {}) });
      continue;
    }
    for (const row of rows) {
      out.push({
        key: `${pause.key}:${row.id}`,
        title: pause.title,
        when: pause.when,
        time: entryTimeLabel(row.happenedAt, row.enteredAt),
        by: row.authorName,
        summary: pauseSummary(pause, row.answers ?? {}),
        struck: isStruck(row),
        items: pauseItems(pause, row.answers ?? {}),
      });
    }
  }
  return out;
}

// --- The controlled-drug log (plan D18) ---

export interface ControlledDrugLine {
  id: string;
  time: string;
  drug: string;
  drawnUp: string;
  /** Added up from the doses charted for this drug, never typed twice. '' when none was given. */
  given: string;
  /** Round 2, only when a drip of this drug has a total: each total as entered ("120 mg (typed)"). Never added to `given`. */
  drip?: string;
  wasted: string;
  witness: string;
  by: string;
  struck: boolean;
}

export function controlledDrugLines(
  rows: readonly CaseControlledDrugRow[],
  doses: CaseRecord['doses'],
  infusionSteps: readonly CaseInfusionStep[] = [],
): ControlledDrugLine[] {
  const amount = (n: number | null, unit: string) => (n === null ? '' : `${formatAmount(n)} ${unit.trim()}`);
  const dripOf = (r: CaseControlledDrugRow) => (infusionSteps.length > 0 ? dripTotalsForDrug(infusionSteps, { drug: r.drug, drugKey: r.drugKey }) : '');
  return byHappened(rows).map((r) => ({
    id: r.id,
    time: entryTimeLabel(r.happenedAt, r.enteredAt),
    drug: r.drug,
    drawnUp: amount(r.drawnUp, r.unit),
    given: totalForDrug(doses, { drug: r.drug, drugKey: r.drugKey }),
    ...(dripOf(r) ? { drip: dripOf(r) } : {}),
    wasted: amount(r.wasted, r.unit),
    witness: r.witnessName?.trim() || '',
    by: r.authorName,
    struck: isStruck(r),
  }));
}

// --- Missing ---

/** The moment the record is read at: its signature once signed, else now. */
export function recordReadAtMs(c: Pick<SurgicalCaseRow, 'status' | 'signedAt'>, nowMs: number): number {
  return c.status === 'signed' ? (toMs(c.signedAt) ?? nowMs) : nowMs;
}

/** The Missing list of a case, worked out by missing.ts from what the server sent. */
export function missingOfCase(input: {
  response: Pick<CaseRecordResponse, 'case' | 'events' | 'doses' | 'fluids' | 'readings' | 'checklists'> & Partial<Pick<CaseRecordResponse, 'infusionSteps'>>;
  template: Pick<CaseTemplate, 'steps' | 'reminders'>;
  /** The organization's drug list (GET /api/anesthesia/drug-list); empty means the built-in one. */
  drugs: readonly DrugMark[];
  weightKg: number | null;
  nowMs: number;
}): MissingItem[] {
  const c = input.response.case;
  // A case planned on the case list has no staffing or monitors until someone chooses them:
  // caseShape.ts says what the list reads then.
  const shape = caseShape(c);
  return missingList({
    // A short case gets the short list (plan D9); an operation is asked what it always was.
    ...(isShortCase(c) ? { kind: 'short' as const, shortKind: shortCaseKindOf(c), hasDrip: active(input.response.infusionSteps ?? []).length > 0 } : {}),
    anesCase: { staffingMode: shape.staffingMode, monitors: shape.monitors },
    template: input.template,
    record: recordOf(input.response),
    drugs: drugListInUse(input.drugs),
    weightKg: input.weightKg,
    nowMs: recordReadAtMs(c, input.nowMs),
  });
}

/** Where the page ends: the last thing charted. A record being read does not run on to now. */
export function pageEndMs(record: CaseRecord, fallbackMs: number, infusionSteps: readonly CaseInfusionStep[] = []): number {
  const lists: readonly (readonly EntryBase[])[] = [record.events, record.doses, record.fluids, record.readings, record.checklists, infusionSteps];
  let last: number | null = null;
  for (const list of lists) {
    for (const e of list) {
      if (isStruck(e)) continue;
      const ms = toMs(e.happenedAt);
      if (ms !== null && (last === null || ms > last)) last = ms;
    }
  }
  return last ?? fallbackMs;
}

// --- Everything a case view shows, in one go ---

export interface CaseView {
  header: CaseHeader;
  /** The assessment before: the newest one made for this case, else the patient's newest. */
  assessment: AnesthesiaAssessmentRow | null;
  page: PageModel;
  entries: EntryLine[];
  totals: CaseTotals;
  pauses: PauseLine[];
  controlledDrugs: ControlledDrugLine[];
  missing: MissingItem[];
  // Round 2. Each is left out when the record has none of it.
  /** Only on a short case: its kind, where, and its charted start and end. It has no page and no pauses. */
  short?: ShortCaseLines;
  /** Only when the case has a drip entry: its drips, each rate with its time, and the total a person entered. */
  infusions?: InfusionLine[];
  /** Only when the case has a handoff entry: where the patient went and who took over. */
  after?: AfterLines;
}

export function caseView(input: {
  response: CaseRecordResponse;
  /** The organization's templates (GET /api/anesthesia/templates); empty means the built-in ones. */
  templates: readonly CaseTemplateRow[];
  /** The organization's drug list (GET /api/anesthesia/drug-list); empty means the built-in one. */
  drugs: readonly DrugMark[];
  /** Every assessment of the patient, for a case whose assessment was made before the case. */
  patientAssessments?: readonly AnesthesiaAssessmentRow[];
  weightKg: number | null;
  nowMs: number;
  /**
   * The marker rows of the case's mission, when the reader has them (the mission's Cases
   * settings answer them). Read for one thing: the lead label after the name of the person who
   * took over. A label; nothing is shown or left out because of one.
   */
  leads?: readonly MarkerOfPerson[] | null;
}): CaseView {
  const { response } = input;
  const template = templateOfCase(response.case.templateKey, input.templates);
  const record = recordOf(response);
  const steps: readonly CaseInfusionStep[] = response.infusionSteps ?? [];
  const handoffs: readonly CaseHandoff[] = response.handoffs ?? [];
  const short = isShortCase(response.case);
  return {
    header: caseHeader(response, template),
    assessment: newestAssessment(response.assessments) ?? newestAssessment(input.patientAssessments ?? []),
    page: buildPage(record, pageEndMs(record, toMs(response.case.createdAt) ?? input.nowMs, steps), steps),
    entries: entryLines(response, input.leads),
    totals: totalLines(record, steps),
    // A short case has no checklist pause (plan D9): none is listed as not done.
    pauses: short ? [] : pauseLines(record.checklists),
    controlledDrugs: controlledDrugLines(response.controlledDrugs, record.doses, steps),
    missing: missingOfCase({ response, template, drugs: input.drugs, weightKg: input.weightKg, nowMs: input.nowMs }),
    ...(short ? { short: shortCaseLines(response.case, record) } : {}),
    ...(steps.length > 0 ? { infusions: infusionLines(steps) } : {}),
    ...(handoffs.length > 0 ? { after: afterLines(handoffs, input.leads) } : {}),
  };
}
