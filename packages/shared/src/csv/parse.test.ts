import { describe, expect, test } from "bun:test";
import { CsvParseError, parseCsv, parseCsvRecords } from "./parse";

describe("parseCsv", () => {
  test("plain cells and LF records", () => {
    expect(parseCsv("a,b,c\n1,2,3\n")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  test("CRLF line endings", () => {
    expect(parseCsv("a,b\r\n1,2\r\n3,4")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  test("quoted cells keep commas", () => {
    expect(parseCsv('name,city\n"Hassan, Ahmad","Gaza City"')).toEqual([
      ["name", "city"],
      ["Hassan, Ahmad", "Gaza City"],
    ]);
  });

  test("doubled quotes inside a quoted cell are one quote", () => {
    expect(parseCsv('note\n"He said ""no"" twice"')).toEqual([
      ["note"],
      ['He said "no" twice'],
    ]);
  });

  test("line breaks inside a quoted cell stay in the cell (LF and CRLF)", () => {
    expect(parseCsv('a,b,c\n1,"line one\nline two",3\n4,5,6')).toEqual([
      ["a", "b", "c"],
      ["1", "line one\nline two", "3"],
      ["4", "5", "6"],
    ]);
    expect(parseCsv('a,b\r\n"x\r\ny",z\r\n')).toEqual([
      ["a", "b"],
      ["x\r\ny", "z"],
    ]);
  });

  test("empty cells, a trailing empty cell and an empty quoted cell", () => {
    expect(parseCsv('a,b,c\n,,\n1,"",')).toEqual([
      ["a", "b", "c"],
      ["", "", ""],
      ["1", "", ""],
    ]);
  });

  test("blank lines are skipped, also at the end", () => {
    expect(parseCsv("a,b\n\n1,2\n   \n\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("a byte order mark is dropped", () => {
    expect(parseCsv("\uFEFFfirstName,lastName\nA,B")[0]).toEqual(["firstName", "lastName"]);
  });

  test("a quote in the middle of an unquoted cell is literal", () => {
    expect(parseCsv('h\n5\'10" tall')).toEqual([["h"], ['5\'10" tall']]);
  });

  test("an unclosed quote is an error naming its line", () => {
    try {
      parseCsv('a,b\n1,"open\n2,3');
      throw new Error("expected an error");
    } catch (e) {
      expect(e).toBeInstanceOf(CsvParseError);
      expect((e as CsvParseError).line).toBe(2);
    }
  });

  test("records report the line they start on", () => {
    const recs = parseCsvRecords('a,b\n"x\ny",1\n2,3');
    expect(recs.map((r) => r.line)).toEqual([1, 2, 4]);
  });
});
