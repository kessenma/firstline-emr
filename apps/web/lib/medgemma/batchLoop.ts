// apps/web/lib/medgemma/batchLoop.ts
//
// One batch's patients, one after another (docs/features/medgemma, R4), asking the gate before
// every patient (Builds and the model): a pause stops the loop before the next patient and is
// handed back; the patient being read when it paused has already finished. Also stops at the
// deadline, on an unreachable model and after three errors in a row.
import type { MedGemmaError } from "./client";
import type { ContinueAnswer } from "./pauseGate";

/** The model unreachable this many times in a row ends the batch. */
const ERRORS_IN_A_ROW = 3;

export interface LoopResult {
  count: number;
  error: string | null;
  /** The model could not be reached: the next request of the batch is not tried. */
  unreachable: boolean;
  /** The gate said pause before the next patient. */
  paused: Extract<ContinueAnswer, { run: false }> | null;
}

export async function runBatchLoop<T>(
  todo: readonly T[],
  one: (item: T) => Promise<{ error?: MedGemmaError | null }>,
  o: { deadline: Date; now: () => Date; check: () => Promise<ContinueAnswer> },
): Promise<LoopResult> {
  let count = 0;
  let inARow = 0;
  let lastError: MedGemmaError | null = null;
  for (const item of todo) {
    if (o.now().getTime() >= o.deadline.getTime()) break;
    const gate = await o.check();
    if (!gate.run) return { count, error: lastError ? lastError.message : null, unreachable: false, paused: gate };
    const r = await one(item);
    count += 1;
    if (r.error) {
      lastError = r.error;
      inARow += 1;
      if (inARow >= ERRORS_IN_A_ROW || r.error.kind === "unreachable") break;
    } else {
      inARow = 0;
    }
  }
  return { count, error: lastError ? lastError.message : null, unreachable: lastError?.kind === "unreachable", paused: null };
}
