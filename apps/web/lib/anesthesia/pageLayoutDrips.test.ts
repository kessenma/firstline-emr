// lib/anesthesia/pageLayoutDrips.test.ts
// The printed page with a drip row (round 2): how a drip's bar is cut when a long page is cut
// into stretches. The existing layout tests (pageLayout.test.ts) are untouched; a page without a
// drip is cut exactly as before.
import { describe, expect, test } from "bun:test";
import { buildPage } from "@firstline/shared/anesthesia";
import { at, dose, event, infusionStep, reading, record } from "@firstline/shared/anesthesia/testing";
import { cutDripRow, pageStretches } from "./pageLayout";

const rec = () =>
  record({
    events: [event("anesthesia_start", "14:00"), event("anesthesia_end", "16:40")],
    doses: [dose("Madeupcaine", 50, "mg", "14:05")],
    readings: [reading("14:00"), reading("16:35")],
  });

// One drip from 14:10 to 16:20 with a change at 15:30; one started at 16:00 and never stopped.
const steps = () => [
  infusionStep("start", "Madeupofol", "14:10", { id: "a", rate: 7, rateUnit: "ml/h" }),
  infusionStep("rate", "Madeupofol", "15:30", { id: "a2", infusionId: "a", rate: 11, rateUnit: "ml/h" }),
  infusionStep("stop", "Madeupofol", "16:20", { id: "a3", infusionId: "a", total: 13, totalUnit: "ml", totalSource: "typed" }),
  infusionStep("start", "Samplamine", "16:00", { id: "b", rate: 0.0125, rateUnit: "mcg/kg/min" }),
];

describe("a page with a drip row, cut for paper", () => {
  const page = buildPage(rec(), at("16:40"), steps());

  test("a page without a drip has no drip rows, cut or not", () => {
    const plain = buildPage(rec(), at("16:40"));
    expect("dripRows" in plain).toBe(false);
    for (const part of pageStretches(plain, 12)) expect("dripRows" in part.page).toBe(false);
  });

  test("a page that fits is one stretch, untouched, drip rows and all", () => {
    expect(pageStretches(page, 60)[0].page).toBe(page);
    expect(page.dripRows!.map((r) => [r.id, r.fromMinute, r.toMinute, r.total])).toEqual([
      ["a", 10, 140, "13 ml"],
      ["b", 120, null, ""],
    ]);
  });

  test("each stretch holds the part of the bar that falls in it, and says where it runs on", () => {
    // 33 columns from 14:00; stretches of 12 columns are 60 minutes each.
    const parts = pageStretches(page, 12).map((p) => p.page.dripRows!);
    expect(parts.map((rows) => rows[0]).map((r) => [r.fromMinute, r.toMinute, r.continues])).toEqual([
      [10, 60, { before: false, after: true }],
      [0, 60, { before: true, after: true }],
      [0, 20, { before: true, after: false }],
    ]);
    // The drip that started in the third hour is absent from the first two stretches: no length, no end of its own.
    expect(parts.map((rows) => rows[1]).map((r) => [r.fromMinute, r.toMinute, r.continues])).toEqual([
      [0, 0, { before: true, after: true }],
      [0, 0, { before: true, after: true }],
      [0, null, { before: false, after: true }],
    ]);
  });

  test("every rate lands in exactly one stretch, at its own minute there; the total is on every stretch", () => {
    const parts = pageStretches(page, 12).map((p) => p.page.dripRows![0]);
    expect(parts.map((r) => r.marks)).toEqual([[{ minute: 10, text: "7 ml/h" }], [{ minute: 30, text: "11 ml/h" }], []]);
    expect(parts.map((r) => r.total)).toEqual(["13 ml", "13 ml", "13 ml"]);
    expect(parts.map((r) => r.label)).toEqual(["Madeupofol drip", "Madeupofol drip", "Madeupofol drip"]);
  });

  test("a drip whose start is not on the record has no start to mark, in any stretch", () => {
    const orphan = { id: "x", label: "Madeupofol drip", fromMinute: null, toMinute: 70, marks: [], total: "no total" };
    expect(cutDripRow(orphan, 60, 120)).toMatchObject({ fromMinute: 10, toMinute: 10, continues: { before: true, after: false } });
    expect(cutDripRow(orphan, 0, 60)).toMatchObject({ fromMinute: 0, toMinute: 0, continues: { before: true, after: true } });
  });
});
