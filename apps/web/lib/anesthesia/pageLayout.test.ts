// lib/anesthesia/pageLayout.test.ts
// Where the page's marks sit, and how a long page is cut for paper. The page itself comes from
// buildPage() in @firstline/shared/anesthesia; nothing here may change what is on it.
import { describe, expect, test } from "bun:test";
import { GRAPH_LINES, buildPage, graphY } from "@firstline/shared/anesthesia";
import { at, dose, event, reading, record } from "@firstline/shared/anesthesia/testing";
import { PRINT_MIN_PT } from "@firstline/shared/theme";
import {
  SHEET_HEIGHT,
  SMALLEST_SHEET_SCALE,
  SHEET_SMALLEST_PT,
  columnWidthFor,
  graphLines,
  graphMarks,
  graphYpx,
  pageStretches,
  pressurePath,
  sheetScale,
} from "./pageLayout";

describe("the graph", () => {
  test("a height in pixels is the shared scale, with room kept above and below", () => {
    for (const value of [20, 60, 118, 200]) {
      const shared = graphY(value);
      expect(graphYpx(value, 230, 10)).toEqual({ y: 10 + shared.y * 210, offScale: false });
    }
    expect(graphYpx(200, 230, 10).y).toBe(10);
    expect(graphYpx(20, 230, 10).y).toBe(220);
  });

  test("a value beyond the scale is pinned to the edge and says so", () => {
    expect(graphYpx(230, 230, 10)).toEqual({ y: 10, offScale: true });
    expect(graphYpx(5, 230, 10)).toEqual({ y: 220, offScale: true });
  });

  test("lines at every 20 from 20 to 200, every second one stronger", () => {
    const lines = graphLines(230, 10);
    expect(lines.map((l) => l.value)).toEqual([...GRAPH_LINES]);
    expect(lines.filter((l) => l.strong).map((l) => l.value)).toEqual([40, 80, 120, 160, 200]);
  });

  test("marks sit at their minute and value: systolic, diastolic, pulse", () => {
    const page = buildPage(
      record({ events: [event("anesthesia_start", "14:00")], readings: [reading("14:10", { systolic: 120, diastolic: 80, pulse: 60 })] }),
      at("14:30"),
    );
    const marks = graphMarks(page.points, { columnWidth: 50, height: 230, pad: 10 });
    expect(marks.map((m) => m.kind)).toEqual(["systolic", "diastolic", "pulse"]);
    // 10 minutes into the page, 5 minutes a column, 50 px a column.
    for (const m of marks) expect(m.x).toBe(100);
    expect(marks[0].y).toBe(graphYpx(120, 230, 10).y);
    expect(marks[1].y).toBe(graphYpx(80, 230, 10).y);
    expect(marks[2].value).toBe(60);
    // Systolic above diastolic on the page.
    expect(marks[0].y).toBeLessThan(marks[1].y);
  });

  test("a reading with a number missing draws only what was typed", () => {
    const page = buildPage(
      record({ events: [event("anesthesia_start", "14:00")], readings: [reading("14:05", { systolic: null, diastolic: null, pulse: 71 })] }),
      at("14:30"),
    );
    const marks = graphMarks(page.points, { columnWidth: 50, height: 230, pad: 10 });
    expect(marks.map((m) => m.kind)).toEqual(["pulse"]);
  });

  test("an off-scale mark keeps its number", () => {
    const page = buildPage(
      record({ events: [event("anesthesia_start", "14:00")], readings: [reading("14:05", { systolic: 230, diastolic: 15, pulse: 64 })] }),
      at("14:30"),
    );
    const marks = graphMarks(page.points, { columnWidth: 50, height: 230, pad: 10 });
    expect(marks.find((m) => m.kind === "systolic")).toMatchObject({ value: 230, offScale: true, y: 10 });
    expect(marks.find((m) => m.kind === "diastolic")).toMatchObject({ value: 15, offScale: true, y: 220 });
    expect(marks.find((m) => m.kind === "pulse")?.offScale).toBe(false);
  });

  test("the systolic mark opens upward (∨), the diastolic downward (∧)", () => {
    expect(pressurePath({ kind: "systolic", x: 10, y: 50 }, 4)).toBe("M 6 46 L 10 50 L 14 46");
    expect(pressurePath({ kind: "diastolic", x: 10, y: 50 }, 4)).toBe("M 6 54 L 10 50 L 14 54");
  });
});

describe("the page on paper", () => {
  const long = () =>
    buildPage(
      record({
        events: [event("anesthesia_start", "14:00"), event("incision", "14:20"), event("anesthesia_end", "16:40")],
        doses: [dose("Madeupcaine", 50, "mg", "14:05"), dose("Madeupcaine", 20, "mg", "16:10")],
        readings: [reading("14:00"), reading("15:55"), reading("16:35")],
      }),
      at("16:40"),
    );

  test("a short page is one stretch, untouched", () => {
    const page = buildPage(record({ events: [event("anesthesia_start", "14:00")] }), at("14:20"));
    const parts = pageStretches(page, 30);
    expect(parts).toHaveLength(1);
    expect(parts[0].page).toBe(page);
  });

  test("a long page is cut into stretches that together hold every column once", () => {
    const page = long();
    const parts = pageStretches(page, 12);
    expect(parts.length).toBe(Math.ceil(page.columns.length / 12));
    expect(parts.flatMap((p) => p.page.columns.map((c) => c.label))).toEqual(page.columns.map((c) => c.label));
    for (const p of parts) {
      expect(p.page.columns.length).toBeLessThanOrEqual(12);
      expect(p.page.columns.map((c) => c.index)).toEqual(p.page.columns.map((_, i) => i));
      for (const r of [...p.page.drugRows, ...p.page.numberRows, ...p.page.fluidRows]) expect(r.cells).toHaveLength(p.page.columns.length);
      expect(p.page.eventCells).toHaveLength(p.page.columns.length);
      expect(p.label).toBe(`${p.page.columns[0].label} to ${p.page.columns[p.page.columns.length - 1].label}`);
    }
  });

  test("nothing is lost or doubled: every cell, point and event lands in exactly one stretch", () => {
    const page = long();
    const parts = pageStretches(page, 12);
    for (let r = 0; r < page.drugRows.length; r++) {
      expect(parts.flatMap((p) => p.page.drugRows[r].cells)).toEqual(page.drugRows[r].cells);
    }
    expect(parts.reduce((n, p) => n + p.page.points.length, 0)).toBe(page.points.length);
    expect(parts.reduce((n, p) => n + p.page.events.length, 0)).toBe(page.events.length);
    for (const p of parts) {
      for (const point of p.page.points) {
        expect(point.minute).toBeGreaterThanOrEqual(0);
        expect(point.minute).toBeLessThan(p.page.columns.length * 5);
      }
    }
  });

  test("totals stay those of the whole case on every stretch", () => {
    const page = long();
    for (const p of pageStretches(page, 12)) {
      expect(p.page.drugRows.map((r) => r.total)).toEqual(page.drugRows.map((r) => r.total));
    }
  });

  test("columns are as wide as the room allows and never narrower than the least", () => {
    expect(columnWidthFor(10, 800, 26)).toBe(80);
    expect(columnWidthFor(100, 800, 26)).toBe(26);
    expect(columnWidthFor(0, 800, 26)).toBe(26);
  });
});

describe("one sheet of paper", () => {
  test("a sheet that fits is drawn as it is", () => {
    expect(sheetScale(0)).toBe(1);
    expect(sheetScale(SHEET_HEIGHT)).toBe(1);
    expect(sheetScale(Number.NaN)).toBe(1);
  });

  test("a longer one is drawn just small enough to fit, never larger than the room", () => {
    for (const height of [SHEET_HEIGHT + 1, 750, 790, 815]) {
      const scale = sheetScale(height);
      expect(scale).toBeLessThan(1);
      expect(height * scale).toBeLessThanOrEqual(SHEET_HEIGHT);
      // Not smaller than it has to be: one more hundredth would no longer fit.
      expect(height * (scale + 0.01)).toBeGreaterThan(SHEET_HEIGHT);
    }
  });

  test("it stops shrinking where the text would become too small to read", () => {
    expect(sheetScale(5000)).toBe(SMALLEST_SHEET_SCALE);
    expect(sheetScale(SHEET_HEIGHT / SMALLEST_SHEET_SCALE + 50)).toBe(SMALLEST_SHEET_SCALE);
  });

  test("at the smallest scale nothing on paper is under 7 pt (print roles, Q13)", () => {
    expect(SHEET_SMALLEST_PT).toBe(8);
    expect(SMALLEST_SHEET_SCALE).toBe(0.875);
    expect(SHEET_SMALLEST_PT * SMALLEST_SHEET_SCALE).toBeGreaterThanOrEqual(PRINT_MIN_PT);
  });
});
