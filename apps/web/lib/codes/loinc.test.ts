import { describe, expect, test } from "bun:test";
import { gunzipSync } from "node:zlib";
import fs from "node:fs";
import { PRE_OP_LABS, VITAL_SIGNS } from "@firstline/shared/visits";
import { bundledPath } from "./load";
import { parseBundleTsv } from "./bundle";
import {
  LOINC_NOTICE,
  LOINC_SUBSET,
  csvRows,
  loincCheckDigit,
  looksLikeLoincCsv,
  lookupLoincCodes,
  normalizeLoincCode,
  parseLoincCsv,
  readLookup,
  type FetchLike,
} from "./loinc";
import { CODE_LISTS } from "./systems";

describe("LOINC codes", () => {
  test("check digit (mod 10)", () => {
    expect(loincCheckDigit("4548")).toBe(4);
    expect(loincCheckDigit("8480")).toBe(6);
    expect(loincCheckDigit("85354")).toBe(9);
    expect(loincCheckDigit("718")).toBe(7);
  });

  test("normalize accepts valid codes and refuses bad check digits", () => {
    expect(normalizeLoincCode(" 4548-4 ")).toBe("4548-4");
    expect(normalizeLoincCode("04548-4")).toBe("4548-4");
    expect(normalizeLoincCode("4548-5")).toBeNull();
    expect(normalizeLoincCode("4548")).toBeNull();
    expect(normalizeLoincCode("X1234-5")).toBeNull();
  });

  test("the subset has no duplicates and every code has a valid check digit", () => {
    const codes = LOINC_SUBSET.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of codes) expect(normalizeLoincCode(c)).toBe(c);
  });

  test("every vital-sign and pre-op lab constant is in the subset", () => {
    const subset = new Set(LOINC_SUBSET.map((c) => c.code));
    const used = [
      ...Object.values(VITAL_SIGNS).flatMap((v) => [v.code, ...(v.components ?? []).map((c) => c.code)]),
      ...PRE_OP_LABS.map((l) => l.code),
    ];
    expect(used.filter((c) => !subset.has(c))).toEqual([]);
  });
});

describe("the bundled LOINC subset", () => {
  const text = gunzipSync(fs.readFileSync(bundledPath(CODE_LISTS.loinc))).toString("utf8");
  const parsed = parseBundleTsv(text, normalizeLoincCode);
  const byCode = new Map(parsed.concepts.map((c) => [c.code, c.display]));

  test("holds exactly the subset, readable, with the LOINC notice", () => {
    expect(parsed.badLines).toEqual([]);
    expect(parsed.concepts.map((c) => c.code)).toEqual(LOINC_SUBSET.map((c) => c.code));
    const header = text
      .split("\n")
      .filter((l) => l.startsWith("#"))
      .map((l) => l.slice(2))
      .join(" ");
    expect(header).toContain(LOINC_NOTICE);
    expect(header).toContain(`LOINC ${CODE_LISTS.loinc.edition}`);
  });

  test("hemoglobin A1c is 4548-4", () => {
    expect(byCode.get("4548-4")).toBe("Hemoglobin A1c/Hemoglobin.total in Blood");
  });

  test("vital-sign displays match LOINC's long common names", () => {
    const off = Object.values(VITAL_SIGNS)
      .flatMap((v) => [{ code: v.code, display: v.display }, ...(v.components ?? [])])
      .filter((v) => byCode.get(v.code) !== v.display)
      .map((v) => v.code);
    expect(off).toEqual([]);
  });

  test("pre-op lab displays match LOINC's long common names, except the known one", () => {
    // 4537-7: vitals.ts says "Erythrocyte sedimentation rate by Westergren method"; LOINC 2.83's
    // long common name is "Erythrocyte [Sedimentation Rate] in Blood by Westergren method".
    // Reported to the lead (vitals.ts belongs to P4-0); empty this list once it is fixed.
    const off = PRE_OP_LABS.filter((l) => byCode.get(l.code) !== l.display).map((l) => l.code);
    expect(off).toEqual(["4537-7"]);
  });
});

describe("Loinc.csv", () => {
  // Made-up rows in the official column layout (the real file has ~40 columns).
  const csv = [
    '"LOINC_NUM","COMPONENT","STATUS","LONG_COMMON_NAME","EXTERNAL_COPYRIGHT_NOTICE"',
    '"4548-4","Hemoglobin A1c","ACTIVE","Example A1c, in ""Blood""",""',
    '"8480-6","Intravascular systolic","ACTIVE","Example systolic",""',
    '"2532-0","Lactate dehydrogenase","DISCOURAGED","Example LDH",""',
    '"44249-1","PHQ-9","ACTIVE","Example survey","Copyright © Someone"',
    '"1234-5","Bad check digit","ACTIVE","Broken",""',
    "",
  ].join("\r\n");

  test("csvRows handles quotes, doubled quotes and CRLF", () => {
    const rows = [...csvRows('a,"b,c","d ""e"""\r\n1,2,3')];
    expect(rows).toEqual([
      ["a", "b,c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });

  test("recognised by its header", () => {
    expect(looksLikeLoincCsv(csv)).toBe(true);
    expect(looksLikeLoincCsv("4548-4\tSomething")).toBe(false);
  });

  test("keeps ACTIVE terms without third-party copyright; reports bad rows", () => {
    const p = parseLoincCsv(csv);
    expect(p.concepts).toEqual([
      { code: "4548-4", display: 'Example A1c, in "Blood"' },
      { code: "8480-6", display: "Example systolic" },
    ]);
    expect(p.skippedStatus).toBe(1);
    expect(p.skippedCopyright).toBe(1);
    expect(p.badLines).toEqual([6]);
  });

  test("a subset must be found in full", () => {
    expect(parseLoincCsv(csv, { codes: ["8480-6", "4548-4"] }).concepts.map((c) => c.code)).toEqual([
      "8480-6",
      "4548-4",
    ]);
    expect(() => parseLoincCsv(csv, { codes: ["4548-4", "2532-0"] })).toThrow(/2532-0 \(status/);
    expect(() => parseLoincCsv(csv, { codes: ["44249-1"] })).toThrow(/third-party copyright/);
    expect(() => parseLoincCsv(csv, { codes: ["9279-1"] })).toThrow(/not in file/);
  });

  test("refuses a file without the needed columns", () => {
    expect(() => parseLoincCsv('"LOINC_NUM","LONG_COMMON_NAME"\n"4548-4","x"')).toThrow(
      /EXTERNAL_COPYRIGHT_NOTICE/,
    );
  });
});

describe("FHIR $lookup", () => {
  const answer = (code: string, status: string, name: string | null, copyright?: string) => ({
    resourceType: "Parameters",
    parameter: [
      { name: "version", valueString: "2.83" },
      { name: "display", valueString: `${name} (display)` },
      ...(name
        ? [
            {
              name: "designation",
              part: [
                { name: "language", valueCode: "fr-FR" },
                { name: "use", valueCoding: { code: "LONG_COMMON_NAME" } },
                { name: "value", valueString: "Nom français" },
              ],
            },
            {
              name: "designation",
              part: [
                { name: "language", valueCode: "en-US" },
                { name: "use", valueCoding: { code: "LONG_COMMON_NAME" } },
                { name: "value", valueString: name },
              ],
            },
          ]
        : []),
      { name: "property", part: [{ name: "code", valueCode: "STATUS" }, { name: "value", valueString: status }] },
      ...(copyright
        ? [{ name: "property", part: [{ name: "code", valueCode: "Copyright" }, { name: "value", valueString: copyright }] }]
        : []),
    ],
    code,
  });

  test("reads the English long common name, status and copyright", () => {
    const r = readLookup("4548-4", answer("4548-4", "ACTIVE", "Example A1c", "© X"));
    expect(r).toMatchObject({ version: "2.83", longCommonName: "Example A1c", status: "ACTIVE", externalCopyright: "© X" });
  });

  const fakeFetch =
    (answers: Record<string, unknown>): FetchLike =>
    async (url) => {
      const code = new URL(url).searchParams.get("code")!;
      return { ok: code in answers, status: code in answers ? 200 : 404, json: async () => answers[code] };
    };

  test("returns names in subset order when every code is usable", async () => {
    const { concepts, versions } = await lookupLoincCodes(
      "https://tx.example.org/r4/",
      ["8480-6", "4548-4"],
      fakeFetch({
        "4548-4": answer("4548-4", "ACTIVE", "Example A1c"),
        "8480-6": answer("8480-6", "ACTIVE", "Example systolic"),
      }),
    );
    expect(concepts).toEqual([
      { code: "8480-6", display: "Example systolic" },
      { code: "4548-4", display: "Example A1c" },
    ]);
    expect(versions).toEqual(["2.83"]);
  });

  test("refuses deprecated, copyrighted, unnamed or missing codes", async () => {
    const f = fakeFetch({
      "2532-0": answer("2532-0", "DISCOURAGED", "Example LDH"),
      "44249-1": answer("44249-1", "ACTIVE", "Example survey", "© Someone"),
      "8480-6": answer("8480-6", "ACTIVE", null),
    });
    await expect(lookupLoincCodes("https://x", ["2532-0", "44249-1", "8480-6"], f)).rejects.toThrow(
      /2532-0 \(status DISCOURAGED\), 44249-1 \(third-party copyright\), 8480-6 \(no LONG_COMMON_NAME\)/,
    );
    await expect(lookupLoincCodes("https://x", ["9279-1"], f)).rejects.toThrow(/HTTP 404/);
  });
});
