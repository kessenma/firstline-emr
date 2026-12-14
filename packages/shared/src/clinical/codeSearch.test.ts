import { describe, expect, test } from "bun:test";
import {
  buildCodeIndex,
  parseCodeLines,
  parseCodeQuery,
  searchCodeIndex,
  type CodeEntry,
} from "./codeSearch";

// Made-up subset with real ICD-10-CM codes and titles.
const LIST: CodeEntry[] = [
  { code: "E11.9", display: "Type 2 diabetes mellitus without complications" },
  { code: "E11.65", display: "Type 2 diabetes mellitus with hyperglycemia" },
  { code: "E11.21", display: "Type 2 diabetes mellitus with diabetic nephropathy" },
  { code: "E10.9", display: "Type 1 diabetes mellitus without complications" },
  { code: "E13.9", display: "Other specified diabetes mellitus without complications" },
  { code: "O24.410", display: "Gestational diabetes mellitus in pregnancy, diet controlled" },
  { code: "I10", display: "Essential (primary) hypertension" },
  { code: "J45.909", display: "Unspecified asthma, uncomplicated" },
  { code: "D51.9", display: "Vitamin B12 deficiency anemia, unspecified" },
  { code: "B12.0", display: "Not a real title, kept only to test code-and-word overlap" },
  { code: "M35.00", display: "Sjögren syndrome, unspecified" },
  { code: "S82.201A", display: "Unspecified fracture of shaft of right tibia, initial encounter for closed fracture" },
];
const index = buildCodeIndex(LIST);
const codes = (q: string, limit?: number) => searchCodeIndex(index, q, limit).map((r) => r.code);

describe("parseCodeQuery (same cases as the server's query.test.ts)", () => {
  test("a code with the dot and without gives the same prefix", () => {
    expect(parseCodeQuery("E11.9").codePrefix).toBe("E11.9");
    expect(parseCodeQuery("E119").codePrefix).toBe("E11.9");
    expect(parseCodeQuery("e119").codePrefix).toBe("E11.9");
    expect(parseCodeQuery(" E11. ").codePrefix).toBe("E11");
  });

  test("short and long code prefixes", () => {
    expect(parseCodeQuery("E1").codePrefix).toBe("E1");
    expect(parseCodeQuery("S82201A").codePrefix).toBe("S82.201A");
    expect(parseCodeQuery("C4A").codePrefix).toBe("C4A");
    expect(parseCodeQuery("QA00101").codePrefix).toBe("QA0.0101");
  });

  test("words are not codes", () => {
    expect(parseCodeQuery("diab").codePrefix).toBeNull();
    expect(parseCodeQuery("type 2").codePrefix).toBeNull();
    expect(parseCodeQuery("E11 9").codePrefix).toBeNull();
  });

  test("words: lower case, letters and digits, deduplicated, at most 8", () => {
    expect(parseCodeQuery("Diabetes, TYPE-2").words).toEqual(["diabetes", "type", "2"]);
    expect(parseCodeQuery("leg leg leg").words).toEqual(["leg"]);
    expect(parseCodeQuery("a b c d e f g h i j").words).toHaveLength(8);
    expect(parseCodeQuery("Sjögren").words).toEqual(["sjögren"]);
    expect(parseCodeQuery("!!! ---").words).toEqual([]);
  });
});

describe("searchCodeIndex", () => {
  test("code prefix, with or without the dot, in code order", () => {
    expect(codes("E11")).toEqual(["E11.21", "E11.65", "E11.9"]);
    expect(codes("E119")).toEqual(["E11.9"]);
    expect(codes("e11.9")).toEqual(["E11.9"]);
    expect(codes("E1")).toEqual(["E10.9", "E11.21", "E11.65", "E11.9", "E13.9"]);
  });

  test("words in any order, as word prefixes; shortest title first (Q30)", () => {
    const found = searchCodeIndex(index, "mellitus type 2");
    expect(found.map((r) => r.code)).toEqual(["E11.65", "E11.9", "E11.21"]);
    const lengths = found.map((r) => r.display.length);
    expect([...lengths].sort((a, b) => a - b)).toEqual(lengths);
    expect(codes("diab")).toEqual(["E11.65", "E10.9", "E11.9", "E11.21", "E13.9", "O24.410"]);
  });

  test("a word must start a word of the title", () => {
    expect(codes("abetes")).toEqual([]);
    expect(codes("tension")).toEqual([]);
    expect(codes("hypert")).toEqual(["I10"]);
    expect(codes("primary")).toEqual(["I10"]);
  });

  test("a code-like query also searches titles (B12), code matches first", () => {
    expect(codes("B12")).toEqual(["B12.0", "D51.9"]);
  });

  test("letters outside ASCII", () => {
    expect(codes("sjögren")).toEqual(["M35.00"]);
  });

  test("too short, empty and no match", () => {
    expect(codes("d")).toEqual([]);
    expect(codes(" ")).toEqual([]);
    expect(codes("zzzzqqq")).toEqual([]);
  });

  test("limit applies across both parts, like the server", () => {
    expect(codes("E1", 2)).toEqual(["E10.9", "E11.21"]);
    expect(codes("diab", 3)).toEqual(["E11.65", "E10.9", "E11.9"]);
  });

  test("the input order of the list does not matter", () => {
    const reversed = buildCodeIndex([...LIST].reverse());
    expect(searchCodeIndex(reversed, "diab")).toEqual(searchCodeIndex(index, "diab"));
    expect(searchCodeIndex(reversed, "E1")).toEqual(searchCodeIndex(index, "E1"));
  });
});

describe("parseCodeLines", () => {
  test("reads CODE<TAB>title lines and skips the rest", () => {
    expect(parseCodeLines("I10\tEssential (primary) hypertension\n\nbad line\nE11.9\tType 2 x\n")).toEqual([
      { code: "I10", display: "Essential (primary) hypertension" },
      { code: "E11.9", display: "Type 2 x" },
    ]);
  });
});
