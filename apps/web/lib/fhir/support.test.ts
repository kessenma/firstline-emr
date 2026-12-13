import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SUPPORT,
  getSupport,
  notSentToOpenEmr,
  parseSupportCell,
  type SupportDirection,
} from "./support";

// apps/web/lib/fhir → repo root
const MAPPING = join(
  import.meta.dir,
  "../../../../docs/features/openemr-compatibility/fhir-mapping.md",
);

interface MarkdownRow {
  record: string;
  fileExport: string;
  import: string;
  sendToOpenEmr: string;
}

function readWhatMovesTable(): MarkdownRow[] {
  const lines = readFileSync(MAPPING, "utf8").split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+What moves\s*$/.test(l));
  if (start < 0) throw new Error('fhir-mapping.md has no "## What moves" section');
  const rows: string[][] = [];
  let header: string[] | null = null;
  for (const line of lines.slice(start + 1)) {
    if (/^#/.test(line)) break;
    if (!line.trim().startsWith("|")) {
      if (header) break;
      continue;
    }
    const cells = line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());
    if (!header) header = cells;
    else if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells);
  }
  if (!header) throw new Error('"What moves" has no table');
  const col = (name: string) => {
    const i = header!.indexOf(name);
    if (i < 0) throw new Error(`"What moves" table has no "${name}" column`);
    return i;
  };
  const [rec, exp, imp, send] = [
    col("Firstline record"),
    col("File export"),
    col("Import"),
    col("Send to OpenEMR"),
  ];
  return rows.map((c) => ({
    record: c[rec],
    fileExport: c[exp],
    import: c[imp],
    sendToOpenEmr: c[send],
  }));
}

const DIRECTIONS: SupportDirection[] = ["fileExport", "import", "sendToOpenEmr"];

describe("support.ts agrees with fhir-mapping.md → What moves", () => {
  const table = readWhatMovesTable();

  test("the table was found and has rows", () => {
    expect(table.length).toBeGreaterThan(10);
  });

  test("same rows on both sides", () => {
    expect(SUPPORT.map((r) => r.record).sort()).toEqual(table.map((r) => r.record).sort());
  });

  test("every row's three statuses match", () => {
    const mismatches: string[] = [];
    for (const md of table) {
      const row = SUPPORT.find((r) => r.record === md.record);
      if (!row) continue; // reported by the test above
      for (const dir of DIRECTIONS) {
        const cell = md[dir];
        const verbatim = row.markdownCells?.[dir];
        if (verbatim !== undefined) {
          if (verbatim !== cell)
            mismatches.push(`${md.record} / ${dir}: Markdown "${cell}", code "${verbatim}"`);
          continue;
        }
        const parsed = parseSupportCell(cell);
        if (!parsed) {
          mismatches.push(`${md.record} / ${dir}: unrecognised Markdown cell "${cell}"`);
          continue;
        }
        const code = row[dir];
        if (
          parsed.status !== code.status ||
          (parsed.status === "later" && parsed.phase !== code.phase)
        ) {
          mismatches.push(
            `${md.record} / ${dir}: Markdown "${cell}" = ${parsed.status}${parsed.phase ? ` ${parsed.phase}` : ""}, ` +
              `code = ${code.status}${code.phase ? ` ${code.phase}` : ""}`,
          );
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe("support.ts rules", () => {
  test("keys are unique", () => {
    const keys = SUPPORT.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("every no / never has a reason (D11)", () => {
    const missing = SUPPORT.filter(
      (r) => DIRECTIONS.some((d) => r[d].status === "no" || r[d].status === "never") && !r.reason,
    ).map((r) => r.key);
    expect(missing).toEqual([]);
  });

  test("anything sent, or waiting to be, names its path (D20)", () => {
    for (const r of SUPPORT) {
      const sends = ["yes", "verify", "later"].includes(r.sendToOpenEmr.status);
      expect(`${r.key}: ${sends ? r.sendPath !== null : r.sendPath === null}`).toBe(
        `${r.key}: true`,
      );
    }
    expect(getSupport("surgery").sendPath).toBe("openemr-api");
    expect(getSupport("note").sendPath).toBe("openemr-api");
    expect(getSupport("patient").sendPath).toBe("fhir");
  });

  test("messaging never moves; staff are never sent", () => {
    const messaging = getSupport("messaging");
    for (const d of DIRECTIONS) expect(messaging[d].status).toBe("never");
    expect(getSupport("staff").sendToOpenEmr.status).toBe("never");
    // Family and social history go in the Firstline summary document (Q17), not as records.
    expect(notSentToOpenEmr().map((r) => r.key)).not.toContain("family_history");
    // The chief complaint too (Kyle, Q17 follow-up).
    expect(notSentToOpenEmr().map((r) => r.key)).not.toContain("chief_complaint");
    expect(getSupport("chief_complaint").sendPath).toBe("openemr-api");
    expect(getSupport("family_history").sendPath).toBe("openemr-api");
    expect(getSupport("social_history").sendPath).toBe("openemr-api");
    expect(() => getSupport("nope")).toThrow();
  });

  test("parseSupportCell", () => {
    expect(parseSupportCell("yes, if ready (see rules)")).toEqual({ status: "yes" });
    expect(parseSupportCell("no (O5)")).toEqual({ status: "no" });
    expect(parseSupportCell("never (D9)")).toEqual({ status: "never" });
    expect(parseSupportCell("**verify** (O7)")).toEqual({ status: "verify" });
    expect(parseSupportCell("Phase 4, needs a visit (O6)")).toEqual({ status: "later", phase: 4 });
    expect(parseSupportCell("to `imported_practitioners`")).toEqual({ status: "yes" });
    expect(parseSupportCell("nobody knows")).toBeNull();
    // "no" must be a word, not a prefix.
    expect(parseSupportCell("nothing")).toBeNull();
  });
});
