import { describe, expect, test } from "bun:test";
import { NO_KNOWN_ALLERGIES, emptyFormLists, validateCreateListItems } from "@firstline/shared/clinical";
import {
  csvRowListItems,
  draftListPayload,
  draftRowToFormLists,
  fieldsToFormLists,
  formListItems,
  formListsToFields,
  type CreatePatientListFields,
} from "./listItemPayload";

const NKA = {
  kind: "allergy",
  text: NO_KNOWN_ALLERGIES.text,
  codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
  code: NO_KNOWN_ALLERGIES.code,
  codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
  status: "active",
};

const fields = (over: Partial<CreatePatientListFields>): CreatePatientListFields => ({
  problemItems: [],
  surgeryItems: [],
  surgeryDates: [],
  familyHistoryItems: [],
  familyRelations: [],
  medicationAnswer: "",
  medicationItems: [],
  allergyAnswer: "",
  allergyItems: [],
  ...over,
});

describe("formListItems (web create-patient form)", () => {
  test("all five lists become items in the chart's order; blanks and repeats dropped", () => {
    const items = formListItems(
      fieldsToFormLists(
        fields({
          problemItems: ["Hypertension", " ", "hypertension "],
          surgeryItems: ["Appendectomy"],
          familyHistoryItems: ["Heart disease"],
          medicationAnswer: "yes",
          medicationItems: ["Ibuprofen", "Metformin 500 mg, twice daily"],
          allergyAnswer: "yes",
          allergyItems: ["Penicillin", ""],
        }),
      ),
    );
    expect(items).toEqual([
      { kind: "problem", text: "Hypertension", status: "active" },
      { kind: "surgery", text: "Appendectomy", status: "active" },
      { kind: "family_history", text: "Heart disease", status: "active" },
      { kind: "allergy", text: "Penicillin", status: "active" },
      { kind: "medication", text: "Ibuprofen", status: "active" },
      { kind: "medication", text: "Metformin 500 mg, twice daily", status: "active" },
    ]);
    expect(validateCreateListItems({ items }).ok).toBe(true);
  });

  test("history lists need no yes/no answer", () => {
    expect(formListItems({ familyHistory: ["Diabetes"] })).toEqual([
      { kind: "family_history", text: "Diabetes", status: "active" },
    ]);
  });

  test("No allergies is the coded row; leftover typed allergies are ignored", () => {
    expect(formListItems({ allergyAnswer: "none", allergies: ["Penicillin"] })).toEqual([NKA]);
  });

  test("unanswered allergy question and medicines answered No send nothing", () => {
    expect(formListItems({ allergyAnswer: "", allergies: ["Penicillin"] })).toEqual([]);
    expect(formListItems({ medicationAnswer: "no", medications: ["Aspirin"] })).toEqual([]);
  });

  test("\"No allergies\" typed in the list counts as the answer; a real allergy wins", () => {
    expect(formListItems({ allergyAnswer: "yes", allergies: ["no allergies"] })).toEqual([NKA]);
    expect(formListItems({ allergyAnswer: "yes", allergies: ["None", "Latex"] })).toEqual([
      { kind: "allergy", text: "Latex", status: "active" },
    ]);
  });

  test("an empty form sends nothing", () => {
    expect(formListItems({})).toEqual([]);
  });
});

describe("web drafts", () => {
  const full = fields({
    problemItems: ["Hypertension", "Asthma"],
    surgeryItems: ["Appendectomy"],
    surgeryDates: [""],
    familyHistoryItems: ["Heart disease"],
    familyRelations: [""],
    medicationAnswer: "yes",
    medicationItems: ["Metformin 500 mg", "Aspirin"],
    allergyAnswer: "yes",
    allergyItems: ["Penicillin"],
  });

  test("payload keeps each list as text, one entry per line", () => {
    expect(draftListPayload(fieldsToFormLists(full))).toEqual({
      pmhx: "Hypertension\nAsthma",
      pshx: "Appendectomy",
      famhx: "Heart disease",
      currentMeds: "Metformin 500 mg\nAspirin",
      allergies: "Penicillin",
    });
  });

  test("empty lists are \"\" (so publish replaces saved text), No allergies is its string", () => {
    expect(draftListPayload(fieldsToFormLists(fields({ allergyAnswer: "none" })))).toEqual({
      pmhx: "",
      pshx: "",
      famhx: "",
      currentMeds: "",
      allergies: "No allergies",
    });
  });

  test("a saved draft reads back into the same fields", () => {
    const p = draftListPayload(fieldsToFormLists(full));
    expect(formListsToFields(draftRowToFormLists(p))).toEqual(full);
  });

  test("an older draft without the history columns reads as empty history", () => {
    expect(draftRowToFormLists({ currentMeds: "Aspirin", allergies: null })).toEqual({
      ...emptyFormLists(),
      medicationAnswer: "yes",
      medications: ["Aspirin"],
    });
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
      { kind: "allergy", text: "Penicillin", status: "active" },
      { kind: "allergy", text: "Latex", status: "active" },
    ]);
    expect(csvRowListItems({ allergies: "No allergies; Penicillin" })).toEqual([
      { kind: "allergy", text: "Penicillin", status: "active" },
    ]);
  });

  test("empty cells make no rows", () => {
    expect(csvRowListItems({ currentMeds: "", allergies: "" })).toEqual([]);
    expect(csvRowListItems({})).toEqual([]);
  });
});

describe("surgery date and family relation (Q68)", () => {
  const withDetails = fields({
    surgeryItems: ["Appendectomy"],
    surgeryDates: ["2019-04-01"],
    familyHistoryItems: ["Diabetes", "Asthma"],
    familyRelations: ["Mother", ""],
  });

  test("the direct create sends them on the rows", () => {
    expect(formListItems(fieldsToFormLists(withDetails))).toEqual([
      { kind: "surgery", text: "Appendectomy", status: "active", startDate: "2019-04-01" },
      { kind: "family_history", text: "Diabetes", status: "active", relation: "Mother" },
      { kind: "family_history", text: "Asthma", status: "active" },
    ]);
  });

  test("the draft keeps them in its text and a reopened draft gets them back", () => {
    const p = draftListPayload(fieldsToFormLists(withDetails));
    expect([p.pshx, p.famhx]).toEqual(["Appendectomy [date: 2019-04-01]", "Diabetes [relation: Mother]\nAsthma"]);
    expect(formListsToFields(draftRowToFormLists(p))).toEqual(withDetails);
  });

  test("a draft saved before has empty dates and relations", () => {
    const f = formListsToFields(draftRowToFormLists({ pshx: "Appendectomy", famhx: "Diabetes" }));
    expect([f.surgeryDates, f.familyRelations]).toEqual([[""], [""]]);
  });
});
