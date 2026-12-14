// lib/codes/loinc.ts
//
// LOINC (Regenstrief Institute): the subset Firstline ships, and readers for the two places its
// names come from. Pure apart from the injected `fetch`.
//
// Licence (https://loinc.org/license, read 2026-12-13): free for any use; portions may be built
// into software if the product carries the notice in LOINC_NOTICE (section 10), each code keeps one
// of LOINC's own display names unchanged (we keep LONG_COMMON_NAME), and terms with third-party
// copyright (EXTERNAL_COPYRIGHT_NOTICE) carry that notice too. Readers here drop those terms, so
// no third-party notice is needed. See data/codes/README.md.
//
//   Official file  Loinc.csv or LoincTableCore.csv from the LOINC download (needs a free LOINC
//                  account). `load-codes.ts loinc <file>` loads every ACTIVE term; with
//                  --write-bundle it writes the subset below.
//   Lookup         a FHIR terminology server's CodeSystem/$lookup, one code at a time (HL7's
//                  public tx.fhir.org serves the current LOINC release without an account). Used
//                  to build the bundle when no one has the official file at hand.
//
// Relative imports only (see systems.ts).

import type { ParsedCodeFile, ParsedConcept } from "./parse";
import { LOINC_SYSTEM } from "./systems";

/** Section 10 notice, verbatim. It must travel with every copy of the bundled subset. */
export const LOINC_NOTICE =
  "This material contains content from LOINC (http://loinc.org). LOINC is copyright © " +
  "Regenstrief Institute, Inc. and the Logical Observation Identifiers Names and Codes (LOINC) " +
  "Committee and is available at no cost under the license at http://loinc.org/license. " +
  "LOINC® is a registered United States trademark of Regenstrief Institute, Inc.";

/** 4548-4: digits, a hyphen and the mod-10 check digit. */
const LOINC_CODE = /^(\d{1,7})-(\d)$/;

/** LOINC's mod-10 check digit (the Luhn scheme the LOINC Users' Guide describes). */
export function loincCheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    let d = body.charCodeAt(body.length - 1 - i) - 48;
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10;
}

/** The code as stored (`4548-4`), or null when it isn't a LOINC code with a valid check digit. */
export function normalizeLoincCode(raw: string): string | null {
  const m = LOINC_CODE.exec(raw.trim());
  if (!m) return null;
  return loincCheckDigit(m[1]) === Number(m[2]) ? `${Number(m[1])}-${m[2]}` : null;
}

export type LoincGroup = "vital" | "lab";

/**
 * The bundled subset: vital signs (the codes OpenEMR writes, E2, plus the measurements around
 * them), the pre-op lab set of packages/shared/src/visits/vitals.ts, and common laboratory tests.
 * Codes only; names come from LOINC when the bundle is built. Every code here was ACTIVE in LOINC
 * 2.83 with no third-party copyright (checked when the bundle was built; the builder refuses
 * anything else).
 */
export const LOINC_SUBSET: readonly { code: string; group: LoincGroup }[] = [
  // Vital signs and body measurements
  ...[
    "8310-5", "8867-4", "9279-1", "85354-9", "8480-6", "8462-4", "59408-5", "2708-6", "8302-2",
    "29463-7", "39156-5", "85353-1", "9843-4", "8287-5", "8327-9", "96607-7", "59576-9",
    "8289-1", "77606-2", "3150-0", "3151-8", "8306-3", "8478-0", "8280-0", "72514-3", "9269-2",
    "3141-9",
  ].map((code) => ({ code, group: "vital" as const })),
  ...[
    // Pre-op set (vitals.ts PRE_OP_LABS)
    "4548-4", "1751-7", "2885-2", "1988-5", "4537-7", "718-7", "4544-3", "6690-2", "777-3",
    "5902-2", "14979-9", "6301-6", "6768-6", "1920-8", "1742-6", "882-1", "94500-6", "24356-8",
    // Blood count and differential
    "58410-2", "57021-8", "789-8", "787-2", "785-6", "786-4", "788-0", "32623-1", "770-8",
    "751-8", "736-9", "731-0", "5905-5", "742-7", "713-8", "711-2", "706-2", "704-7", "4679-7",
    "26464-8", "30341-2",
    // Metabolic panels, electrolytes, kidney, liver
    "51990-0", "24323-8", "2345-7", "2339-0", "1558-6", "41653-7", "14749-6", "2951-2",
    "2823-3", "2075-0", "2028-9", "1963-8", "3094-0", "2160-0", "62238-1", "98979-8", "17861-6",
    "1975-2", "1968-7", "2324-2", "2777-1", "19123-9", "2601-3", "3084-1", "16362-6", "2692-2",
    // Lipids, thyroid, heart, pancreas, inflammation
    "57698-3", "2093-3", "2571-8", "2085-9", "13457-7", "18262-6", "3016-3", "3024-7", "3051-0",
    "6598-7", "10839-9", "30934-4", "33762-6", "2157-6", "13969-1", "14804-9", "1798-8",
    "3040-3", "30522-7", "33959-8",
    // Coagulation, iron and vitamins
    "3255-7", "48065-7", "2276-4", "2498-4", "2500-7", "2502-3", "2132-9", "2284-8", "62292-8",
    // Urine
    "5811-5", "5803-2", "5804-0", "5792-7", "5797-6", "5794-3", "5799-2", "5802-4", "5770-3",
    "20405-7", "2106-3", "14957-5", "9318-7", "2161-8",
    // Pregnancy and hormones
    "2118-8", "21198-7", "2143-6", "2842-3", "10501-5", "15067-2", "2243-4", "2839-9", "2986-8",
    // Blood bank
    "883-9", "10331-7", "890-4",
    // Infections
    "56888-1", "7917-8", "5196-1", "16935-9", "13955-0", "20507-0", "5292-8", "22587-0",
    "32700-7", "70569-9", "94558-4", "92142-9", "92141-1", "78012-2", "11545-1", "38379-4",
    "600-7", "630-4", "625-4", "10704-5",
    // Blood gases and lactate
    "2744-1", "2019-8", "2703-7", "1960-4", "1925-7", "2524-7", "32693-4",
    // Tumour markers and other common tests
    "2857-1", "1834-1", "2039-6", "4625-0", "2357-2",
  ].map((code) => ({ code, group: "lab" as const })),
];

// ---------------------------------------------------------------------------------------------
// Official file (Loinc.csv / LoincTableCore.csv)
// ---------------------------------------------------------------------------------------------

/** RFC 4180 CSV: quoted fields may hold commas, doubled quotes and line breaks. */
export function* csvRows(text: string): Generator<string[]> {
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      yield row;
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    yield row;
  }
}

export interface LoincParseOptions {
  /** Keep only these codes (the bundle); every one must be found and ACTIVE. */
  codes?: readonly string[];
}

export interface LoincParsed extends ParsedCodeFile {
  /** Terms left out because STATUS isn't ACTIVE (DEPRECATED, DISCOURAGED, TRIAL). */
  skippedStatus: number;
  /** Terms left out because they carry a third-party copyright notice. */
  skippedCopyright: number;
}

/** True when the first line is a LOINC table header. */
export function looksLikeLoincCsv(text: string): boolean {
  const first = text.slice(0, 2000).split(/\r?\n/, 1)[0] ?? "";
  return /"?LOINC_NUM"?\s*,/.test(first) && first.includes("LONG_COMMON_NAME");
}

export function parseLoincCsv(text: string, options: LoincParseOptions = {}): LoincParsed {
  const rows = csvRows(text);
  const header = rows.next().value as string[] | undefined;
  const col = (name: string) => (header ?? []).indexOf(name);
  const iCode = col("LOINC_NUM");
  const iName = col("LONG_COMMON_NAME");
  const iStatus = col("STATUS");
  const iCopyright = col("EXTERNAL_COPYRIGHT_NOTICE");
  if (iCode < 0 || iName < 0 || iStatus < 0 || iCopyright < 0) {
    throw new Error(
      "Not a LOINC table: expected LOINC_NUM, LONG_COMMON_NAME, STATUS and " +
        "EXTERNAL_COPYRIGHT_NOTICE columns (Loinc.csv or LoincTableCore.csv)",
    );
  }
  const wanted = options.codes ? new Set(options.codes) : null;
  const concepts: ParsedConcept[] = [];
  const badLines: number[] = [];
  const seen = new Set<string>();
  const refused = new Map<string, string>();
  let skippedStatus = 0;
  let skippedCopyright = 0;
  let rowNo = 1;
  for (const row of rows) {
    rowNo++;
    if (row.length === 1 && row[0] === "") continue;
    const code = normalizeLoincCode(row[iCode] ?? "");
    const name = (row[iName] ?? "").trim();
    if (!code || !name) {
      if (badLines.length < 20) badLines.push(rowNo);
      continue;
    }
    if (wanted && !wanted.has(code)) continue;
    if ((row[iStatus] ?? "").trim() !== "ACTIVE") {
      skippedStatus++;
      refused.set(code, `status ${row[iStatus]}`);
      continue;
    }
    if ((row[iCopyright] ?? "").trim()) {
      skippedCopyright++;
      refused.set(code, "third-party copyright");
      continue;
    }
    if (seen.has(code)) continue;
    seen.add(code);
    concepts.push({ code, display: name });
  }
  if (wanted) {
    const missing = [...wanted].filter((c) => !seen.has(c));
    if (missing.length > 0) {
      throw new Error(
        `LOINC subset codes not usable: ${missing
          .map((c) => `${c} (${refused.get(c) ?? "not in file"})`)
          .join(", ")}`,
      );
    }
    concepts.sort((a, b) => options.codes!.indexOf(a.code) - options.codes!.indexOf(b.code));
  }
  return { format: "loinc-csv", concepts, skippedHeaders: 0, badLines, skippedStatus, skippedCopyright };
}

// ---------------------------------------------------------------------------------------------
// FHIR terminology server lookup
// ---------------------------------------------------------------------------------------------

type FhirParam = {
  name: string;
  valueString?: string;
  valueCode?: string;
  valueCoding?: { system?: string; code?: string };
  part?: FhirParam[];
  [key: string]: unknown;
};

export interface LookupResult {
  code: string;
  version: string | null;
  longCommonName: string | null;
  display: string | null;
  status: string | null;
  externalCopyright: string | null;
}

/** Reads a CodeSystem/$lookup answer (FHIR R4 Parameters) for one LOINC code. */
export function readLookup(code: string, body: { parameter?: FhirParam[] }): LookupResult {
  const out: LookupResult = {
    code,
    version: null,
    longCommonName: null,
    display: null,
    status: null,
    externalCopyright: null,
  };
  for (const p of body.parameter ?? []) {
    if (p.name === "version") out.version = p.valueString ?? null;
    else if (p.name === "display") out.display = p.valueString ?? null;
    else if (p.name === "designation") {
      const part = (n: string) => p.part?.find((x) => x.name === n);
      const lang = part("language")?.valueCode;
      const use = part("use")?.valueCoding;
      if ((lang === "en-US" || !lang) && use?.code === "LONG_COMMON_NAME" && !out.longCommonName) {
        out.longCommonName = part("value")?.valueString ?? null;
      }
    } else if (p.name === "property") {
      const name = p.part?.find((x) => x.name === "code")?.valueCode;
      const value = p.part?.find((x) => x.name === "value");
      const text = value
        ? ((value.valueString ?? value.valueCode ?? null) as string | null)
        : null;
      if (name === "STATUS") out.status = text;
      // Loinc.csv calls it EXTERNAL_COPYRIGHT_NOTICE; tx.fhir.org answers `Copyright`.
      if (name && /copyright/i.test(name) && name !== "EXTERNAL_COPYRIGHT_LINK" && text) {
        out.externalCopyright = text;
      }
    }
  }
  return out;
}

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

/**
 * Looks up each code on a FHIR terminology server. Every code must come back ACTIVE, without a
 * third-party copyright notice, and with a LONG_COMMON_NAME; otherwise this throws and nothing is
 * written.
 */
export async function lookupLoincCodes(
  baseUrl: string,
  codes: readonly string[],
  fetchImpl: FetchLike,
  concurrency = 4,
): Promise<{ concepts: ParsedConcept[]; versions: string[] }> {
  const base = baseUrl.replace(/\/+$/, "");
  const results: LookupResult[] = new Array(codes.length);
  let next = 0;
  const worker = async () => {
    while (next < codes.length) {
      const i = next++;
      const code = codes[i];
      const url =
        `${base}/CodeSystem/$lookup?system=${encodeURIComponent(LOINC_SYSTEM)}` +
        `&code=${encodeURIComponent(code)}&property=STATUS&property=EXTERNAL_COPYRIGHT_NOTICE` +
        "&property=COPYRIGHT&property=designation";
      const res = await fetchImpl(url, { headers: { Accept: "application/fhir+json" } });
      if (!res.ok) throw new Error(`LOINC ${code}: lookup answered HTTP ${res.status}`);
      results[i] = readLookup(code, (await res.json()) as { parameter?: FhirParam[] });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));

  const problems: string[] = [];
  for (const r of results) {
    if (r.status !== "ACTIVE") problems.push(`${r.code} (status ${r.status ?? "missing"})`);
    else if (r.externalCopyright) problems.push(`${r.code} (third-party copyright)`);
    else if (!r.longCommonName) problems.push(`${r.code} (no LONG_COMMON_NAME)`);
  }
  if (problems.length > 0) throw new Error(`LOINC subset codes not usable: ${problems.join(", ")}`);
  return {
    concepts: results.map((r) => ({ code: r.code, display: r.longCommonName!.trim() })),
    versions: [...new Set(results.map((r) => r.version ?? "unknown"))],
  };
}
