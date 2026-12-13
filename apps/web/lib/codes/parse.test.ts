import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { detectFormat, formatIcd10cmCode, parseCodeFile, toBundleTsv } from "./parse";
import { bundledPath, readCodeFile } from "./load";
import { CODE_LISTS, ICD10CM_SYSTEM } from "./systems";
import { ICD10_CM } from "../fhir/systems";

// Lines copied from the FY2027 CMS/CDC files (US government work).
const ORDER = [
  "00001 A00     0 Cholera                                                      Cholera",
  "00002 A000    1 Cholera due to Vibrio cholerae 01, biovar cholerae           Cholera due to Vibrio cholerae 01, biovar cholerae",
  "00004 A009    1 Cholera, unspecified                                         Cholera, unspecified",
  "30624 QA00101 1 SCN2A-related neurodevelopmental disorder                    SCN2A-related neurodevelopmental disorder",
].join("\r\n");

const CODES = [
  "A000    Cholera due to Vibrio cholerae 01, biovar cholerae",
  "E119    Type 2 diabetes mellitus without complications",
  "QA171   Lynch syndrome",
].join("\r\n");

describe("formatIcd10cmCode", () => {
  test("puts the dot after the third character", () => {
    expect(formatIcd10cmCode("E119")).toBe("E11.9");
    expect(formatIcd10cmCode("e11.9")).toBe("E11.9");
    expect(formatIcd10cmCode("A00")).toBe("A00");
    expect(formatIcd10cmCode("S82201A")).toBe("S82.201A");
    expect(formatIcd10cmCode("QA00101")).toBe("QA0.0101");
  });
});

describe("parseCodeFile", () => {
  test("order file: keeps codes valid for coding, long titles, drops headers", () => {
    const parsed = parseCodeFile(ORDER);
    expect(parsed.format).toBe("order");
    expect(parsed.skippedHeaders).toBe(1);
    expect(parsed.badLines).toEqual([]);
    expect(parsed.concepts).toEqual([
      { code: "A00.0", display: "Cholera due to Vibrio cholerae 01, biovar cholerae" },
      { code: "A00.9", display: "Cholera, unspecified" },
      { code: "QA0.0101", display: "SCN2A-related neurodevelopmental disorder" },
    ]);
  });

  test("codes file", () => {
    const parsed = parseCodeFile(CODES);
    expect(parsed.format).toBe("codes");
    expect(parsed.concepts.map((c) => c.code)).toEqual(["A00.0", "E11.9", "QA1.71"]);
    expect(parsed.concepts[1].display).toBe("Type 2 diabetes mellitus without complications");
  });

  test("bundle tsv round-trips with its header", () => {
    const concepts = parseCodeFile(CODES).concepts;
    const tsv = toBundleTsv(concepts, ["Source: test"]);
    expect(tsv.startsWith("# Source: test\n")).toBe(true);
    const back = parseCodeFile(tsv);
    expect(back.format).toBe("tsv");
    expect(back.concepts).toEqual(concepts);
  });

  test("reports lines it can't read instead of loading them", () => {
    const parsed = parseCodeFile(`${CODES}\r\n???? not a code`);
    expect(parsed.badLines).toEqual([4]);
    expect(parsed.concepts).toHaveLength(3);
  });

  test("rejects files that are no code list", () => {
    expect(detectFormat(["hello world"])).toBeNull();
    expect(() => parseCodeFile("<html>not found</html>")).toThrow();
  });
});

describe("bundled ICD-10-CM", () => {
  const list = CODE_LISTS.icd10cm;

  test("system matches the FHIR mappers' constant", () => {
    expect(ICD10CM_SYSTEM).toBe(ICD10_CM);
    expect(list.system).toBe(ICD10_CM);
  });

  test("file is small, complete and carries the attribution", () => {
    const file = bundledPath(list);
    expect(fs.statSync(file).size).toBeLessThan(3 * 1024 * 1024);
    const parsed = readCodeFile(file);
    expect(parsed.format).toBe("tsv");
    expect(parsed.badLines).toEqual([]);
    expect(parsed.concepts.length).toBeGreaterThan(70_000);
    const byCode = new Map(parsed.concepts.map((c) => [c.code, c.display]));
    expect(byCode.get("E11.9")).toBe("Type 2 diabetes mellitus without complications");
    expect(byCode.get("S82.201A")).toBeDefined();
    const head = gunzipSync(fs.readFileSync(file)).toString("utf8", 0, 2000);
    expect(head).toContain("National Center for Health Statistics");
    expect(head).toContain("does not imply endorsement");
  });
});
