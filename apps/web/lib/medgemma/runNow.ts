// apps/web/lib/medgemma/runNow.ts
//
// Run now (docs/features/medgemma, R4): marks a batch as asked for. The batch runner
// (lib/medgemma/runner.ts, once a minute from instrumentation.ts) takes the mark; Run now also
// wakes it at once.
import { medgemmaConnection } from "./config";
import { anyRequestOn, readMedGemmaSettings, writeRunnerFields } from "./settings";

export type RunNowAnswer = { ok: true; message: string } | { ok: false; message: string };

/** Hook for the runner: called after the mark is written (the runner sets it). */
let wake: (() => void) | null = null;
export function onRunNow(fn: () => void): void {
  wake = fn;
}

export async function requestRunNow(now: Date = new Date()): Promise<RunNowAnswer> {
  if (!medgemmaConnection()) return { ok: false, message: "MedGemma is not connected (MEDGEMMA_URL is not set)" };
  const s = await readMedGemmaSettings();
  if (!anyRequestOn(s)) return { ok: false, message: "Every request is switched off" };
  await writeRunnerFields({ runRequestedAt: now });
  wake?.();
  return { ok: true, message: "Batch asked for. It starts within a minute." };
}
