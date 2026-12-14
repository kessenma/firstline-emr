// lib/fhir/autosend/pauses.ts
// Setting and lifting automatic-sending pauses (AD8) from outside the tick: a send sign-in
// clears `sign_in`, a certificate check clears `certificate`, a backup restore sets `restore`
// (Q117). The tick sets `sign_in`, `certificate` and `version` itself. `admin` and `restore` are
// lifted only by an admin's Resume (P6-C). Each change writes one `auto_send` log row.

import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { db as appDb } from "@/db";
import { fhirAutoSend, fhirConnections } from "@/db/schema/dataExchange";
import type { JobsDb } from "../jobs/runner";
import { pauseClearedBy, type PauseEvent } from "./rules";
import { logAutoSend, type AutoSendActor } from "./store";
import { PAUSE_REASONS, type PauseReason } from "./types";

const NOBODY: AutoSendActor = { userId: null, name: null };

/** Reasons each event lifts (rules.ts → pauseClearedBy, as a list for SQL). */
function reasonsClearedBy(event: PauseEvent): PauseReason[] {
  return PAUSE_REASONS.filter((r) => pauseClearedBy(event, r));
}

/**
 * Pause automatic sending of a connection (when it is on). A pause already set keeps its time;
 * `restore` replaces any other reason, since only an admin may lift it. Returns true when the row
 * changed.
 */
export async function pauseAutoSend(
  connectionId: string,
  reason: PauseReason,
  opts: { db?: JobsDb; now?: Date; actor?: AutoSendActor } = {},
): Promise<boolean> {
  const d = opts.db ?? (appDb as unknown as JobsDb);
  const now = opts.now ?? new Date();
  const rows = await d
    .update(fhirAutoSend)
    .set({ pausedReason: reason, pausedAt: now, updatedAt: now })
    .where(
      and(
        eq(fhirAutoSend.connectionId, connectionId),
        ne(fhirAutoSend.mode, "off"),
        reason === "restore"
          ? or(isNull(fhirAutoSend.pausedReason), ne(fhirAutoSend.pausedReason, "restore"))
          : isNull(fhirAutoSend.pausedReason),
      ),
    )
    .returning({ id: fhirAutoSend.connectionId });
  if (rows.length) {
    await logAutoSend(d, opts.actor ?? NOBODY, { outcome: "partial", connectionId, detail: `paused: ${reason}` });
  }
  return rows.length > 0;
}

/** Lift the pauses an event clears, on the connection (there is one at most). */
export async function clearAutoSendPause(
  event: PauseEvent,
  opts: { db?: JobsDb; now?: Date; actor?: AutoSendActor; connectionId?: string } = {},
): Promise<boolean> {
  const d = opts.db ?? (appDb as unknown as JobsDb);
  const now = opts.now ?? new Date();
  const reasons = reasonsClearedBy(event);
  const rows = await d
    .update(fhirAutoSend)
    .set({ pausedReason: null, pausedAt: null, updatedAt: now })
    .where(
      and(
        inArray(fhirAutoSend.pausedReason, reasons),
        ...(opts.connectionId ? [eq(fhirAutoSend.connectionId, opts.connectionId)] : []),
      ),
    )
    .returning({ id: fhirAutoSend.connectionId });
  for (const r of rows) {
    await logAutoSend(d, opts.actor ?? NOBODY, { outcome: "succeeded", connectionId: r.id, detail: `resumed: ${event}` });
  }
  return rows.length > 0;
}

/**
 * Q117: a backup restore pauses automatic sending until an admin resumes it. Called before the
 * restore writes anything, so no tick sends half-restored charts. Never throws: a restore must
 * not fail because of this.
 */
export async function pauseAfterRestore(opts: { db?: JobsDb; now?: Date } = {}): Promise<void> {
  try {
    const d = opts.db ?? (appDb as unknown as JobsDb);
    const [connection] = await d.select({ id: fhirConnections.id }).from(fhirConnections).limit(1);
    if (connection) await pauseAutoSend(connection.id, "restore", { db: d, now: opts.now });
  } catch (err) {
    console.error(`[auto-send] could not pause for the restore: ${(err as Error)?.name ?? "Error"}`);
  }
}
