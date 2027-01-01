// apps/web/lib/medgemma/holdStore.ts
//
// The update's hold in the settings row (docs/features/medgemma, Builds and the model): start,
// end, read (a hold a process of another commit finds is ended there and then) and the status
// GET /api/medgemma/hold answers. The rules are in hold.ts.
import { eq, sql } from "drizzle-orm";
import type { MedGemmaHoldRequest } from "@firstline/shared/medgemma";
import { db } from "@/db";
import { medgemmaSettings } from "@/db/schema";
import { modelActivity } from "./activity";
import { holdState, processCommit, type HoldState } from "./hold";
import type { HoldStatusAnswer } from "./holdRoute";
import { readMedGemmaSettings, writeRunnerFields } from "./settings";

/** A running batch older than this is taken as stopped (as admin.ts's RUN_STALE_MS). */
const RUN_STALE_MS = 2 * 3_600_000;

/** Starts (or moves) the hold: until now + minutes, with this process's commit. */
export async function startHold(req: MedGemmaHoldRequest, now: Date = new Date(), commit: string | null = processCommit()): Promise<Date> {
  const until = new Date(now.getTime() + req.minutes * 60_000);
  await writeRunnerFields({ holdUntil: until, holdReason: req.reason, holdCommit: commit });
  console.log(`[medgemma] suggestions held until ${until.toISOString()} (${req.reason})`);
  return until;
}

/** Ends the hold; a pause it caused is no longer the reason. */
export async function endHold(why: string): Promise<void> {
  await db
    .update(medgemmaSettings)
    .set({
      holdUntil: null,
      holdReason: null,
      holdCommit: null,
      pausedReason: sql`CASE WHEN ${medgemmaSettings.pausedReason} = 'hold' THEN NULL ELSE ${medgemmaSettings.pausedReason} END`,
    })
    .where(eq(medgemmaSettings.id, 1));
  console.log(`[medgemma] hold ended (${why})`);
}

/** The hold as this process sees it. One left by another version is ended here. */
export async function readHold(now: Date = new Date(), commit: string | null = processCommit()): Promise<HoldState> {
  const s = await readMedGemmaSettings();
  const h = holdState(s, now, commit);
  if (!h.held && h.ended !== "none") await endHold(h.ended === "new_version" ? "the new version is up" : "its time ran out");
  return h;
}

/** At start-up: the new version is up, so a hold an older one took ends. Never throws. */
export async function endHoldIfNewVersion(commit: string | null = processCommit()): Promise<void> {
  try {
    await readHold(new Date(), commit);
  } catch (error) {
    console.error("[medgemma] could not read the hold at start:", error instanceof Error ? error.name : "unknown");
  }
}

export async function holdStatus(now: Date = new Date()): Promise<HoldStatusAnswer> {
  const h = await readHold(now);
  const s = await readMedGemmaSettings();
  const running = Boolean(s.runningSince && now.getTime() - s.runningSince.getTime() < RUN_STALE_MS);
  const a = modelActivity(now.getTime());
  return {
    held: h.held,
    until: h.held ? h.until.toISOString() : null,
    running,
    idle: a.idle && !running,
    lastRequestEndedAt: a.lastEndedAt === null ? null : new Date(a.lastEndedAt).toISOString(),
  };
}
