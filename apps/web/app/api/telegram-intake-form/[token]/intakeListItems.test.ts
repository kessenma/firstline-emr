import { describe, expect, test } from "bun:test";
import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import {
  INTAKE_MAX_ENTRIES,
  cleanEntries,
  intakeListItems,
  readIntakeListAnswers,
} from "./intakeListItems";

describe("cleanEntries", () => {
  test("trims, drops empties and case/space repeats, keeps order", () => {
    expect(cleanEntries(["  Ibuprofen ", "", "ibuprofen", "Metformin  500 mg", 3, null])).toEqual([
      "Ibuprofen",
      "Metformin 500 mg",
    ]);
  });
  test("keeps a semicolon inside one entry (each entry is one item)", () => {
    expect(cleanEntries(["Ibuprofen 200 mg; twice daily"])).toEqual(["Ibuprofen 200 mg; twice daily"]);
  });
  test("caps the count and drops over-long entries", () => {
    const many = Array.from({ length: 50 }, (_, i) => `Item ${i}`);
    expect(cleanEntries(many)).toHaveLength(INTAKE_MAX_ENTRIES);
    expect(cleanEntries(["x".repeat(256)])).toEqual([]);
  });
  test("non-array is empty", () => {
    expect(cleanEntries("Ibuprofen")).toEqual([]);
  });
});

describe("readIntakeListAnswers", () => {
  test("new shape", () => {
    expect(
      readIntakeListAnswers({
        allergyItems: ["Penicillin", "Latex"],
        medicationItems: ["Ibuprofen"],
        noKnownAllergies: false,
      }),
    ).toEqual({ noKnownAllergies: false, allergies: ["Penicillin", "Latex"], medications: ["Ibuprofen"] });
  });
  test("\"No allergies\" typed as an entry counts as the button", () => {
    expect(readIntakeListAnswers({ allergyItems: ["No allergies"], medicationItems: [] })).toEqual({
      noKnownAllergies: true,
      allergies: [],
      medications: [],
    });
  });
  test("old text shape from a page loaded before the change", () => {
    expect(readIntakeListAnswers({ allergies: "No allergies", currentMeds: "Ibuprofen\nMetformin" })).toEqual({
      noKnownAllergies: true,
      allergies: [],
      medications: ["Ibuprofen", "Metformin"],
    });
    expect(readIntakeListAnswers({ allergies: "Penicillin; Latex", currentMeds: "" })).toEqual({
      noKnownAllergies: false,
      allergies: ["Penicillin", "Latex"],
      medications: [],
    });
  });
  test("nothing sent", () => {
    expect(readIntakeListAnswers({})).toEqual({ noKnownAllergies: false, allergies: [], medications: [] });
    expect(readIntakeListAnswers(null)).toEqual({ noKnownAllergies: false, allergies: [], medications: [] });
  });
});

describe("intakeListItems", () => {
  test("allergies and medicines become rows", () => {
    expect(
      intakeListItems({ noKnownAllergies: false, allergies: ["Penicillin"], medications: ["Ibuprofen", "Metformin"] }, []),
    ).toEqual([
      { kind: "allergy", text: "Penicillin" },
      { kind: "medication", text: "Ibuprofen", status: "active" },
      { kind: "medication", text: "Metformin", status: "active" },
    ]);
  });

  test("No allergies becomes the coded no-known-allergies row", () => {
    expect(intakeListItems({ noKnownAllergies: true, allergies: [], medications: [] }, [])).toEqual([
      {
        kind: "allergy",
        text: NO_KNOWN_ALLERGIES.text,
        codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
        code: NO_KNOWN_ALLERGIES.code,
        codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
      },
    ]);
  });

  test("skips entries the record already has, in any status", () => {
    const existing = [
      { kind: "allergy" as const, text: "penicillin", status: "active" as const },
      { kind: "medication" as const, text: "IBUPROFEN", status: "inactive" as const },
    ];
    expect(
      intakeListItems({ noKnownAllergies: false, allergies: ["Penicillin"], medications: ["Ibuprofen", "Aspirin"] }, existing),
    ).toEqual([{ kind: "medication", text: "Aspirin", status: "active" }]);
  });

  test("No allergies is not added when an allergy or NKA row is already active", () => {
    const answers = { noKnownAllergies: true, allergies: [], medications: [] };
    expect(intakeListItems(answers, [{ kind: "allergy", text: "Latex", status: "active" }])).toEqual([]);
    expect(
      intakeListItems(answers, [
        {
          kind: "allergy",
          text: NO_KNOWN_ALLERGIES.text,
          status: "active",
          code: NO_KNOWN_ALLERGIES.code,
          codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
        },
      ]),
    ).toEqual([]);
    // A removed allergy doesn't block it.
    expect(intakeListItems(answers, [{ kind: "allergy", text: "Latex", status: "entered_in_error" }])).toHaveLength(1);
  });
});
