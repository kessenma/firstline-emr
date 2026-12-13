import { describe, expect, test } from "bun:test";
import {
  NO_KNOWN_ALLERGIES,
  csvRowListItems,
  summarize,
  type LegacyComparableItem,
} from "@firstline/shared/clinical";
import {
  hasLegacyText,
  oldAppLegacyFields,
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

// What older phone builds send (before P5-C): the CSV upload posts each row with
// `currentMeds: p.currentMeds || undefined` and `allergies: p.allergies || undefined`, where the
// parser had already turned an empty allergies cell into "Unknown"; the old template's example
// row has "None" under medicines. The form uploads through PowerSync with camelCase keys.
const oldCsvRow = (currentMeds: string, allergies: string) =>
  JSON.parse(
    JSON.stringify({
      firstName: "Fatima",
      lastName: "Ali",
      dob: "1985-06-20",
      gender: "Female",
      language: "English",
      chiefComplaint: "Chronic back pain",
      currentMeds: currentMeds || undefined,
      allergies: (allergies || "Unknown") || undefined,
      city: "Ramallah",
      country: "Palestine - West Bank",
      phone: { countryCode: "+970", phoneNumber: "598765432" },
      specialty: "Spine",
      status: "Pre-Op / Not Cleared",
      missionId: undefined,
      hospital: undefined,
    }),
  );

/** The rows the server plans for an old-build request body (route order: pick, clean, plan). */
const planFor = (body: unknown) =>
  planLegacyItems(oldAppLegacyFields(pickLegacyFields(body)), []).map((p) => ({
    kind: p.kind,
    text: p.text,
    code: p.code,
  }));
/** The rows the web and new phone CSV make for the same cells. */
const csvFor = (currentMeds: string, allergies: string) =>
  csvRowListItems({ currentMeds, allergies }).map((i) => ({ kind: i.kind, text: i.text, code: i.code ?? null }));

describe("oldAppLegacyFields (Q46: old builds get the CSV rules)", () => {
  test("old template row: 'None' medicines, 'No allergies' → only the no-known-allergies row", () => {
    const body = oldCsvRow("None", "No allergies");
    expect(body.currentMeds).toBe("None");
    expect(planFor(body)).toEqual([
      { kind: "allergy", text: NO_KNOWN_ALLERGIES.text, code: NO_KNOWN_ALLERGIES.code },
    ]);
    expect(planFor(body)).toEqual(csvFor("None", "No allergies"));
  });

  test("empty cells: old build sends allergies 'Unknown' and no medicines → no rows", () => {
    const body = oldCsvRow("", "");
    expect(body.allergies).toBe("Unknown");
    expect("currentMeds" in body).toBe(false);
    expect(planFor(body)).toEqual([]);
    expect(hasLegacyText(oldAppLegacyFields(pickLegacyFields(body)))).toBe(false);
    expect(planFor(body)).toEqual(csvFor("", ""));
  });

  test("real cells still become rows, the same as the CSV", () => {
    const body = oldCsvRow("Ibuprofen", "Penicillin");
    expect(planFor(body)).toEqual([
      { kind: "allergy", text: "Penicillin", code: null },
      { kind: "medication", text: "Ibuprofen", code: null },
    ]);
    expect(planFor(body)).toEqual(csvFor("Ibuprofen", "Penicillin"));
  });

  test.each(["None", "none", " N/A ", "-", "nil"])("medicines '%s' makes no row", (cell) => {
    expect(planFor({ currentMeds: cell })).toEqual(csvFor(cell, ""));
    expect(planFor({ currentMeds: cell })).toEqual([]);
    expect(planFor({ prevMeds: cell })).toEqual([]);
  });

  test("'None' and 'No allergies' under allergies stay the no-known-allergies row", () => {
    for (const cell of ["None", "No allergies", "NKDA"]) {
      expect(planFor({ allergies: cell }).map((p) => p.code)).toEqual([NO_KNOWN_ALLERGIES.code]);
      expect(planFor({ allergies: cell })).toEqual(csvFor("", cell));
    }
  });

  test("'Unknown' only counts as the whole field; a medicine named 'None' inside a list stays", () => {
    expect(planFor({ allergies: "unknown" })).toEqual([]);
    expect(planFor({ allergies: "Unknown; Penicillin" }).map((p) => p.text)).toEqual(["Unknown", "Penicillin"]);
    expect(planFor({ currentMeds: "Aspirin\nNone" }).map((p) => p.text)).toEqual(["Aspirin", "None"]);
  });

  test("old form upload (PowerSync, camelCase) keeps its rows", () => {
    expect(
      planFor({ id: "x", firstName: "A", allergies: "No allergies", currentMeds: "Metformin 500 mg" }),
    ).toEqual([
      { kind: "allergy", text: NO_KNOWN_ALLERGIES.text, code: NO_KNOWN_ALLERGIES.code },
      { kind: "medication", text: "Metformin 500 mg", code: null },
    ]);
  });

  test("leaves the other fields and the input alone", () => {
    const fields = { pmhx: "Asthma", allergies: "Unknown", current_meds: "None" };
    expect(oldAppLegacyFields(fields)).toEqual({ pmhx: "Asthma" });
    expect(fields.allergies).toBe("Unknown");
  });
});
