import { describe, expect, test } from "bun:test";
import {
  legacyTextToItems,
  newItemsFromLegacyText,
  newLinesIn,
  splitLegacyText,
  summarize,
} from "./legacy";
import { NO_KNOWN_ALLERGIES, formatMrn } from "./constants";
import type { LegacyComparableItem } from "./types";
import { validateCreateListItems, validateUpdateListItem } from "./api";

const item = (
  kind: LegacyComparableItem["kind"],
  text: string,
  extra: Partial<LegacyComparableItem> = {},
): LegacyComparableItem => ({ kind, text, status: "active", ...extra });

describe("splitLegacyText", () => {
  test("splits on newlines and semicolons, trims, drops empties and duplicates", () => {
    expect(splitLegacyText("Asthma\n  Diabetes ;Hypertension\r\n\nAsthma")).toEqual([
      "Asthma",
      "Diabetes",
      "Hypertension",
    ]);
  });
  test("keeps commas inside an item", () => {
    expect(splitLegacyText("Metformin 500 mg, twice daily")).toEqual([
      "Metformin 500 mg, twice daily",
    ]);
  });
  test("empty and null", () => {
    expect(splitLegacyText("")).toEqual([]);
    expect(splitLegacyText(null)).toEqual([]);
    expect(splitLegacyText(" \n ; ")).toEqual([]);
  });
  test("duplicates differing only by case are both kept (exact duplicates only)", () => {
    expect(splitLegacyText("asthma\nAsthma")).toEqual(["asthma", "Asthma"]);
  });
});

describe("legacyTextToItems", () => {
  test("allergies sentinel becomes the no-known-allergies row", () => {
    const [nka] = legacyTextToItems("allergies", "No allergies");
    expect(nka.code).toBe(NO_KNOWN_ALLERGIES.code);
    expect(nka.codeSystem).toBe(NO_KNOWN_ALLERGIES.codeSystem);
    expect(nka.text).toBe("No known allergies");
    expect(legacyTextToItems("allergies", "none")[0].code).toBe(NO_KNOWN_ALLERGIES.code);
  });
  test("'None' outside allergies is plain text", () => {
    expect(legacyTextToItems("pmhx", "None")[0]).toMatchObject({ text: "None", code: null });
  });
  test("prev_meds become inactive medicines, current_meds active", () => {
    expect(legacyTextToItems("prev_meds", "Aspirin")[0]).toMatchObject({
      kind: "medication",
      status: "inactive",
    });
    expect(legacyTextToItems("current_meds", "Aspirin")[0]).toMatchObject({
      kind: "medication",
      status: "active",
    });
  });
});

describe("summarize", () => {
  test("one active item per line in creation order", () => {
    const items = [
      item("problem", "B", { createdAt: "2026-01-02T00:00:00Z" }),
      item("problem", "A", { createdAt: "2026-01-01T00:00:00Z" }),
      item("problem", "gone", { status: "entered_in_error" }),
      item("problem", "old", { status: "inactive" }),
      item("allergy", "Penicillin"),
    ];
    expect(summarize(items, "pmhx")).toBe("A\nB");
  });
  test("medicines split between current and previous", () => {
    const items = [item("medication", "Now"), item("medication", "Before", { status: "inactive" })];
    expect(summarize(items, "current_meds")).toBe("Now");
    expect(summarize(items, "prev_meds")).toBe("Before");
  });
  test("no-known-allergies shows as the old sentinel", () => {
    const [nka] = legacyTextToItems("allergies", "No allergies");
    expect(summarize([{ ...nka }], "allergies")).toBe("No allergies");
  });
  test("nothing gives null", () => {
    expect(summarize([], "famhx")).toBeNull();
  });
  test("round trip: text → items → summary keeps every line", () => {
    const text = "Asthma\nType 2 diabetes\nHypertension";
    const items = legacyTextToItems("pmhx", text).map((d, i) => ({
      ...d,
      createdAt: new Date(1000 + i),
    }));
    expect(summarize(items, "pmhx")).toBe(text);
  });
});

describe("newLinesIn (old phone bridge)", () => {
  const existing = [item("problem", "Asthma"), item("problem", "Type 2 diabetes")];
  test("stale text from an offline phone adds nothing and removes nothing", () => {
    expect(newLinesIn("Asthma", existing, "pmhx")).toEqual([]);
  });
  test("reordered lines are not new", () => {
    expect(newLinesIn("Type 2 diabetes\nAsthma", existing, "pmhx")).toEqual([]);
  });
  test("a line differing only by case or spacing is not new", () => {
    expect(newLinesIn("  asthma \nTYPE  2 diabetes", existing, "pmhx")).toEqual([]);
  });
  test("empty text adds nothing", () => {
    expect(newLinesIn("", existing, "pmhx")).toEqual([]);
    expect(newLinesIn(null, existing, "pmhx")).toEqual([]);
  });
  test("the same new line twice is added once", () => {
    expect(newLinesIn("Gout\ngout\nAsthma", existing, "pmhx")).toEqual(["Gout"]);
  });
  test("an item removed on the web is not brought back by stale text", () => {
    const withRemoved = [...existing, item("problem", "Migraine", { status: "entered_in_error" })];
    expect(newLinesIn("Asthma\nMigraine", withRemoved, "pmhx")).toEqual([]);
  });
  test("only items of the column's kind count", () => {
    expect(newLinesIn("Asthma", [item("allergy", "Asthma")], "pmhx")).toEqual(["Asthma"]);
  });
  test("'No allergies' matches the no-known-allergies row", () => {
    const [nka] = legacyTextToItems("allergies", "No allergies");
    expect(newLinesIn("No allergies", [nka], "allergies")).toEqual([]);
  });
  test("newItemsFromLegacyText builds drafts with the column's kind and status", () => {
    expect(newItemsFromLegacyText("prev_meds", "Aspirin", [])).toEqual([
      {
        kind: "medication",
        status: "inactive",
        text: "Aspirin",
        codeSystem: null,
        code: null,
        codeDisplay: null,
      },
    ]);
  });
});

describe("formatMrn", () => {
  test("pads to six digits", () => {
    expect(formatMrn(123)).toBe("000123");
    expect(formatMrn(1234567)).toBe("1234567");
    expect(formatMrn(null)).toBe("");
  });
});

describe("route validators", () => {
  test("create accepts a minimal item and a client id", () => {
    const r = validateCreateListItems({
      items: [{ kind: "problem", text: " Asthma ", id: "6f1c1d1e-3b1a-4a51-9a0e-1c2b3d4e5f60" }],
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.items[0]).toMatchObject({ kind: "problem", text: "Asthma" });
  });
  test("create refuses bad kind, empty text, bad date, wrong-kind field", () => {
    const r = validateCreateListItems({
      items: [
        { kind: "nope", text: "x" },
        { kind: "problem", text: "  " },
        { kind: "problem", text: "x", startDate: "2026-13-45" },
        { kind: "problem", text: "x", reaction: "rash" },
        { kind: "problem", text: "x", status: "entered_in_error" },
      ],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBe(5);
  });
  test("code needs its system", () => {
    const r = validateCreateListItems({ items: [{ kind: "problem", text: "x", code: "E11.9" }] });
    expect(r.ok).toBe(false);
  });
  test("update refuses kind change and accepts a status change", () => {
    expect(validateUpdateListItem({ kind: "allergy" }, "problem").ok).toBe(false);
    expect(validateUpdateListItem({ status: "inactive" }, "problem").ok).toBe(true);
    expect(validateUpdateListItem({}, "problem").ok).toBe(false);
  });
});
