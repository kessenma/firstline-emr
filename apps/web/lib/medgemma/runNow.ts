// apps/web/lib/medgemma/runNow.ts
//
// Run now (docs/features/medgemma, R4): marks a batch as asked for. The batch runner
// (lib/medgemma/runner.ts, once a minute from instrumentation.ts) takes the mark; Run now also
// wakes it at once.
import { medgemmaConnection } from "./config";
import { anyRequestOn, readMedGemmaSettings, writeRunnerFields } from "./settings";

export type RunNowAnswer = { ok: true; message: string } | { ok: false; message: string };

/**
 * Shared by every copy of this module in the process: Next bundles instrumentation.ts (which
 * starts the runner) apart from the route handlers, so a module variable would not reach it.
 */
const shared = ((globalThis as { __firstlineMedgemmaRunNow?: { wake: (() => void) | null; scoped: Set<string>; notBefore?: number } }).__firstlineMedgemmaRunNow ??= {
  wake: null,
  scoped: new Set<string>(),
  notBefore: 0,
});
const wake = (): void => shared.wake?.();

/** Hook for the runner: called after the mark is written (the runner sets it). */
export function onRunNow(fn: () => void): void {
  shared.wake = fn;
}

/**
 * Patients a Run now asked for by id (the demo's "Send sample Arabic intake"), waiting for the
 * runner of this process. In memory: a restart forgets them, and the next scheduled batch takes
 * them like any new patient.
 */
const scopedWaiting = shared.scoped;

/** The runner takes the waiting ids (null when none, or while a pause lasts). */
export function takeScopedRun(now: number = Date.now()): string[] | null {
  if (!hasScopedWaiting(now)) return null;
  const ids = [...scopedWaiting];
  scopedWaiting.clear();
  shared.notBefore = 0;
  return ids;
}
/**
 * Puts ids back. `notBefore`: a batch paused (Builds and the model), so the runner takes them
 * again only from then on; ids asked for meanwhile wait with them.
 */
export function putBackScopedRun(ids: readonly string[], notBefore?: number): void {
  for (const id of ids) scopedWaiting.add(id);
  if (notBefore !== undefined) shared.notBefore = Math.max(shared.notBefore ?? 0, notBefore);
}
export const hasScopedWaiting = (now: number = Date.now()): boolean => scopedWaiting.size > 0 && now >= (shared.notBefore ?? 0);

/**
 * Run now for these patients only: the flag and the suggestion for them at once, while their
 * switches are on; the schedule is not moved. Same refusals as Run now.
 */
export async function requestRunNowFor(patientIds: readonly string[]): Promise<RunNowAnswer> {
  if (!medgemmaConnection()) return { ok: false, message: "MedGemma is not connected (MEDGEMMA_URL is not set)" };
  const s = await readMedGemmaSettings();
  if (!anyRequestOn(s)) return { ok: false, message: "Every request is switched off" };
  if (patientIds.length === 0) return { ok: false, message: "No patient to read" };
  putBackScopedRun(patientIds);
  wake();
  return { ok: true, message: "Asked for. The answers come within a minute or two." };
}

export async function requestRunNow(now: Date = new Date()): Promise<RunNowAnswer> {
  if (!medgemmaConnection()) return { ok: false, message: "MedGemma is not connected (MEDGEMMA_URL is not set)" };
  const s = await readMedGemmaSettings();
  if (!anyRequestOn(s)) return { ok: false, message: "Every request is switched off" };
  await writeRunnerFields({ runRequestedAt: now });
  wake();
  return { ok: true, message: "Batch asked for. It starts within a minute." };
}
