// lib/anesthesia/pageLayout.ts
// Where things sit when the page (the paper record's layout) is drawn on the web: the pixel
// positions of the graph's marks and lines, and the page cut into stretches of columns for
// printing. Pure geometry: what is on the page comes from buildPage() in
// @firstline/shared/anesthesia, and nothing here changes or judges a value.

import {
  COLUMN_MIN,
  GRAPH_LINES,
  graphY,
  type GraphPoint,
  type PageDripRow,
  type PageEvent,
  type PageModel,
  type PageRow,
} from "@firstline/shared/anesthesia";
import { printRoles, smallestScaleFor } from "@firstline/shared/theme";

/** A value's height in a graph `height` pixels tall, with `pad` kept free above and below. */
export function graphYpx(value: number, height: number, pad: number): { y: number; offScale: boolean } {
  const { y, offScale } = graphY(value);
  return { y: pad + y * (height - 2 * pad), offScale };
}

export interface GraphLine {
  value: number;
  y: number;
  /** Every second line (20, 60, 100, …) is drawn stronger and carries its number. */
  strong: boolean;
}

export function graphLines(height: number, pad: number): GraphLine[] {
  return GRAPH_LINES.map((value) => ({ value, y: graphYpx(value, height, pad).y, strong: value % 40 === 0 }));
}

export type MarkKind = "systolic" | "diastolic" | "pulse";

export interface GraphMark {
  kind: MarkKind;
  x: number;
  y: number;
  value: number;
  /** Beyond the scale: pinned to the edge, and the number is written beside the mark. */
  offScale: boolean;
}

/** The paper chart's marks: systolic ∨, diastolic ∧, pulse ●, each at its minute and value. */
export function graphMarks(
  points: readonly GraphPoint[],
  layout: { columnWidth: number; height: number; pad: number },
): GraphMark[] {
  const pxPerMinute = layout.columnWidth / COLUMN_MIN;
  const marks: GraphMark[] = [];
  for (const p of points) {
    const x = p.minute * pxPerMinute;
    const add = (kind: MarkKind, value: number | null) => {
      if (value === null) return;
      const { y, offScale } = graphYpx(value, layout.height, layout.pad);
      marks.push({ kind, x, y, value, offScale });
    };
    add("systolic", p.systolic);
    add("diastolic", p.diastolic);
    add("pulse", p.pulse);
  }
  return marks;
}

/** The ∨ or ∧ of a pressure mark as an SVG path. */
export function pressurePath(mark: Pick<GraphMark, "kind" | "x" | "y">, size: number): string {
  const dy = mark.kind === "systolic" ? -size : size;
  return `M ${mark.x - size} ${mark.y + dy} L ${mark.x} ${mark.y} L ${mark.x + size} ${mark.y + dy}`;
}

/** As wide as the room allows, never narrower than `min`. */
export function columnWidthFor(count: number, room: number, min: number): number {
  return Math.max(min, count > 0 ? Math.floor(room / count) : min);
}

/** A stretch of the page: some of its columns, with every row cut to match. */
export interface PageStretch {
  page: PageModel;
  /** "14:00 to 16:55" */
  label: string;
}

const cut = (row: PageRow, from: number, to: number): PageRow => ({ ...row, cells: row.cells.slice(from, to) });

/**
 * A drip's row cut to one stretch of the page: the part of its bar that falls in the stretch,
 * with the rates set there. A bar that began before the stretch or runs on past it says so, and
 * a drip that does not reach the stretch keeps its row, empty, so every stretch has the same
 * rows and the same totals at the right.
 */
export function cutDripRow(row: PageDripRow, fromMinute: number, toMinute: number): PageDripRow {
  const length = toMinute - fromMinute;
  const start = row.fromMinute ?? row.marks[0]?.minute ?? row.toMinute ?? 0;
  const end = row.toMinute ?? Number.POSITIVE_INFINITY;
  const marks = row.marks.filter((m) => m.minute >= fromMinute && m.minute < toMinute).map((m) => ({ ...m, minute: m.minute - fromMinute }));
  if (end < fromMinute || start >= toMinute) {
    // Not in this stretch: nothing is drawn (no length, and no end of its own).
    return { ...row, fromMinute: 0, toMinute: 0, marks: [], continues: { before: true, after: true } };
  }
  return {
    ...row,
    fromMinute: Math.max(0, start - fromMinute),
    toMinute: end >= toMinute ? (row.toMinute === null ? null : length) : end - fromMinute,
    marks,
    // A start that is not on the record is no start to mark either.
    continues: { before: start < fromMinute || row.fromMinute === null, after: end >= toMinute },
  };
}

/**
 * The page cut into stretches of at most `maxColumns` columns, for a sheet of paper. Totals
 * stay those of the whole case on every stretch, as the right-hand column of the paper form.
 */
export function pageStretches(page: PageModel, maxColumns: number): PageStretch[] {
  const count = page.columns.length;
  const size = Math.max(1, Math.floor(maxColumns));
  if (count <= size) {
    return [{ page, label: stretchLabel(page) }];
  }
  const out: PageStretch[] = [];
  for (let from = 0; from < count; from += size) {
    const to = Math.min(count, from + size);
    const fromMinute = from * COLUMN_MIN;
    const toMinute = to * COLUMN_MIN;
    const inside = <T extends { minute: number }>(items: readonly T[]): T[] =>
      items.filter((i) => i.minute >= fromMinute && i.minute < toMinute).map((i) => ({ ...i, minute: i.minute - fromMinute }));
    const part: PageModel = {
      columns: page.columns.slice(from, to).map((c, index) => ({ ...c, index })),
      drugRows: page.drugRows.map((r) => cut(r, from, to)),
      fluidRows: page.fluidRows.map((r) => cut(r, from, to)),
      numberRows: page.numberRows.map((r) => cut(r, from, to)),
      points: inside(page.points),
      events: inside<PageEvent>(page.events),
      eventCells: page.eventCells.slice(from, to),
      ...(page.dripRows ? { dripRows: page.dripRows.map((r) => cutDripRow(r, fromMinute, toMinute)) } : {}),
    };
    out.push({ page: part, label: stretchLabel(part) });
  }
  return out;
}

function stretchLabel(page: PageModel): string {
  const first = page.columns[0]?.label ?? "";
  const last = page.columns[page.columns.length - 1]?.label ?? "";
  return first && last ? `${first} to ${last}` : "";
}

// --- One sheet of paper ---

/** The room on one sheet of A4 on its side inside the print margins, in CSS pixels. */
export const SHEET_WIDTH = 1030;
export const SHEET_HEIGHT = 716;
/** The smallest text on the printed sheet (labels, the key line, the footer), in points. */
export const SHEET_SMALLEST_PT = printRoles.label.fontSize;
/**
 * A longer record is drawn smaller to stay on one sheet, down to this; beyond it, it runs on
 * to a second page. Never so small that the smallest text goes under 7 pt (Q13): 7/8.
 */
export const SMALLEST_SHEET_SCALE = smallestScaleFor(SHEET_SMALLEST_PT);

/** How much smaller a sheet of this height must be drawn to fit one page (1 = as it is). */
export function sheetScale(height: number): number {
  if (!(height > SHEET_HEIGHT)) return 1;
  return Math.max(SMALLEST_SHEET_SCALE, Math.floor((SHEET_HEIGHT / height) * 100) / 100);
}
