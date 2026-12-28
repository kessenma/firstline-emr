// apps/web/lib/storage/encryption/state.ts
//
// The background job's two small records, kept in the bucket beside the files (outside
// Firstline's folders, encrypted like every stored file) so that every web container
// sees the same ones without a database table:
//   progress.json  written only by the container running the job: the pass under way
//                  and the last pass that reached the end
//   control.json   written only by an admin (Server Setup): paused, and "check every
//                  file again now"
// Losing either costs nothing but a pass starting from the top again.

import { openBuffer, sealBuffer, ENCRYPTED_METADATA_KEY, ENCRYPTED_METADATA_VALUE } from "../fileCrypto";
import { SYSTEM_PREFIX, type JobKeys } from "./convert";
import type { PassRecord } from "./pass";
import { collect, type JobStore } from "./store";

export const PROGRESS_KEY = `${SYSTEM_PREFIX}progress.json`;
export const CONTROL_KEY = `${SYSTEM_PREFIX}control.json`;
const MAX_RECORD_BYTES = 256 * 1024;

export interface ProgressRecord {
  version: 1;
  /** The pass under way (or stopped midway); null between passes. */
  pass: PassRecord | null;
  /** The last pass that reached the end. */
  lastComplete: PassRecord | null;
}

export interface ControlRecord {
  version: 1;
  paused: boolean;
  changedAt?: string;
  /** "Check every file again": a full pass starts once this is later than the last one's start. */
  runRequestedAt?: string;
}

export const EMPTY_PROGRESS: ProgressRecord = { version: 1, pass: null, lastComplete: null };
export const EMPTY_CONTROL: ControlRecord = { version: 1, paused: false };

function finder(keys: Pick<JobKeys, "current"> & { previous: JobKeys["previous"] }) {
  return (id: Buffer) => {
    if (keys.current.id.equals(id)) return keys.current.key;
    if (keys.previous?.id.equals(id)) return keys.previous.key;
    return null;
  };
}

async function readRecord<T>(store: JobStore, key: string, keys: JobKeys): Promise<T | null> {
  const read = await store.read(key);
  if (!read || read === "changed") return null;
  if (read.total > MAX_RECORD_BYTES) return null;
  try {
    const bytes = await collect(read.body);
    return JSON.parse(openBuffer(bytes, finder(keys), key).toString("utf8")) as T;
  } catch {
    // Unreadable (another key, damaged): as good as missing.
    return null;
  }
}

async function writeRecord(store: JobStore, key: string, value: unknown, keys: JobKeys): Promise<void> {
  const sealed = sealBuffer(Buffer.from(JSON.stringify(value), "utf8"), keys.current, key);
  async function* once() {
    yield sealed;
  }
  await store.write(key, once(), sealed.length, {
    contentType: "application/json",
    metadata: { [ENCRYPTED_METADATA_KEY]: ENCRYPTED_METADATA_VALUE },
  });
}

export async function readProgress(store: JobStore, keys: JobKeys): Promise<ProgressRecord> {
  const record = await readRecord<ProgressRecord>(store, PROGRESS_KEY, keys);
  return record?.version === 1 ? record : EMPTY_PROGRESS;
}

export async function writeProgress(store: JobStore, record: ProgressRecord, keys: JobKeys): Promise<void> {
  await writeRecord(store, PROGRESS_KEY, record, keys);
}

export async function readControl(store: JobStore, keys: JobKeys): Promise<ControlRecord> {
  const record = await readRecord<ControlRecord>(store, CONTROL_KEY, keys);
  return record?.version === 1 ? record : EMPTY_CONTROL;
}

export async function writeControl(store: JobStore, record: ControlRecord, keys: JobKeys): Promise<void> {
  await writeRecord(store, CONTROL_KEY, record, keys);
}
