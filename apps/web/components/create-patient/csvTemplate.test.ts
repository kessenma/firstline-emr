import { describe, expect, test } from "bun:test";
import { csvListCells } from "@firstline/shared/clinical";
import { CSV_HEADERS, CSV_TEMPLATE_COLUMNS, parseCSVLine, readCsvRecords, TEMPLATE_DATA } from "./csvTemplate";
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
