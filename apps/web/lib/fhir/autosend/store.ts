// lib/fhir/autosend/store.ts
// Database steps of automatic sending (P6-A): the tick's lease on the settings row (AD4), the
// patient lock on queue rows shared with manual send steps, writing a send's outcome to the
// queue row, the link holder job, and the log rows (AD12). No sending here.

import { and, asc, eq, isNull, lt, lte, or, sql } from "drizzle-orm";
import { users } from "@/db/schema";
import {
  dataExchangeLog,
  fhirAutoSend,
  fhirJobs,
  fhirOutbox,
  type FhirAutoSendRow,
  type FhirOutboxRow,
} from "@/db/schema/dataExchange";
import type { JobsDb } from "../jobs/runner";
import type { SendPatientReport } from "../jobs/types";
import { derivedUuid } from "../ids";
import { outcomeState } from "./rules";
import {
  AUTO_SEND_LOG_ACTION,
  PATIENT_LOCK_MS,
  TICK_LEASE_MS,
  type OutboxState,
  type SendSource,
  type TickSource,
} from "./types";

/** `fhir_outbox.locked_by` of automatic sending; manual send steps use `job:<id>`. */
export const AUTO_HOLDER = "auto";
export const jobHolder = (jobId: string) => `job:${jobId}`;

// ── Lease (AD4) ──

export type LeaseResult =
  | { kind: "taken"; row: FhirAutoSendRow; token: Date }
  /** Another tick holds the lease. */
  | { kind: "busy"; row: FhirAutoSendRow }
  /** No settings row: automatic sending was never set up for this connection (off). */
  | { kind: "none" };

/**
 * Take the tick lease on the settings row with one atomic UPDATE (like claimJob): of two ticks
 * at once, exactly one gets it. Every tick moves `last_tick_at`; only the telegram-bots container's
 * ticks move `ticker_seen_at` (also when the lease is busy, so the card doesn't call it silent).
 */
export async function takeLease(db: JobsDb, connectionId: string, now: Date, from: TickSource): Promise<LeaseResult> {
  const token = new Date(now.getTime() + TICK_LEASE_MS);
  const seen = from === "ticker" ? { tickerSeenAt: now } : {};
  const [row] = await db
    .update(fhirAutoSend)
    .set({ leaseUntil: token, lastTickAt: now, ...seen })
    .where(
      and(
        eq(fhirAutoSend.connectionId, connectionId),
        or(isNull(fhirAutoSend.leaseUntil), lt(fhirAutoSend.leaseUntil, now)),
      ),
    )
    .returning();
  if (row) return { kind: "taken", row, token };
  const [current] = await db
    .update(fhirAutoSend)
    .set(from === "ticker" ? { tickerSeenAt: now } : { lastTickAt: now })
    .where(eq(fhirAutoSend.connectionId, connectionId))
    .returning();
  return current ? { kind: "busy", row: current } : { kind: "none" };
}

export async function releaseLease(db: JobsDb, connectionId: string, token: Date): Promise<void> {
  await db
    .update(fhirAutoSend)
    .set({ leaseUntil: null })
    .where(and(eq(fhirAutoSend.connectionId, connectionId), eq(fhirAutoSend.leaseUntil, token)));
}

export async function loadSettingsRow(db: JobsDb, connectionId: string): Promise<FhirAutoSendRow | null> {
  const [row] = await db.select().from(fhirAutoSend).where(eq(fhirAutoSend.connectionId, connectionId)).limit(1);
  return row ?? null;
}

export async function patchSettings(
  db: JobsDb,
  connectionId: string,
  patch: Partial<typeof fhirAutoSend.$inferInsert>,
): Promise<void> {
  await db.update(fhirAutoSend).set(patch).where(eq(fhirAutoSend.connectionId, connectionId));
}

// ── Patient lock ──

/**
 * Claim the next due waiting row: the oldest first change first (so after a backoff the queue
 * drains oldest first, AD7). Returns the row with its lock token, or null when nothing is due.
 */
export async function claimNextDue(
  db: JobsDb,
  connectionId: string,
  now: Date,
): Promise<{ row: FhirOutboxRow; token: Date } | null> {
  const free = or(isNull(fhirOutbox.lockedUntil), lt(fhirOutbox.lockedUntil, now));
  for (let i = 0; i < 3; i++) {
    const [candidate] = await db
      .select({ id: fhirOutbox.id })
      .from(fhirOutbox)
      .where(
        and(
          eq(fhirOutbox.connectionId, connectionId),
          eq(fhirOutbox.state, "waiting"),
          lte(fhirOutbox.dueAt, now),
          free,
        ),
      )
      .orderBy(asc(fhirOutbox.firstChangedAt), asc(fhirOutbox.id))
      .limit(1);
    if (!candidate) return null;
    const token = new Date(now.getTime() + PATIENT_LOCK_MS);
    const [row] = await db
      .update(fhirOutbox)
      .set({ lockedUntil: token, lockedBy: AUTO_HOLDER })
      .where(and(eq(fhirOutbox.id, candidate.id), eq(fhirOutbox.state, "waiting"), free))
      .returning();
    if (row) return { row, token };
    // Someone else took it between the read and the claim: look again.
  }
  return null;
}

export type PatientClaim = { kind: "claimed"; token: Date } | { kind: "busy"; lockedBy: string | null } | { kind: "gone" };

/**
 * Claim one patient's queue row for a sender (manual send steps: `job:<id>`), creating the row
 * when the patient has none. The same holder may claim again (a step resuming its patient).
 */
export async function claimPatient(
  db: JobsDb,
  connectionId: string,
  patientId: string,
  holder: string,
  now: Date,
): Promise<PatientClaim> {
  try {
    await db
      .insert(fhirOutbox)
      .values({ connectionId, patientId, state: "sent", firstChangedAt: now, changedAt: now, dueAt: now })
      .onConflictDoNothing();
  } catch (err) {
    // The patient was deleted meanwhile (foreign key).
    if ((err as { code?: string })?.code === "23503") return { kind: "gone" };
    throw err;
  }
  const token = new Date(now.getTime() + PATIENT_LOCK_MS);
  const [row] = await db
    .update(fhirOutbox)
    .set({ lockedUntil: token, lockedBy: holder })
    .where(
      and(
        eq(fhirOutbox.connectionId, connectionId),
        eq(fhirOutbox.patientId, patientId),
        or(isNull(fhirOutbox.lockedUntil), lt(fhirOutbox.lockedUntil, now), eq(fhirOutbox.lockedBy, holder)),
      ),
    )
    .returning({ id: fhirOutbox.id });
  if (row) return { kind: "claimed", token };
  const [held] = await db
    .select({ lockedBy: fhirOutbox.lockedBy })
    .from(fhirOutbox)
    .where(and(eq(fhirOutbox.connectionId, connectionId), eq(fhirOutbox.patientId, patientId)))
    .limit(1);
  return held ? { kind: "busy", lockedBy: held.lockedBy } : { kind: "gone" };
}

const lockedWith = (connectionId: string, patientId: string, token: Date) =>
  and(
    eq(fhirOutbox.connectionId, connectionId),
    eq(fhirOutbox.patientId, patientId),
    eq(fhirOutbox.lockedUntil, token),
  );

/** Release a lock this sender holds, optionally changing the row (e.g. back to waiting). */
export async function releasePatient(
  db: JobsDb,
  connectionId: string,
  patientId: string,
  token: Date,
  patch: Partial<typeof fhirOutbox.$inferInsert> = {},
): Promise<boolean> {
  const rows = await db
    .update(fhirOutbox)
    .set({ ...patch, lockedUntil: null, lockedBy: null })
    .where(lockedWith(connectionId, patientId, token))
    .returning({ id: fhirOutbox.id });
  return rows.length > 0;
}

/** Remove a row this sender holds (the patient left the chosen scope). */
export async function dropLockedRow(db: JobsDb, connectionId: string, patientId: string, token: Date): Promise<void> {
  await db.delete(fhirOutbox).where(lockedWith(connectionId, patientId, token));
}

/**
 * A finished send of the patient (automatic or manual): the row's state from the report,
 * `sent_through` = the time read before the patient's rows were loaded, and the content-free
 * report. `sent_through` moves for every finished outcome (also not ready, needs attention):
 * it marks the changes this send looked at, so the scan's 10-minute overlap doesn't queue them
 * again; only a newer change starts a new round (mergeChange).
 */
export async function recordResult(
  db: JobsDb,
  args: {
    connectionId: string;
    patientId: string;
    token: Date;
    report: SendPatientReport;
    loadedAt: Date;
    source: SendSource;
    now: Date;
    state?: OutboxState;
  },
): Promise<OutboxState> {
  const state = args.state ?? outcomeState(args.report);
  await releasePatient(db, args.connectionId, args.patientId, args.token, {
    state,
    sentThrough: args.loadedAt,
    ...(args.report.ready ? { lastSentAt: args.now } : {}),
    lastSource: args.source,
    lastResult: args.report as unknown as Record<string, unknown>,
    lastError: null,
    attempts: 0,
    updatedAt: args.now,
  });
  return state;
}

// ── Links written by automatic sends ──

/**
 * The job id links written by automatic sending carry (`external_identifiers.created_by_job_id`).
 * Sending marks the links it owns by their job's kind (`send`, store.ts; pull and import facts
 * read the same), and automatic sends make no job per tick (AD12): one `send` job row per
 * connection stands for all of them. It is created done, with no patients, and never stepped.
 */
export function autoSendJobId(connectionId: string): string {
  return derivedUuid(`firstline:auto-send:${connectionId.toLowerCase()}`);
}

export async function ensureAutoSendJob(db: JobsDb, connectionId: string, createdById: string | null): Promise<string> {
  const id = autoSendJobId(connectionId);
  const now = new Date();
  await db
    .insert(fhirJobs)
    .values({
      id,
      kind: "send",
      status: "done",
      connectionId,
      createdById,
      options: { automatic: true, patientIds: [], overwrite: false },
      report: { byType: {}, send: [] },
      startedAt: now,
      finishedAt: now,
    })
    .onConflictDoNothing();
  return id;
}

// ── Log rows (AD12, D19) ──

export interface AutoSendActor {
  userId: string | null;
  name: string | null;
}

export async function actorFor(db: JobsDb, userId: string | null): Promise<AutoSendActor> {
  if (!userId) return { userId: null, name: null };
  const [u] = await db
    .select({ firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const name = u ? `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() : "";
  return { userId, name: name || null };
}

/** An `auto_send` log row (pauses and their clearing, the stuck notice). Never patient content. */
export async function logAutoSend(
  db: JobsDb,
  actor: AutoSendActor,
  entry: { outcome: "succeeded" | "failed" | "partial"; connectionId: string; detail: string },
): Promise<void> {
  try {
    await db.insert(dataExchangeLog).values({
      action: AUTO_SEND_LOG_ACTION,
      outcome: entry.outcome,
      userId: actor.userId,
      userName: actor.name,
      connectionId: entry.connectionId,
      detail: entry.detail,
    });
  } catch {
    console.error("[auto-send] could not write the exchange log");
  }
}

/** Rows per state, and the next due time of a waiting row. */
export async function queueFacts(
  db: JobsDb,
  connectionId: string,
  now: Date,
): Promise<{ waiting: number; dueNow: number; nextDueAt: Date | null }> {
  const [r] = await db
    .select({
      waiting: sql<number>`count(*) filter (where ${fhirOutbox.state} = 'waiting')`.mapWith(Number),
      dueNow: sql<number>`count(*) filter (where ${fhirOutbox.state} = 'waiting' and ${fhirOutbox.dueAt} <= ${now.toISOString()}::timestamptz)`.mapWith(Number),
      nextDueAt: sql<Date | null>`min(${fhirOutbox.dueAt}) filter (where ${fhirOutbox.state} = 'waiting')`.mapWith(fhirOutbox.dueAt),
    })
    .from(fhirOutbox)
    .where(eq(fhirOutbox.connectionId, connectionId));
  return { waiting: r?.waiting ?? 0, dueNow: r?.dueNow ?? 0, nextDueAt: r?.nextDueAt ?? null };
}
