// apps/web/lib/testAccounts/removalPlan.test.ts
//
// Holds the removal plan against the schema itself (the newest drizzle snapshot), so a table or
// a link added later can't be forgotten:
//   - every table has a line in TABLE_DECISIONS, and no line names a table that is gone;
//   - a line that says "goes with the account / patient / parent" is true: that cascade exists;
//   - no foreign key to users or patients is left that would block the removal;
//   - every statement names a table and columns that exist.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { AUTHORED_CASE_TABLES, FILE_COLUMNS, OIDC_ACCOUNT_TABLES, REMOVAL_STEPS, TABLE_DECISIONS } from "./removalPlan";

interface SnapshotTable {
  name: string;
  columns: Record<string, { name: string; type: string; notNull?: boolean }>;
  foreignKeys: Record<string, { tableTo: string; columnsFrom: string[]; onDelete?: string }>;
}

const META = join(import.meta.dir, "..", "..", "db", "migrations", "meta");
const newest = readdirSync(META)
  .filter((name) => /^\d{4}_snapshot\.json$/.test(name))
  .sort()
  .at(-1)!;
const snapshot = JSON.parse(readFileSync(join(META, newest), "utf8")) as { tables: Record<string, SnapshotTable> };
const tables = new Map(Object.values(snapshot.tables).map((table) => [table.name, table]));
const linksOf = (table: string) => Object.values(tables.get(table)?.foreignKeys ?? {});
const cascadesTo = (table: string, to: string) => linksOf(table).some((fk) => fk.tableTo === to && fk.onDelete === "cascade");
const stepsFor = (table: string) => REMOVAL_STEPS.filter((step) => step.table === table);

describe("the removal plan and the schema", () => {
  test("the snapshot is read (sanity check)", () => {
    expect(tables.size).toBeGreaterThan(120);
    expect(tables.has("test_accounts")).toBe(true);
  });

  test("every table has a line, and no line is stale", () => {
    expect(Object.keys(TABLE_DECISIONS).sort()).toEqual([...tables.keys()].sort());
  });

  test("a line that says rows go with the account, the patient or a parent names a cascade that exists", () => {
    const wrong: string[] = [];
    for (const [table, decision] of Object.entries(TABLE_DECISIONS)) {
      if (decision.how === "with-account" && !cascadesTo(table, "users")) wrong.push(`${table}: no cascade to users`);
      if (decision.how === "with-patient" && !cascadesTo(table, "patients")) wrong.push(`${table}: no cascade to patients`);
      if (decision.how === "with-parent") {
        if (!decision.via || !cascadesTo(table, decision.via)) wrong.push(`${table}: no cascade to ${decision.via}`);
        // The parent's own rows must leave too.
        const parent = decision.via ? TABLE_DECISIONS[decision.via] : undefined;
        if (!parent || parent.how === "kept" || parent.how === "no-link" || parent.how === "name-cleared") {
          wrong.push(`${table}: parent ${decision.via} is not removed`);
        }
      }
      if (decision.how === "steps" && stepsFor(table).length === 0) wrong.push(`${table}: no statement`);
      if (decision.how === "name-cleared" && !linksOf(table).some((fk) => fk.tableTo === "users" && fk.onDelete === "set null")) {
        wrong.push(`${table}: no link to users that the database clears`);
      }
      if (decision.how === "no-link" && linksOf(table).some((fk) => fk.tableTo === "users" || fk.tableTo === "patients")) {
        wrong.push(`${table}: has a link to users or patients after all`);
      }
    }
    expect(wrong).toEqual([]);
  });

  test("no foreign key to users or patients is left that would block the removal", () => {
    const blocking: string[] = [];
    for (const table of tables.values()) {
      for (const fk of Object.values(table.foreignKeys)) {
        if (fk.tableTo !== "users" && fk.tableTo !== "patients") continue;
        if (fk.onDelete === "cascade" || fk.onDelete === "set null") continue;
        // The database would refuse the delete: a statement must deal with this very column.
        for (const column of fk.columnsFrom) {
          const dealt = stepsFor(table.name).some((step) => new RegExp(`\\b${column}\\b`).test(step.sql));
          if (!dealt) blocking.push(`${table.name}.${column} -> ${fk.tableTo} (${fk.onDelete ?? "no action"})`);
        }
      }
    }
    expect(blocking).toEqual([]);
  });

  test("links between other tables don't block either: a deleted row's children cascade, are cleared, or go first", () => {
    // For every table a statement deletes from: each foreign key pointing AT it either cascades,
    // is set null, or belongs to a table with an earlier statement.
    const problems: string[] = [];
    const deletes = REMOVAL_STEPS.map((step, at) => ({ ...step, at })).filter((step) => step.action === "delete");
    for (const step of deletes) {
      for (const child of tables.values()) {
        for (const fk of Object.values(child.foreignKeys)) {
          if (fk.tableTo !== step.table || child.name === step.table) continue;
          if (fk.onDelete === "cascade" || fk.onDelete === "set null") continue;
          const earlier = REMOVAL_STEPS.slice(0, step.at).some(
            (before) => before.table === child.name && fk.columnsFrom.some((column) => new RegExp(`\\b${column}\\b`).test(before.sql)),
          );
          if (!earlier) problems.push(`${child.name}.${fk.columnsFrom.join(",")} -> ${step.table} (${fk.onDelete ?? "no action"})`);
        }
      }
    }
    expect([...new Set(problems)]).toEqual([]);
  });

  test("every statement names a table that exists and columns it has", () => {
    const wrong: string[] = [];
    for (const step of REMOVAL_STEPS) {
      const table = tables.get(step.table);
      if (!table) {
        wrong.push(`${step.table}: no such table`);
        continue;
      }
      const columns = new Set(Object.keys(table.columns));
      // The statement's own part: what comes before the first sub-select.
      const own = step.sql.replace(/\(SELECT[\s\S]*$/, "");
      const named = [...own.matchAll(/"([a-z_0-9]+)"/g)].map((m) => m[1]).filter((name) => name !== step.table);
      const bare = /WHERE\s+\(?"?([a-z_0-9]+)"?/.exec(own)?.[1];
      for (const name of [...named, ...(bare ? [bare] : [])]) {
        if (!columns.has(name) && name !== "payload") wrong.push(`${step.table}.${name}`);
      }
      if (step.sql.includes("payload") && !columns.has("payload")) wrong.push(`${step.table}.payload`);
    }
    expect([...new Set(wrong)]).toEqual([]);
  });

  test("tables named inside sub-selects exist, with the columns asked", () => {
    const wrong: string[] = [];
    for (const step of REMOVAL_STEPS) {
      for (const m of step.sql.matchAll(/SELECT (id|email)(?:::text)? FROM ([a-z_]+)(?: WHERE ([a-z_]+))?/g)) {
        if (m[2] === "ta_users" || m[2] === "ta_patients") continue;
        const table = tables.get(m[2]);
        if (!table) wrong.push(`${m[2]}: no such table`);
        else {
          if (!(m[1] in table.columns)) wrong.push(`${m[2]}.${m[1]}`);
          if (m[3] && !(m[3] in table.columns)) wrong.push(`${m[2]}.${m[3]}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test("the lists of like tables are real: each has the column the statements use", () => {
    for (const name of AUTHORED_CASE_TABLES) expect(`${name}: ${"author_id" in (tables.get(name)?.columns ?? {})}`).toBe(`${name}: true`);
    for (const name of OIDC_ACCOUNT_TABLES) expect(`${name}: ${"payload" in (tables.get(name)?.columns ?? {})}`).toBe(`${name}: true`);
    for (const f of FILE_COLUMNS) {
      expect(`${f.table}.${f.column}: ${f.column in (tables.get(f.table)?.columns ?? {})}`).toBe(`${f.table}.${f.column}: true`);
    }
  });

  test("a column that names a person without a foreign key is looked at: uuid or text columns ending in a person's role", () => {
    // Loose links the schema does not declare. Each is either dealt with by a statement, sits in
    // a table whose rows leave anyway, or is listed here with the reason it stays.
    const STAYS: Record<string, string> = {
      "chart_access_log.user_id": "who opened a chart that is not removed stays on record",
      "data_exchange_log.api_client_id": "an API client, not a person",
      "notifications.source_id": "the row a notice is about, not a person",
      "external_identifiers.local_id": "dealt with for patients; other kinds of record are not accounts",
      "fhir_deleted_resources.resource_id": "a record's id, not a person",
      "users.admin_created_by": "accounts a test admin created join the set before any statement runs (remove.ts)",
    };
    expect(readFileSync(join(import.meta.dir, "remove.ts"), "utf8")).toContain("admin_created_by->>'adminId'");
    const loose: string[] = [];
    for (const table of tables.values()) {
      const decision = TABLE_DECISIONS[table.name];
      if (!decision || decision.how === "with-account" || decision.how === "with-parent") continue;
      const declared = new Set(Object.values(table.foreignKeys).flatMap((fk) => fk.columnsFrom));
      for (const column of Object.values(table.columns)) {
        if (declared.has(column.name)) continue;
        if (!/(^|_)(user_id|sender_id|dr_id|uploaded_by|assigned_by|reviewed_by|sent_by|created_by|created_by_id|recorded_by_id|author_id|editor_id|actor_user_id|cancelled_by_user_id)$/.test(column.name)) continue;
        const key = `${table.name}.${column.name}`;
        if (key in STAYS) continue;
        const dealt = stepsFor(table.name).some((step) => new RegExp(`\\b${column.name}\\b`).test(step.sql));
        if (!dealt) loose.push(key);
      }
    }
    expect(loose).toEqual([]);
  });
});
