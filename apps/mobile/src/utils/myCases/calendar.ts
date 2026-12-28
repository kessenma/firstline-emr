// apps/mobile/src/utils/myCases/calendar.ts
// Month · Week · Day on the phone (next.md §2, Q32), with Mission as a quick jump that sets the
// range to the mission's dates. The same ranges and grid as the web (components/my-cases/
// caseListView.ts: rangeFor, monthGrid), plus what a month's day cell shows: how many cases, the
// faces of who operates, and a dot for "draft not published" or "needs a surgeon".
// Pure: no React Native imports.

import { addDays, dayLabel, type CallGap } from '@firstline/shared/my-cases';

export type CalendarView = 'month' | 'week' | 'day' | 'mission';

export const CALENDAR_VIEWS: ReadonlyArray<{ value: Exclude<CalendarView, 'mission'>; label: string }> = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
];

/** The most days one view covers (as one list request on the web). */
export const RANGE_DAYS_MAX = 62;

export interface MissionDates {
  startDate?: string | null;
  endDate?: string | null;
}

const dayOf = (v: string | null | undefined): string | null => {
  const m = v ? /^(\d{4}-\d{2}-\d{2})/.exec(v) : null;
  return m ? m[1]! : null;
};

export const monthStart = (day: string): string => `${day.slice(0, 7)}-01`;

/** The same day of the month `n` months away (clamped to the month's last day). */
export function addMonths(day: string, n: number): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7)) - 1 + n;
  const first = new Date(Date.UTC(y, m, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const d = Math.min(Number(day.slice(8, 10)), last);
  return `${first.toISOString().slice(0, 8)}${String(d).padStart(2, '0')}`;
}

/** Whole weeks, Monday first, from the week holding the 1st to the week holding the last day. */
export function monthGrid(day: string): string[] {
  const first = monthStart(day);
  const weekday = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -weekday);
  const last = addDays(addMonths(first, 1), -1);
  const out: string[] = [];
  for (let d = start; out.length < 42 && (d <= last || out.length % 7 !== 0); d = addDays(d, 1)) out.push(d);
  return out;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "January 2027". */
export const monthWord = (day: string): string => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

export const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * The days a view covers. Day: the day. Week: seven days from it. Month: the grid. Mission: the
 * mission's start to end (or two weeks from today without dates), never more than 62 days.
 */
export function rangeFor(view: CalendarView, day: string, today: string, mission?: MissionDates | null): { from: string; to: string } {
  if (view === 'day') return { from: day, to: day };
  if (view === 'week') return { from: day, to: addDays(day, 6) };
  if (view === 'month') {
    const grid = monthGrid(day);
    return { from: grid[0]!, to: grid[grid.length - 1]! };
  }
  const start = dayOf(mission?.startDate) ?? today;
  let end = dayOf(mission?.endDate) ?? addDays(start, 13);
  if (end < start) end = start;
  const cap = addDays(start, RANGE_DAYS_MAX - 1);
  return { from: start, to: end > cap ? cap : end };
}

/** Days from `from` to `to`, both in. */
export function daysOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < RANGE_DAYS_MAX; d = addDays(d, 1)) out.push(d);
  return out;
}

export function inRangeOf(day: string | null, r: { from: string; to: string }): boolean {
  return !!day && day >= r.from && day <= r.to;
}

/** Is `day` inside the mission's dates (always, when it has none)? */
export function inMission(day: string, mission?: MissionDates | null): boolean {
  const start = dayOf(mission?.startDate);
  const end = dayOf(mission?.endDate);
  if (start && day < start) return false;
  if (end && day > end) return false;
  return true;
}

/** "Today", "Tomorrow", "Yesterday" or "Mon 29 Dec". */
export function dayWord(day: string, today: string): string {
  if (day === today) return 'Today';
  if (day === addDays(today, 1)) return 'Tomorrow';
  if (day === addDays(today, -1)) return 'Yesterday';
  return dayLabel(day);
}

/** The step the ‹ › buttons take in a view. */
export function stepView(view: CalendarView, day: string, dir: 1 | -1): string {
  if (view === 'month') return addMonths(monthStart(day), dir);
  if (view === 'week') return addDays(day, 7 * dir);
  return addDays(day, dir);
}

/** The title of the range shown: "December 2026", "Mon 28 Dec – Sun 3 Jan", "Today". */
export function rangeTitle(view: CalendarView, day: string, today: string, mission?: MissionDates | null): string {
  if (view === 'month') return monthWord(day);
  if (view === 'day') return dayWord(day, today);
  const r = rangeFor(view, day, today, mission);
  return `${dayLabel(r.from)} – ${dayLabel(r.to)}`;
}

// ─── A month's day ──────────────────────────────────────────────────────────────────────────

export interface CellCase {
  plannedOn: string | null;
  cancelledAt: string | null;
  status: string;
  gaps: readonly CallGap[];
  inDraft?: boolean;
  /** The surgeons of the case (live), for the faces. */
  surgeons: ReadonlyArray<{ key: string; name: string; image?: string | null }>;
}

export interface DayCell {
  day: string;
  count: number;
  /** Up to three surgeons' faces, then `more`. */
  faces: Array<{ key: string; name: string; image?: string | null }>;
  more: number;
  draft: boolean;
  needsSurgeon: boolean;
  outside: boolean;
  otherMonth: boolean;
}

export const CELL_FACES = 3;

/** What each day of a month grid shows (cancelled cases are not counted). */
export function monthCells(
  anchor: string,
  cases: readonly CellCase[],
  opts: { mission?: MissionDates | null; draftDays?: ReadonlySet<string> } = {},
): DayCell[] {
  const month = anchor.slice(0, 7);
  const byDay = new Map<string, CellCase[]>();
  for (const c of cases) {
    if (!c.plannedOn || c.cancelledAt) continue;
    const list = byDay.get(c.plannedOn);
    if (list) list.push(c);
    else byDay.set(c.plannedOn, [c]);
  }
  return monthGrid(anchor).map((day) => {
    const list = byDay.get(day) ?? [];
    const seen = new Map<string, { key: string; name: string; image?: string | null }>();
    for (const c of list) for (const s of c.surgeons) if (!seen.has(s.key)) seen.set(s.key, s);
    const all = [...seen.values()];
    return {
      day,
      count: list.length,
      faces: all.slice(0, CELL_FACES),
      more: Math.max(0, all.length - CELL_FACES),
      draft: !!opts.draftDays?.has(day) || list.some((c) => c.inDraft),
      needsSurgeon: list.some((c) => c.status === 'planned' && c.gaps.includes('surgeon')),
      outside: !inMission(day, opts.mission),
      otherMonth: day.slice(0, 7) !== month,
    };
  });
}

/** The words a screen reader says for a day cell. */
export function cellLabel(cell: DayCell): string {
  const parts = [dayLabel(cell.day), cell.count === 0 ? 'no cases' : cell.count === 1 ? '1 case' : `${cell.count} cases`];
  if (cell.faces.length) parts.push(`with ${cell.faces.map((f) => f.name).join(', ')}${cell.more ? ` and ${cell.more} more` : ''}`);
  if (cell.draft) parts.push('draft not published');
  if (cell.needsSurgeon) parts.push('needs a surgeon');
  if (cell.outside) parts.push('outside the mission');
  return parts.join(', ');
}
