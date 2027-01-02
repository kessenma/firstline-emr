// packages/shared/src/anesthesia/grid.ts
// The page: the paper anesthesia record's layout (research/02-software-ux.md section 6). Time
// runs left to right in 5-minute columns; drug rows on top with totals at the right; the
// pressure-and-pulse graph in the middle on a scale of 20 to 200; events below.
//
// This file only sorts what was charted into columns and positions. It draws nothing and
// judges nothing: a value off the scale is pinned to the edge and keeps its number.
import { RECORD_ENGLISH, i18nFor } from './reader';
import type { I18n } from '../i18n';
import { FLUID_KINDS, STEP_LABELS, STEP_MARKS } from './catalog';
import { MINUTE_MS, formatClock, isoAt, toMs } from './clock';
import { active, byHappened } from './entries';
import { infusionsOf, numberAsTyped, type CaseInfusionStep } from './infusions';
import { stepTimes } from './steps';
import { drugId, formatAmount } from './totals';
import type { CaseRecord, EntryBase, FluidKind, StepKind } from './types';

export const COLUMN_MIN = 5;
export const COLUMN_MS = COLUMN_MIN * MINUTE_MS;
/** The page always shows at least half an hour, and at most 12 hours. */
export const MIN_COLUMNS = 6;
export const MAX_COLUMNS = 144;

export const GRAPH_MIN = 20;
export const GRAPH_MAX = 200;
/** Horizontal lines of the graph. */
export const GRAPH_LINES: readonly number[] = [20, 40, 60, 80, 100, 120, 140, 160, 180, 200];

export interface PageColumn {
  index: number;
  startMs: number;
  /** "14:05" */
  label: string;
}

export interface PageRow {
  id: string;
  label: string;
  /** One cell per column: '' or the amounts given in those 5 minutes ("50", "50+25"). */
  cells: string[];
  total: string;
}

export interface GraphPoint {
  /** Minutes from the first column's start. */
  minute: number;
  pulse: number | null;
  systolic: number | null;
  diastolic: number | null;
}

export interface PageEvent {
  /** Minutes from the first column's start. */
  minute: number;
  mark: string;
  label: string;
  time: string;
}

/**
 * A drip on the page (round 2): a bar from its start to its stop, with the rate written where
 * it was set. Nothing is worked out: the marks are the rates as typed and the total is the one
 * a person entered.
 */
export interface PageDripRow {
  id: string;
  /** "Ketamine drip" */
  label: string;
  /** Minutes from the left edge. Null: the start is not on the record. */
  fromMinute: number | null;
  /** Null: no stop on the record, so the bar runs on to the page's end. */
  toMinute: number | null;
  /** The bar reached this stretch from the one before, or runs on into the next (a printed page cut in stretches). */
  continues?: { before: boolean; after: boolean };
  /** The rate as typed, where it was set: "5 ml/h". */
  marks: { minute: number; text: string }[];
  /** The total as typed with its unit ("120 mg"), "no total" for a stop without one, '' while not stopped. */
  total: string;
}

export interface PageModel {
  columns: PageColumn[];
  drugRows: PageRow[];
  fluidRows: PageRow[];
  /** SpO2 and the other numbers written under the graph, one cell per column. */
  numberRows: PageRow[];
  points: GraphPoint[];
  events: PageEvent[];
  /** Events per column, for the row under the graph. */
  eventCells: PageEvent[][];
  /** Round 2: one row per drip. Left out when the case has none, so a page from before is as it was. */
  dripRows?: PageDripRow[];
}

export function floorToColumn(ms: number): number {
  return Math.floor(ms / COLUMN_MS) * COLUMN_MS;
}

/** Which column an instant falls in, or -1 outside the page. */
export function columnIndex(ms: number, firstMs: number, count: number): number {
  const i = Math.floor((ms - firstMs) / COLUMN_MS);
  return i >= 0 && i < count ? i : -1;
}

/**
 * Where a value sits on the 20-to-200 scale: 0 at the top (200), 1 at the bottom (20). Values
 * beyond the scale are pinned to its edge; `offScale` says so, and the caller writes the number.
 */
export function graphY(value: number): { y: number; offScale: boolean } {
  const clamped = Math.min(GRAPH_MAX, Math.max(GRAPH_MIN, value));
  return { y: (GRAPH_MAX - clamped) / (GRAPH_MAX - GRAPH_MIN), offScale: clamped !== value };
}

/** Every instant on the record, to find where the page starts and ends. */
function allTimes(record: CaseRecord): number[] {
  const lists: readonly (readonly EntryBase[])[] = [
    record.events, record.doses, record.fluids, record.readings, record.checklists,
  ];
  const out: number[] = [];
  for (const list of lists) {
    for (const e of active(list)) {
      const ms = toMs(e.happenedAt);
      if (ms !== null) out.push(ms);
    }
  }
  return out;
}

/** The columns: from the first entry to the last one (or to now while the case runs). */
export function pageColumns(record: CaseRecord, nowMs: number, alsoAt: readonly number[] = []): PageColumn[] {
  const times = alsoAt.length > 0 ? [...allTimes(record), ...alsoAt] : allTimes(record);
  const ended = stepTimes(record).anesthesia_end !== undefined;
  const first = floorToColumn(times.length ? Math.min(...times) : nowMs);
  const lastSeen = times.length ? Math.max(...times) : nowMs;
  const last = floorToColumn(ended ? lastSeen : Math.max(lastSeen, nowMs));
  const count = Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, Math.round((last - first) / COLUMN_MS) + 1));
  return Array.from({ length: count }, (_, index) => {
    const startMs = first + index * COLUMN_MS;
    return { index, startMs, label: formatClock(isoAt(startMs)) };
  });
}

function emptyCells(count: number): string[] {
  return Array.from({ length: count }, () => '');
}

function addToCell(cells: string[], index: number, text: string): void {
  if (index < 0) return;
  cells[index] = cells[index] ? `${cells[index]}+${text}` : text;
}

/** How much of the case the trend strip on the "now" view shows. */
export const TREND_WINDOW_MIN = 60;

/**
 * The trend strip: pressure and pulse marks of the last hour, as minutes from the left edge
 * (the right edge is now).
 */
export function trendPoints(
  record: CaseRecord,
  nowMs: number,
  windowMin: number = TREND_WINDOW_MIN,
): { windowMin: number; points: GraphPoint[] } {
  const fromMs = nowMs - windowMin * MINUTE_MS;
  const points: GraphPoint[] = [];
  for (const r of byHappened(active(record.readings))) {
    const ms = toMs(r.happenedAt);
    if (ms === null || ms < fromMs || ms > nowMs) continue;
    if (r.pulse === null && r.systolic === null && r.diastolic === null) continue;
    points.push({ minute: (ms - fromMs) / MINUTE_MS, pulse: r.pulse, systolic: r.systolic, diastolic: r.diastolic });
  }
  return { windowMin, points };
}

/**
 * The line each rate of one drip is written on, inside the drip's row of the page: its place
 * among the drip's rates in time, 0 for the first set. Each rate has a line of its own, so two
 * set a minute apart are never written over each other, and none is dropped, merged or cut
 * short to make room. The line follows from how many rates there are and their order, never
 * from what was typed. Rates set in the same minute keep the order they were charted in.
 */
export function rateLines(minutes: readonly number[]): number[] {
  const order = minutes.map((minute, index) => ({ minute, index })).sort((a, b) => a.minute - b.minute || a.index - b.index);
  const lines = new Array<number>(minutes.length).fill(0);
  order.forEach((o, line) => {
    lines[o.index] = line;
  });
  return lines;
}

/** The drips of a case as rows of the page. Struck entries do not count. */
function dripRowsOf(steps: readonly CaseInfusionStep[], minuteOf: (iso: string) => number): PageDripRow[] {
  return infusionsOf(steps).map((drip) => {
    const stop = drip.stops[0] ?? null;
    const totals = drip.stops.map((s) => (s.total === null ? 'no total' : `${numberAsTyped(s.total)} ${(s.totalUnit ?? '').trim()}`.trim()));
    const rates = [...(drip.start ? [drip.start] : []), ...drip.rates];
    return {
      id: drip.infusionId,
      label: `${drip.drug.trim()} drip`,
      fromMinute: drip.start ? minuteOf(drip.start.happenedAt) : null,
      toMinute: stop ? minuteOf(stop.happenedAt) : null,
      marks: rates.map((s) => ({ minute: minuteOf(s.happenedAt), text: `${numberAsTyped(s.rate)} ${(s.rateUnit ?? '').trim()}`.trim() })),
      total: totals.join(' / '),
    };
  });
}

export function buildPage(
  record: CaseRecord,
  nowMs: number,
  infusionSteps: readonly CaseInfusionStep[] = [],
  i18n: I18n = RECORD_ENGLISH,
): PageModel {
  // Row names and event names for the reader; drug rows, units, numbers and the short marks stay as they are.
  const { t, word } = i18nFor(i18n);
  const dripTimes = active(infusionSteps)
    .map((s) => toMs(s.happenedAt))
    .filter((ms): ms is number => ms !== null);
  const columns = pageColumns(record, nowMs, dripTimes);
  const count = columns.length;
  const firstMs = columns[0].startMs;
  const col = (iso: string) => {
    const ms = toMs(iso);
    return ms === null ? -1 : columnIndex(ms, firstMs, count);
  };
  const minuteOf = (iso: string) => ((toMs(iso) ?? firstMs) - firstMs) / MINUTE_MS;

  // Drug rows: one per drug and unit, so a row's numbers add up to its total.
  const drugRows: (PageRow & { sum: number; unit: string })[] = [];
  for (const d of byHappened(active(record.doses))) {
    const unit = d.unit.trim();
    const id = `${drugId(d)}|${unit}`;
    let row = drugRows.find((r) => r.id === id);
    if (!row) {
      row = { id, label: `${d.drug.trim()} (${unit})`, cells: emptyCells(count), total: '', sum: 0, unit };
      drugRows.push(row);
    }
    addToCell(row.cells, col(d.happenedAt), formatAmount(d.dose));
    row.sum += d.dose;
    row.total = `${formatAmount(row.sum)} ${unit}`;
  }

  const fluidRows: PageRow[] = [];
  for (const kind of FLUID_KINDS) {
    const entries = byHappened(active(record.fluids)).filter((f) => f.kind === kind.key);
    if (entries.length === 0) continue;
    const cells = emptyCells(count);
    let sum = 0;
    for (const f of entries) {
      addToCell(cells, col(f.happenedAt), formatAmount(f.volumeMl));
      sum += f.volumeMl;
    }
    fluidRows.push({ id: kind.key as FluidKind, label: `${word(kind.total)} (ml)`, cells, total: `${formatAmount(sum)} ml` });
  }

  const readings = byHappened(active(record.readings));
  const points: GraphPoint[] = readings
    .filter((r) => r.pulse !== null || r.systolic !== null || r.diastolic !== null)
    .map((r) => ({ minute: minuteOf(r.happenedAt), pulse: r.pulse, systolic: r.systolic, diastolic: r.diastolic }));

  const numberRows: PageRow[] = [];
  const numbers: { key: 'spo2' | 'etco2' | 'respiration' | 'temperature'; label: string }[] = [
    { key: 'spo2', label: 'SpO2 (%)' },
    { key: 'etco2', label: 'EtCO2' },
    { key: 'respiration', label: t('Resp') },
    { key: 'temperature', label: t('Temp (°C)') },
  ];
  for (const n of numbers) {
    if (!readings.some((r) => r[n.key] !== null)) continue;
    const cells = emptyCells(count);
    for (const r of readings) {
      const v = r[n.key];
      // Two rounds in one column: the later one is written, as on paper.
      if (v !== null && col(r.happenedAt) >= 0) cells[col(r.happenedAt)] = formatAmount(v);
    }
    numberRows.push({ id: n.key, label: n.label, cells, total: '' });
  }
  if (readings.some((r) => r.respondsToVoice !== null)) {
    const cells = emptyCells(count);
    for (const r of readings) {
      if (r.respondsToVoice !== null && col(r.happenedAt) >= 0) {
        cells[col(r.happenedAt)] = r.respondsToVoice === 'yes' ? 'Y' : 'N';
      }
    }
    numberRows.push({ id: 'voice', label: t('Voice (Y/N)'), cells, total: '' });
  }

  const events: PageEvent[] = [];
  for (const e of byHappened(active(record.events))) {
    const isStep = e.kind in STEP_LABELS;
    events.push({
      minute: minuteOf(e.happenedAt),
      mark: isStep ? STEP_MARKS[e.kind as StepKind] : e.kind === 'help_called' ? 'HELP' : 'N',
      label: isStep ? word(STEP_LABELS[e.kind as StepKind]) : e.kind === 'help_called' ? t('Call for help') : t('Note: {text}', { text: e.detail ?? '' }),
      time: formatClock(e.happenedAt),
    });
  }
  for (const c of byHappened(active(record.checklists))) {
    events.push({
      minute: minuteOf(c.happenedAt),
      mark: STEP_MARKS[c.pause],
      label: word(STEP_LABELS[c.pause]),
      time: formatClock(c.happenedAt),
    });
  }
  events.sort((a, b) => a.minute - b.minute);

  const eventCells: PageEvent[][] = Array.from({ length: count }, () => []);
  for (const e of events) {
    const i = Math.floor(e.minute / COLUMN_MIN);
    if (i >= 0 && i < count) eventCells[i].push(e);
  }

  return {
    columns,
    drugRows: drugRows.map(({ id, label, cells, total }) => ({ id, label, cells, total })),
    fluidRows,
    numberRows,
    points,
    events,
    eventCells,
    ...(infusionSteps.length > 0 ? { dripRows: dripRowsOf(infusionSteps, minuteOf) } : {}),
  };
}
