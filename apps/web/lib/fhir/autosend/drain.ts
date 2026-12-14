// lib/fhir/autosend/drain.ts
// The drain (phase file → Flow, step 4): send the due queue rows one patient at a time, oldest
// first change first, through the same per-patient send code as a manual run, with overwrite
// always off (AD10), until the tick's budget is spent or OpenEMR can't be used.
//
// Per patient: claim the row (`locked_until`, the patient lock shared with manual send steps) →
// re-check the settings (switched off or paused meanwhile: stop before this patient) → scope
// (AD9; a patient that left the chosen missions is dropped from the queue) → the file rule
// (Q111: a patient imported from a file and never sent here is never created automatically) →
// loadSendData → sendPatient.
//   done                → outcomeState: sent / needs_attention / not_ready; one log row (Q116)
//   out of time         → stays waiting, due now; the next tick resumes it
//   transient / unreachable → the whole connection backs off (AD7); the row waits as it was
//   sign-in / certificate   → paused with that reason (AD8)
//   unexpected error    → the row retries after 5 min, 15 min, 1 h, 1 h, then fails
// Changes made while a patient is being sent are after its `sent_through`, so the next scan
// queues it again with a new quiet period (latest wins).

import { and, eq } from "drizzle-orm";
import { patients } from "@/db/schema";
import { externalIdentifiers, fhirJobs, type FhirConnection } from "@/db/schema/dataExchange";
import type { JobsDb } from "../jobs/runner";
import { PinnedCertificateError } from "../remote/pinnedCert";
import { grantsPrescriptionApi, RemoteError } from "../remote/types";
import { normalizeServerUrl } from "../systems";
import { sendPatient, SendStopped, type ExecuteResult } from "../send/execute";
import { loadSendData } from "../send/load";
import { logSend, type SendActor } from "../send/log";
import { outcomeCounts } from "../send/report";
import { connectionSystem } from "../send/step";
import { dbLinkStore } from "../send/store";
import type { SendClientFactory, SendClients, SendNotes, SendSurgery } from "../send/types";
import { inScope, mayAutoSend, patientSendKind, rowRetryDelayMs, type PatientLinkFact } from "./rules";
import { settingsFromRow } from "./settings";
import { claimNextDue, dropLockedRow, loadSettingsRow, recordResult, releasePatient } from "./store";
import { AUTO_SEND_LOG_DETAIL, type AutoSendSettings, type PauseReason } from "./types";

/** The words a queue row shows for a patient that came from a file (Q111). Content-free. */
export const FROM_FILE_REASON = "Came from a file and was never sent to this server; send by hand after checking";

export interface DrainDeps {
  db: JobsDb;
  clients: SendClientFactory;
  sendNotes: SendNotes;
  sendSurgery: SendSurgery;
  now: () => Date;
  /** Epoch ms: no new patient starts after it; sendPatient stops writing after it. */
  deadline: number;
  serverUrl: string;
  /** The job id automatic links carry (store.ts → ensureAutoSendJob). */
  linkJobId: string;
  /** Who the log rows name: the admin who turned it on (AD12). */
  actor: SendActor;
  sleep?: (ms: number) => Promise<void>;
  retryDelaysMs?: readonly number[];
}

export type DrainStop =
  /** Nothing due, or settings say stop (off, paused, backing off). */
  | { kind: "idle" }
  /** The budget ran out (a patient may be left mid-way; it is due now). */
  | { kind: "out_of_time" }
  /** OpenEMR couldn't be reached: back off the whole connection (AD7). */
  | { kind: "unreachable"; errorClass: string }
  /** Can't send until a person acts: pause with this reason (AD8). */
  | { kind: "pause"; reason: PauseReason };

export interface DrainResult {
  /** Patients finished (sent, needs attention, not ready). */
  finished: number;
  /** A ready patient's send finished: OpenEMR answered (clears the connection backoff). */
  reachedServer: boolean;
  stop: DrainStop;
}

/** The patient's Patient links in every system, for patientSendKind (AD9). */
export async function patientLinkFacts(db: JobsDb, patientId: string): Promise<PatientLinkFact[]> {
  const rows = await db
    .select({ system: externalIdentifiers.system, jobKind: fhirJobs.kind })
    .from(externalIdentifiers)
    .leftJoin(fhirJobs, eq(fhirJobs.id, externalIdentifiers.createdByJobId))
    .where(and(eq(externalIdentifiers.resourceType, "Patient"), eq(externalIdentifiers.localId, patientId)));
  return rows.map((r) => ({ system: normalizeServerUrl(r.system), fromSend: r.jobKind === "send" }));
}

/** What a stopped send means for the connection. Null: not a connection problem (unexpected). */
export function classifyStop(err: unknown): DrainStop | null {
  if (err instanceof SendStopped) {
    if (err.kind === "auth") return { kind: "pause", reason: "sign_in" };
    // A refused trusted certificate carries its own words (Q35, Q91); other connection
    // failures (TLS, address) can pass by themselves: keep trying with the backoff.
    if (err.reason) return { kind: "pause", reason: "certificate" };
    return { kind: "unreachable", errorClass: "SendStopped" };
  }
  if (err instanceof PinnedCertificateError) return { kind: "pause", reason: "certificate" };
  if (err instanceof RemoteError) {
    if (err.kind === "auth") return { kind: "pause", reason: "sign_in" };
    if (err.kind === "transient" || err.kind === "connection") return { kind: "unreachable", errorClass: err.kind };
  }
  return null;
}

function errorClass(err: unknown): string {
  if (err instanceof RemoteError) return `RemoteError ${err.kind}`;
  return (err as Error)?.name || "Error";
}

/** Settings as they are now (an admin may switch off or pause while the drain runs). */
async function currentSettings(db: JobsDb, connectionId: string): Promise<AutoSendSettings | null> {
  const row = await loadSettingsRow(db, connectionId);
  return row ? settingsFromRow(row, connectionId) : null;
}

function mayStillSend(s: AutoSendSettings | null, now: Date): boolean {
  return !!s && s.mode !== "off" && !s.pausedReason && !(s.retryAt && s.retryAt.getTime() > now.getTime());
}

export async function drain(connection: FhirConnection, deps: DrainDeps): Promise<DrainResult> {
  const { db } = deps;
  const system = connectionSystem(connection);
  let clients: SendClients | null = null;
  let finished = 0;
  let reachedServer = false;

  while (deps.now().getTime() < deps.deadline) {
    const settings = await currentSettings(db, connection.id);
    if (!mayStillSend(settings, deps.now())) return { finished, reachedServer, stop: { kind: "idle" } };
    const claim = await claimNextDue(db, connection.id, deps.now());
    if (!claim) return { finished, reachedServer, stop: { kind: "idle" } };
    const { row, token } = claim;
    const patientId = row.patientId;

    const [patient] = await db
      .select({ id: patients.id, missionId: patients.missionId })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);
    if (!patient) continue; // deleted: its row went with it
    if (!inScope(settings!, patient)) {
      await dropLockedRow(db, connection.id, patientId, token);
      continue;
    }

    const kind = patientSendKind(await patientLinkFacts(db, patientId), system);
    if (!mayAutoSend(kind)) {
      // Listed for a person (Q111); P6-C shows FROM_FILE_REASON for the state.
      await releasePatient(db, connection.id, patientId, token, {
        state: "from_file",
        sentThrough: deps.now(),
        lastResult: null,
        lastError: null,
        attempts: 0,
        updatedAt: deps.now(),
      });
      continue;
    }

    const loadedAt = deps.now();
    const data = await loadSendData(db, patientId);
    if (!data) continue;

    let outcome: ExecuteResult;
    try {
      clients ??= await deps.clients(connection);
      outcome = await sendPatient(
        data,
        {
          clients,
          links: dbLinkStore(db, system, deps.linkJobId),
          sendNotes: deps.sendNotes,
          sendSurgery: deps.sendSurgery,
          // Changes made in OpenEMR are never overwritten without a person (AD10, Q114).
          overwrite: false,
          documentCategory: connection.documentCategory,
          prescriptionApi: grantsPrescriptionApi(connection.grantedScopes),
          jobId: deps.linkJobId,
          now: deps.now,
          syncedAt: loadedAt,
          deadline: deps.deadline,
          sleep: deps.sleep,
          retryDelaysMs: deps.retryDelaysMs,
        },
        { serverUrl: deps.serverUrl, now: deps.now },
      );
    } catch (err) {
      const stop = classifyStop(err);
      const partial = err instanceof SendStopped ? err.report : null;
      if (stop) {
        // The patient waits as it was; nothing about it changed.
        await releasePatient(db, connection.id, patientId, token, {
          ...(partial ? { lastResult: partial as unknown as Record<string, unknown> } : {}),
          lastError: stop.kind === "pause" ? `paused: ${stop.reason}` : "OpenEMR unreachable",
        });
        return { finished, reachedServer, stop };
      }
      // Unexpected: this patient retries later (AD7); never log the message (it may hold data).
      console.error(`[auto-send] sending one patient failed: ${errorClass(err)}`);
      const attempts = row.attempts + 1;
      const wait = rowRetryDelayMs(attempts);
      const now = deps.now();
      await releasePatient(db, connection.id, patientId, token, {
        attempts,
        lastError: errorClass(err),
        updatedAt: now,
        ...(wait === null
          ? { state: "failed" as const, sentThrough: loadedAt }
          : { state: "waiting" as const, dueAt: new Date(now.getTime() + wait) }),
      });
      continue;
    }

    if (outcome.status === "out_of_time") {
      await releasePatient(db, connection.id, patientId, token, { dueAt: deps.now(), lastResult: outcome.report as unknown as Record<string, unknown> });
      return { finished, reachedServer, stop: { kind: "out_of_time" } };
    }
    if (outcome.status === "paused") {
      await releasePatient(db, connection.id, patientId, token, {
        lastResult: outcome.report as unknown as Record<string, unknown>,
        lastError: "OpenEMR unreachable",
      });
      return { finished, reachedServer, stop: { kind: "unreachable", errorClass: "transient" } };
    }

    const now = deps.now();
    await recordResult(db, { connectionId: connection.id, patientId, token, report: outcome.report, loadedAt, source: "auto", now });
    finished++;
    if (outcome.report.ready) reachedServer = true;
    const counts = outcomeCounts(outcome.report.items);
    const bad = counts.refused + counts.failed;
    const ready = outcome.report.ready;
    await logSend(db, deps.actor, {
      outcome: !ready ? "failed" : bad === 0 ? "succeeded" : bad === outcome.report.items.length ? "failed" : "partial",
      jobId: deps.linkJobId,
      connectionId: connection.id,
      counts,
      detail: `patient ${patientId}: ${AUTO_SEND_LOG_DETAIL}${ready ? "" : ", not ready"}`,
    });
  }
  return { finished, reachedServer, stop: { kind: "out_of_time" } };
}
