// apps/web/lib/storage/encryption/control.ts
//
// An admin's controls for the background job (Server Setup): pause it, let it carry on,
// or check every file again now. Written to the job's control record (state.ts); the
// container running the job reads it every few seconds.

import { jobKeys } from "./runner";
import { readControl, writeControl, type ControlRecord } from "./state";

export type JobAction = "pause" | "resume" | "run";

export function parseJobAction(body: unknown): JobAction | null {
  const action = (body as { action?: unknown } | null)?.action;
  return action === "pause" || action === "resume" || action === "run" ? action : null;
}

export function applyJobAction(record: ControlRecord, action: JobAction, now: Date): ControlRecord {
  const at = now.toISOString();
  if (action === "pause") return { ...record, version: 1, paused: true, changedAt: at };
  if (action === "resume") return { ...record, version: 1, paused: false, changedAt: at };
  return { ...record, version: 1, paused: false, changedAt: at, runRequestedAt: at };
}

/** Save an admin's action. Throws when the server has no usable storage key. */
export async function saveJobAction(action: JobAction, now: Date = new Date()): Promise<ControlRecord> {
  const found = jobKeys();
  if ("waiting" in found) throw new Error(`The job can't be changed: ${found.waiting}.`);
  const { S3JobStore } = await import("./s3Store");
  const store = new S3JobStore();
  const next = applyJobAction(await readControl(store, found.keys), action, now);
  await writeControl(store, next, found.keys);
  return next;
}
