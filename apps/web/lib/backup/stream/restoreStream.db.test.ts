// Restoring a backup by reading the file as a stream must leave the database
// exactly as the old restore (whole file parsed in memory) did, and a broken
// file must leave it untouched.
//
// Needs a scratch Postgres database with the schema and the demo seed, used
// only as a template (never written):
//   RESTORE_TEST_DATABASE_URL=postgresql://postgres:x@127.0.0.1:5499/<db>
// (bun scripts/check-migrations.ts --apply, then bun scripts/seed-demo.ts).
// Each case restores into two fresh copies, one per implementation, in child
// processes, and compares the results and every table.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";
import { Client } from "pg";
import { FULL_MIGRATION_TABLES, CLINICAL_BACKUP_TABLES } from "@firstline/shared/admin";
import { TABLE_COLUMN_MAPS } from "../columnMaps";
import { encryptBackup } from "../encryptionService";

const TEMPLATE_URL = process.env.RESTORE_TEST_DATABASE_URL;
const WEB_ROOT = resolve(import.meta.dir, "../../..");
const PASS = "made-up passphrase for tests";

function urlFor(db: string): string {
  const u = new URL(TEMPLATE_URL!);
  u.pathname = `/${db}`;
  return u.toString();
}

const templateDb = () => new URL(TEMPLATE_URL!).pathname.slice(1);

async function admin<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: urlFor("postgres") });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

async function onDb<T>(db: string, fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: urlFor(db) });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

let copies: string[] = [];

async function dropCopy(db: string): Promise<void> {
  await admin((c) => c.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`));
  copies = copies.filter((d) => d !== db);
}

async function copyTemplate(name: string): Promise<string> {
  const db = `${templateDb()}_${name}_${process.pid}`;
  await admin(async (c) => {
    await c.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);
    await c.query(`CREATE DATABASE "${db}" TEMPLATE "${templateDb()}"`);
  });
  copies.push(db);
  return db;
}

const camelToSnake = (s: string) => s.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`);

// Rows the restore itself makes after the tables are in (list rows from old history text, a
// prescription's lines, the `restore` log row, deletion records) carry the time they were made,
// and some a random id: those values differ between two runs by nature. A time at or after the
// run's start reads "<during restore>", and so does the id of such a row in these tables.
const TIME_COLUMNS = ["created_at", "updated_at", "deleted_at"];
const RANDOM_ID_TABLES = new Set(["patient_list_items", "data_exchange_log"]);

function madeDuringRestore(r: Record<string, unknown>, since: number): Record<string, unknown> {
  const out = { ...r };
  let made = false;
  for (const col of TIME_COLUMNS) {
    const v = out[col];
    if (typeof v === "string" && Date.parse(v) >= since) {
      out[col] = "<during restore>";
      made = true;
    }
  }
  return made ? out : r;
}

/** Every table, rows sorted. Restored tables keep only the columns a restore writes. */
async function dump(db: string, since = Number.POSITIVE_INFINITY): Promise<Record<string, string[]>> {
  return onDb(db, async (c) => {
    const { rows: tables } = await c.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '__drizzle_migrations' ORDER BY 1`,
    );
    const out: Record<string, string[]> = {};
    for (const { tablename } of tables) {
      const { rows } = await c.query(`SELECT row_to_json(t) AS r FROM "${tablename}" t`);
      const map = TABLE_COLUMN_MAPS[tablename];
      const keep = map ? new Set(Object.values(map.columns).map(camelToSnake)) : null;
      out[tablename] = rows
        .map(({ r }) => {
          let row = madeDuringRestore(r, since);
          if (row !== r && RANDOM_ID_TABLES.has(tablename) && row.created_at === "<during restore>") {
            row = { ...row, id: "<during restore>" };
          }
          if (!keep) return JSON.stringify(row);
          return JSON.stringify(Object.fromEntries(Object.entries(row).filter(([k]) => keep.has(k))));
        })
        .sort();
    }
    return out;
  });
}

interface RunArgs {
  file: string;
  passphrase?: string;
  selectedTables: string[];
  conflictStrategy: "skip" | "overwrite" | "newer_wins";
  destructive?: boolean;
  chunk?: number;
}

function run(mode: "reference" | "stream", db: string, args: RunArgs) {
  const out = join(dir, `out-${mode}-${db}.json`);
  const runner = "lib/backup/testing/restoreRunner.ts";
  const r = spawnSync(process.execPath, [runner, JSON.stringify({ mode, ...args }), out], {
    cwd: WEB_ROOT,
    env: { ...process.env, DATABASE_URL: urlFor(db) },
    encoding: "utf-8",
    timeout: 120_000,
  });
  if (r.status !== 0) throw new Error(`runner failed: ${r.stderr}`);
  if (process.env.RESTORE_TEST_DEBUG) writeFileSync(join(process.env.RESTORE_TEST_DEBUG, `${mode}-${db}.json`), readFileSync(out));
  return JSON.parse(readFileSync(out, "utf-8"));
}

/** Restores with both implementations into fresh copies; returns what each did. */
async function both(name: string, args: RunArgs) {
  const oldDb = await copyTemplate(`${name}_old`);
  const newDb = await copyTemplate(`${name}_new`);
  // The template was made before this moment; everything with a later time the restores made.
  const since = Date.now() - 1000;
  const oldRun = run("reference", oldDb, args);
  const newRun = run("stream", newDb, args);
  const result = { oldRun, newRun, oldDump: await dump(oldDb, since), newDump: await dump(newDb, since) };
  await dropCopy(oldDb);
  await dropCopy(newDb);
  return result;
}

let dir = "";
let base: any;

/** A made-up id, the same on every run. */
const madeUpId = (prefix: number, i: number) =>
  `00000000-0000-4000-8${prefix.toString(16).padStart(3, "0")}-${i.toString(16).padStart(12, "0")}`;

function write(name: string, doc: unknown, opts: { pretty?: boolean; encrypt?: boolean } = {}): string {
  let bytes = Buffer.from(JSON.stringify(doc, null, opts.pretty ? 2 : undefined));
  if (opts.encrypt) bytes = encryptBackup(bytes, PASS);
  const path = join(dir, name);
  writeFileSync(path, bytes);
  return path;
}

/** Tables in a different order from the restore order (reversed, then pairs swapped). */
function shuffled(tables: Record<string, unknown>): Record<string, unknown> {
  const names = Object.keys(tables).reverse();
  for (let i = 0; i + 1 < names.length; i += 2) [names[i], names[i + 1]] = [names[i + 1], names[i]];
  return Object.fromEntries(names.map((n) => [n, tables[n]]));
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

describe.skipIf(!TEMPLATE_URL)("streaming restore matches the in-memory restore", () => {
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "restore-stream-"));
    // A full backup of the seeded template, written like the server's backup
    // generator does: mapped snake_case columns, json columns as text, booleans
    // as 0/1. (A json column holding a list fails on insert in both restores;
    // two records in three carry it wrapped in an object so most rows go in.)
    const tables: Record<string, { columns: string[]; records: any[] }> = {};
    await onDb(templateDb(), async (c) => {
      for (const t of FULL_MIGRATION_TABLES) {
        const { rows } = await c.query(`SELECT coalesce(json_agg(t ORDER BY t.id), '[]'::json) AS rows FROM "${t}" t`);
        const map = TABLE_COLUMN_MAPS[t];
        const jsonCols = new Set([...(map?.jsonColumns ?? []), ...(map?.jsonTextColumns ?? [])]);
        const records = (rows[0].rows as any[]).map((r, i) => {
          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(r)) {
            const camel = map?.columns[k];
            if (!camel) continue;
            if (jsonCols.has(camel) && v !== null && typeof v === "object") {
              out[k] = JSON.stringify(Array.isArray(v) && i % 3 !== 0 ? { list: v } : v);
            } else if (typeof v === "boolean") {
              out[k] = v ? 1 : 0;
            } else {
              out[k] = v;
            }
          }
          return out;
        });
        tables[t] = { columns: records[0] ? Object.keys(records[0]) : [], records };
      }
    });
    // Enough rows to cross the write batches (100) and the read batches (500).
    // (Missions come before users in the restore order, so a mission's creator
    // isn't there yet on an emptied server: leave it out.)
    for (const m of tables.missions.records) m.created_by = null;
    const p0 = tables.patients.records[1]; // index 1: json lists wrapped (see above)
    const n0 = tables.notes.records[1];
    for (let i = 0; i < 1234; i++) {
      const id = madeUpId(1, i);
      tables.patients.records.push({ ...p0, id, first_name: `Made-up ${i}`, telegram_chat_id: null });
      tables.notes.records.push({ ...n0, id: madeUpId(2, i), patient_id: id, content: JSON.stringify({ text: `Note ${i} "quoted" é` }) });
    }
    base = { version: 1, backupMode: "full_migration", createdAt: "2026-12-01T10:00:00.000Z", tables: shuffled(tables) };
  });

  afterAll(async () => {
    for (const db of [...copies]) await dropCopy(db);
    if (dir) rmSync(dir, { recursive: true, force: true });
  }, 60_000);

  const all = [...FULL_MIGRATION_TABLES] as string[];

  test("full backup, destructive, into a copy of the server", async () => {
    const file = write("full.json", base);
    const r = await both("full", { file, selectedTables: all, conflictStrategy: "skip", destructive: true });
    expect(r.newRun.error).toBeUndefined();
    expect(r.newRun).toEqual(r.oldRun);
    expect(r.newDump).toEqual(r.oldDump);
    // The restore really wrote rows (a dump of two empty databases would match too).
    expect(r.newDump.notes.length).toBeGreaterThan(1234);
    expect(r.newDump.patients.length).toBeGreaterThan(1234);
  }, 120_000);

  test("encrypted backup with changed rows, overwrite", async () => {
    const doc = clone(base);
    doc.tables.patients.records.forEach((p: any, i: number) => {
      if (i % 4 === 0) p.first_name = `Changed ${i}`;
    });
    doc.tables.notes.records.forEach((n: any, i: number) => {
      if (i % 5 === 0) n.content = JSON.stringify({ text: `Rewritten ${i}` });
    });
    const file = write("changed.firstline-backup", doc, { encrypt: true, pretty: true });
    const r = await both("overwrite", {
      file,
      passphrase: PASS,
      selectedTables: all,
      conflictStrategy: "overwrite",
      chunk: 4099,
    });
    expect(r.newRun.error).toBeUndefined();
    expect(r.newRun).toEqual(r.oldRun);
    expect(r.newDump).toEqual(r.oldDump);
    expect(r.newDump.patients.some((row) => row.includes("Changed 4"))).toBe(true);
    expect(r.newDump.notes.some((row) => row.includes("Rewritten 5"))).toBe(true);
  }, 120_000);

  test("newer_wins with some rows newer and some older", async () => {
    const doc = clone(base);
    doc.tables.patients.records.forEach((p: any, i: number) => {
      p.first_name = `Edited ${i}`;
      p.updated_at = i % 2 === 0 ? "2030-01-01T00:00:00Z" : "2001-01-01T00:00:00Z";
    });
    const file = write("newer.json", doc);
    const r = await both("newer", { file, selectedTables: ["patients", "notes"], conflictStrategy: "newer_wins" });
    expect(r.newRun).toEqual(r.oldRun);
    expect(r.newDump).toEqual(r.oldDump);
  }, 120_000);

  test("odd records and tables fail or skip the same way", async () => {
    const doc = clone(base);
    const t = doc.tables;
    t.notes.records.splice(7, 0, { content: "no id" });
    t.notes.records.splice(250, 0, { id: madeUpId(3, 1), patient_id: madeUpId(9, 9), content: "unknown patient" });
    t.notes.records.push(42, "text", [1, 2]);
    t.patients.records.splice(3, 0, { ...t.patients.records[0], id: madeUpId(3, 2), first_name: null });
    t.patient_media = null; // not found
    t.telegram_threads = { columns: ["id"] }; // no records
    t.telegram_messages = { columns: ["id"], records: [{ id: madeUpId(3, 3) }, null] }; // a null record
    t.user_feedback = { columns: ["id"], records: { id: "x" } }; // records not a list
    t.patient_follow_ups = []; // a list where the table should be
    delete t.internal_messages; // selected, not in the backup
    const file = write("odd.json", doc, { pretty: true });
    const r = await both("odd", {
      file,
      selectedTables: [...CLINICAL_BACKUP_TABLES],
      conflictStrategy: "skip",
      destructive: true,
      chunk: 1000,
    });
    // Same database either way. The results match too, except the error text for
    // records that are not a list (a type error from the old code).
    expect(r.newDump).toEqual(r.oldDump);
    const strip = (results: any[]) =>
      results.map((x) => (x.tableName === "user_feedback" ? { ...x, errors: [] } : x));
    expect(strip(r.newRun.results)).toEqual(strip(r.oldRun.results));
    const byName = (results: any[], n: string) => results.find((x) => x.tableName === n);
    expect(byName(r.newRun.results, "notes").failed).toBeGreaterThanOrEqual(5);
    expect(byName(r.newRun.results, "telegram_messages").errors[0]).toMatch(/Table restore failed/);
    expect(byName(r.newRun.results, "patient_media").errors).toEqual(["Table not found in backup data"]);
    expect(byName(r.newRun.results, "user_feedback").errors[0]).toMatch(/Table restore failed/);
  }, 120_000);

  // Patients without a record number wait until their table is in and are then numbered in
  // creation order (after those whose number was taken): the streaming restore numbers them in
  // the database, the old one inserted them sorted. Both must hand out the same numbers.
  test("a backup from before record numbers and list rows, destructive", async () => {
    const doc = clone(base);
    doc.tables.patients.records.forEach((p: any, i: number) => {
      delete p.mrn;
      if (i % 7 === 0) p.created_at = `2019-0${1 + (i % 9)}-01T00:00:00Z`;
    });
    delete doc.tables.patient_list_items;
    const file = write("old.json", doc);
    const selectedTables = all.filter((t) => t !== "patient_list_items");
    const r = await both("old", { file, selectedTables, conflictStrategy: "skip", destructive: true });
    expect(r.newRun.error).toBeUndefined();
    expect(r.newRun).toEqual(r.oldRun);
    expect(r.newDump).toEqual(r.oldDump);
    const mrns = r.newDump.patients.map((row) => JSON.parse(row).mrn);
    expect(mrns.every((m) => Number.isInteger(m))).toBe(true);
    expect(new Set(mrns).size).toBe(mrns.length);
    // List rows were made from the old history text.
    expect(r.newDump.patient_list_items.length).toBeGreaterThan(1234);
  }, 120_000);

  test("without record numbers onto the server, overwrite: patients here keep theirs", async () => {
    const doc = clone(base);
    for (const p of doc.tables.patients.records) delete p.mrn;
    const file = write("old-overwrite.json", doc);
    const r = await both("oldover", { file, selectedTables: ["patients", "notes"], conflictStrategy: "overwrite" });
    expect(r.newRun).toEqual(r.oldRun);
    expect(r.newDump).toEqual(r.oldDump);
  }, 120_000);

  test("a broken, cut-off, wrong-version or wrongly encrypted file changes nothing", async () => {
    const text = JSON.stringify(base);
    const plain = Buffer.from(text);
    const cases: [string, Buffer, string | undefined][] = [
      ["cut", plain.subarray(0, Math.floor(plain.length * 0.9)), undefined],
      ["broken", Buffer.from(text.replace('"Made-up 700"', '"Made-up 700" oops')), undefined],
      ["version", Buffer.from(text.replace('"version":1', '"version":3')), undefined],
      ["encrypted-cut", encryptBackup(plain, PASS).subarray(0, plain.length - 100), PASS],
      ["passphrase", encryptBackup(plain, PASS), "a different passphrase"],
    ];
    const db = await copyTemplate("broken");
    const before = await dump(db);
    for (const [name, bytes, passphrase] of cases) {
      const file = join(dir, `broken-${name}`);
      writeFileSync(file, bytes);
      const res = run("stream", db, { file, passphrase, selectedTables: all, conflictStrategy: "overwrite", destructive: true });
      expect(res.errorType).toBe("BackupFileError");
      expect(await dump(db)).toEqual(before);
    }
    await dropCopy(db);
  }, 120_000);
});
