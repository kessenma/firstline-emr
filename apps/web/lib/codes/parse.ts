// lib/codes/parse.ts
//
// Reads the US government's ICD-10-CM code description files and Firstline's bundled copy.
// Pure: no database, no file system.
//
// Accepted formats (detected per file from its first data line):
//   order   icd10cm_order_<year>.txt / icd10cm-order-<year>.txt, the file OpenEMR loads
//           (library/standard_tables_capture.inc.php → icd_import). Fixed width: order number
//           (0-4), code (6-12), valid-for-coding flag (14), short title (16-75), long title (77-).
//           Only rows flagged 1 are kept: OpenEMR's search offers only those
//           (custom/code_types.inc.php: valid_for_coding = '1'), and they are exactly the rows of
//           the codes file below.
//   codes   icd10cm_codes_<year>.txt / icd10cm-codes-<year>.txt: code, spaces, long title.
//   tsv     data/codes/*.tsv(.gz): `code<TAB>display`, dotted code, `#` comment lines.

export interface ParsedConcept {
  /** Dotted, as published in the tabular list and stored in code_concepts (E11.9). */
  code: string;
  display: string;
}

/** order / codes: ICD-10-CM files; loinc-csv and rrf: see loinc.ts and rxnorm.ts. */
export type CodeFileFormat = "order" | "codes" | "tsv" | "loinc-csv" | "rrf";

export interface ParsedCodeFile {
  format: CodeFileFormat;
  concepts: ParsedConcept[];
  /** Order-file headers (not valid for coding) left out. */
  skippedHeaders: number;
  /** Lines that matched no format, with their 1-based line numbers (first 20). */
  badLines: number[];
}

const ORDER_LINE = /^\d{5} [A-Z0-9]/;
// A letter, then two to six letters or digits. The second character is usually a digit, but FY2027
// added categories with a letter there (QA0, QA1: QA0.0101 SCN2A-related neurodevelopmental
// disorder).
const UNDOTTED_CODE = /^[A-Z][0-9A-Z]{2,6}$/;

/** E119 → E11.9, E11 → E11, e11.9 → E11.9. The dot always follows the third character. */
export function formatIcd10cmCode(code: string): string {
  const bare = code.replace(/\./g, "").trim().toUpperCase();
  return bare.length > 3 ? `${bare.slice(0, 3)}.${bare.slice(3)}` : bare;
}

export function detectFormat(lines: string[]): CodeFileFormat | null {
  for (const line of lines) {
    if (!line.trim() || line.startsWith("#")) continue;
    if (line.includes("\t")) return "tsv";
    if (ORDER_LINE.test(line)) return "order";
    if (UNDOTTED_CODE.test(line.split(/\s+/)[0] ?? "")) return "codes";
    return null;
  }
  return null;
}

export function parseCodeFile(text: string): ParsedCodeFile {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const format = detectFormat(lines);
  if (!format) {
    throw new Error("Not an ICD-10-CM code descriptions file (order, codes or tsv format)");
  }

  const concepts: ParsedConcept[] = [];
  const badLines: number[] = [];
  let skippedHeaders = 0;
  const seen = new Set<string>();

  const push = (code: string, display: string, lineNo: number) => {
    const formatted = formatIcd10cmCode(code);
    const title = display.trim();
    if (!UNDOTTED_CODE.test(formatted.replace(".", "")) || !title) {
      if (badLines.length < 20) badLines.push(lineNo);
      return;
    }
    if (seen.has(formatted)) return;
    seen.add(formatted);
    concepts.push({ code: formatted, display: title });
  };

  lines.forEach((raw, i) => {
    const line = raw.replace(/\s+$/, "");
    if (!line || line.startsWith("#")) return;
    const lineNo = i + 1;
    if (format === "order") {
      if (!ORDER_LINE.test(line)) {
        if (badLines.length < 20) badLines.push(lineNo);
        return;
      }
      if (line.charAt(14) !== "1") {
        skippedHeaders++;
        return;
      }
      push(line.slice(6, 13), line.slice(77), lineNo);
    } else if (format === "codes") {
      const m = /^(\S+)\s+(.+)$/.exec(line);
      if (!m) {
        if (badLines.length < 20) badLines.push(lineNo);
        return;
      }
      push(m[1], m[2], lineNo);
    } else {
      const tab = line.indexOf("\t");
      if (tab < 0) {
        if (badLines.length < 20) badLines.push(lineNo);
        return;
      }
      push(line.slice(0, tab), line.slice(tab + 1), lineNo);
    }
  });

  return { format, concepts, skippedHeaders, badLines };
}

/** The bundled file: attribution header, then `code<TAB>display` in tabular order. */
export function toBundleTsv(concepts: ParsedConcept[], header: string[]): string {
  const out = header.map((h) => `# ${h}`.trimEnd());
  for (const c of concepts) {
    if (c.display.includes("\t") || c.display.includes("\n")) {
      throw new Error(`Display for ${c.code} contains a tab or newline`);
    }
    out.push(`${c.code}\t${c.display}`);
  }
  return out.join("\n") + "\n";
}
