// A backup, a restore and the kinds of care provider, against a real Postgres
// (docs/features/clinician-roles; the work order's phase K1).
//
// The catalogue (provider_kinds) is in every server backup and comes back before the people
// who hold a kind. `users` points at it, so a restore must never empty it: TRUNCATE … CASCADE
// on that table would empty the accounts and everything under them. And a backup made before
// the kinds existed carries neither the table nor the three columns: it restores as it did,
// and what an account states here stays.
//
// Runs only when PROVIDER_KINDS_RESTORE_TEST_DATABASE_URL points at a scratch database built
// with `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. IT OVERWRITES
// the people of the database it is pointed at: a throwaway copy only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { SERVER_ONLY_BACKUP_TABLES, backupTablesFor } from "@/lib/backup/tables";
import { TABLE_COLUMN_MAPS, TABLE_RESTORE_ORDER } from "@/lib/backup/columnMaps";
import { BUILTIN_PROVIDER_KINDS, builtinProviderKindId } from "./builtin";

const url = process.env.PROVIDER_KINDS_RESTORE_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

// A backup's records carry the database's own column names.
const NEW_USER_COLUMNS = ["provider_kind_id", "provider_kind_other", "training_stage"];

describe("a backup and the kinds of care provider", () => {
  test("the catalogue is in every server backup, and restores before the people", () => {
    for (const mode of ["clinical", "full_migration"]) expect(backupTablesFor(mode)).toContain("provider_kinds");
    expect(SERVER_ONLY_BACKUP_TABLES as readonly string[]).toContain("provider_kinds");
    expect(TABLE_RESTORE_ORDER.indexOf("provider_kinds")).toBeGreaterThanOrEqual(0);
    expect(TABLE_RESTORE_ORDER.indexOf("provider_kinds")).toBeLessThan(TABLE_RESTORE_ORDER.indexOf("users"));
  });

  test("the column maps name every column of the table, and the new columns of people and orders", async () => {
    const { providerKinds } = await import("@/db/schema/providerKinds");
    const { getTableColumns } = await import("drizzle-orm");
    const columns = getTableColumns(providerKinds);
    expect(Object.keys(TABLE_COLUMN_MAPS.provider_kinds.columns).sort()).toEqual(Object.values(columns).map((c) => c.name).sort());
    expect(Object.values(TABLE_COLUMN_MAPS.provider_kinds.columns).sort()).toEqual(Object.keys(columns).sort());
    for (const column of NEW_USER_COLUMNS) expect(Object.keys(TABLE_COLUMN_MAPS.users.columns)).toContain(column);
    expect(TABLE_COLUMN_MAPS.rx_orders.columns.prescriber_kind).toBe("prescriberKind");
    expect(TABLE_COLUMN_MAPS.med_orders.columns.prescriber_kind).toBe("prescriberKind");
  });

  test("choosing the people brings the kinds, when the backup has them", async () => {
    const { withCompanionTables } = await import("@/lib/backup/restoreService");
    const has = (names: string[]) => (t: string) =>
      names.includes(t) ? { recordCount: 1, empty: false, nullRecord: false, async *records() {} } : null;
    expect(withCompanionTables(["users"], has(["users", "provider_kinds"]))).toEqual(["users", "provider_kinds"]);
    // A backup from before the kinds has none to bring.
    expect(withCompanionTables(["users"], has(["users"]))).toEqual(["users"]);
    expect(withCompanionTables(["patients"], has(["patients", "provider_kinds"]))).toEqual(["patients"]);
  });
});

describe.skipIf(!url)("restoring, on a scratch database", () => {
  let pool: Pool;
  let restore: typeof import("@/lib/backup/restoreService");
  let generator: typeof import("@/lib/backup/backupGenerator");
  type Backup = Awaited<ReturnType<typeof generator.collectTablesData>>["tablesData"];

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const count = async (table: string) => Number((await q<{ n: number }>(`select count(*)::int as n from "${table}"`))[0].n);
  /** Who states what. */
  const stated = () =>
    q<{ email: string; kind: string | null; stage: string | null }>(
      `select u.email, k.key as kind, u.training_stage as stage
         from users u left join provider_kinds k on k.id = u.provider_kind_id
        where u.provider_kind_id is not null order by u.email`,
    );
  /** The built-in rows (a test below adds a made-up one, which a restore never removes). */
  const kinds = () =>
    q("select id, key, name, field_id, audience, who_group, sort, retired_at from provider_kinds where key not like 'made_up%' order by key");
  const run = (tables: Backup, selected: string[], destructive = false) =>
    restore.executeRestore({ backupData: { version: 1, tables }, selectedTables: selected, conflictStrategy: "overwrite", destructive });
  const clean = (results: Array<{ tableName: string; failed: number; errors: string[] }>) =>
    results.filter((r) => r.failed > 0).map((r) => `${r.tableName}: ${r.errors[0]}`);
  /** The same backup as a release before the kinds made it: no table, no column. */
  const asBefore = (tables: Backup): Backup => {
    const { provider_kinds: _kinds, ...rest } = tables as Record<string, { records: Array<Record<string, unknown>> }>;
    const strip = (name: string, columns: string[]) => {
      if (!rest[name]) return;
      rest[name] = {
        ...rest[name],
        records: rest[name].records.map((record) => Object.fromEntries(Object.entries(record).filter(([key]) => !columns.includes(key)))),
      };
    };
    strip("users", NEW_USER_COLUMNS);
    strip("rx_orders", ["prescriber_kind"]);
    strip("med_orders", ["prescriber_kind"]);
    return rest as Backup;
  };

  let backup: Backup;
  let statedAtStart: Awaited<ReturnType<typeof stated>>;
  let kindsAtStart: unknown[];
  let people = 0;
  let patients = 0;
  let admins = 0;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    restore = await import("@/lib/backup/restoreService");
    generator = await import("@/lib/backup/backupGenerator");
    backup = (await generator.collectTablesData(["provider_kinds", "users", "admins", "patients", "rx_orders", "med_orders"])).tablesData;
    statedAtStart = await stated();
    kindsAtStart = await kinds();
    people = await count("users");
    patients = await count("patients");
    admins = await count("admins");
    // The seed gives its staff kinds, and one of them a stage in training.
    expect(statedAtStart.length).toBeGreaterThan(5);
    expect(statedAtStart.some((row) => row.stage === "in_training")).toBe(true);
    expect(kindsAtStart.length).toBe(BUILTIN_PROVIDER_KINDS.length);
  });

  afterAll(async () => {
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("a backup holds the six kinds, and each person's kind and stage", () => {
    const tables = backup as Record<string, { records: Array<Record<string, unknown>> }>;
    expect(tables.provider_kinds.records.map((r) => r.key).sort()).toEqual(BUILTIN_PROVIDER_KINDS.map((k) => k.key).sort());
    const withKind = tables.users.records.filter((r) => r.provider_kind_id);
    expect(withKind.length).toBe(statedAtStart.length);
    for (const record of withKind) expect(typeof record.training_stage).toBe("string");
    // The orders carry the column, empty: nothing writes it yet.
    const orders = [...tables.rx_orders.records, ...tables.med_orders.records];
    expect(orders.length).toBeGreaterThan(0);
    for (const record of orders) expect(record.prescriber_kind).toBeNull();
  });

  test("restoring it over itself changes nobody's kind", async () => {
    expect(clean(await run(backup, ["provider_kinds", "users"]))).toEqual([]);
    expect(await stated()).toEqual(statedAtStart);
    expect(await kinds()).toEqual(kindsAtStart);
  });

  test("a destructive restore that names the kinds never empties them, nor the accounts under them", async () => {
    // Chosen alone: TRUNCATE … CASCADE on this table would follow the link from `users`.
    expect(clean(await run(backup, ["provider_kinds"], true))).toEqual([]);
    expect(await count("users")).toBe(people);
    expect(await count("patients")).toBe(patients);
    expect(await count("admins")).toBe(admins);
    expect(await stated()).toEqual(statedAtStart);
    expect(await kinds()).toEqual(kindsAtStart);
  });

  test("a destructive restore of the people brings the kinds with them: everyone states what they stated", async () => {
    const results = await run(backup, ["users", "admins"], true);
    expect(clean(results)).toEqual([]);
    expect(results.map((r) => r.tableName)).toContain("provider_kinds");
    expect(await count("users")).toBe(people);
    expect(await stated()).toEqual(statedAtStart);
    expect(await kinds()).toEqual(kindsAtStart);
  });

  test("a kind this server lacks comes with a backup that has it, before the person who holds it", async () => {
    const tables = structuredClone(backup) as Record<string, { records: Array<Record<string, unknown>>; recordCount?: number }>;
    const extra = { ...tables.provider_kinds.records[0], id: builtinProviderKindId("made_up_later_kind"), key: "made_up_later_kind", name: "Made-up later kind", sort: 990 };
    tables.provider_kinds.records.push(extra);
    if (typeof tables.provider_kinds.recordCount === "number") tables.provider_kinds.recordCount += 1;
    const holder = tables.users.records.find((r) => r.provider_kind_id)!;
    holder.provider_kind_id = extra.id;
    expect(clean(await run(tables as Backup, ["users"]))).toEqual([]);
    expect((await stated()).find((row) => row.email === holder.email)?.kind).toBe("made_up_later_kind");
    // The built-in rows are as they were, with the one that came.
    expect(await kinds()).toEqual(kindsAtStart);
    expect(await count("provider_kinds")).toBe(kindsAtStart.length + 1);
    // Put back for the tests below.
    expect(clean(await run(backup, ["users"]))).toEqual([]);
    expect(await stated()).toEqual(statedAtStart);
  });

  test("a backup from before the kinds, over this server: what people state here stays", async () => {
    const older = asBefore(backup);
    expect((older as Record<string, unknown>).provider_kinds).toBeUndefined();
    expect(Object.keys((older as Record<string, { records: Array<Record<string, unknown>> }>).users.records[0])).not.toContain("provider_kind_id");
    const results = await run(older, ["users", "admins"]);
    expect(clean(results)).toEqual([]);
    expect(results.map((r) => r.tableName)).not.toContain("provider_kinds");
    expect(await count("users")).toBe(people);
    expect(await stated()).toEqual(statedAtStart);
    expect(await kinds()).toEqual(kindsAtStart);
  });

  test("the same backup, destructive (a new server): the people come back stating nothing, the six kinds are there", async () => {
    const older = asBefore(backup);
    expect(clean(await run(older, ["users", "admins"], true))).toEqual([]);
    expect(await count("users")).toBe(people);
    expect(await stated()).toEqual([]);
    expect(await q("select 1 from users where training_stage is not null or provider_kind_other is not null")).toEqual([]);
    expect(await kinds()).toEqual(kindsAtStart);
  });
});
