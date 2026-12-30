// Demo visitors' own patients in the PowerSync sync rules (docs/features/demo-per-visitor.md,
// step B), read as text from apps/powersync-server/config/sync-rules.yaml. One rules file serves
// every install, the demo included, so these are the promises that keep an organization's server
// exactly as before:
//   - every bucket made for the demo asks for `demo_space IS NOT NULL` in its parameter query:
//     no row has one on an organization's server, so the bucket never exists there;
//   - every bucket shared by many accounts sends only rows without a space (`demo_space IS
//     NULL`, true for every row there), so one visitor's rows never reach another account;
//   - the buckets that would carry the seeded clinic's patients leave visitors' own accounts out.
// The database side (which row has which space, who holds which chart) is in spaces.db.test.ts.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { resolve } from "path";
import { getTableColumns, getTableName } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { SPACE_TABLES } from "./spaces";

const RULES = readFileSync(resolve(import.meta.dir, "../../../powersync-server/config/sync-rules.yaml"), "utf8");

type Query = { table: string; source: string; columns: string; where: string };

function bucket(name: string): string {
  const start = RULES.indexOf(`\n  ${name}:\n`);
  expect(start).toBeGreaterThan(-1);
  const rest = RULES.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z_]+:\n/);
  return (next < 0 ? rest : rest.slice(0, next + 1))
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");
}

const parameters = (name: string) => bucket(name).split(/\n\s+data:\n/)[0].replace(/\s+/g, " ");

function dataQueries(name: string): Query[] {
  const data = bucket(name).split(/\n\s+data:\n/)[1] ?? "";
  return `\n${data}`
    .split(/\n\s+- SELECT\s/)
    .slice(1)
    .map((q) => {
      const flat = q.replace(/\s+/g, " ").trim();
      const m = /^(.*) FROM ([a-z_]+)(?: AS ([a-z_]+))? WHERE (.*)$/.exec(flat);
      if (!m) throw new Error(`can't read: ${flat.slice(0, 80)}`);
      return { columns: m[1], source: m[2], table: m[3] ?? m[2], where: m[4] };
    });
}

const bucketNames = [...RULES.matchAll(/\n {2}([a-z_]+):\n/g)].map((m) => m[1]);
const demoBuckets = bucketNames.filter((n) => n.startsWith("demo_"));

/** Tables that carry demo_space (from the schema). */
const spaced = new Set<string>();
for (const value of Object.values(schema)) {
  if (value && typeof value === "object" && Symbol.for("drizzle:IsDrizzleTable") in (value as object)) {
    const table = value as PgTable;
    if (Object.values(getTableColumns(table)).some((c) => c.name === "demo_space")) {
      spaced.add(getTableName(table));
    }
  }
}

/**
 * Buckets keyed by the requesting account's own rows or by one chart or thread: they hold
 * nothing of another space by construction (patient_access and care-team places keep to the
 * space, thread participants are the space's own accounts).
 */
const PER_PERSON_OR_CHART = ["user_data", "user_care_team", "user_internal_messaging", "user_telegram_messaging", "chart"];

describe("demo visitors' own patients in the sync rules", () => {
  test("the space column is on every table a visitor's copy writes, and on the accounts", () => {
    for (const t of [...SPACE_TABLES, "users", "admins", "user_settings"]) {
      expect(`${t}: ${spaced.has(t)}`).toBe(`${t}: true`);
    }
  });

  test("the demo buckets exist only where an account has a space", () => {
    expect(demoBuckets.sort()).toEqual(["demo_admin", "demo_case_list", "demo_org", "demo_space", "demo_space_admin"]);
    for (const name of demoBuckets) {
      expect(`${name}: ${parameters(name)}`).toContain("AND demo_space IS NOT NULL");
      expect(`${name}: ${parameters(name)}`).toContain("request.user_id()");
    }
  });

  test("shared buckets send rows without a space only", () => {
    const shared = bucketNames.filter((n) => !n.startsWith("demo_") && !PER_PERSON_OR_CHART.includes(n));
    expect(shared.length).toBeGreaterThan(5);
    for (const name of shared) {
      for (const q of dataQueries(name)) {
        if (!spaced.has(q.source)) continue;
        expect(`${name}/${q.table}: ${q.where}`).toMatch(/ AND demo_space IS NULL$/);
      }
    }
    for (const q of dataQueries("demo_admin")) {
      if (spaced.has(q.source)) expect(`demo_admin/${q.table}: ${q.where}`).toMatch(/ AND demo_space IS NULL$/);
    }
    for (const q of dataQueries("demo_org")) expect(spaced.has(q.source)).toBe(false);
  });

  test("the buckets with the seeded clinic's patients leave visitors' own accounts out", () => {
    expect(parameters("global")).toContain("FROM admins WHERE user_id = request.user_id() AND demo_space IS NULL");
    expect(parameters("org_reference")).toContain("AND authorized = true AND demo_space IS NULL");
    // The chart buckets of the organization go to sync_scope 'all', which a visitor never has
    // (chart_sync_scope.sql): checked in chartSyncRules.test.ts and spaces.db.test.ts.
  });

  test("a space's buckets send that space's rows only", () => {
    for (const name of ["demo_space", "demo_space_admin"]) {
      expect(parameters(name)).toMatch(/SELECT demo_space AS space FROM/);
      for (const q of dataQueries(name)) {
        expect(`${name}/${q.table}: ${q.where}`).toBe(`${name}/${q.table}: demo_space = bucket.space`);
      }
    }
  });

  test("a visitor's admin never gets the seeded clinic's charts or staff messages", () => {
    const tables = dataQueries("demo_admin").map((q) => q.source);
    for (const t of [...SPACE_TABLES, "internal_messages", "internal_message_threads", "telegram_link_codes", "user_messages"]) {
      expect(tables).not.toContain(t);
    }
  });

  test("the demo buckets send the same queries as the organization's, bar the filters", () => {
    const strip = (w: string) => w.replace(/^bucket\.[a-z_]+ = '[a-z]+'/, "").replace(/ AND demo_space IS NULL$/, "");
    const org = new Map(dataQueries("org_reference").map((q) => [q.table, q]));
    for (const q of dataQueries("demo_org")) {
      expect(q.columns).toBe(org.get(q.table)!.columns);
      expect(strip(q.where)).toBe(strip(org.get(q.table)!.where));
    }
    expect(dataQueries("demo_space").find((q) => q.table === "patient_list")!.columns).toBe(
      org.get("patient_list")!.columns,
    );
    const global = new Map(dataQueries("global").map((q) => [q.table, q]));
    for (const name of ["demo_admin", "demo_space_admin"]) {
      for (const q of dataQueries(name)) {
        expect(`${name}/${q.table}: ${q.columns}`).toBe(`${name}/${q.table}: ${global.get(q.table)!.columns}`);
      }
    }
  });
});
