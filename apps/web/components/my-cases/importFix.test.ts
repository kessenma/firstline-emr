// The case import's fix-the-rows step (Q29): values fixed on reading, what stops a row, and
// the rows sent once fixed.
import { describe, expect, test } from "bun:test";
import { parseImportCsv } from "@firstline/shared/my-cases";
import { autoCorrect, fixColumnsFor, rowErrors, rowsForImport, setCell, type FixRow } from "./importFix";

const ctx = { rooms: ["OR 1", "OR 2"] };
const row = (cells: FixRow["cells"], line = 2): FixRow => ({ line, cells });

describe("autoCorrect", () => {
  test("a day written day first, a room in other capitals and a standby mark are fixed", () => {
    const { row: r, corrected } = autoCorrect(row({ plannedOn: "25/1/2027", room: "or 2", standby: "Y", operation: "Hip" }), ctx);
    expect(r.cells).toEqual({ plannedOn: "2027-01-25", room: "OR 2", standby: "yes", operation: "Hip" });
    expect(corrected.map((c) => [c.field, c.originalValue, c.correctedValue])).toEqual([
      ["plannedOn", "25/1/2027", "2027-01-25"],
      ["room", "or 2", "OR 2"],
      ["standby", "Y", "yes"],
    ]);
    expect(corrected.every((c) => c.type === "corrected" && c.row === 2)).toBe(true);
  });

  test("nothing to fix: no issue", () => {
    expect(autoCorrect(row({ plannedOn: "2027-01-25", room: "OR 1", operation: "Hip" }), ctx).corrected).toEqual([]);
  });
});

describe("rowErrors", () => {
  const ok = { mrn: "1001", plannedOn: "2027-01-25", operation: "Hip" };
  test("a good row has none", () => {
    expect(rowErrors(row(ok), ctx)).toEqual([]);
    expect(rowErrors(row({ firstName: "Amal", lastName: "Test", dob: "2015-04-02", plannedOn: "2027-01-25", operation: "Hip" }), ctx)).toEqual([]);
  });

  test("empty day and operation, and no way to find the patient", () => {
    const e = rowErrors(row({ plannedOn: "", operation: "", firstName: "Amal" }), ctx);
    expect(e.map((x) => [x.field, x.message])).toEqual([
      ["plannedOn", "the day is empty"],
      ["operation", "the operation is empty"],
      ["mrn", "needs a record number, or first name, last name and date of birth"],
    ]);
  });

  test("a room close to one of the mission's gets that room as the fix", () => {
    const e = rowErrors(row({ ...ok, room: "OR2" }), ctx);
    expect(e).toEqual([{ row: 2, field: "room", originalValue: "OR2", type: "error", suggestedValue: "OR 2" }]);
    // Any room is taken when the mission has none.
    expect(rowErrors(row({ ...ok, room: "Tent" }), { rooms: [] })).toEqual([]);
  });

  test("minutes and order: whole numbers, with the digits offered as the fix", () => {
    const e = rowErrors(row({ ...ok, plannedMinutes: "90 min", listPosition: "first" }), ctx);
    expect(e.find((x) => x.field === "plannedMinutes")!.suggestedValue).toBe("90");
    expect(e.find((x) => x.field === "listPosition")!.message).toBe("the order is not a whole number");
    expect(rowErrors(row({ ...ok, plannedMinutes: "2000" }), ctx)[0]!.message).toContain("1 to 1440");
  });

  test("a date of birth that is not a date, a bad email, a bad standby", () => {
    const e = rowErrors(row({ ...ok, dob: "2015-02-31", surgeonEmail: "omar(at)demo", standby: "maybe" }), ctx);
    expect(e.map((x) => x.field)).toEqual(["dob", "standby", "surgeonEmail"]);
  });
});

describe("rows for the import", () => {
  test("fixed cells become the rows the route takes", () => {
    const p = parseImportCsv("mrn,plannedOn,operation,plannedMinutes,room\n1001,25/01/2027,Hip,90 min,or 1\n");
    // The reader flags the minutes; the fix step keeps the row and offers \"90\".
    expect(p.problems).toEqual(["Line 2: the minutes are not a whole number."]);
    let rows: FixRow[] = p.cells.map((cells, i) => autoCorrect({ line: p.lines[i]!, cells }, ctx).row);
    expect(rowErrors(rows[0]!, ctx)[0]!.suggestedValue).toBe("90");
    rows = setCell(rows, 2, "plannedMinutes", "90");
    expect(rowErrors(rows[0]!, ctx)).toEqual([]);
    expect(rowsForImport(rows)).toEqual([
      { plannedOn: "2027-01-25", operation: "Hip", mrn: "1001", firstName: null, lastName: null, dob: null, room: "OR 1", plannedMinutes: 90, surgeonEmail: null, anesthesiaName: null },
    ]);
    expect(fixColumnsFor(rows).map((c) => c.key)).toEqual(["mrn", "plannedOn", "operation", "room", "plannedMinutes"]);
  });
});
