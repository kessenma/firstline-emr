// What an admin's phone backup can read (docs/features/admin-api-fixes/README.md, P3B). A
// backup made on the phone reads the backup lists (FULL_MIGRATION_TABLES in
// @firstline/shared/admin) from the phone's own copy of the data, so each table has to reach
// admins' phones, and with the columns a server backup holds (columnMaps.ts): a backup made on
// the phone then carries the same records as one made on the server. Read as text from
// apps/powersync-server/config/sync-rules.yaml.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { resolve } from "path";
import { FULL_MIGRATION_TABLES, KEPT_ON_SERVER_TABLES } from "@firstline/shared/admin";
import { TABLE_COLUMN_MAPS } from "./columnMaps";
import { tablesFromBackupData } from "./restoreService";
import { bufferSource, summarizeBackupBytes } from "./stream/backupFile";
import { previewBackupFile } from "./stream/preview";
import { splitBackupTables } from "./tables";

const RULES = readFileSync(resolve(import.meta.dir, "../../../powersync-server/config/sync-rules.yaml"), "utf8");

type Query = { bucket: string; table: string; columns: string[]; where: string };

/** Every data query of the rules file: its bucket, client table, columns and filter. */
function dataQueries(): Query[] {
  const out: Query[] = [];
  const names = [...RULES.matchAll(/\n {2}([a-z_]+):\n/g)];
  names.forEach((m, i) => {
    const end = i + 1 < names.length ? names[i + 1].index : RULES.length;
    const body = RULES.slice(m.index, end)
      .split("\n")
      .filter((l) => !l.trim().startsWith("#"))
      .join("\n");
    const data = body.split(/\n\s+data:\n/)[1] ?? "";
    for (const q of `\n${data}`.split(/\n\s+- SELECT\s/).slice(1)) {
      const flat = q.replace(/\s+/g, " ").trim();
      const found = /^(.*) FROM ([a-z_]+)(?: AS ([a-z_]+))?(?: WHERE (.*))?$/.exec(flat);
      if (!found) throw new Error(`can't read: ${flat.slice(0, 80)}`);
      const columns = found[1].split(",").map((c) => c.trim());
      out.push({ bucket: m[1], table: found[3] ?? found[2], columns, where: found[4] ?? "" });
    }
  });
  return out;
}

const queries = dataQueries();
const sorted = (list: readonly string[]) => [...list].sort();

/**
 * The buckets an approved admin's phone gets on an organization's server: all of them but the
 * demo visitors' own (demo_*) and the per-chart one (admins hold every chart through
 * sync_scope 'all', so they have no `chart` bucket).
 */
const adminQueries = queries.filter((q) => !q.bucket.startsWith("demo_") && q.bucket !== "chart");

/** Backup tables that reach admins' phones in P3B: the global bucket sends them. */
const P3B_TABLES = [
  "legal_documents",
  "legal_document_versions",
  "user_agreements",
  "patient_consents",
  "mission_requests",
] as const;

/**
 * Backup tables no phone receives, each with the reason (lead's decision, P3B). The phone's
 * Backups screen shows them as kept on the server (KEPT_ON_SERVER_TABLES).
 */
const NOT_ON_ADMIN_PHONES: Record<string, string> = {
  notifications: "phones would hold only the last 30 days, which the rules can't express",
  notification_recipients: "goes with notifications",
  organization_profile: "the phone reads it through the API; the anesthesia rules keep it off phones",
};

describe("the tables of an admin's phone backup in the sync rules", () => {
  test("the global bucket sends each P3B table once, with the columns a server backup holds", () => {
    for (const table of P3B_TABLES) {
      const sent = queries.filter((q) => q.bucket === "global" && q.table === table);
      expect(`${table}: ${sent.length}`).toBe(`${table}: 1`);
      expect(sorted(sent[0].columns)).toEqual(sorted(Object.keys(TABLE_COLUMN_MAPS[table].columns)));
      expect(sent[0].where).toBe("bucket.global_id = 'global'");
    }
  });

  test("patient consents leave out the intake link's token, as a backup does", () => {
    const consents = queries.filter((q) => q.table === "patient_consents");
    for (const q of consents) expect(q.columns).not.toContain("intake_token_id");
    expect(Object.keys(TABLE_COLUMN_MAPS.patient_consents.columns)).not.toContain("intake_token_id");
  });

  test("only admins get them: global and demo_admin, no other bucket", () => {
    for (const table of P3B_TABLES) {
      const buckets = queries.filter((q) => q.table === table).map((q) => q.bucket);
      const expected = table === "patient_consents" ? ["global"] : ["global", "demo_admin"];
      expect(`${table}: ${buckets.join(",")}`).toBe(`${table}: ${expected.join(",")}`);
    }
  });

  test("a demo visitor's admin gets the organization's documents, not the clinic's consents", () => {
    for (const table of P3B_TABLES.filter((t) => t !== "patient_consents")) {
      const q = queries.find((x) => x.bucket === "demo_admin" && x.table === table)!;
      const global = queries.find((x) => x.bucket === "global" && x.table === table)!;
      expect(q.columns).toEqual(global.columns);
      expect(q.where).toBe("bucket.admin_id = 'admin'");
    }
  });

  test("every backup table reaches an admin's phone, except the ones named with a reason", () => {
    const onPhones = new Set(adminQueries.map((q) => q.table));
    const missing = FULL_MIGRATION_TABLES.filter((t) => !onPhones.has(t));
    expect(sorted(missing)).toEqual(sorted(Object.keys(NOT_ON_ADMIN_PHONES)));
    expect(sorted(missing)).toEqual(sorted(KEPT_ON_SERVER_TABLES));
    for (const reason of Object.values(NOT_ON_ADMIN_PHONES)) expect(reason.length).toBeGreaterThan(10);
  });
});

describe("a phone backup without the kept-on-server tables", () => {
  // What the phone sends in full migration mode: every backup table but KEPT_ON_SERVER_TABLES.
  const kept: readonly string[] = KEPT_ON_SERVER_TABLES;
  const phoneTables = FULL_MIGRATION_TABLES.filter((t) => !kept.includes(t));
  const doc = {
    version: 1,
    backupMode: "full_migration",
    tables: Object.fromEntries(
      phoneTables.map((t) => [t, { columns: ["id"], records: t === "patients" ? [{ id: "p-1" }] : [] }]),
    ),
  };
  const bytes = Buffer.from(JSON.stringify(doc));
  const manifest = phoneTables.map((tableName) => ({ tableName, recordCount: tableName === "patients" ? 1 : 0 }));

  test("the upload takes it: the file checks out and no listed table is ignored", () => {
    expect(() => summarizeBackupBytes(bytes)).not.toThrow();
    const { known, ignored } = splitBackupTables(manifest, "full_migration", (t) => t.tableName);
    expect(ignored).toEqual([]);
    expect(known).toHaveLength(phoneTables.length);
  });

  test("the restore preview lists only the tables in the file, so they are never pre-selected", async () => {
    const preview = await previewBackupFile(bufferSource(bytes), async () => 0);
    expect(sorted(preview.map((t) => t.tableName))).toEqual(sorted(phoneTables));
    const tables = tablesFromBackupData(doc as never);
    for (const t of kept) expect(`${t}: ${tables(t)}`).toBe(`${t}: null`);
    expect(tables("patients")?.recordCount).toBe(1);
  });
});
