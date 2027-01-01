// Docs: https://docs.firstline.care/admin/medgemma/
// apps/web/lib/medgemma/pauseGate.ts
//
// The gate before every patient of a batch (docs/features/medgemma/README.md, Builds and the
// model). mayContinue() answers run, or pause with the reason: the update's hold (hold.ts) or,
// when the model runs on this server, low memory or memory pressure (memory.ts). A pause stops
// the batch at once: the patient being read finishes (one request), the others stay waiting and
// go first in the next batch (oldest first), which is tried a minute later. recordPause() writes
// that and tells the admins once a day when memory was the reason. No database here: the runner
// passes the readers and the writer.
import {
  MEDGEMMA_PAUSE_REASONS,
  MEDGEMMA_PAUSE_RETRY_MS,
  medgemmaPauseText,
  type MedGemmaPauseReason,
  type MedGemmaPauseView,
  type MedGemmaRunsOn,
} from "@firstline/shared/medgemma";
import type { GateDeps } from "./batchGate";
import { holdState, type HoldFields, type HoldState } from "./hold";
import { decideMidBatch } from "./memory";

export interface ContinueDeps {
  runsOn: MedGemmaRunsOn | string;
  hold: () => Promise<HoldState>;
  freeBytes: () => Promise<number | null>;
  pressure: () => Promise<number | null>;
}

export type ContinueAnswer =
  | { run: true }
  | { run: false; reason: MedGemmaPauseReason; freeGb: number | null; pressure: number | null; text: string };

export async function mayContinue(deps: ContinueDeps): Promise<ContinueAnswer> {
  let hold: HoldState | null = null;
  try {
    hold = await deps.hold();
  } catch (error) {
    // The settings row can't be read: the batch's own next request will say what is wrong.
    console.error("[medgemma] could not read the hold:", error instanceof Error ? error.name : "unknown");
  }
  if (hold?.held) return { run: false, reason: "hold", freeGb: null, pressure: null, text: medgemmaPauseText({ reason: "hold", freeGb: null, pressure: null }) };
  if (deps.runsOn !== "this_server") return { run: true };
  const [free, pressure] = await Promise.all([deps.freeBytes(), deps.pressure()]);
  const d = decideMidBatch(free, pressure);
  if (d.run) return { run: true };
  return { run: false, reason: d.reason, freeGb: d.freeGb, pressure: d.pressure, text: medgemmaPauseText(d) };
}

/** The day as YYYY-MM-DD in UTC: admins are told at most once on it. */
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Writes a pause: the line, the reason, and the next try a minute from now. Low memory tells
 * the admins once a day (with the start gate's notice: one day, one notice); an update's hold
 * does not, since an update is planned and the section says it while it lasts.
 */
export async function recordPause(
  pause: Extract<ContinueAnswer, { run: false }>,
  s: { waitedNoticeOn: string | null },
  now: Date,
  deps: Pick<GateDeps, "write" | "notifyAdmins">,
): Promise<void> {
  const today = dayOf(now);
  const tell = pause.reason !== "hold" && s.waitedNoticeOn !== today;
  await deps.write({
    nextRunAt: new Date(now.getTime() + MEDGEMMA_PAUSE_RETRY_MS),
    runRequestedAt: null,
    lastPostponedAt: now,
    lastPostponedDetail: pause.text.slice(0, 200),
    pausedReason: pause.reason,
    ...(tell ? { waitedNoticeOn: today } : {}),
  });
  if (!tell) return;
  try {
    await deps.notifyAdmins(`${pause.text}. It tries again every minute.`);
  } catch (error) {
    console.error("[medgemma] could not tell the admins a batch paused:", error instanceof Error ? error.name : "unknown");
  }
}

/**
 * The admin section's pause line: a hold standing now (trying again when it ends), else the
 * last batch's pause while it is still the reason (a pause by a hold that has ended is not).
 */
export function pauseView(
  s: HoldFields & { pausedReason: string | null; lastPostponedDetail: string | null; nextRunAt: Date | null },
  now: Date,
  commit: string | null,
): MedGemmaPauseView | null {
  const hold = holdState(s, now, commit);
  if (hold.held) return { reason: "hold", text: medgemmaPauseText({ reason: "hold", freeGb: null, pressure: null }), retryAt: hold.until.toISOString() };
  const reason = MEDGEMMA_PAUSE_REASONS.find((r) => r === s.pausedReason);
  if (!reason || reason === "hold") return null;
  return { reason, text: s.lastPostponedDetail ?? medgemmaPauseText({ reason, freeGb: null, pressure: null }), retryAt: s.nextRunAt ? s.nextRunAt.toISOString() : null };
}
