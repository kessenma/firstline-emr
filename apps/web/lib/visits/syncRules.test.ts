// Visits and their vitals and labs reach phones in clinical_lists and chart (Q88), and a removed
// visit or reading leaves phones while the server keeps it (README → Edge cases, Phase 4).
// Reads the PowerSync sync rules as text: the phone gets exactly what these queries select.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { resolve } from "path";

const RULES = readFileSync(
  resolve(import.meta.dir, "../../../powersync-server/config/sync-rules.yaml"),
  "utf8",
);

/** The text of one bucket definition: from `  <name>:` to the next bucket at the same indent. */
function bucket(name: string): string {
  const start = RULES.indexOf(`\n  ${name}:\n`);
  expect(start).toBeGreaterThan(-1);
  const rest = RULES.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z_]+:\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

/** Each `- SELECT ... FROM <table> WHERE ...` query of a bucket, by table. */
function queries(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const q of text.split(/\n\s+- SELECT /).slice(1)) {
    const table = /FROM\s+([a-z_]+)/.exec(q)?.[1];
    if (table) out.set(table, q.replace(/\s+/g, " "));
  }
  return out;
}

describe("visits on phones (sync rules)", () => {
  const lists = queries(bucket("clinical_lists"));
  const chart = queries(bucket("chart"));

  test("visits and observations ride in clinical_lists (triage, admins) and chart (doctors)", () => {
    for (const q of [lists, chart]) {
      expect(q.has("patient_encounters")).toBe(true);
      expect(q.has("patient_observations")).toBe(true);
    }
  });

  test("a removed visit or reading leaves phones (the server keeps the row)", () => {
    for (const table of ["patient_encounters", "patient_observations"]) {
      expect(lists.get(table)).toContain("status != 'entered_in_error'");
      expect(chart.get(table)).toContain("status != 'entered_in_error'");
    }
  });

  test("no other bucket sends visits or observations", () => {
    const elsewhere = RULES.replace(bucket("clinical_lists"), "").replace(bucket("chart"), "");
    expect(elsewhere).not.toMatch(/FROM\s+patient_encounters\b/);
    expect(elsewhere).not.toMatch(/FROM\s+patient_observations\b/);
  });
});
