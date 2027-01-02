// components/anesthesia-drugs/OrdersMission.test.ts
// The mission filter of the admin's medication orders and the line under a medicine (phase
// DR6), read from their rendered text. Made-up names; nothing here is a drug or a dose.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { ANESTHESIA_BADGE_LABEL, ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import type { SheetHintRow } from "@/lib/anesthesia/ordersOfMissionShape";
import { OrderSheetHint, OrdersMissionBar, sheetHintWords } from "./OrdersMission";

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
const hint = (name: unknown, on = true, sheet: readonly SheetHintRow[] = rows) => renderToStaticMarkup(withRecord(on, React.createElement(OrderSheetHint, { name, rows: sheet })));
const bar = (missionId: string | null, on = true) =>
  renderToStaticMarkup(withRecord(on, React.createElement(OrdersMissionBar, { on, missionId, pick: () => {}, missions })));

describe("the line under a medicine", () => {
  test("the six sentences, word for word: the sheet's word about on site, with the strength as typed", () => {
    expect(rows.map(sheetHintWords)).toEqual([
      "On this mission's sheet: on site",
      "On this mission's sheet, 5 per unit: not on site",
      "On this mission's sheet, 9 per unit: not known",
      "On this mission's sheet: not on site",
      "On this mission's sheet: not known",
      "On this mission's sheet, 7 per unit: on site",
    ]);
  });

  test("a medicine of exactly a row's name gets that row's line", () => {
    expect(text(hint("Testdrug One"))).toBe("On this mission's sheet: on site");
    expect(text(hint("Testdrug Four"))).toBe("On this mission's sheet: not on site");
    expect(text(hint("Testdrug Five"))).toBe("On this mission's sheet: not known");
  });

  test("a drug kept in two strengths gets a line for each, and nothing is said about both together", () => {
    const html = hint("Testdrug Two");
    expect(html.match(/data-order-sheet-hint=/g)).toHaveLength(2);
    expect(text(html)).toBe("On this mission's sheet, 5 per unit: not on site On this mission's sheet, 9 per unit: not known");
  });

  test("another spelling, other capitals, a part of a name: no line at all", () => {
    for (const typed of ["testdrug one", "Testdrug", "Testdrug One 5 per unit", "Testdrug Seven", "", null]) expect({ typed, html: hint(typed) }).toEqual({ typed, html: "" });
  });

  test("no sheet read (none picked, refused, or empty): no line", () => {
    expect(hint("Testdrug One", true, [])).toBe("");
  });

  test("with the anesthesia record off nothing is drawn, whatever it was handed", () => {
    expect(hint("Testdrug One", false)).toBe("");
  });

  test("the line is plain muted text: no colour, no icon and no number come with a value", () => {
    const drawn = rows.map((r) => hint(r.name)).join("");
    expect(drawn).not.toMatch(/text-(success|warning|destructive|red|green|amber|yellow|orange)|bg-(success|warning|destructive|red|green|amber|yellow|orange)/);
    expect(drawn).not.toContain("<svg");
    // One class list for every value: what was said about on site changes the words only.
    const classes = new Set([...drawn.matchAll(/<div class="([^"]*)" data-order-sheet-hint/g)].map((m) => m[1]));
    expect(classes.size).toBe(1);
    expect([...classes][0]).toContain("text-muted-foreground");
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
      "Only the orders of this mission's patients. Under a medicine, a line says what this mission's drugs sheet holds for exactly that name. Another spelling shows no line.",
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
