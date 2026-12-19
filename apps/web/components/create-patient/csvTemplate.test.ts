import { describe, expect, test } from "bun:test";
import { csvListCells } from "@firstline/shared/clinical";
import {
  CSV_GENDER_REQUIRED,
  CSV_GENDERS,
  CSV_HEADERS,
  CSV_TEMPLATE_COLUMNS,
  csvGender,
  parseCSVLine,
  readCsvRecords,
  TEMPLATE_DATA,
} from "./csvTemplate";
import { csvRowListItems } from "./listItemPayload";

const OLD_TEMPLATE = `firstName,lastName,dob,gender,language,chiefComplaint,currentMeds,allergies,city,country,phoneCountryCode,phoneNumber,specialty
Fatima,Ali,1985-06-20,Female,English,Chronic back pain,None,No allergies,Ramallah,Palestine - West Bank,+970,598765432,Spine`;

describe("web CSV template (Q67)", () => {
  test("has the problems, surgeries and family history columns before the medicines", () => {
    expect(TEMPLATE_DATA.split("\n")[0]).toBe(CSV_TEMPLATE_COLUMNS.join(","));
    expect(CSV_TEMPLATE_COLUMNS.slice(6, 11)).toEqual(["problems", "surgeries", "familyHistory", "currentMeds", "allergies"]);
    expect(CSV_HEADERS).not.toContain("problems");
    expect(CSV_HEADERS).toContain("currentMeds");
  });

  test("the template's rows read back into list rows", () => {
    const [ahmad, fatima] = readCsvRecords(TEMPLATE_DATA);
    expect(csvRowListItems(csvListCells(ahmad.row)).map((i) => [i.kind, i.text])).toEqual([
      ["problem", "Asthma"],
      ["surgery", "Appendectomy"],
      ["family_history", "Diabetes (father)"],
      ["family_history", "Hypertension (mother)"],
      ["allergy", "Penicillin"],
      ["medication", "Ibuprofen"],
      ["medication", "Paracetamol"],
    ]);
    expect(csvRowListItems(csvListCells(fatima.row)).map((i) => [i.kind, i.text])).toEqual([
      ["allergy", "No known allergies"],
    ]);
    expect(fatima.rowNum).toBe(3);
  });

  test("a file from the older template (no history columns) still loads", () => {
    const [row] = readCsvRecords(OLD_TEMPLATE);
    expect(csvListCells(row.row)).toEqual({
      problems: "",
      surgeries: "",
      familyHistory: "",
      currentMeds: "None",
      allergies: "No allergies",
    });
  });

  test("a quoted cell keeps its commas", () => {
    expect(parseCSVLine('A,"Metformin 500 mg, twice daily; Aspirin",B')).toEqual([
      "A",
      "Metformin 500 mg, twice daily; Aspirin",
      "B",
    ]);
  });

  test("missing required columns and short rows are refused with a sentence", () => {
    expect(() => readCsvRecords("firstName,lastName\nA,B")).toThrow(/Missing required columns: dob/);
    expect(() => readCsvRecords(`${OLD_TEMPLATE.split("\n")[0]}\nA,B`)).toThrow("Row 2 has 2 columns, expected 13");
    expect(() => readCsvRecords("firstName")).toThrow("header row and at least one data row");
  });
});

describe("web CSV gender column (Q90)", () => {
  test("the template has a gender column that is required, with a value on every row", () => {
    expect(CSV_HEADERS).toContain("gender");
    for (const { row } of readCsvRecords(TEMPLATE_DATA)) expect(csvGender(row.gender).error).toBeNull();
  });

  test("an empty gender cell is a row error that names the choices", () => {
    const file = `${OLD_TEMPLATE.split("\n")[0]}\nFatima,Ali,1985-06-20,,English,Back pain,None,No allergies,Ramallah,Palestine - West Bank,+970,598765432,Spine`;
    const [{ row, rowNum }] = readCsvRecords(file);
    expect(rowNum).toBe(2);
    expect(csvGender(row.gender)).toEqual({ value: "", corrected: false, error: CSV_GENDER_REQUIRED });
    expect(CSV_GENDER_REQUIRED).toBe("gender is required (Male, Female, Other or Prefer not to say)");
  });

  test("a quoted cell with a line break stays one cell of one row (RFC 4180)", () => {
    const header = OLD_TEMPLATE.split("\n")[0];
    const file = `${header}\r\nFatima,Ali,1985-06-20,Female,English,"Back pain\nsince March, ""worse"" at night",None,No allergies,Ramallah,Palestine - West Bank,+970,598765432,Spine\r\nOmar,Haddad,1979-02-02,Male,English,Cough,None,No allergies,Ramallah,Palestine - West Bank,+970,598765433,Spine`;
    const records = readCsvRecords(file);
    expect(records.map((r) => r.rowNum)).toEqual([2, 3]);
    expect(records[0].row.chiefComplaint).toBe('Back pain\nsince March, "worse" at night');
    expect(records[1].row.firstName).toBe("Omar");
  });

  test("every patient_gender value is accepted, case corrected; anything else is an error", () => {
    expect(CSV_GENDERS).toEqual(["Male", "Female", "Other", "Prefer not to say"]);
    expect(csvGender("Other")).toEqual({ value: "Other", corrected: false, error: null });
    expect(csvGender("prefer not to say")).toEqual({ value: "Prefer not to say", corrected: true, error: null });
    expect(csvGender("M").error).toBe("gender must be one of: Male, Female, Other, Prefer not to say");
  });
});
