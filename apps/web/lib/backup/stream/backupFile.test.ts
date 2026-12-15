import { describe, expect, test } from "bun:test";
import { encryptBackup } from "../encryptionService";
import {
  BackupFileError,
  bufferSource,
  checkBackupFile,
  readTableRecords,
  scanBackupRecords,
  storedBackupSource,
  summarizeBackupBytes,
  type BackupObjectReader,
  type BackupSource,
} from "./backupFile";

const PASS = "correct horse battery";

function makeBackup(rows = 30) {
  const people = Array.from({ length: rows }, (_, i) => ({
    id: `p-${i}`,
    first_name: `Name ${i} "quoted" \\ é`,
    tags: i % 3 === 0 ? null : [i, { n: i }],
  }));
  return {
    version: 1,
    backupMode: "full_migration",
    createdAt: "2026-12-01T10:00:00.000Z",
    // Tables out of restore order on purpose.
    tables: {
      notes: { columns: ["id", "patient_id"], records: people.map((p, i) => ({ id: `n-${i}`, patient_id: p.id })) },
      users: { columns: ["id"], records: [{ id: "u-1" }] },
      empty: { columns: [], records: [] },
      patients: { columns: ["id", "first_name"], records: people },
    },
  };
}

async function collect(source: BackupSource, tableName: string, batchSize?: number) {
  const checked = await checkBackupFile(source);
  const out: unknown[] = [];
  const sizes: number[] = [];
  for await (const batch of readTableRecords(source, checked.table(tableName)!, batchSize)) {
    sizes.push(batch.length);
    out.push(...batch);
  }
  return { out, sizes };
}

/** Object storage stand-in that serves whole objects and byte ranges in odd-sized chunks. */
class MemoryReader implements BackupObjectReader {
  ranges: [number, number][] = [];
  constructor(private readonly bytes: Buffer, private readonly chunk = 333) {}
  async *readObject() {
    for (let i = 0; i < this.bytes.length; i += this.chunk) yield this.bytes.subarray(i, i + this.chunk);
  }
  async *readObjectRange(_key: string, start: number, end: number) {
    this.ranges.push([start, end]);
    const part = this.bytes.subarray(start, end);
    for (let i = 0; i < part.length; i += this.chunk) yield part.subarray(i, i + this.chunk);
  }
}

describe("checkBackupFile", () => {
  test("lists the tables with their record counts", async () => {
    const doc = makeBackup();
    const checked = await checkBackupFile(bufferSource(Buffer.from(JSON.stringify(doc))));
    expect(checked.summary.backupMode).toBe("full_migration");
    expect(checked.summary.tables.map((t) => [t.tableName, t.recordCount])).toEqual([
      ["notes", 30],
      ["users", 1],
      ["empty", 0],
      ["patients", 30],
    ]);
    expect(checked.table("nothere")).toBeNull();
  });

  test("refuses broken JSON, a cut-off file and a wrong version, with a plain message", async () => {
    const text = JSON.stringify(makeBackup());
    const bad = [
      text.slice(0, text.length - 5),
      text.slice(0, 200),
      text.replace('"first_name"', '"first_name" x'),
      text.replace('"version":1', '"version":2'),
      text.replace('"version":1', '"version":"one"'),
      text.replace('"version":1,', ""),
      "",
    ];
    for (const t of bad) {
      const err = await checkBackupFile(bufferSource(Buffer.from(t))).catch((e) => e);
      expect(err).toBeInstanceOf(BackupFileError);
    }
    const version = await checkBackupFile(bufferSource(Buffer.from(text.replace('"version":1', '"version":2')))).catch(
      (e) => e,
    );
    expect(version.message).toMatch(/version 2/);
  });

  test("refuses an encrypted file with the wrong passphrase or cut off", async () => {
    const file = encryptBackup(Buffer.from(JSON.stringify(makeBackup())), PASS);
    for (const [bytes, pass] of [
      [file, "wrong passphrase here"],
      [file.subarray(0, file.length - 10), PASS],
      [file.subarray(0, 40), PASS],
    ] as const) {
      const source = storedBackupSource(new MemoryReader(Buffer.from(bytes)), "k", pass);
      const err = await checkBackupFile(source).catch((e) => e);
      expect(err).toBeInstanceOf(BackupFileError);
      expect(err.message).toMatch(/incorrect passphrase or corrupted file/);
    }
  });
});

describe("readTableRecords", () => {
  test("gives each table's records exactly as JSON.parse does, in batches", async () => {
    const doc = makeBackup(1234);
    const text = JSON.stringify(doc, null, 2);
    for (const name of ["patients", "notes", "users", "empty"] as const) {
      const { out, sizes } = await collect(bufferSource(Buffer.from(text)), name, 500);
      expect(out).toEqual((JSON.parse(text).tables[name] as any).records);
      expect(sizes.every((s) => s > 0 && s <= 500)).toBe(true);
    }
  });

  test("reads only the table's bytes from storage, plain or encrypted", async () => {
    const doc = makeBackup(200);
    const plain = Buffer.from(JSON.stringify(doc));
    const reader = new MemoryReader(plain);
    const { out } = await collect(storedBackupSource(reader, "k", null), "patients");
    expect(out).toEqual(doc.tables.patients.records);
    expect(reader.ranges.length).toBe(1);
    expect(reader.ranges[0][1] - reader.ranges[0][0]).toBe(Buffer.byteLength(JSON.stringify(doc.tables.patients.records)));

    const enc = new MemoryReader(encryptBackup(plain, PASS));
    for (const name of ["patients", "notes", "users"] as const) {
      const got = await collect(storedBackupSource(enc, "k", PASS), name);
      expect(got.out).toEqual(doc.tables[name].records);
    }
  });

  test("refuses to read a table before the file was checked", async () => {
    const source = storedBackupSource(new MemoryReader(Buffer.from("{}")), "k", null);
    const run = async () => {
      for await (const _ of readTableRecords(source, { tableName: "a", recordCount: 1, layout: {
        missing: false, records: { start: 0, end: 2 }, recordsNotList: false, nullRecord: false,
      } })) {
        // nothing
      }
    };
    await expect(run()).rejects.toThrow(/whole backup once/);
  });
});

describe("summarizeBackupBytes", () => {
  test("gives what JSON.parse gave the upload routes, plus chosen tables' records", () => {
    const text = JSON.stringify(makeBackup(40));
    const { summary, records } = summarizeBackupBytes(Buffer.from(text), ["users", "notes"]);
    const parsed = JSON.parse(text);
    expect(summary.backupMode).toBe("full_migration");
    expect(summary.tables.map((t) => [t.tableName, t.recordCount, t.columns])).toEqual(
      Object.entries(parsed.tables).map(([n, d]: [string, any]) => [n, d.records.length, d.columns]),
    );
    expect(records.get("users")).toEqual(parsed.tables.users.records);
    expect(records.get("notes")).toEqual(parsed.tables.notes.records);
    expect(records.has("patients")).toBe(false);
  });

  test("throws BackupScanError with the old messages' wording", () => {
    expect(() => summarizeBackupBytes(Buffer.from('{"version":1,"tables":'))).toThrow(/^Invalid JSON in backup file/);
    expect(() => summarizeBackupBytes(Buffer.from('{"tables":{}}'))).toThrow(
      /^Invalid backup format: missing version or tables/,
    );
  });
});

describe("scanBackupRecords", () => {
  test("hands over every record once, in file order, in batches", async () => {
    const doc = makeBackup(777);
    const seen = new Map<string, unknown[]>();
    const summary = await scanBackupRecords(
      bufferSource(Buffer.from(JSON.stringify(doc))),
      async (table, records) => {
        expect(records.length).toBeLessThanOrEqual(100);
        seen.set(table.tableName, [...(seen.get(table.tableName) ?? []), ...records]);
      },
      100,
    );
    expect(summary.tables.map((t) => t.recordCount)).toEqual([777, 1, 0, 777]);
    expect(seen.get("patients")).toEqual(doc.tables.patients.records);
    expect(seen.get("notes")).toEqual(doc.tables.notes.records);
    expect(seen.get("users")).toEqual(doc.tables.users.records);
  });
});
