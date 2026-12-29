// The Theatre list on a phone-width browser (390 px): the page itself never scrolls sideways.
// The day bar (arrows, Today, Tomorrow, the date field and its word) was one row that did not
// wrap, 436 px wide, so the whole page became 453 px wide on a 390 px screen. It wraps now, and
// the room columns (Day) and day columns (Week) scroll sideways inside their own area.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ViewAndDay } from "./ListControls";

const dayBar = (view: "day" | "week" | "month") => {
  const html = renderToStaticMarkup(
    React.createElement(ViewAndDay, { view, onView: () => {}, day: "2026-12-29", today: "2026-12-29", onDay: () => {} }),
  );
  const start = html.indexOf("<div data-day-bar");
  expect(start).toBeGreaterThan(-1);
  return html.slice(start);
};

describe("the Theatre list on a phone-width screen", () => {
  for (const view of ["day", "week", "month"] as const) {
    test(`${view}: the day bar wraps, with the arrows and Today kept together`, () => {
      const bar = dayBar(view);
      const own = bar.slice(0, bar.indexOf(">"));
      expect(own).toContain("flex-wrap");
      expect(own).toContain("min-w-0");
      expect(own).toContain("max-w-full");
      // Two groups: [‹ Today (Tomorrow) ›] and [date field, word], so a wrap moves the date field.
      const groups = bar.split('<div class="flex items-center gap-');
      expect(groups.length).toBeGreaterThanOrEqual(3);
      expect(groups[1]).toContain("Today");
      expect(groups[1]).toContain('aria-label="Later"');
      expect(groups[1]).not.toContain('type="date"');
      expect(groups[2]).toContain('type="date"');
    });
  }

  test("room columns and week days scroll inside their own area", () => {
    const day = readFileSync(join(import.meta.dir, "DayBoard.tsx"), "utf8");
    const week = readFileSync(join(import.meta.dir, "WeekBoard.tsx"), "utf8");
    expect(day).toContain('<div className="overflow-x-auto pb-2">');
    expect(week).toMatch(/className="relative flex min-w-0 flex-1 gap-3 overflow-x-auto pb-2"/);
  });
});
