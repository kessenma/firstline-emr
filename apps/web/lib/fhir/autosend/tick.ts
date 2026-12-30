// lib/fhir/autosend/tick.ts
// One tick of automatic sending (Phase 6; phase file → Flow). Called by the telegram-bots container
// every 15 s (`from: "ticker"`, the internal route) and by an open admin page when that stops
// (`from: "admin_page"`, P6-C's route). Within the budget:
//   1. take the lease on the settings row (AD4); busy → { nextInMs: BUSY_RETRY_MS }
//   2. off (or no settings row) → nothing; self-clearing pauses (version, certificate) are
//      re-checked against the stored connection
//   3. scan for changed patients (AD2); also while paused or backing off, so the queue stays
//      current ("the scan keeps finding", AD8)
//   4. on: drain the due rows (drain.ts); OpenEMR unreachable → connection backoff (AD7);
//      sign-in / certificate → pause (AD8)
//   5. time left and the "send existing patients" run (Q112) is running → one step of it (Q127)
//   6. stuck bookkeeping and the one notice per episode after 24 hours (Q118); release the lease
// The answer carries counts only, never patient ids or names.

import { noticeLink } from "@firstline/shared/notifications";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db as appDb } from "@/db";
import {
  fhirAutoSend,
  fhirConnections,
  fhirJobs,
  fhirOutbox,
  type FhirConnection,
  type FhirJob,
} from "@/db/schema/dataExchange";
import type { JobsDb } from "../jobs/runner";
import type { SendCursor } from "../send/types";
import type { SendClientFactory, SendNotes, SendSurgery } from "../send/types";
import { MIN_SEND_VERSION, versionParts } from "../remote/discovery";
import type { TickAnswer } from "./api";
import { drain, type DrainResult } from "./drain";
import { autoSendState, connectionBackoffMs, isStuck, scanFrom } from "./rules";
import { scanChanges } from "./scan";
import { settingsFromRow } from "./settings";
import {
  actorFor,
  ensureAutoSendJob,
  loadSettingsRow,
  logAutoSend,
  patchSettings,
  queueFacts,
  releaseLease,
  takeLease,
} from "./store";
import { pauseAutoSend } from "./pauses";
import {
  BUSY_RETRY_MS,
  TICK_BUDGET_MS,
  TICK_EVERY_MS,
  type AutoSendSettings,
  type AutoSendState,
  type PauseReason,
  type TickSource,
} from "./types";

/** One step of a job, as the runner does it (tests inject a stub). */
export type StepStartJob = (
  jobId: string,
  ctx: { db: JobsDb; now: () => Date; budgetMs: number; serverUrl: string },
) => Promise<void>;

/** An in-app notice to every admin (notificationService.sendToAdmins in production). */
export type NotifyAdmins = (notice: { title: string; message: string; sourceId: string }) => Promise<void>;

export interface TickDeps {
  /** Who is ticking; only the ticker moves `ticker_seen_at`. */
  from: TickSource;
  /** Defaults to the app database. */
  db?: JobsDb;
  /** Defaults to the real clock. */
  now?: () => Date;
  /** Defaults to TICK_BUDGET_MS. */
  budgetMs?: number;
  /** The server's own address (MapperContext), as job steps get it. */
  serverUrl?: string;
  /** Signed-in clients for the connection; defaults to the send factory (send/index.ts). */
  clients?: SendClientFactory;
  sendNotes?: SendNotes;
  sendSurgery?: SendSurgery;
  /** One step of the Q112 run; defaults to the job runner with the registered steps. */
  stepStartJob?: StepStartJob;
  /** Defaults to notificationService.sendToAdmins. */
  notify?: NotifyAdmins;
  sleep?: (ms: number) => Promise<void>;
  retryDelaysMs?: readonly number[];
}

/** Content-free words of the Q118 notice, per what is stuck. */
export const STUCK_NOTICE_TITLE = "Automatic sending to OpenEMR is stuck";
export const STUCK_MESSAGES: Record<PauseReason | "backing_off" | "not_signed_in", string> = {
  admin: "Automatic sending has been paused for a day. Changes keep waiting; resume it under Data exchange.",
  sign_in: "Automatic sending has waited a day for someone to sign in to OpenEMR again (Data exchange).",
  certificate:
    "Automatic sending has waited a day: OpenEMR's certificate changed or expired. Check it under Data exchange.",
  version: "Automatic sending has waited a day: the connected OpenEMR is older than 8.5 and can't take what Firstline sends.",
  restore:
    "Automatic sending has been paused for a day since a backup was restored. Resume it under Data exchange.",
  backing_off: "Firstline hasn't reached OpenEMR for a day. Changes keep waiting and are sent once it answers.",
  not_signed_in: "Automatic sending has waited a day for someone to sign in to OpenEMR (Data exchange).",
};

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Below 8.5 (O1): known only once a send sign-in read the version (openemrInfo.ts). */
export function versionTooOld(connection: Pick<FhirConnection, "serverSoftware" | "serverVersion">): boolean {
  if (connection.serverSoftware && !/openemr/i.test(connection.serverSoftware)) return false;
  const v = versionParts(connection.serverVersion);
  if (!v) return false;
  for (let i = 0; i < MIN_SEND_VERSION.length; i++) {
    const a = v[i] ?? 0;
    if (a !== MIN_SEND_VERSION[i]) return a < MIN_SEND_VERSION[i];
  }
  return false;
}

function signedIn(connection: FhirConnection): boolean {
  return !!connection.sendClientId && !!connection.refreshTokenEnc;
}

async function defaultStepStartJob(
  jobId: string,
  ctx: { db: JobsDb; now: () => Date; budgetMs: number; serverUrl: string },
): Promise<void> {
  const [{ stepJob }, { defaultSteps }, { logSend, actorOf }] = await Promise.all([
    import("../jobs/runner"),
    import("../jobs/stepModules"),
    import("../send/log"),
  ]);
  await stepJob(jobId, {
    db: ctx.db,
    steps: defaultSteps,
    now: ctx.now,
    budgetMs: ctx.budgetMs,
    serverUrl: ctx.serverUrl,
    // As the admin page's steps do for a send job (jobs/service.ts → afterTransition).
    onTransition: async (job, t) => {
      if (t.to !== "done" && t.to !== "failed") return;
      await logSend(ctx.db, await actorOf(ctx.db, job.createdById), {
        outcome: t.to === "done" ? "succeeded" : "failed",
        jobId: job.id,
        connectionId: job.connectionId,
        counts: job.counts,
      });
    },
  });
}

async function defaultNotify(notice: { title: string; message: string; sourceId: string }): Promise<void> {
  const { notificationService } = await import("@/lib/NotificationService");
  await notificationService.sendToAdmins({
    type: "system_notification",
    title: notice.title,
    subject: notice.title,
    message: notice.message,
    redirectTo: noticeLink("admin.autosend_stuck"),
    sourceId: notice.sourceId,
  });
}

async function defaultClients(): Promise<{ clients: SendClientFactory; sendNotes: SendNotes; sendSurgery: SendSurgery }> {
  const send = await import("../send");
  return { clients: send.currentSendClients, sendNotes: send.sendNotes, sendSurgery: send.sendSurgery };
}

/** The Q112 run can be stepped now: running (or queued) and not waiting out its own pause. */
function startJobSteppable(job: Pick<FhirJob, "status" | "cursor" | "lockedUntil"> | null, now: Date): boolean {
  if (!job || (job.status !== "queued" && job.status !== "running")) return false;
  if (job.lockedUntil && job.lockedUntil.getTime() > now.getTime()) return false;
  const until = (job.cursor as SendCursor | null)?.pausedUntil;
  return !(until && Date.parse(until) > now.getTime());
}

async function loadJobRow(db: JobsDb, id: string | null): Promise<FhirJob | null> {
  if (!id) return null;
  const [job] = await db.select().from(fhirJobs).where(eq(fhirJobs.id, id)).limit(1);
  return job ?? null;
}

const STUCK_STATES: readonly AutoSendState[] = ["paused", "backing_off", "not_signed_in"];

export async function runTick(deps: TickDeps): Promise<TickAnswer> {
  const db = deps.db ?? (appDb as unknown as JobsDb);
  const clock = deps.now ?? (() => new Date());
  const start = clock();
  const deadline = start.getTime() + (deps.budgetMs ?? TICK_BUDGET_MS);
  const serverUrl = deps.serverUrl ?? (await import("@/lib/org/serverUrl")).getServerBaseUrl();
  const off = (nextInMs = TICK_EVERY_MS): TickAnswer => ({ state: "off", waiting: 0, sentThisTick: 0, nextInMs });

  const [connection] = await db.select().from(fhirConnections).limit(1);
  if (!connection) return off();

  const lease = await takeLease(db, connection.id, start, deps.from);
  if (lease.kind === "none") return off();
  if (lease.kind === "busy") {
    const s = settingsFromRow(lease.row, connection.id);
    const facts = await queueFacts(db, connection.id, start);
    return {
      state: autoSendState(s, { signedIn: signedIn(connection) }, start),
      waiting: facts.waiting,
      sentThisTick: 0,
      nextInMs: BUSY_RETRY_MS,
    };
  }

  const token = lease.token;
  let sentThisTick = 0;
  let startJobLeft = false;
  try {
    let settings = settingsFromRow(lease.row, connection.id);
    if (settings.mode === "off") {
      // Off: nothing is found or sent, and waiting rows go (on again = changes from then, AD8).
      // The settings write that turns it off drops them too (P6-C); this catches any left over.
      await db
        .delete(fhirOutbox)
        .where(
          and(
            eq(fhirOutbox.connectionId, connection.id),
            eq(fhirOutbox.state, "waiting"),
            or(isNull(fhirOutbox.lockedUntil), lt(fhirOutbox.lockedUntil, start)),
          ),
        );
      return off();
    }

    // Pauses that clear themselves once their cause is gone (AD8).
    const tooOld = versionTooOld(connection);
    if (tooOld && !settings.pausedReason) {
      await pauseAutoSend(connection.id, "version", { db, now: clock() });
    } else if (!tooOld && settings.pausedReason === "version") {
      await patchSettings(db, connection.id, { pausedReason: null, pausedAt: null });
      await logAutoSend(db, { userId: null, name: null }, { outcome: "succeeded", connectionId: connection.id, detail: "resumed: version_ok" });
    } else if (
      settings.pausedReason === "certificate" &&
      settings.pausedAt &&
      connection.lastOkAt &&
      connection.lastOkAt.getTime() > settings.pausedAt.getTime()
    ) {
      // Firstline reached the server since the pause (a newly trusted certificate was tried).
      await patchSettings(db, connection.id, { pausedReason: null, pausedAt: null });
      await logAutoSend(db, { userId: null, name: null }, { outcome: "succeeded", connectionId: connection.id, detail: "resumed: certificate_ok" });
    }
    settings = await reload(db, connection.id, settings);

    // Scan (AD2): only this tick moves the mark (lease-fenced through releaseLease's token).
    if (scanFrom(settings.scannedUntil, settings.onSince)) {
      const scan = await scanChanges(db, settings, clock());
      await db
        .update(fhirAutoSend)
        .set({ scannedUntil: scan.scannedUntil })
        .where(eq(fhirAutoSend.connectionId, connection.id));
      if (scan.queued) console.log(`[auto-send] scan: ${scan.found} changed, ${scan.queued} queued`);
    }

    let state = autoSendState(settings, { signedIn: signedIn(connection) }, clock());
    if (state === "on") {
      const dflt = deps.clients && deps.sendNotes && deps.sendSurgery ? null : await defaultClients();
      const linkJobId = await ensureAutoSendJob(db, connection.id, settings.changedById);
      const result: DrainResult = await drain(connection, {
        db,
        clients: deps.clients ?? dflt!.clients,
        sendNotes: deps.sendNotes ?? dflt!.sendNotes,
        sendSurgery: deps.sendSurgery ?? dflt!.sendSurgery,
        now: clock,
        deadline,
        serverUrl: serverUrl,
        linkJobId,
        actor: await actorFor(db, settings.changedById),
        sleep: deps.sleep ?? defaultSleep,
        retryDelaysMs: deps.retryDelaysMs,
      });
      sentThisTick = result.finished;
      await afterDrain(db, connection.id, settings, result, clock());
      if (result.finished) {
        console.log(`[auto-send] tick: ${result.finished} patients sent${result.stop.kind === "idle" ? "" : `, stopped: ${result.stop.kind}`}`);
      } else if (result.stop.kind === "unreachable") {
        console.log(`[auto-send] OpenEMR unreachable (${result.stop.errorClass}); backing off`);
      }
      settings = await reload(db, connection.id, settings);
      state = autoSendState(settings, { signedIn: signedIn(connection) }, clock());

      // Q127: the "send the existing patients now" run moves on without the admin page.
      if (state === "on" && settings.startJobId && deadline - clock().getTime() > 1_000) {
        const job = await loadJobRow(db, settings.startJobId);
        if (startJobSteppable(job, clock())) {
          try {
            await (deps.stepStartJob ?? defaultStepStartJob)(settings.startJobId, {
              db,
              now: clock,
              budgetMs: Math.max(1_000, deadline - clock().getTime()),
              serverUrl: serverUrl,
            });
          } catch (err) {
            console.error(`[auto-send] stepping the start run failed: ${(err as Error)?.name ?? "Error"}`);
          }
          startJobLeft = startJobSteppable(await loadJobRow(db, settings.startJobId), clock());
        }
      }
    }

    settings = await reload(db, connection.id, settings);
    state = autoSendState(settings, { signedIn: signedIn(connection) }, clock());
    await stuckBookkeeping(db, connection.id, settings, state, clock(), deps.notify ?? defaultNotify);

    const now = clock();
    const facts = await queueFacts(db, connection.id, now);
    return { state, waiting: facts.waiting, sentThisTick, nextInMs: nextIn(state, settings, facts, startJobLeft, now) };
  } finally {
    await releaseLease(db, connection.id, token);
  }
}

async function reload(db: JobsDb, connectionId: string, fallback: AutoSendSettings): Promise<AutoSendSettings> {
  const row = await loadSettingsRow(db, connectionId);
  return row ? settingsFromRow(row, connectionId) : { ...fallback, mode: "off" };
}

/** Backoff and pauses after a drain (AD7, AD8). */
async function afterDrain(
  db: JobsDb,
  connectionId: string,
  settings: AutoSendSettings,
  result: DrainResult,
  now: Date,
): Promise<void> {
  if (result.stop.kind === "unreachable") {
    const failures = settings.failures + 1;
    await patchSettings(db, connectionId, {
      failures,
      retryAt: new Date(now.getTime() + connectionBackoffMs(failures)),
      updatedAt: now,
    });
    return;
  }
  if (result.stop.kind === "pause") {
    await pauseAutoSend(connectionId, result.stop.reason, { db, now });
  }
  if (result.reachedServer && (settings.failures > 0 || settings.retryAt)) {
    await patchSettings(db, connectionId, { failures: 0, retryAt: null, updatedAt: now });
  }
}

/**
 * Q118: remember since when sending has been stuck (paused, unreachable, not signed in), and
 * send one notice to admins once that has lasted STUCK_NOTICE_MS. The episode ends when sending
 * works again (on, no failures), which also re-arms the notice.
 */
async function stuckBookkeeping(
  db: JobsDb,
  connectionId: string,
  settings: AutoSendSettings,
  state: AutoSendState,
  now: Date,
  notify: NotifyAdmins,
): Promise<void> {
  const stuck = STUCK_STATES.includes(state) || (state === "on" && settings.failures > 0);
  if (!stuck) {
    if (settings.stuckSince || settings.stuckNotifiedAt) {
      await patchSettings(db, connectionId, { stuckSince: null, stuckNotifiedAt: null });
    }
    return;
  }
  if (!settings.stuckSince) {
    await patchSettings(db, connectionId, { stuckSince: now });
    return;
  }
  if (!isStuck(settings.stuckSince, now) || settings.stuckNotifiedAt) return;
  // Claim the notice atomically: one per episode even with two web versions ticking.
  const claimed = await db
    .update(fhirAutoSend)
    .set({ stuckNotifiedAt: now })
    .where(and(eq(fhirAutoSend.connectionId, connectionId), isNull(fhirAutoSend.stuckNotifiedAt)))
    .returning({ notified: fhirAutoSend.stuckNotifiedAt });
  if (!claimed.length) return;
  const key: keyof typeof STUCK_MESSAGES =
    state === "paused" && settings.pausedReason ? settings.pausedReason : state === "not_signed_in" ? "not_signed_in" : "backing_off";
  try {
    await notify({ title: STUCK_NOTICE_TITLE, message: STUCK_MESSAGES[key], sourceId: connectionId });
    await logAutoSend(db, { userId: null, name: null }, { outcome: "partial", connectionId, detail: `stuck notice: ${key}` });
  } catch (err) {
    console.error(`[auto-send] stuck notice failed: ${(err as Error)?.name ?? "Error"}`);
  }
}

/** When to tick again (TickAnswer.nextInMs; followers clamp it). */
function nextIn(
  state: AutoSendState,
  settings: AutoSendSettings,
  facts: { dueNow: number; nextDueAt: Date | null },
  startJobLeft: boolean,
  now: Date,
): number {
  if (state === "backing_off" && settings.retryAt) return Math.max(0, settings.retryAt.getTime() - now.getTime());
  if (state !== "on") return TICK_EVERY_MS;
  if (facts.dueNow > 0 || startJobLeft) return 0;
  if (facts.nextDueAt) return Math.max(0, Math.min(TICK_EVERY_MS, facts.nextDueAt.getTime() - now.getTime()));
  return TICK_EVERY_MS;
}
