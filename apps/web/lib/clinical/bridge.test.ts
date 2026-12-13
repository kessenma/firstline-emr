import { describe, expect, test } from "bun:test";
import {
  NO_KNOWN_ALLERGIES,
  summarize,
  type LegacyComparableItem,
} from "@firstline/shared/clinical";
import {
  hasLegacyText,
  pickLegacyFields,
  planLegacyItems,
  stripLegacyFields,
} from "./bridge";

const item = (
  kind: LegacyComparableItem["kind"],
  text: string,
  status: LegacyComparableItem["status"] = "active",
  createdAt = "2026-01-01T00:00:00Z",
): LegacyComparableItem => ({ kind, text, status, createdAt });

const nka: LegacyComparableItem = {
  kind: "allergy",
  text: NO_KNOWN_ALLERGIES.text,
  status: "active",
  code: NO_KNOWN_ALLERGIES.code,
  codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
};

describe("pickLegacyFields / stripLegacyFields", () => {
  test("reads camelCase and snake_case keys; ignores non-strings", () => {
    expect(
      pickLegacyFields({ pmhx: "Asthma", currentMeds: "Metformin", prev_meds: null, famhx: 3 }),
    ).toEqual({ pmhx: "Asthma", current_meds: "Metformin", prev_meds: null });
    expect(pickLegacyFields(null)).toEqual({});
  });

  test("strip removes all six fields and keeps the rest", () => {
    expect(
      stripLegacyFields({ firstName: "A", pmhx: "x", currentMeds: "y", current_meds: "z", bmi: 2 }),
    ).toEqual({ firstName: "A", bmi: 2 });
  });

  test("hasLegacyText is false for empty, blank or null fields", () => {
    expect(hasLegacyText({})).toBe(false);
    expect(hasLegacyText({ pmhx: "", allergies: "  ", famhx: null })).toBe(false);
    expect(hasLegacyText({ pmhx: "Asthma" })).toBe(true);
  });
});

describe("planLegacyItems (the old-field bridge)", () => {
  test("stale text from an offline phone adds nothing and removes nothing", () => {
    // Web since: added Hypertension, removed Gout. The phone still holds the old summary.
    const existing = [
      item("problem", "Asthma"),
      item("problem", "Gout", "entered_in_error"),
      item("problem", "Hypertension"),
    ];
    const plan = planLegacyItems({ pmhx: "Asthma\nGout" }, existing);
    expect(plan).toEqual([]);
    // The summary still lists the web item and not the removed one.
    expect(summarize(existing, "pmhx")).toBe("Asthma\nHypertension");
  });

  test("stale text plus one new line adds only the new line", () => {
    const existing = [item("problem", "Asthma"), item("problem", "Hypertension")];
    const plan = planLegacyItems({ pmhx: "Asthma\nType 2 diabetes" }, existing);
    expect(plan.map((p) => [p.column, p.kind, p.status, p.text])).toEqual([
      ["pmhx", "problem", "active", "Type 2 diabetes"],
    ]);
  });

  test("reordered lines add nothing", () => {
    const existing = [item("surgery", "Appendectomy"), item("surgery", "Knee arthroscopy")];
    expect(planLegacyItems({ pshx: "Knee arthroscopy\nAppendectomy" }, existing)).toEqual([]);
    expect(planLegacyItems({ pshx: "Knee arthroscopy; Appendectomy" }, existing)).toEqual([]);
  });

  test("a line that differs only by case or spacing adds nothing", () => {
    const existing = [item("medication", "Metformin 500 mg, twice daily")];
    expect(
      planLegacyItems({ current_meds: "  METFORMIN   500 mg,  twice daily " }, existing),
    ).toEqual([]);
  });

  test("empty text adds nothing (and never removes)", () => {
    const existing = [item("allergy", "Penicillin")];
    expect(planLegacyItems({ allergies: "" }, existing)).toEqual([]);
    expect(planLegacyItems({ allergies: null }, existing)).toEqual([]);
    expect(planLegacyItems({ allergies: " \n ; " }, existing)).toEqual([]);
  });

  test("the same line twice becomes one row", () => {
    expect(planLegacyItems({ famhx: "Diabetes (mother)\nDiabetes (mother)" }, [])).toHaveLength(1);
    expect(planLegacyItems({ famhx: "Diabetes (mother)\ndiabetes  (Mother)" }, [])).toHaveLength(1);
  });

  test("a medicine under both current and previous becomes one active row", () => {
    const plan = planLegacyItems({ current_meds: "Aspirin", prev_meds: "Aspirin\nIbuprofen" }, []);
    expect(plan.map((p) => [p.column, p.status, p.text])).toEqual([
      ["current_meds", "active", "Aspirin"],
      ["prev_meds", "inactive", "Ibuprofen"],
    ]);
  });

  test("a stopped medicine sent back under current_meds doesn't come back", () => {
    const existing = [item("medication", "Warfarin", "inactive")];
    expect(planLegacyItems({ current_meds: "Warfarin" }, existing)).toEqual([]);
  });

  test("'No allergies' maps to the no-known-allergies row", () => {
    const plan = planLegacyItems({ allergies: "No allergies" }, []);
    expect(plan).toHaveLength(1);
    expect(plan[0].code).toBe(NO_KNOWN_ALLERGIES.code);
    expect(plan[0].text).toBe(NO_KNOWN_ALLERGIES.text);
    // Sent back unchanged (the summary shows it as "No allergies"), it matches the row.
    expect(planLegacyItems({ allergies: summarize([nka], "allergies") }, [nka])).toEqual([]);
    expect(planLegacyItems({ allergies: "none" }, [nka])).toEqual([]);
  });

  test("columns of other kinds don't match each other", () => {
    const existing = [item("problem", "Diabetes")];
    const plan = planLegacyItems({ famhx: "Diabetes" }, existing);
    expect(plan.map((p) => p.kind)).toEqual(["family_history"]);
  });
});
