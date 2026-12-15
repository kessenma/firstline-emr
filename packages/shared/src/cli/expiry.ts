// packages/shared/src/cli/expiry.ts
// When a command-line key warns before it expires (OpenEMR plan, Phase 8 → CD15, Q144 note):
// 7 days, 3 days and 24 hours before, and at expiry. The CLI uses the stage for its stderr
// warning; the server stores the last stage it told admins about in cli_keys.expiry_notice_stage.

/** 0 none, 1 = 7 days left, 2 = 3 days, 3 = 24 hours, 4 = expired. */
export type ExpiryStage = 0 | 1 | 2 | 3 | 4;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Stage thresholds: time left at or below `withinMs` reaches `stage` (most urgent first). */
export const EXPIRY_STAGES: ReadonlyArray<{ stage: Exclude<ExpiryStage, 0>; withinMs: number; label: string }> = [
  { stage: 4, withinMs: 0, label: "expired" },
  { stage: 3, withinMs: DAY_MS, label: "24 hours" },
  { stage: 2, withinMs: 3 * DAY_MS, label: "3 days" },
  { stage: 1, withinMs: 7 * DAY_MS, label: "7 days" },
];

/** The CLI prints a warning on every command once a key is inside this window. */
export const EXPIRY_WARNING_WINDOW_MS = 7 * DAY_MS;

/** The stage a key is in at `now` (0 while more than 7 days are left). */
export function expiryStageAt(expiresAt: Date | string, now: Date): ExpiryStage {
  const left = new Date(expiresAt).getTime() - now.getTime();
  if (!Number.isFinite(left)) return 0;
  for (const s of EXPIRY_STAGES) if (left <= s.withinMs) return s.stage;
  return 0;
}

/**
 * The notice to send now, if any: the newest stage reached that is higher than the one already
 * sent. Stages passed while the server was off are skipped (only the newest is sent).
 */
export function expiryNoticeDue(expiresAt: Date | string, sentStage: number, now: Date): ExpiryStage | null {
  const stage = expiryStageAt(expiresAt, now);
  return stage > sentStage ? stage : null;
}

/** Whole days left, rounded up ("expires in 3 days"); 0 once expired. */
export function daysLeft(expiresAt: Date | string, now: Date): number {
  const left = new Date(expiresAt).getTime() - now.getTime();
  return left <= 0 ? 0 : Math.ceil(left / DAY_MS);
}
