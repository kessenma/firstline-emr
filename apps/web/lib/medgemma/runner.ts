// apps/web/lib/medgemma/runner.ts
//
// The MedGemma batch runner (docs/features/medgemma, R4, D9), once a minute from
// instrumentation.ts like the My cases sweep. A batch runs when it is due (every 1, 3, 6, 12 or 24
// hours) or an admin asked with Run now. It claims the settings row first, so two server
// processes never run one batch twice; on this server it checks free memory first (R5); then it
// sends the waiting patients one after another, at most 50, and stops before the next batch is
// due. The "look first" flag runs first (telehealth.md, (d): urgent forms are read first), then
// the triage specialty suggestion, each only while its switch is on. Nothing runs while
// MEDGEMMA_URL is unset or every request is switched off.
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { medgemmaSettings } from "@/db/schema";
import { errorSummary } from "@/lib/errorSummary";
import { RUN_STALE_MS } from "./admin";
import { defaultGateDeps, gateBeforeBatch } from "./batchGate";
import { MedGemmaError } from "./client";
import { medgemmaConnection, type MedGemmaConnection } from "./config";
import { hasScopedWaiting, onRunNow, putBackScopedRun, takeScopedRun } from "./runNow";
import { flagFor, lookFirstCandidates, LOOK_FIRST_BATCH_MAX } from "./lookFirst";
import { anyRequestOn, readMedGemmaSettings, writeRunnerFields, type MedGemmaSettings } from "./settings";
import { batchCandidates, suggestFor, triageSpecialtyList, TRIAGE_BATCH_MAX } from "./triageSpecialty";

export const MEDGEMMA_TICK_MS = 60_000;
/** One patient in a batch: generous for a small CPU server (R2: about 28 s for the first). */
export const BATCH_CALL_TIMEOUT_MS = 180_000;
/** The model unreachable this many times in a row ends the batch. */
const ERRORS_IN_A_ROW = 3;

const HOUR = 3_600_000;

export interface BatchResult {
  count: number;
  error: string | null;
  /** The model could not be reached: the next request of the batch is not tried. */
  unreachable?: boolean;
}

/** One batch of triage specialty suggestions. Stops at `deadline`. `only`: just these patients. */
export async function runTriageBatch(
  conn: MedGemmaConnection,
  s: Pick<MedGemmaSettings, "runsOn">,
  deadline: Date,
  now: () => Date = () => new Date(),
  only: readonly string[] | null = null,
): Promise<BatchResult> {
  // Each patient brings the list of its own space (lib/medgemma/triageSpecialty.ts); an
  // organization that offers no specialty at all is said so.
  const todo = await batchCandidates(TRIAGE_BATCH_MAX, now(), only);
  if (todo.length === 0 && (await triageSpecialtyList()).length === 0) {
    return { count: 0, error: "The organization offers no specialty for patients" };
  }
  let count = 0;
  let inARow = 0;
  let lastError: MedGemmaError | null = null;
  for (const c of todo) {
    if (now().getTime() >= deadline.getTime()) break;
    const r = await suggestFor(c, { conn, runsOn: s.runsOn, source: "batch", timeoutMs: BATCH_CALL_TIMEOUT_MS });
    count += 1;
    if (r.error) {
      lastError = r.error;
      inARow += 1;
      if (inARow >= ERRORS_IN_A_ROW || r.error.kind === "unreachable") break;
    } else {
      inARow = 0;
    }
  }
  return { count, error: lastError ? lastError.message : null };
}

/** One batch of "look first" flags (patients not triaged yet). Stops at `deadline`. */
export async function runLookFirstBatch(
  conn: MedGemmaConnection,
  s: Pick<MedGemmaSettings, "runsOn">,
  deadline: Date,
  now: () => Date = () => new Date(),
  only: readonly string[] | null = null,
): Promise<BatchResult> {
  const todo = await lookFirstCandidates(LOOK_FIRST_BATCH_MAX, now(), only);
  let count = 0;
  let inARow = 0;
  let lastError: MedGemmaError | null = null;
  for (const c of todo) {
    if (now().getTime() >= deadline.getTime()) break;
    const r = await flagFor(c, { conn, runsOn: s.runsOn, source: "batch", timeoutMs: BATCH_CALL_TIMEOUT_MS });
    count += 1;
    if (r.error) {
      lastError = r.error;
      inARow += 1;
      if (inARow >= ERRORS_IN_A_ROW || r.error.kind === "unreachable") break;
    } else {
      inARow = 0;
    }
  }
  return { count, error: lastError ? lastError.message : null, unreachable: lastError?.kind === "unreachable" };
}

/** The requests that are on, one after another: the flag first, then the suggestion. */
async function runRequests(
  conn: MedGemmaConnection,
  s: Pick<MedGemmaSettings, "runsOn" | "triageSpecialtyOn" | "lookFirstOn">,
  deadline: Date,
  only: readonly string[] | null = null,
): Promise<BatchResult> {
  let count = 0;
  const errors: string[] = [];
  let unreachable = false;
  if (s.lookFirstOn) {
    const r = await runLookFirstBatch(conn, s, deadline, undefined, only);
    count += r.count;
    if (r.error) errors.push(r.error);
    unreachable = r.unreachable === true;
  }
  if (s.triageSpecialtyOn && !unreachable) {
    const r = await runTriageBatch(conn, s, deadline, undefined, only);
    count += r.count;
    if (r.error) errors.push(r.error);
  }
  return { count, error: errors.length > 0 ? errors[errors.length - 1] : null };
}

/** Claims the batch: true when this process may run it now. Clears a Run now request. */
async function claim(now: Date): Promise<boolean> {
  const stale = new Date(now.getTime() - RUN_STALE_MS);
  const rows = await db
    .update(medgemmaSettings)
    .set({ runningSince: now, runRequestedAt: null })
    .where(sql`${medgemmaSettings.id} = 1 AND (${medgemmaSettings.runningSince} IS NULL OR ${medgemmaSettings.runningSince} < ${stale})`)
    .returning({ id: medgemmaSettings.id });
  return rows.length > 0;
}

let busy = false;

/** One tick: runs a batch when one is due. Never throws. */
export async function medgemmaTick(now: Date = new Date()): Promise<"off" | "not_due" | "busy" | "postponed" | "ran"> {
  const conn = medgemmaConnection();
  if (!conn) return "off";
  if (busy) return "busy";
  busy = true;
  try {
    const s = await readMedGemmaSettings();
    if (!anyRequestOn(s)) return "off";
    // A Run now for some patients only (the demo's sample intake): just those, at once, and the
    // schedule is left as it is.
    const scoped = takeScopedRun();
    if (scoped) return await runScoped(conn, s, scoped, now);
    if (!s.runRequestedAt) {
      // First tick on a server: the first batch a minute from now.
      if (!s.nextRunAt) {
        await writeRunnerFields({ nextRunAt: new Date(now.getTime() + MEDGEMMA_TICK_MS) });
        return "not_due";
      }
      if (s.nextRunAt.getTime() > now.getTime()) return "not_due";
    }
    if (!(await claim(now))) return "busy";
    const gate = await gateBeforeBatch(s, now, await defaultGateDeps());
    if (!gate.run) {
      await writeRunnerFields({ runningSince: null });
      return "postponed";
    }
    const period = s.scheduleHours * HOUR;
    await writeRunnerFields({ lastRunAt: now, nextRunAt: new Date(now.getTime() + period) });
    const t0 = Date.now();
    let result: BatchResult;
    try {
      result = await runRequests(conn, s, new Date(now.getTime() + period - MEDGEMMA_TICK_MS));
    } catch (error) {
      console.error("[medgemma] batch failed:", errorSummary(error));
      result = { count: 0, error: "The batch stopped on an error (see the server log)" };
    }
    const finished = new Date();
    await writeRunnerFields({
      runningSince: null,
      lastRunFinishedAt: finished,
      lastRunCount: result.count,
      lastRunMs: Date.now() - t0,
      ...(result.error ? { lastError: result.error.slice(0, 300), lastErrorAt: finished } : {}),
    });
    console.log(`[medgemma] batch: ${result.count} patient(s) in ${Date.now() - t0} ms${result.error ? `; ${result.error}` : ""}`);
    return "ran";
  } catch (error) {
    console.error("[medgemma] tick failed:", errorSummary(error));
    await writeRunnerFields({ runningSince: null }).catch(() => undefined);
    return "off";
  } finally {
    busy = false;
    // Patients asked for while a batch ran: at once, not at the next tick.
    if (hasScopedWaiting()) setTimeout(() => void medgemmaTick(), 0);
  }
}

/** A batch for `ids` only: claimed and gated like any batch; the schedule is not moved. */
async function runScoped(conn: MedGemmaConnection, s: MedGemmaSettings, ids: readonly string[], now: Date): Promise<"busy" | "postponed" | "ran"> {
  if (!(await claim(now))) {
    putBackScopedRun(ids);
    return "busy";
  }
  const gate = await gateBeforeBatch(s, now, await defaultGateDeps());
  if (!gate.run) {
    await writeRunnerFields({ runningSince: null });
    return "postponed";
  }
  const t0 = Date.now();
  let result: BatchResult;
  try {
    result = await runRequests(conn, s, new Date(now.getTime() + SCOPED_RUN_MAX_MS), ids);
  } catch (error) {
    console.error("[medgemma] batch failed:", errorSummary(error));
    result = { count: 0, error: "The batch stopped on an error (see the server log)" };
  }
  const finished = new Date();
  await writeRunnerFields({
    runningSince: null,
    lastRunFinishedAt: finished,
    lastRunCount: result.count,
    lastRunMs: Date.now() - t0,
    ...(result.error ? { lastError: result.error.slice(0, 300), lastErrorAt: finished } : {}),
  });
  console.log(`[medgemma] batch for ${ids.length} patient(s): ${result.count} request(s) in ${Date.now() - t0} ms${result.error ? `; ${result.error}` : ""}`);
  return "ran";
}

/** A scoped batch stops after this long (a few patients, two requests each, a model waking). */
const SCOPED_RUN_MAX_MS = 15 * 60_000;

let timer: ReturnType<typeof setInterval> | null = null;

/** Starts the once-a-minute tick (instrumentation.ts). Run now wakes it at once. */
export function startMedgemmaRunner(): void {
  if (timer) return;
  onRunNow(() => void medgemmaTick());
  timer = setInterval(() => void medgemmaTick(), MEDGEMMA_TICK_MS);
  timer.unref?.();
}
