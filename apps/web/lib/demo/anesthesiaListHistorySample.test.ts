// apps/web/lib/demo/anesthesiaListHistorySample.test.ts
//
// The three lines a demo's History of the two lists starts with
// (anesthesiaListHistorySample.ts): plainly sample changes, one as an admin and two as the
// mission's lead, a name or a place in the list each, the same rows on every run, and nothing
// in them that reads as a dose.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DRUG_LIST, LIST_CHANGE_BY_AS, TEMPLATES, byAsWords, listChangeKind, listChangeWords, validateDrugInput, validateTemplateInput } from "@firstline/shared/anesthesia";
import { MISSION_ROLE_LABELS } from "@firstline/shared/my-cases";
import { SAMPLE_LIST_DRUG_KEY, SAMPLE_LIST_TEMPLATE_KEY, anesthesiaListHistorySample } from "./anesthesiaListHistorySample";
import { SEED_VERSION, seedId } from "./seed";

const NOW = new Date("2027-01-05T10:30:00.000Z");
const ADMIN = { id: seedId("users", "a-made-up-admin"), name: "Made-up Admin" };
const LEAD = { id: seedId("users", "a-made-up-lead"), name: "Made-up Lead" };
const MISSION = seedId("missions", "a-made-up-mission");
const sample = () => anesthesiaListHistorySample({ id: seedId, now: NOW, admin: ADMIN, lead: LEAD, missionId: MISSION });
type Row = Record<string, unknown>;
const changedKeys = (before: Row, after: Row) => Object.keys({ ...before, ...after }).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));

describe("the demo's seeded history of the two lists", () => {
  const lines = sample();

  test("three lines: one made as an admin, two as the mission's lead, who carries the mission", () => {
    expect(lines.map((l) => [l.list, l.byAs, l.byName, l.missionId ?? null])).toEqual([
      ["drug_list", "admin", "Made-up Admin", null],
      ["drug_list", "anesthesia_lead", "Made-up Lead", MISSION],
      ["case_templates", "anesthesia_lead", "Made-up Lead", MISSION],
    ]);
    expect(lines.map((l) => l.byId)).toEqual([ADMIN.id, LEAD.id, LEAD.id]);
    for (const l of lines) expect([...LIST_CHANGE_BY_AS]).toContain(l.byAs);
    // Both lists have a line, so neither History is empty.
    expect(new Set(lines.map((l) => l.list)).size).toBe(2);
  });

  test("each is a change of a name or of a place in the list, and nothing else", () => {
    expect(lines.map((l) => changedKeys(l.before as Row, l.after as Row))).toEqual([["position"], ["name"], ["position"]]);
    for (const l of lines) {
      expect(l.change).toBe("changed");
      expect(listChangeKind(l.before as Row, l.after as Row)).toBe("changed");
    }
  });

  test("what a person reads: plainly samples, in which capacity, and what changed", () => {
    expect(lines.map((l) => listChangeWords({ list: l.list, rowKey: l.rowKey, change: l.change, before: l.before as Row, after: l.after as Row }))).toEqual([
      { what: "Changed Sample drug (made-up)", details: ["Place in the list: 3 → 1"] },
      { what: "Changed Sample drug, renamed (made-up)", details: ["Name: Sample drug (made-up) → Sample drug, renamed (made-up)"] },
      { what: "Changed Sample template (made-up)", details: ["Place in the list: 2 → 1"] },
    ]);
    for (const l of lines) for (const row of [l.before as Row, l.after as Row]) expect(String(row.name)).toContain("(made-up)");
    expect(lines.map((l) => byAsWords(l.byAs))).toEqual(["as admin", `as ${MISSION_ROLE_LABELS.anesthesia_lead.label}`, `as ${MISSION_ROLE_LABELS.anesthesia_lead.label}`]);
  });

  test("the rows are made up: not a drug or a template of the built-in lists, by key or by name", () => {
    const builtInKeys = [...DRUG_LIST.map((d) => d.key), ...TEMPLATES.map((t) => t.key)];
    const builtInNames = [...DRUG_LIST.map((d) => d.name.toLowerCase()), ...TEMPLATES.map((t) => t.name.toLowerCase())];
    expect(builtInKeys).not.toContain(SAMPLE_LIST_DRUG_KEY);
    expect(builtInKeys).not.toContain(SAMPLE_LIST_TEMPLATE_KEY);
    for (const l of lines) {
      expect(builtInKeys).not.toContain(l.rowKey);
      for (const row of [l.before as Row, l.after as Row]) expect(builtInNames).not.toContain(String(row.name).toLowerCase());
    }
  });

  test("a line holds what the two lists hold and no more: no dose, no strength, no button, no number but the place", () => {
    const DRUG = ["key", "name", "strengths", "unit", "route", "drugClass", "controlled", "antibiotic", "active", "position"];
    const TEMPLATE = ["key", "name", "technique", "steps", "drugButtons", "reminders", "active", "position"];
    for (const l of lines) {
      for (const row of [l.before as Row, l.after as Row]) {
        expect(Object.keys(row)).toEqual(l.list === "drug_list" ? DRUG : TEMPLATE);
        const numbers = Object.entries(row).filter(([, v]) => typeof v === "number").map(([k]) => k);
        expect(numbers).toEqual(["position"]);
        if (l.list === "drug_list") expect(row.strengths).toEqual([]);
        else expect(row.drugButtons).toEqual([]);
        // No text in it holds a digit, so nothing reads as an amount.
        for (const value of Object.values(row)) if (typeof value === "string") expect(/\d/.test(value)).toBe(false);
      }
    }
  });

  test("each row is one the list's own route would take", () => {
    for (const l of lines) {
      for (const row of [l.before as Row, l.after as Row]) {
        const read = l.list === "drug_list" ? validateDrugInput({ id: null, ...row }) : validateTemplateInput({ id: null, ...row });
        expect({ list: l.list, ok: read.ok }).toEqual({ list: l.list, ok: true });
      }
    }
  });

  test("the lines follow one another: a line starts from what the line before it left", () => {
    expect(lines[1].before).toEqual(lines[0].after);
    const times = lines.map((l) => (l.at as Date).getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.map((time) => (NOW.getTime() - time) / 86_400_000)).toEqual([3, 2, 1]);
  });

  test("the same rows on every run, with seed ids", () => {
    const again = sample();
    expect(again.map((l) => l.id)).toEqual(lines.map((l) => l.id));
    expect(new Set(lines.map((l) => l.id)).size).toBe(3);
    for (const l of lines) expect(String(l.id)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  test("the file takes nothing from scripts, the environment or chance, and the seed's version moved with it", () => {
    const source = readFileSync(join(import.meta.dir, "anesthesiaListHistorySample.ts"), "utf8");
    const imports = [...source.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    expect(imports).toEqual(["@/db/schema"]);
    for (const banned of ["process.env", "randomUUID", "Math.random"]) expect(`${banned}: ${source.includes(banned)}`).toBe(`${banned}: false`);
    expect(SEED_VERSION >= "2026-12-29.5").toBe(true);
  });
});
