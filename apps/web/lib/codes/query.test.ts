import { describe, expect, test } from "bun:test";
import { likePrefix, parseCodeQuery } from "./query";

describe("parseCodeQuery", () => {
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
  });

  test("FY2027 codes with a letter second (QA0.0101)", () => {
    expect(parseCodeQuery("QA00101").codePrefix).toBe("QA0.0101");
    expect(parseCodeQuery("qa0").codePrefix).toBe("QA0");
  });

  test("words are not codes", () => {
    expect(parseCodeQuery("diab").codePrefix).toBeNull();
    expect(parseCodeQuery("diabetes").codePrefix).toBeNull();
    expect(parseCodeQuery("type 2").codePrefix).toBeNull();
    expect(parseCodeQuery("E11 9").codePrefix).toBeNull();
  });

  test("words become an all-words prefix tsquery, any order", () => {
    const q = parseCodeQuery("Diabetes, TYPE-2");
    expect(q.words).toEqual(["diabetes", "type", "2"]);
    expect(q.tsQuery).toBe("diabetes:* & type:* & 2:*");
  });

  test("a code also searches as a word (B12 is in titles)", () => {
    const q = parseCodeQuery("B12");
    expect(q.codePrefix).toBe("B12");
    expect(q.tsQuery).toBe("b12:*");
  });

  test("tsquery syntax in the input is dropped, not passed through", () => {
    const q = parseCodeQuery("fever' | !cough & (x:*");
    expect(q.tsQuery).toBe("fever:* & cough:* & x:*");
    expect(parseCodeQuery("!!! ---").tsQuery).toBeNull();
  });

  test("duplicate words collapse and the word count is capped", () => {
    expect(parseCodeQuery("leg leg leg").words).toEqual(["leg"]);
    expect(parseCodeQuery("a b c d e f g h i j").words).toHaveLength(8);
  });

  test("letters outside ASCII stay in words", () => {
    expect(parseCodeQuery("Sjögren").words).toEqual(["sjögren"]);
  });
});

describe("parseCodeQuery for LOINC and RxNorm", () => {
  test("LOINC codes and prefixes", () => {
    expect(parseCodeQuery("4548-4", "loinc").codePrefix).toBe("4548-4");
    expect(parseCodeQuery("4548", "loinc").codePrefix).toBe("4548");
    expect(parseCodeQuery("4548-", "loinc").codePrefix).toBe("4548-");
    expect(parseCodeQuery("hemoglobin a1c", "loinc").codePrefix).toBeNull();
    expect(parseCodeQuery("4548-4", "loinc").tsQuery).toBe("4548:* & 4:*");
  });

  test("RxCUIs", () => {
    expect(parseCodeQuery("6809", "rxnorm").codePrefix).toBe("6809");
    expect(parseCodeQuery("metformin 500", "rxnorm").codePrefix).toBeNull();
    expect(parseCodeQuery("metformin 500", "rxnorm").tsQuery).toBe("metformin:* & 500:*");
  });

  test("ICD-shaped text is not a code in the other lists, and the other way round", () => {
    expect(parseCodeQuery("E11.9", "loinc").codePrefix).toBeNull();
    expect(parseCodeQuery("E119", "rxnorm").codePrefix).toBeNull();
    expect(parseCodeQuery("4548-4").codePrefix).toBeNull();
  });
});

describe("likePrefix", () => {
  test("escapes LIKE wildcards", () => {
    expect(likePrefix("E11.9")).toBe("E11.9%");
    expect(likePrefix("a%b_c\\")).toBe("a\\%b\\_c\\\\%");
  });
});
