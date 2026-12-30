// apps/web/lib/backup/stream/backupFile.ts
// Reads a backup file (the JSON format: version, tables, columns, records) as a
// stream, so preview and restore never hold the whole file in memory.
//
//   checkBackupFile   reads the file once: checks it is complete, valid JSON of
//                     a supported version (and for an encrypted file, that its
//                     tag is right), and notes where each table's records are.
//   readTableRecords  then reads one table's records again, in batches, from
//                     just that table's bytes, so tables can be restored in
//                     the order their foreign keys need, whatever the file's
//                     order is.
//   scanBackupRecords reads the file once and hands over every record (preview).

import {
  BackupDecryptStream,
  rangeDecipher,
  type RangeKey,
} from "../encryptionService";
import {
  BackupJsonScanner,
  BackupScanError,
  type BackupSummary,
  type ScannedTable,
  type TableLayout,
} from "../parts/jsonScan";

/** The only backup format version there has been. */
export const SUPPORTED_BACKUP_VERSION = 1;

/** Records handed over per batch by default. */
export const RECORD_BATCH = 500;

const DECRYPT_FAILED = "Decryption failed: incorrect passphrase or corrupted file";

/** A backup that can't be read: the message is meant for the admin. */
export class BackupFileError extends Error {}

/** A destructive restore names tables the backup file has no data for: nothing was changed. */
export class MissingBackupTablesError extends BackupFileError {
  constructor(readonly missingTables: string[]) {
    super(`The backup file has no data for: ${missingTables.join(", ")}. Nothing was changed.`);
  }
}

/** A backup's text (decrypted when it is encrypted). */
export interface BackupSource {
  /** The whole text. An encrypted file throws at the end when its tag is wrong. */
  readAll(): AsyncIterable<Uint8Array>;
  /** Bytes [start, end) of the text. Only after `readAll` has finished once. */
  readRange(start: number, end: number): AsyncIterable<Uint8Array>;
  readonly encrypted: boolean;
}

/** Object storage as a backup source needs it (StorageService has these methods). */
export interface BackupObjectReader {
  readObject(key: string): AsyncIterable<Uint8Array>;
  /** Bytes [start, end) of the object. */
  readObjectRange(key: string, start: number, end: number): AsyncIterable<Uint8Array>;
}

/** A backup held in memory (tests, small files). */
export function bufferSource(bytes: Uint8Array): BackupSource {
  return {
    encrypted: false,
    async *readAll() {
      yield bytes;
    },
    async *readRange(start, end) {
      yield bytes.subarray(start, end);
    },
  };
}

/**
 * A backup in object storage. With a passphrase the object is a
 * .firstline-backup file: `readAll` decrypts it and checks its tag; ranges are
 * decrypted on their own after that (see rangeDecipher).
 */
export function storedBackupSource(
  reader: BackupObjectReader,
  key: string,
  passphrase: string | null,
): BackupSource {
  if (!passphrase) {
    let checked = false;
    return {
      encrypted: false,
      async *readAll() {
        yield* reader.readObject(key);
        checked = true;
      },
      async *readRange(start, end) {
        if (!checked) throw new Error("Read the whole backup once before reading parts of it");
        if (end > start) yield* reader.readObjectRange(key, start, end);
      },
    };
  }

  let range: RangeKey | null = null;
  return {
    encrypted: true,
    async *readAll() {
      const decrypt = new BackupDecryptStream(passphrase);
      for await (const chunk of reader.readObject(key)) {
        let pieces: Uint8Array[];
        try {
          pieces = decrypt.update(chunk);
        } catch {
          throw new BackupFileError(DECRYPT_FAILED);
        }
        for (const p of pieces) if (p.length > 0) yield p;
      }
      let last: Uint8Array;
      try {
        last = decrypt.final();
      } catch {
        throw new BackupFileError(DECRYPT_FAILED);
      }
      if (last.length > 0) yield last;
      range = decrypt.rangeKey();
    },
    async *readRange(start, end) {
      if (!range) throw new Error("Read the whole backup once before reading parts of it");
      if (end <= start) return;
      const r = rangeDecipher(range, start);
      let skip = r.skip;
      for await (const chunk of reader.readObjectRange(key, r.cipherStart, range.headerLength + end)) {
        let out = r.decipher.update(chunk);
        if (skip > 0) {
          const drop = Math.min(skip, out.length);
          out = out.subarray(drop);
          skip -= drop;
        }
        if (out.length > 0) yield out;
      }
    },
  };
}

export interface CheckedTable {
  tableName: string;
  recordCount: number;
  layout: TableLayout;
}

export interface CheckedBackup {
  summary: BackupSummary;
  /** A table in the backup, or null when the backup has no table of that name. */
  table(tableName: string): CheckedTable | null;
}

/**
 * Reads the whole file once. Throws BackupFileError when it is not a complete,
 * valid backup this server can read; nothing has been written at that point.
 */
export async function checkBackupFile(source: BackupSource): Promise<CheckedBackup> {
  const scanner = new BackupJsonScanner();
  const summary = await scanAll(source, scanner);
  checkVersion(summary.version);
  const byName = new Map(summary.tables.map((t) => [t.tableName, t]));
  return {
    summary,
    table(tableName) {
      const t = byName.get(tableName);
      const layout = scanner.layoutOf(tableName);
      return t && layout ? { tableName, recordCount: t.recordCount, layout } : null;
    },
  };
}

/**
 * Reads the whole file once and hands every record to `onBatch`, in file
 * order, a batch at a time (never mixing tables in one batch). Checks the file
 * like checkBackupFile, but only at the end: `onBatch` must not write anything.
 */
export async function scanBackupRecords(
  source: BackupSource,
  onBatch: (table: ScannedTable, records: unknown[]) => Promise<void>,
  batchSize = RECORD_BATCH,
): Promise<BackupSummary> {
  let pending: { table: ScannedTable; records: unknown[] } | null = null;
  const ready: { table: ScannedTable; records: unknown[] }[] = [];
  const scanner = new BackupJsonScanner({
    onRecord(table, record) {
      if (!pending || pending.table !== table) {
        if (pending) ready.push(pending);
        pending = { table, records: [] };
      }
      pending.records.push(record);
      if (pending.records.length >= batchSize) {
        ready.push(pending);
        pending = null;
      }
    },
  });
  const flush = async () => {
    while (ready.length > 0) {
      const b = ready.shift()!;
      await onBatch(b.table, b.records);
    }
  };
  const summary = await scanAll(source, scanner, flush);
  if (pending) ready.push(pending);
  await flush();
  checkVersion(summary.version);
  return summary;
}

/**
 * One table's records, parsed, in batches of up to `batchSize`, read from just
 * that table's bytes. `table` comes from checkBackupFile on the same source.
 */
export async function* readTableRecords(
  source: BackupSource,
  table: CheckedTable,
  batchSize = RECORD_BATCH,
): AsyncGenerator<unknown[]> {
  const span = table.layout.records;
  if (!span || table.recordCount === 0) return;

  let batch: unknown[] = [];
  const ready: unknown[][] = [];
  let count = 0;
  const scanner = new BackupJsonScanner({
    onRecord(_table, record) {
      batch.push(record);
      count++;
      if (batch.length >= batchSize) {
        ready.push(batch);
        batch = [];
      }
    },
  });
  // The records array alone is not a backup; wrap it in the smallest one.
  const enc = new TextEncoder();
  scanner.write(enc.encode('{"version":1,"tables":{"t":{"records":'));
  for await (const chunk of source.readRange(span.start, span.end)) {
    scanner.write(chunk);
    while (ready.length > 0) yield ready.shift()!;
  }
  scanner.write(enc.encode("}}}"));
  scanner.end();
  if (count !== table.recordCount) {
    throw new Error("The backup file changed while it was being read");
  }
  if (batch.length > 0) yield batch;
}

/**
 * For routes that already hold a whole backup in memory (single-request
 * uploads): the summary JSON.parse used to give them, and the records of the
 * named tables, without building the parsed copy of everything else. Throws
 * BackupScanError ("Invalid JSON in backup file …" or "Invalid backup format:
 * missing version or tables").
 */
export function summarizeBackupBytes(
  bytes: Uint8Array,
  keepRecordsOf: string[] = [],
): { summary: BackupSummary; records: Map<string, unknown[]> } {
  const records = new Map<string, unknown[]>();
  const kept = new Map<ScannedTable, unknown[]>();
  const scanner = new BackupJsonScanner({
    onRecord: keepRecordsOf.length
      ? (table, record) => {
          if (!keepRecordsOf.includes(table.tableName)) return;
          let list = kept.get(table);
          if (!list) kept.set(table, (list = []));
          list.push(record);
        }
      : undefined,
  });
  scanner.write(bytes);
  const summary = scanner.end();
  // A table listed twice keeps its last copy, as JSON.parse does.
  for (const table of summary.tables) {
    if (keepRecordsOf.includes(table.tableName)) records.set(table.tableName, kept.get(table) ?? []);
  }
  return { summary, records };
}

async function scanAll(
  source: BackupSource,
  scanner: BackupJsonScanner,
  afterChunk?: () => Promise<void>,
): Promise<BackupSummary> {
  try {
    for await (const chunk of source.readAll()) {
      scanner.write(chunk);
      if (afterChunk) await afterChunk();
    }
    return scanner.end();
  } catch (err) {
    if (err instanceof BackupFileError) throw err;
    if (err instanceof BackupScanError) {
      // Garbage from a wrong passphrase fails the JSON check long before the
      // tag can be checked; either way the passphrase is the likely cause.
      throw new BackupFileError(source.encrypted ? DECRYPT_FAILED : err.message);
    }
    throw err;
  }
}

function checkVersion(version: unknown): void {
  if (version !== SUPPORTED_BACKUP_VERSION) {
    const shown = typeof version === "string" || typeof version === "number" ? String(version) : "unknown";
    throw new BackupFileError(
      `This backup has format version ${shown}; this server restores version ${SUPPORTED_BACKUP_VERSION} backups.`,
    );
  }
}
