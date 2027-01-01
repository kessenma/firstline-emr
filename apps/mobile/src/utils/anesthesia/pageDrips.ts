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
// Pure: no React Native imports. Tested in __tests__/pageDrips.test.ts.
import { COLUMN_MIN, type PageDripRow } from '@firstline/shared/anesthesia';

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
   * page's right edge from there, so they are written to end at the edge, whole.
   */
  marks: { left: number; text: string; endsAtEdge: boolean }[];
}

/** Room one character of a rate is given when asking whether the words fit (grid text, at its largest). */
export const RATE_CHARACTER_ROOM = 8;
/** The gap between the place a rate was set and its first character. */
export const RATE_GAP = 3;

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
  return {
    left,
    width: right - left,
    startCap: row.fromMinute !== null && !row.continues?.before,
    stopCap: row.toMinute !== null && !row.continues?.after,
    marks: row.marks.map((m) => {
      const markLeft = Math.max(0, m.minute * perMinute);
      return { left: markLeft, text: m.text, endsAtEdge: markLeft + RATE_GAP + m.text.length * RATE_CHARACTER_ROOM > gridWidth };
    }),
  };
}
