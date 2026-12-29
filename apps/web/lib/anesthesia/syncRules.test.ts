// The anesthesia record on phones: anesthesia_record (every case, triage and admins), `chart` (a
// doctor's charts) and org_reference (the organization's lists) in the PowerSync sync rules
// (docs/features/anesthesia/contract.md, Sync). Reads the rules as text: a phone gets exactly
// what these queries select.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { resolve } from "path";
import { getTableColumns, getTableName } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { ANESTHESIA_TABLE_ORDER, ROUND2_ENTRY_TABLES } from "@firstline/shared/anesthesia";
import * as schema from "@/db/schema";

const RULES = readFileSync(
  resolve(import.meta.dir, "../../../powersync-server/config/sync-rules.yaml"),
  "utf8",
);
const BUCKET = "anesthesia_record";

/** The text of one bucket definition: from `  <name>:` to the next bucket at the same indent. */
function bucket(name: string): string {
  const start = RULES.indexOf(`\n  ${name}:\n`);
  expect(start).toBeGreaterThan(-1);
  const rest = RULES.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z_]+:\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

/** The bucket without its comment lines. */
const code = (text: string) =>
  text
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

/** Each `- SELECT ... FROM <table> WHERE ...` data query of a bucket, by table. */
function dataQueries(text: string): Map<string, string> {
  const out = new Map<string, string>();
  const data = code(text).split(/\n\s+data:\n/)[1] ?? "";
  for (const q of `\n${data}`.split(/\n\s+- SELECT /).slice(1)) {
    const table = /FROM\s+([a-z_]+)/.exec(q)?.[1];
    if (table) out.set(table, q.replace(/\s+/g, " ").trim());
  }
  return out;
}

// demo_space is server-only: which space a row belongs to decides its bucket, phones never need it
// (docs/features/demo-per-visitor.md).
const columnsOf = (table: PgTable) =>
  Object.values(getTableColumns(table))
    .map((c) => c.name)
    .filter((name) => name !== "demo_space")
    .sort();

const tableByName = new Map<string, PgTable>();
for (const value of Object.values(schema)) {
  if (value && typeof value === "object" && Symbol.for("drizzle:IsDrizzleTable") in (value as object)) {
    tableByName.set(getTableName(value as PgTable), value as PgTable);
  }
}

/** The organization's lists: every approved account gets them (org_reference). */
const ORG_LISTS = ["drug_list", "case_templates", "la_limit_tables"];
/**
 * A case's rows: triage and admins in anesthesia_record, doctors per chart in `chart`. Round 2
 * (docs/features/anesthesia/round-2/contract.md) adds two entry tables, drips and the handoff,
 * which go exactly where the first contract's entries go and nowhere else.
 */
const CASE_TABLES: string[] = [
  ...ANESTHESIA_TABLE_ORDER.filter((t) => !ORG_LISTS.includes(t)),
  ...ROUND2_ENTRY_TABLES,
];

describe("the anesthesia record on phones (sync rules)", () => {
  const record = dataQueries(bucket(BUCKET));
  const org = dataQueries(bucket("org_reference"));
  const chart = dataQueries(bucket("chart"));

  test("the record's tables: cases in anesthesia_record and chart, the lists in org_reference", () => {
    expect([...record.keys()].sort()).toEqual([...CASE_TABLES].sort());
    expect(CASE_TABLES.length).toBe(11);
    for (const t of CASE_TABLES) expect(`${t}: ${chart.has(t)}`).toBe(`${t}: true`);
    for (const t of ORG_LISTS) expect(`${t}: ${org.has(t)}`).toBe(`${t}: true`);
  });

  test("each query lists exactly the columns of its table", () => {
    const all = [...record, ...[...org].filter(([t]) => ORG_LISTS.includes(t)), ...[...chart].filter(([t]) => CASE_TABLES.includes(t as never))];
    expect(all.length).toBe(25);
    for (const [table, query] of all) {
      const listed = query
        .slice(0, query.indexOf(" FROM "))
        .split(",")
        .map((c) => c.trim())
        .sort();
      const drizzle = tableByName.get(table);
      expect(drizzle).toBeDefined();
      expect({ table, columns: listed }).toEqual({ table, columns: columnsOf(drizzle as PgTable) });
    }
  });

  test("single-table queries: no JOIN, ORDER BY, LIMIT or subquery", () => {
    for (const query of record.values()) {
      expect(query).not.toMatch(/\b(JOIN|ORDER BY|LIMIT|GROUP BY)\b/i);
      expect(query.match(/\bSELECT\b/gi)).toBeNull();
      expect(query).toMatch(/WHERE bucket\.anes_id = 'anesthesia' AND demo_space IS NULL$/);
    }
    for (const t of CASE_TABLES) expect(chart.get(t)).toMatch(/WHERE patient_id = bucket\.patient_id$/);
    for (const t of ORG_LISTS) expect(org.get(t)).toMatch(/WHERE bucket\.org_id = 'org'$/);
  });

  test("every case goes to triage and admins; the lists to every approved account", () => {
    const parameters = (name: string) => code(bucket(name)).split(/\n\s+data:\n/)[0].replace(/\s+/g, " ");
    expect(parameters(BUCKET)).toContain("FROM sync_scope WHERE user_id = request.user_id() AND scope = 'all'");
    expect(parameters("org_reference")).toContain("FROM users WHERE id = request.user_id() AND authorized = true");
  });

  test("struck entries are sent: a correction stays on the record", () => {
    for (const query of record.values()) expect(query).not.toContain("entered_in_error");
    for (const t of CASE_TABLES) expect(chart.get(t)).not.toContain("entered_in_error");
  });

  test("a demo visitor gets the organization's lists in demo_org, the same queries", () => {
    const demoOrg = dataQueries(bucket("demo_org"));
    for (const t of ORG_LISTS) expect(demoOrg.get(t)).toBe(org.get(t));
  });

  test("no other bucket sends these tables, and the switch is not synced", () => {
    const elsewhere = RULES.replace(bucket(BUCKET), "")
      .replace(bucket("org_reference"), "")
      .replace(bucket("chart"), "")
      .replace(bucket("demo_org"), "")
      // My cases: the slim case list (operation, day, room, status; no staffing, monitors or
      // charting) into its own client table, `case_list` (docs/features/my-cases/contract.md).
      .replace(bucket("case_list"), "")
      .replace(bucket("case_list_mission"), "")
      .replace(bucket("case_list_admin"), "")
      .replace(bucket("demo_case_list"), "");
    for (const table of [...ANESTHESIA_TABLE_ORDER, ...ROUND2_ENTRY_TABLES]) {
      expect(elsewhere).not.toMatch(new RegExp(`FROM\\s+${table}\\b`));
    }
    expect(RULES).not.toMatch(/FROM\s+org_feature_flags\b/);
  });
});
