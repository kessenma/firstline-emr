import { describe, expect, test } from "bun:test";
import { encryptBackup } from "../encryptionService";
import { bufferSource, storedBackupSource, BackupFileError, type BackupObjectReader } from "./backupFile";
import { previewBackupFile } from "./preview";

const doc = {
  version: 1,
  tables: {
    patients: {
      columns: ["id", "first_name"],
      records: Array.from({ length: 1203 }, (_, i) => ({ id: `p-${i}`, first_name: `Name ${i}` })),
    },
    notes: { columns: ["id"], records: [{ id: "n-1" }, { id: "" }, { content: "no id" }] },
    empty: { columns: [], records: [] },
    broken: { columns: ["id"], records: [{ id: "b-1" }] },
  },
};

/** Says that ids ending in 0 exist; fails for the "broken" table. */
async function countExisting(tableName: string, ids: unknown[]) {
  if (tableName === "broken") throw new Error("no such table");
  return ids.filter((id) => String(id).endsWith("0")).length;
}

describe("previewBackupFile", () => {
  test("counts records, existing rows and samples per table, like the old preview", async () => {
    const batches: number[] = [];
    const tables = await previewBackupFile(
      bufferSource(Buffer.from(JSON.stringify(doc))),
      async (t, ids) => {
        batches.push(ids.length);
        return countExisting(t, ids);
      },
    );
    const existingPatients = doc.tables.patients.records.filter((r) => r.id.endsWith("0")).length;
    expect(tables).toEqual([
      {
        tableName: "patients",
        recordCount: 1203,
        existingCount: existingPatients,
        newCount: 1203 - existingPatients,
        conflictCount: existingPatients,
        sampleRecords: doc.tables.patients.records.slice(0, 3),
      },
      {
        tableName: "notes",
        recordCount: 3,
        existingCount: 0,
        newCount: 3,
        conflictCount: 0,
        sampleRecords: doc.tables.notes.records,
      },
      { tableName: "empty", recordCount: 0, existingCount: 0, newCount: 0, conflictCount: 0, sampleRecords: [] },
      // A failed count reports no existing rows, as before.
      { tableName: "broken", recordCount: 1, existingCount: 0, newCount: 1, conflictCount: 0, sampleRecords: [{ id: "b-1" }] },
    ]);
    // Ids are counted in batches, and empty ids are left out.
    expect(Math.max(...batches)).toBeLessThanOrEqual(500);
    expect(batches.reduce((a, b) => a + b, 0)).toBe(1203 + 1 + 1);
  });

  test("decrypts an encrypted backup on the way", async () => {
    const file = encryptBackup(Buffer.from(JSON.stringify(doc)), "correct horse battery");
    const reader: BackupObjectReader = {
      async *readObject() {
        for (let i = 0; i < file.length; i += 1000) yield file.subarray(i, i + 1000);
      },
      readObjectRange: () => {
        throw new Error("not used");
      },
    };
    const tables = await previewBackupFile(storedBackupSource(reader, "k", "correct horse battery"), countExisting);
    expect(tables.map((t) => [t.tableName, t.recordCount])).toEqual([
      ["patients", 1203],
      ["notes", 3],
      ["empty", 0],
      ["broken", 1],
    ]);
    const wrong = await previewBackupFile(storedBackupSource(reader, "k", "a wrong passphrase"), countExisting).catch((e) => e);
    expect(wrong).toBeInstanceOf(BackupFileError);
  });

  test("refuses a cut-off file", async () => {
    const text = JSON.stringify(doc);
    const err = await previewBackupFile(bufferSource(Buffer.from(text.slice(0, -10))), countExisting).catch((e) => e);
    expect(err).toBeInstanceOf(BackupFileError);
  });
});
