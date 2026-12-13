import { describe, expect, test } from "bun:test";
import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import {
  allergiesToDraftText,
  csvRowListItems,
  draftTextToAllergies,
  draftTextToEntries,
  entriesToDraftText,
  formListItems,
} from "./listItemPayload";

const NKA = {
  kind: "allergy",
  text: NO_KNOWN_ALLERGIES.text,
  codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
  code: NO_KNOWN_ALLERGIES.code,
  codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
};

describe("formListItems", () => {
  test("medicines, allergies, problems and surgeries become items; blanks and repeats dropped", () => {
    expect(
      formListItems({
        medications: ["Ibuprofen", " ", "ibuprofen ", "Metformin 500 mg, twice daily"],
        allergyAnswer: "yes",
        allergies: ["Penicillin", ""],
        problems: ["Hypertension"],
        surgeries: ["Appendectomy"],
      }),
    ).toEqual([
      { kind: "problem", text: "Hypertension" },
      { kind: "surgery", text: "Appendectomy" },
      { kind: "medication", text: "Ibuprofen", status: "active" },
      { kind: "medication", text: "Metformin 500 mg, twice daily", status: "active" },
      { kind: "allergy", text: "Penicillin" },
    ]);
  });

  test("No allergies is the coded row; leftover typed allergies are ignored", () => {
    expect(formListItems({ allergyAnswer: "none", allergies: ["Penicillin"] })).toEqual([NKA]);
  });

  test("unanswered allergy question sends nothing", () => {
    expect(formListItems({ allergyAnswer: "", allergies: ["Penicillin"] })).toEqual([]);
  });

  test("\"No allergies\" typed in the list counts as the answer", () => {
    expect(formListItems({ allergyAnswer: "yes", allergies: ["no allergies"] })).toEqual([NKA]);
    expect(formListItems({ allergyAnswer: "yes", allergies: ["None", "Latex"] })).toEqual([
      { kind: "allergy", text: "Latex" },
    ]);
  });
});

describe("draft text", () => {
  test("round trip", () => {
    expect(entriesToDraftText(["A", " B ", "", "a"])).toBe("A\nB");
    expect(draftTextToEntries("A\nB")).toEqual(["A", "B"]);
    expect(allergiesToDraftText("none", ["x"])).toBe("No allergies");
    expect(allergiesToDraftText("yes", ["Latex", "Penicillin"])).toBe("Latex\nPenicillin");
    expect(allergiesToDraftText("", ["Latex"])).toBe("");
    expect(draftTextToAllergies("No allergies")).toEqual({ answer: "none", entries: [] });
    expect(draftTextToAllergies("Latex\nPenicillin")).toEqual({ answer: "yes", entries: ["Latex", "Penicillin"] });
    expect(draftTextToAllergies("")).toEqual({ answer: "", entries: [] });
  });
});

describe("csvRowListItems", () => {
  test("two medicines in one cell make two rows", () => {
    expect(csvRowListItems({ currentMeds: "A; B", allergies: "" })).toEqual([
      { kind: "medication", text: "A", status: "active" },
      { kind: "medication", text: "B", status: "active" },
    ]);
  });

  test("commas stay inside one item; newlines split", () => {
    expect(csvRowListItems({ currentMeds: "Metformin 500 mg, twice daily\nAspirin" })).toEqual([
      { kind: "medication", text: "Metformin 500 mg, twice daily", status: "active" },
      { kind: "medication", text: "Aspirin", status: "active" },
    ]);
  });

  test("template values: None medicines and No allergies", () => {
    expect(csvRowListItems({ currentMeds: "None", allergies: "No allergies" })).toEqual([NKA]);
    expect(csvRowListItems({ currentMeds: "n/a", allergies: "none" })).toEqual([NKA]);
  });

  test("allergies split; a contradicting 'No allergies' is dropped", () => {
    expect(csvRowListItems({ allergies: "Penicillin; Latex" })).toEqual([
      { kind: "allergy", text: "Penicillin" },
      { kind: "allergy", text: "Latex" },
    ]);
    expect(csvRowListItems({ allergies: "No allergies; Penicillin" })).toEqual([
      { kind: "allergy", text: "Penicillin" },
    ]);
  });

  test("empty cells make no rows", () => {
    expect(csvRowListItems({ currentMeds: "", allergies: "" })).toEqual([]);
    expect(csvRowListItems({})).toEqual([]);
  });
});
