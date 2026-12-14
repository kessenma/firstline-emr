import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { looksLikeBundle, parseBundleTsv } from "./bundle";
import { bundledPath, parseCodeText } from "./load";
import {
  RXNORM_NOTICE,
  looksLikeRxnconso,
  normalizeRxcui,
  parseRxnconso,
  type RxnormParsed,
} from "./rxnorm";
import { CODE_LISTS, LOINC_SYSTEM, RXNORM_SYSTEM, findCodeList } from "./systems";

// Made-up RXNCONSO.RRF rows (RXCUI|LAT|TS|LUI|STT|SUI|ISPREF|RXAUI|SAUI|SCUI|SDUI|SAB|TTY|CODE|
// STR|SRL|SUPPRESS|CVF|). Names and numbers are invented; only the layout is NLM's.
const row = (rxcui: string, sab: string, tty: string, str: string, opts: { suppress?: string; cvf?: string; lat?: string } = {}) =>
  [rxcui, opts.lat ?? "ENG", "", "", "", "", "", "9" + rxcui, "", "", "", sab, tty, rxcui, str, "", opts.suppress ?? "N", opts.cvf ?? "4096", ""].join("|");

const RRF = [
  row("900001", "RXNORM", "IN", "examplamine"),
  row("900001", "RXNORM", "SY", "examplamine synonym"),
  row("900001", "MTHSPL", "SU", "EXAMPLAMINE"),
  row("900002", "RXNORM", "PIN", "examplamine hydrochloride"),
  row("900010", "RXNORM", "SCD", "examplamine hydrochloride 500 MG Oral Tablet"),
  row("900010", "RXNORM", "PSN", "examplamine HCl 500 MG Oral Tablet"),
  row("900011", "RXNORM", "SBD", "examplamine 500 MG Oral Tablet [Brandex]"),
  row("900012", "RXNORM", "SCD", "examplamine 1000 MG Oral Tablet", { suppress: "O" }),
  row("900013", "RXNORM", "SCD", "examplamine 250 MG Oral Tablet", { cvf: "" }),
  row("900014", "RXNORM", "SCD", "examplamine 750 MG Oral Tablet", { lat: "SPA" }),
  row("900003", "RXNORM", "MIN", "examplamine / samplazole"),
  row("900020", "RXNORM", "GPCK", "{28 (examplamine 500 MG Oral Tablet) } Pack"),
  row("900021", "RXNORM", "BN", "Brandex"),
  "",
].join("\n");

describe("RXNCONSO.RRF", () => {
  test("recognised by its layout", () => {
    expect(looksLikeRxnconso(RRF)).toBe(true);
    expect(looksLikeRxnconso("# header\n6809\tmetformin")).toBe(false);
  });

  test("keeps RXNORM ingredients, clinical drugs and generic packs, one name each", () => {
    const p = parseRxnconso(RRF);
    expect(p.badLines).toEqual([]);
    expect(p.concepts).toEqual([
      { code: "900001", display: "examplamine" },
      { code: "900002", display: "examplamine hydrochloride" },
      { code: "900003", display: "examplamine / samplazole" },
      { code: "900010", display: "examplamine hydrochloride 500 MG Oral Tablet" },
      { code: "900020", display: "{28 (examplamine 500 MG Oral Tablet) } Pack" },
    ]);
    expect(p.byTermType).toEqual({ IN: 1, PIN: 1, MIN: 1, SCD: 1, GPCK: 1 });
  });

  test("never keeps another source's names (UMLS-licensed in the full release)", () => {
    const p = parseRxnconso([row("900030", "MMSL", "IN", "licensed name"), row("900031", "VANDF", "SCD", "x")].join("\n"));
    expect(p.concepts).toEqual([]);
  });

  test("short rows are reported", () => {
    expect(parseRxnconso("900001|ENG|x\n").badLines).toEqual([1]);
  });

  test("RxCUIs are digits", () => {
    expect(normalizeRxcui(" 6809 ")).toBe("6809");
    expect(normalizeRxcui("A6809")).toBeNull();
  });
});

describe("bundles", () => {
  test("parseBundleTsv skips comments, dedupes and reports bad lines", () => {
    const p = parseBundleTsv("# c\n6809\tone\n6809\tdup\nabc\tbad\n\n12\t\n", normalizeRxcui);
    expect(p.concepts).toEqual([{ code: "6809", display: "one" }]);
    expect(p.badLines).toEqual([4, 6]);
    expect(looksLikeBundle("# c\n6809\tone")).toBe(true);
    expect(looksLikeBundle("6809|ENG|")).toBe(false);
  });

  test("parseCodeText picks the reader by list", () => {
    expect(parseCodeText(RRF, "rxnorm").format).toBe("rrf");
    expect(parseCodeText("# c\n900001\texamplamine\n", "rxnorm").concepts).toHaveLength(1);
    expect(() => parseCodeText("nothing here", "rxnorm")).toThrow(/Not an RxNorm file/);
    expect(() => parseCodeText("nothing here", "loinc")).toThrow(/Not a LOINC file/);
  });

  test("the bundled RxNorm list is readable, carries NLM's notice, and is the prescribable subset", () => {
    const text = gunzipSync(fs.readFileSync(bundledPath(CODE_LISTS.rxnorm))).toString("utf8");
    const p = parseCodeText(text, "rxnorm") as RxnormParsed;
    expect(p.badLines).toEqual([]);
    expect(p.concepts.length).toBeGreaterThan(20_000);
    const header = text.split("\n").filter((l) => l.startsWith("#")).map((l) => l.slice(2)).join(" ");
    expect(header).toContain(RXNORM_NOTICE);
    expect(header).toContain("SAB=RXNORM");
    expect(header).toContain("may not reflect the most current data");
    const names = new Map(p.concepts.map((c) => [c.code, c.display]));
    expect(names.get("6809")).toBe("metformin");
  });
});

describe("findCodeList", () => {
  test("by name or system URI", () => {
    expect(findCodeList("loinc")?.system).toBe(LOINC_SYSTEM);
    expect(findCodeList("RxNorm")?.system).toBe(RXNORM_SYSTEM);
    expect(findCodeList(RXNORM_SYSTEM)?.name).toBe("rxnorm");
    expect(findCodeList("http://snomed.info/sct")).toBeUndefined();
    expect(findCodeList("toString")).toBeUndefined();
    expect(findCodeList("")).toBeUndefined();
    expect(findCodeList(null)).toBeUndefined();
  });
});
