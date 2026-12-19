// apps/web/lib/backup/testing/restoreRunner.ts
// Runs one restore in its own process (the app's database pool reads
// DATABASE_URL once), for restoreStream.db.test.ts:
//   DATABASE_URL=<scratch database> bun restoreRunner.ts '<args JSON>' <out path>
// args: {"mode":"reference"|"stream","file":...,"passphrase":...,
//   "selectedTables":[...],"conflictStrategy":...,"destructive":...,"chunk":...}
// Writes {results} or {error, errorType} to the out path.

import { createReadStream } from "fs";
import { readFile, writeFile } from "fs/promises";
import { getPool } from "@/db/connection";
import { decryptBackup } from "../encryptionService";
import { restoreBackupFile } from "../restoreService";
import { storedBackupSource, type BackupObjectReader } from "../stream/backupFile";
import { executeRestoreInMemory } from "./restoreInMemory";

/** A local file read like an object in storage. */
function fileObjectReader(path: string, chunk = 64 * 1024): BackupObjectReader {
  return {
    readObject: () => createReadStream(path, { highWaterMark: chunk }),
    readObjectRange: (_key, start, end) =>
      createReadStream(path, { start, end: end - 1, highWaterMark: chunk }),
  };
}

async function main() {
  const args = JSON.parse(process.argv[2]);
  const out = process.argv[3];
  let body: Record<string, unknown>;
  try {
    const options = {
      selectedTables: args.selectedTables,
      conflictStrategy: args.conflictStrategy,
      destructive: !!args.destructive,
    };
    let results;
    if (args.mode === "reference") {
      const raw = await readFile(args.file);
      const json = args.passphrase ? decryptBackup(raw, args.passphrase) : raw;
      results = await executeRestoreInMemory({ backupData: JSON.parse(json.toString("utf-8")), ...options });
    } else {
      const source = storedBackupSource(fileObjectReader(args.file, args.chunk), "file", args.passphrase ?? null);
      results = await restoreBackupFile({ source, ...options });
    }
    body = { results };
  } catch (err: any) {
    body = { error: String(err?.message ?? err), errorType: err?.constructor?.name ?? "unknown" };
  }
  await writeFile(out, JSON.stringify(body));
  await getPool().end();
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
