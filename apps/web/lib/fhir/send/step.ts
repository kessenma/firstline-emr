// lib/fhir/send/step.ts
// The `send` job step (D7): one patient per step, within the step budget.
//
// - The patient list was fixed when the job was created (options.patientIds); `cursor.next` is
//   the index of the next one. A patient that runs out of budget is continued by the next step
//   (`cursor.resuming`); what it already sent is linked, so it reads as unchanged and the report
//   keeps the earlier outcome.
// - Transient failures that outlast the three retries pause the job: the status stays `running`
//   (so `needsStep` stays true), `cursor.pausedUntil` is set with a growing wait (30 s doubling up
//   to 10 min), and the report's notes say so in content-free words. A step called during the pause
//   waits inside the step (up to the budget) instead of calling OpenEMR, which also slows down a
//   client that keeps stepping. The runner clears `fhir_jobs.error` on every saved step, so the
//   pause text lives in report.notes (see "Needs from lead" for a StepResult error field).
// - Auth errors stop the job: the step saves the report so far, logs the patient, marks the
//   connection "Sign in to OpenEMR again" and throws that content-free message (the runner marks
//   the job failed with it).
// - One data_exchange_log row per patient processed (D19).
// - Patient lock (Phase 6, AD4): before sending a patient the step claims the patient's
//   `fhir_outbox` row (created when missing) as `job:<id>`; while automatic sending holds it the
//   step waits and tries again ("being sent automatically"). A finished patient's outcome is
//   written to that row too (state, sent_through, last_result), so one place shows each
//   patient's latest outcome, manual or automatic.

import { eq } from "drizzle-orm";
import { db as appDb } from "@/db";
import { fhirConnections, fhirJobs, type FhirConnection, type FhirJob } from "@/db/schema/dataExchange";
import { grantsPrescriptionApi, RemoteError } from "../remote/types";
import { pinRefusalMessage } from "../remote/pinnedCert";
import type { JobReport, SendPatientReport, StepContext, StepFunction, StepResult } from "../jobs/types";
import type { JobsDb } from "../jobs/runner";
import { normalizeServerUrl } from "../systems";
import { sendPatient, SendStopped, type ExecuteResult } from "./execute";
import { loadSendData } from "./load";
import { actorOf, logSend } from "./log";
import { fillNotes } from "./plan";
import { buildReport, outcomeCounts, sendCounts, upsertPatient } from "./report";
import { dbLinkStore } from "./store";
import { claimPatient, jobHolder, recordResult, releasePatient } from "../autosend/store";
import type { SendClientFactory, SendCursor, SendJobOptions, SendNotes, SendSurgery } from "./types";

export interface SendStepDeps {
  /** Defaults to the app database. */
  db?: JobsDb;
  /** Signed-in clients for the connection (P3-A). */
  clients: SendClientFactory;
  sendNotes: SendNotes;
  sendSurgery: SendSurgery;
  sleep?: (ms: number) => Promise<void>;
  retryDelaysMs?: readonly number[];
}

export const PAUSE_BASE_MS = 30_000;
export const PAUSE_MAX_MS = 10 * 60_000;
export const PAUSE_NOTE = "OpenEMR didn't answer after several tries; sending pauses and tries again by itself";
export const PATIENT_GONE = "No longer in Firstline";
/** A step that found the patient being sent by automatic sending (content-free, report notes). */
export const PATIENT_BUSY = "This patient is being sent automatically right now; trying again";
const BUSY_WAIT_MS = 2_000;
export const CONNECTION_CHANGED =
  "The OpenEMR connection changed since this send was started; start a new send";
export const NO_CONNECTION = "No OpenEMR server is connected; connect one and start a new send";

/** `external_identifiers.system` for a connection: its base URL (shared with pull, P3-B). */
export function connectionSystem(connection: Pick<FhirConnection, "baseUrl">): string {
  return normalizeServerUrl(connection.baseUrl);
}

function pauseDelay(pauses: number): number {
  return Math.min(PAUSE_BASE_MS * 2 ** Math.max(0, pauses - 1), PAUSE_MAX_MS);
}

interface Totals {
  noStartDate: number;
  cutTitles: number;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function makeSendStep(deps: SendStepDeps): StepFunction<SendCursor> {
  const sleep = deps.sleep ?? defaultSleep;

  return async function sendStep(job: FhirJob, ctx: StepContext): Promise<StepResult<SendCursor>> {
    const db = deps.db ?? (appDb as unknown as JobsDb);
    const startedAt = ctx.now().getTime();
    const deadline = startedAt + ctx.budgetMs;
    const options = (job.options ?? {}) as unknown as SendJobOptions;
    const ids = Array.isArray(options.patientIds) ? options.patientIds : [];
    const cursor: SendCursor & { totals?: Totals; notes?: string[] } = {
      next: 0,
      ...((job.cursor as SendCursor | null) ?? {}),
    };
    const previous = (job.report as JobReport | null) ?? null;
    let patients: SendPatientReport[] = previous?.send ?? [];
    const totals: Totals = (cursor.totals as Totals | undefined) ?? { noStartDate: 0, cutTitles: 0 };

    const result = (done: boolean, extraNotes: string[] = []): StepResult<SendCursor> => ({
      cursor: { ...cursor, totals },
      done,
      counts: sendCounts(patients, Math.min(cursor.next, ids.length), ids.length),
      report: buildReport(patients, [...fillNotes(totals), ...extraNotes]),
      error: extraNotes.includes(PAUSE_NOTE) ? PAUSE_NOTE : null,
    });

    // Paused: wait inside the step rather than calling OpenEMR before the time.
    if (cursor.pausedUntil) {
      const until = Date.parse(cursor.pausedUntil);
      const wait = until - ctx.now().getTime();
      if (wait > 0) {
        await sleep(Math.min(wait, Math.max(0, ctx.budgetMs - 1_000)));
        if (Date.parse(cursor.pausedUntil) > ctx.now().getTime()) return result(false, [PAUSE_NOTE]);
      }
    }

    if (cursor.next >= ids.length) return finish();

    const [connection] = await db.select().from(fhirConnections).limit(1);
    if (!connection) throw new Error(NO_CONNECTION);
    if (job.connectionId && job.connectionId !== connection.id) throw new Error(CONNECTION_CHANGED);
    const actor = await actorOf(db, job.createdById);
    const system = connectionSystem(connection);

    const patientId = ids[cursor.next];
    // The patient lock shared with automatic sending (Phase 6, AD4): one sender per patient.
    const holder = jobHolder(job.id);
    const claim = await claimPatient(db, connection.id, patientId, holder, ctx.now());
    if (claim.kind === "busy") {
      // Automatic sending (or another run) is sending this patient: wait a little, try again.
      await sleep(Math.min(BUSY_WAIT_MS, Math.max(0, ctx.budgetMs - 1_000)));
      return result(false, [PATIENT_BUSY]);
    }
    const lockToken = claim.kind === "claimed" ? claim.token : null;
    const release = async () => {
      if (lockToken) await releasePatient(db, connection.id, patientId, lockToken);
    };
    const syncedAt = ctx.now();
    const data = claim.kind === "gone" ? null : await loadSendData(db, patientId);
    if (!data) {
      await release();
      patients = upsertPatient(patients, { patientId, ready: false, reasons: [PATIENT_GONE], externalId: null, items: [] }, false);
      cursor.next++;
      cursor.resuming = false;
      return cursor.next >= ids.length ? finish() : result(false);
    }

    let outcome: ExecuteResult;
    try {
      const clients = await deps.clients(connection);
      outcome = await sendPatient(
        data,
        {
          clients,
          links: dbLinkStore(db, system, job.id),
          sendNotes: deps.sendNotes,
          sendSurgery: deps.sendSurgery,
          overwrite: options.overwrite === true,
          documentCategory: connection.documentCategory,
          prescriptionApi: grantsPrescriptionApi(connection.grantedScopes),
          jobId: job.id,
          now: ctx.now,
          syncedAt,
          deadline,
          sleep,
          retryDelaysMs: deps.retryDelaysMs,
        },
        { serverUrl: ctx.serverUrl, now: ctx.now },
      );
    } catch (err) {
      await release();
      const stop =
        err instanceof SendStopped
          ? err
          : err instanceof RemoteError && (err.kind === "auth" || err.kind === "connection")
            ? new SendStopped(err.kind, null, err.kind === "connection" ? pinRefusalMessage(err) : null)
            : null;
      if (!stop) throw err;
      if (stop.report) patients = upsertPatient(patients, stop.report, !!cursor.resuming);
      const final = result(false);
      // The runner doesn't save a report when a step throws: save it here first.
      await db
        .update(fhirJobs)
        .set({ report: final.report as unknown as Record<string, unknown>, counts: final.counts })
        .where(eq(fhirJobs.id, job.id));
      await db
        .update(fhirConnections)
        .set({ lastError: stop.message, updatedAt: new Date() })
        .where(eq(fhirConnections.id, connection.id));
      await logSend(db, actor, {
        outcome: "failed",
        jobId: job.id,
        connectionId: connection.id,
        counts: stop.report ? outcomeCounts(stop.report.items) : null,
        detail: `patient ${patientId}: ${stop.kind === "auth" ? "sign in again" : "can't reach OpenEMR"}`,
      });
      throw new Error(stop.message);
    }

    patients = upsertPatient(patients, outcome.report, !!cursor.resuming);
    if (outcome.status === "out_of_time") {
      await release();
      cursor.resuming = true;
      return result(false);
    }
    if (outcome.status === "paused") {
      await release();
      cursor.resuming = true;
      cursor.pauses = (cursor.pauses ?? 0) + 1;
      cursor.pausedUntil = new Date(ctx.now().getTime() + pauseDelay(cursor.pauses)).toISOString();
      return result(false, [PAUSE_NOTE]);
    }

    // Done with this patient.
    totals.noStartDate += outcome.fills.noStartDate;
    totals.cutTitles += outcome.fills.cutTitles;
    const merged = patients.find((p) => p.patientId === patientId) ?? outcome.report;
    // One place shows each patient's latest outcome, manual or automatic (the queue row).
    if (lockToken) {
      await recordResult(db, {
        connectionId: connection.id,
        patientId,
        token: lockToken,
        report: merged,
        loadedAt: syncedAt,
        source: "manual",
        now: ctx.now(),
      });
    }
    const counts = outcomeCounts(merged.items);
    const bad = counts.refused + counts.failed;
    await logSend(db, actor, {
      outcome: !merged.ready ? "failed" : bad === 0 ? "succeeded" : bad === merged.items.length ? "failed" : "partial",
      jobId: job.id,
      connectionId: connection.id,
      counts,
      detail: `patient ${patientId}${merged.ready ? "" : ": not ready"}`,
    });
    cursor.next++;
    cursor.resuming = false;
    cursor.pausedUntil = null;
    cursor.pauses = 0;
    return cursor.next >= ids.length ? finish() : result(false);

    async function finish(): Promise<StepResult<SendCursor>> {
      const now = ctx.now();
      if (job.connectionId) {
        await db
          .update(fhirConnections)
          .set({ lastSendAt: now, lastOkAt: now, lastError: null, updatedAt: now })
          .where(eq(fhirConnections.id, job.connectionId));
      }
      return result(true);
    }
  };
}
