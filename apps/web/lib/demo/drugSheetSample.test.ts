// The demo's six rows of a drugs sheet (lib/demo/drugSheetSample.ts): names of the built-in
// list only, nothing that reads as a dose, and rows the sheet's own reader would take.
import { describe, expect, test } from "bun:test";
import { DRUG_LIST, DRUG_SHEET_LIMITS, SHEET_UNITS, validateDrugSheetSave } from "@firstline/shared/anesthesia";
import { DRUG_SHEET_SAMPLE, drugSheetSample } from "./drugSheetSample";

const MISSION = "00000000-0000-4000-8000-0000000000aa";
const NOW = new Date("2027-01-02T12:00:00.000Z");
const made = () => {
  const seen = new Map<string, number>();
  return drugSheetSample({
    id: (table, key) => {
      const n = (seen.get(`${table}:${key}`) ?? 0) + 1;
      seen.set(`${table}:${key}`, n);
      return `${table}:${key}:${n}`;
    },
    now: NOW,
    lead: { id: "00000000-0000-4000-8000-0000000000bb", name: "Made-up Lead" },
    missionId: MISSION,
  });
};

describe("the demo's drugs sheet rows", () => {
  const { rows, changes } = made();

  test("six rows on one mission, each a name of the built-in drug list with its key and no strength", () => {
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map((r) => r.name)).size).toBe(6);
    for (const row of rows) {
      const drug = DRUG_LIST.find((d) => d.key === row.drugKey);
      expect({ key: row.drugKey, name: row.name, strength: row.strength, mission: row.missionId, scope: row.scopeKey }).toEqual({
        key: drug?.key ?? "not in the built-in list",
        name: drug?.name ?? "",
        strength: null,
        mission: MISSION,
        scope: MISSION,
      });
      // No space of its own: the seed's rows are the ones every visitor's copy is made from.
      expect(row.demoSpace ?? null).toBeNull();
    }
  });

  test("on site is yes, no and not known; two are ticked needed; one has a short note in plain words", () => {
    expect([...new Set(rows.map((r) => r.onSite))].sort()).toEqual(["no", "not_known", "yes"]);
    expect(rows.filter((r) => r.needed).length).toBe(2);
    const notes = rows.flatMap((r) => [r.amountNote, r.neededNote, r.note]).filter((n): n is string => !!n);
    expect(notes).toEqual(["in the theatre cupboard"]);
    for (const note of notes) {
      expect(note.length).toBeLessThanOrEqual(DRUG_SHEET_LIMITS.amountNote);
      // A note in words: no digit, so nothing in it can be read as an amount or a dose.
      expect(note).not.toMatch(/[0-9]/);
    }
  });

  test("two rows count containers in a unit of the draft list: one where needed is the larger, one where the two are the same; the others have no number", () => {
    const counted = rows.filter((r) => r.amount != null || r.neededAmount != null);
    expect(counted.map((r) => [r.drugKey, r.amountUnit, r.amount, r.neededAmount])).toEqual([
      ["ketamine", "vials", 20, 40],
      ["bupivacaine_heavy", "ampoules", 30, 30],
    ]);
    for (const row of counted) {
      // A count of containers: a unit of the sheet's own list, on site "yes", ticked needed, whole numbers.
      expect((SHEET_UNITS as readonly string[]).includes(row.amountUnit ?? "")).toBe(true);
      expect({ onSite: row.onSite, needed: row.needed }).toEqual({ onSite: "yes", needed: true });
      for (const n of [row.amount, row.neededAmount]) expect(Number.isInteger(n)).toBe(true);
    }
    for (const row of rows.filter((r) => !counted.includes(r))) expect({ unit: row.amountUnit ?? null, amount: row.amount ?? null, needed: row.neededAmount ?? null }).toEqual({ unit: null, amount: null, needed: null });
    // The row with a note keeps its note and no number.
    expect(rows.find((r) => r.amountNote)).toMatchObject({ drugKey: "lidocaine", amount: null, neededAmount: null });
    // The history has each number with its unit, and nothing the app worked out.
    const numbered = changes.filter((c) => (c.after as { unit?: string }).unit);
    expect(numbered.map((c) => [c.part, (c.after as { unit: string }).unit])).toEqual([["on_site", "vials"], ["needed", "vials"], ["on_site", "ampoules"], ["needed", "ampoules"]]);
    expect(JSON.stringify({ rows, changes })).not.toMatch(/short|enough|total|difference/i);
  });

  test("nothing reads as a dose, a rate or a regimen, and no row names a patient or a case", () => {
    const text = JSON.stringify({ rows, changes });
    expect(text).not.toMatch(/\b(mg|mcg|ml|kg|per hour|\/h|\/kg|dose|rate|regimen|bolus|infusion)\b/i);
    expect(text).not.toMatch(/patient|case/i);
    for (const row of rows) expect(Object.keys(row).filter((k) => /patient|case/i.test(k))).toEqual([]);
  });

  test("a value has who typed it and when, and a part nobody typed has neither", () => {
    for (const row of rows) {
      expect({ name: row.name, by: row.onSiteByName !== null, at: row.onSiteAt !== null }).toEqual({ name: row.name, by: row.onSite !== "not_known", at: row.onSite !== "not_known" });
      expect({ name: row.name, by: row.neededByName !== null, at: row.neededAt !== null }).toEqual({ name: row.name, by: row.needed === true, at: row.needed === true });
      for (const at of [row.onSiteAt, row.neededAt, row.createdAt, row.updatedAt]) {
        if (at) expect((at as Date).getTime()).toBeLessThanOrEqual(NOW.getTime());
      }
    }
  });

  test("the sheet's own reader takes every row as typed", () => {
    for (const row of rows) {
      const typedAt = NOW.toISOString();
      const read = validateDrugSheetSave({
        add: { drugKey: row.drugKey, name: row.name, strength: row.strength },
        onSite: { onSite: row.onSite, amount: row.amount, amountNote: row.amountNote, unit: row.amountUnit, typedAt },
        needed: { needed: row.needed, neededAmount: row.neededAmount, neededNote: row.neededNote, unit: row.amountUnit, typedAt },
        rest: { amountUnit: row.amountUnit, note: row.note, typedAt },
      });
      expect({ name: row.name, ok: read.ok }).toEqual({ name: row.name, ok: true });
    }
  });

  test("the history has one line for each row added and one for each part that was typed, every one kept", () => {
    // Six rows added, and the unit chosen on the two rows that count.
    expect(changes.filter((c) => c.part === "row")).toHaveLength(8);
    expect(changes.filter((c) => c.part === "row" && (c.after as { amountUnit?: string }).amountUnit).map((c) => (c.after as { amountUnit: string }).amountUnit)).toEqual(["vials", "ampoules"]);
    expect(changes.filter((c) => c.part === "on_site")).toHaveLength(rows.filter((r) => r.onSite !== "not_known").length);
    expect(changes.filter((c) => c.part === "needed")).toHaveLength(2);
    const rowIds = new Set(rows.map((r) => r.id));
    for (const c of changes) {
      expect(rowIds.has(c.rowId)).toBe(true);
      expect({ kept: c.kept, via: c.via, by: c.byName }).toEqual({ kept: true, via: "web", by: "Made-up Lead" });
    }
    expect(new Set(changes.map((c) => c.id)).size).toBe(changes.length);
  });

  test("a second seeding asks for the same ids in the same order", () => {
    const again = made();
    expect(again.rows.map((r) => r.id)).toEqual(rows.map((r) => r.id));
    expect(again.changes.map((c) => c.id)).toEqual(changes.map((c) => c.id));
    expect(DRUG_SHEET_SAMPLE.map((s) => s.key)).toEqual(rows.map((r) => r.drugKey));
  });
});
