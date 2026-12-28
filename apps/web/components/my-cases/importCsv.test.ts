// apps/web/components/my-cases/importCsv.test.ts
import { describe, expect, test } from "bun:test";
import { IMPORT_TEMPLATE_HEADER, normaliseDay, parseImportCsv } from "./importCsv";

describe("import CSV", () => {
  test("template header, rows, spellings", () => {
    const text = [
      IMPORT_TEMPLATE_HEADER,
      "1001,,,,2027-01-10,Knee arthroscopy,Room 1,1,60,no,surgeon@example.org,",
      ",Test,Patient,02/03/1990,11/01/2027,Hand surgery,,,,yes,,Local Nurse",
    ].join("\n");
    const p = parseImportCsv(text);
    expect(p.problems).toEqual([]);
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ mrn: "1001", plannedOn: "2027-01-10", room: "Room 1", listPosition: 1, plannedMinutes: 60, standby: false });
    expect(p.rows[1]).toMatchObject({ firstName: "Test", lastName: "Patient", dob: "1990-03-02", plannedOn: "2027-01-11", standby: true, anesthesiaName: "Local Nurse" });
    expect(p.lines).toEqual([2, 3]);
  });

  test("other header words and unknown columns", () => {
    const p = parseImportCsv("Record number,Date,Procedure,Notes\n77,2027-01-12,Hip,bring films\n");
    expect(p.rows[0]).toMatchObject({ mrn: "77", plannedOn: "2027-01-12", operation: "Hip" });
    expect(p.ignored).toEqual(["Notes"]);
  });

  test("refuses a file without day and operation", () => {
    expect(parseImportCsv("mrn,room\n1,2\n").problems[0]).toContain("plannedOn");
    expect(parseImportCsv("").problems[0]).toContain("empty");
  });

  test("a wrong number is said, not sent as empty", () => {
    const p = parseImportCsv("mrn,plannedOn,operation,listPosition\n1,2027-01-10,Hip,first\n");
    expect(p.problems[0]).toContain("Line 2");
    expect(p.rows[0].listPosition).toBeUndefined();
  });

  test("days", () => {
    expect(normaliseDay("2027-1-5")).toBe("2027-01-05");
    expect(normaliseDay("5.1.2027")).toBe("2027-01-05");
  });
});
