// apps/mobile/src/utils/anesthesia/pageDrips.ts
// Where a drip's line sits on the phone's sideways page (PageView.tsx). The rows themselves come
// from buildPage() in @firstline/shared/anesthesia; this file only turns their minutes into
// points, with the same sums as the web's page (AnesthesiaPageGrid.tsx).
//
// A drip is a line from its start to its stop. While it runs (no stop on the record) the line
// ends at now, or at the page's right edge when now is past it. The rate is no input here: a
// line is the same whatever was typed as the rate, and nothing is added up.
//
// One thing differs from the web: the phone's grid is cut off at its right edge (it scrolls
// between two fixed columns), so a rate set in the last minutes would lose its end there
// ("12 ml/h" read as "12 m"). Such a rate is written so that it ends at the edge instead.
//
// A drip's rates are written one under the other, each on a line of its own, first set on
// top, each starting at the time it was set. Two rates set a minute apart used to be printed
// over each other. The line a rate is written on follows from how many rates the drip has and
// their order in time, never from what was typed: the row of a drip is the same whatever its
// rates say (nothing is read from a rate). Nothing is dropped, merged, rounded or cut short.
// The rule itself, rateLines(), is shared with the web's page (packages/shared, grid.ts).
//
// Pure: no React Native imports. Tested in __tests__/pageDrips.test.ts.
import { COLUMN_MIN, rateLines, type PageDripRow } from '@firstline/shared/anesthesia';

export { rateLines };

export interface DripBar {
  /** Points from the grid's left edge. */
  left: number;
  /** 0: nothing to draw (the stop is at the start, or the start is not on the page). */
  width: number;
  /** A short upright at the start: only when the start is on the record. */
  startCap: boolean;
  /** A short upright at the stop: only when the drip was stopped. */
  stopCap: boolean;
  /**
   * Each rate as typed, at the place it was set. `endsAtEdge`: the words would run past the
   * page's right edge from there, so they are written to end at the edge, whole. `line`: which
   * line of the row it is written on, 0 on top; no two rates of a row share one.
   */
  marks: { left: number; text: string; endsAtEdge: boolean; line: number }[];
}

/** Room one character of a rate is given when asking whether the words fit (grid text, at its largest). */
export const RATE_CHARACTER_ROOM = 8;
/** The gap between the place a rate was set and its first character. */
export const RATE_GAP = 3;
/** Points from the row's upper edge to its first line of rates, and from one line to the next (before the text size). */
export const RATE_TOP = 3;
export const RATE_LINE = 14;

/**
 * How tall a drip's row is: the height of any row of the page for its first line of rates, and
 * a line more for each further rate (`lines` is how many rates the row holds). `scale` is the
 * page's (capped) text size, so at the largest text each line is as much taller as its words.
 */
export function dripRowHeight(lines: number, oneLineHeight: number, scale: number): number {
  return Math.round(oneLineHeight * scale) + Math.max(0, lines - 1) * Math.round(RATE_LINE * scale);
}

/** Points from the row's upper edge to the top of a line of rates. */
export function rateTop(line: number, scale: number): number {
  return RATE_TOP + line * Math.round(RATE_LINE * scale);
}

export function dripBar(
  row: PageDripRow,
  grid: {
    /** Width of one 5-minute column in points. */
    columnWidth: number;
    /** How many columns the page has. */
    columns: number;
    /** Minutes from the page's left edge to now. */
    nowMinute: number;
  },
): DripBar {
  const perMinute = grid.columnWidth / COLUMN_MIN;
  const gridWidth = grid.columns * grid.columnWidth;
  const edgeMinute = grid.columns * COLUMN_MIN;
  const from = row.fromMinute ?? row.marks[0]?.minute ?? row.toMinute ?? 0;
  // No stop on the record: the line runs to now, never past the page's edge.
  const to = row.toMinute ?? Math.min(edgeMinute, Math.max(from, grid.nowMinute));
  const left = Math.min(gridWidth, Math.max(0, from * perMinute));
  const right = Math.min(gridWidth, Math.max(left, to * perMinute));
  const lines = rateLines(row.marks.map((m) => m.minute));
  return {
    left,
    width: right - left,
    startCap: row.fromMinute !== null && !row.continues?.before,
    stopCap: row.toMinute !== null && !row.continues?.after,
    marks: row.marks.map((m, n) => {
      const markLeft = Math.max(0, m.minute * perMinute);
      return { left: markLeft, text: m.text, endsAtEdge: markLeft + RATE_GAP + m.text.length * RATE_CHARACTER_ROOM > gridWidth, line: lines[n] };
    }),
  };
}
