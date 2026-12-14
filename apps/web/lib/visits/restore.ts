// lib/visits/restore.ts
// Who may bring back a removed visit, and until when (Q95). Pure, so the guard is tested without
// a database; restoreEncounter in ./service.ts applies it under the patient's visits lock.

import { RESTORE_WINDOW_MS } from "@firstline/shared/visits";

export type RestoreRefusal = "restore_unavailable" | "restore_not_allowed" | "restore_expired";

export interface RemovedVisitFacts {
  status: string;
  removedAt: Date | null;
  removedById: string | null;
  removedFromStatus: string | null;
}

/**
 * Null when `actor` may restore the visit at `now`, else why not. A visit that isn't removed
 * needs no restore (null; the caller answers with it unchanged). Order matters: a visit removed
 * before removals were recorded can't come back for anyone; then the person check (so someone
 * else learns nothing about the timing), then the window (20 minutes, inclusive).
 */
export function restoreRefusal(
  row: RemovedVisitFacts,
  actor: { id: string; isAdmin: boolean },
  now: Date,
): RestoreRefusal | null {
  if (row.status !== "entered_in_error") return null;
  if (!row.removedAt || !row.removedFromStatus) return "restore_unavailable";
  if (!actor.isAdmin && row.removedById !== actor.id) return "restore_not_allowed";
  if (now.getTime() - row.removedAt.getTime() > RESTORE_WINDOW_MS) return "restore_expired";
  return null;
}
