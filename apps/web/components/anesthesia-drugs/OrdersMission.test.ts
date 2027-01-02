// components/anesthesia-drugs/OrdersMission.test.ts
// The mission filter of the admin's medication orders and the column beside its medicines (phase
// DR6), read from their rendered text. Made-up names; nothing here is a drug or a dose.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { ANESTHESIA_BADGE_LABEL, ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import type { SheetHintRow } from "@/lib/anesthesia/ordersOfMissionShape";
import { OrderSheetCells, OrdersMissionBar, sheetHintWords } from "./OrdersMission";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const MISSION = "aaaaaaaa-0000-4000-8000-000000000001";
const missions = [
  { id: MISSION, name: "Made-up Mission" },
  { id: "aaaaaaaa-0000-4000-8000-000000000002", name: "Made-up Other Mission" },
];

const rows: SheetHintRow[] = [
  { id: "r1", name: "Testdrug One", strength: null, onSite: "yes" },
  { id: "r2", name: "Testdrug Two", strength: "5 per unit", onSite: "no" },
  { id: "r3", name: "Testdrug Two", strength: "9 per unit", onSite: "not_known" },
  { id: "r4", name: "Testdrug Four", strength: null, onSite: "no" },
  { id: "r5", name: "Testdrug Five", strength: null, onSite: "not_known" },
  { id: "r6", name: "Testdrug Six", strength: "7 per unit", onSite: "yes" },
];

const withRecord = (on: boolean, child: React.ReactElement) =>
  React.createElement(OrgProvider, { profile: { ...DEFAULT_ORG_PROFILE, betaFeatures: on ? [ANESTHESIA_RECORD_FEATURE] : [] }, children: child });
const meds = (...names: unknown[]) => names.map((medication) => ({ medication }));
const cells = (medications: unknown, on = true, sheet: readonly SheetHintRow[] = rows) =>
  renderToStaticMarkup(withRecord(on, React.createElement(OrderSheetCells, { medications: medications as never, rows: sheet })));
/** The lines of a cell, one per medicine, as text. An empty line is "". */
const lines = (html: string) => [...html.matchAll(/<div class="text-sm">([\s\S]*?)(?:<hr[^>]*>)?<\/div>/g)].map((m) => text(m[1]).replace(/\u00a0/g, ""));
const bar = (missionId: string | null, on = true) =>
  renderToStaticMarkup(withRecord(on, React.createElement(OrdersMissionBar, { on, missionId, pick: () => {}, missions })));

describe("the column beside an order's medicines", () => {
  test("the six wordings, word for word: the sheet's word about on site, with the strength as typed", () => {
    expect(rows.map(sheetHintWords)).toEqual(["On site", "5 per unit: not on site", "9 per unit: not known", "Not on site", "Not known", "7 per unit: on site"]);
  });

  test("a medicine of exactly a row's name gets that row's word", () => {
    expect(lines(cells(meds("Testdrug One")))).toEqual(["On site"]);
    expect(lines(cells(meds("Testdrug Four")))).toEqual(["Not on site"]);
    expect(lines(cells(meds("Testdrug Five")))).toEqual(["Not known"]);
  });

  test("one line per medicine, in the order's own order; a medicine with no row of its name keeps an empty line", () => {
    const html = cells(meds("Testdrug Seven", "Testdrug One", "testdrug one", "Testdrug Four"));
    expect(lines(html)).toEqual(["", "On site", "", "Not on site"]);
    // Drawn as the table's other medication columns: a stack, with a rule between two medicines.
    expect(html).toMatch(/^<div class="space-y-1" data-order-sheet-cells="true">/);
    expect(html.match(/<hr class="border-border my-1"\/>/g)).toHaveLength(3);
    // An empty line still takes its place, so the lines below it stay beside their medicines.
    expect(html).toContain('<div class="text-sm">\u00a0<hr');
  });

  test("the cell mirrors the stack the Medicine Name column draws", () => {
    const view = readFileSync(join(import.meta.dir, "../adminDashboard/sections/med-orders/MedOrdersView.tsx"), "utf8");
    const name = view.slice(view.indexOf('key: "medications-name"'), view.indexOf('key: "medications-dosage"'));
    expect(name).toContain('<div className="space-y-1">');
    expect(name).toContain('className="text-sm"');
    expect(name).toContain('<hr className="border-border my-1" />');
  });

  test("a drug kept in two strengths has both on its line, and nothing is said about both together", () => {
    const html = cells(meds("Testdrug Two"));
    expect(html.match(/data-order-sheet-hint=/g)).toHaveLength(2);
    expect(lines(html)).toEqual(["5 per unit: not on site · 9 per unit: not known"]);
  });

  test("another spelling, other capitals, a part of a name: an empty line and no word", () => {
    for (const typed of ["testdrug one", "Testdrug", "Testdrug One 5 per unit", "Testdrug Seven", "", null]) {
      const html = cells(meds(typed));
      expect({ typed, lines: lines(html), words: html.includes("data-order-sheet-hint") }).toEqual({ typed, lines: [""], words: false });
    }
  });

  test("no sheet read (none picked, refused, or empty): every line is empty", () => {
    expect(lines(cells(meds("Testdrug One", "Testdrug Four"), true, []))).toEqual(["", ""]);
  });

  test("an order with no medicine draws nothing", () => {
    expect(cells([])).toBe("");
    expect(cells(null)).toBe("");
  });

  test("with the anesthesia record off nothing is drawn, whatever it was handed", () => {
    expect(cells(meds("Testdrug One"), false)).toBe("");
  });

  test("the words are plain text in the table's own type: no colour, no icon and no number come with a value", () => {
    const drawn = cells(rows.map((r) => ({ medication: r.name })));
    expect(drawn).not.toMatch(/text-(success|warning|destructive|muted|red|green|amber|yellow|orange)|bg-(success|warning|destructive|red|green|amber|yellow|orange)|font-(bold|semibold)/);
    expect(drawn).not.toContain("<svg");
    // One class for every line, whatever was said about on site: only the words change.
    expect(new Set([...drawn.matchAll(/class="([^"]*)"/g)].map((m) => m[1]))).toEqual(new Set(["space-y-1", "text-sm", "border-border my-1"]));
    expect(drawn.match(/<span data-order-sheet-hint="(yes|no|not_known)">/g)).toHaveLength(drawn.match(/<span/g)!.length);
  });
});

describe("the filter above the orders", () => {
  test("with the anesthesia record off nothing is drawn", () => {
    expect(bar(null, false)).toBe("");
    expect(bar(MISSION, false)).toBe("");
  });

  test("no mission picked: every mission to pick from, All missions chosen, the In review mark, and no link", () => {
    const html = bar(null);
    const shown = text(html);
    expect(shown).toBe(`Mission All missions Made-up Mission Made-up Other Mission ${ANESTHESIA_BADGE_LABEL}`);
    expect(ANESTHESIA_BADGE_LABEL).toBe("In review");
    expect(html).toMatch(/<option value="" selected="">All missions<\/option>/);
    expect(html).not.toContain("data-drug-sheet-link");
    expect(html).not.toContain("data-orders-mission-sentence");
  });

  test("a mission picked: it is the chosen one, the sentence is there, and the link opens that mission's Drugs page", () => {
    const html = bar(MISSION);
    expect(html).toMatch(new RegExp(`<option value="${MISSION}" selected="">Made-up Mission</option>`));
    expect(html).toContain(`href="/anesthesia-drugs/${MISSION}"`);
    expect(text(html)).toContain("Drugs on this mission");
    expect(text(html)).toContain(
      "Only the orders of this mission's patients. The column On this mission's sheet says what the mission's drugs sheet holds for a row of exactly the medicine's name. Another spelling leaves it empty.",
    );
    expect(html.match(/data-orders-mission-sentence/g)).toHaveLength(1);
  });

  test("the words Beta and (beta) are nowhere", () => {
    expect(bar(MISSION) + bar(null)).not.toMatch(/beta\b(?!-)/i);
  });
});

describe("the hook", () => {
  test("the hook hands the view a mission only while the record is on and the admin's list holds it", () => {
    const hook = readFileSync(join(import.meta.dir, "OrdersMission.tsx"), "utf8");
    expect(hook).toContain("const picked = on && listed ? missionId : null;");
    expect(hook).toContain("rows: picked && sheet?.missionId === picked ? sheet.rows : NO_ROWS,");
    // Every effect that asks the server stops first when the record is off.
    expect(hook.match(/if \(!on( \|\| !missionId)?\) return;/g)).toHaveLength(2);
  });
});
