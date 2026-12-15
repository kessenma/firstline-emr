// lib/fhir/send/job.ts
// Creating a send job and the readiness list the confirm step shows (remote/api.ts →
// POST /connection/readiness and /connection/send). Admin routes (P3-D) call these after their
// own session and admin checks.

import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { db as appDb } from "@/db";
import { missions, patients } from "@/db/schema";
import { externalIdentifiers, fhirConnections, fhirJobs } from "@/db/schema/dataExchange";
import { formatMrn } from "@firstline/shared/clinical";
import type { ReadinessResponse, ReadinessRow, SendRequest, SendSelection } from "../remote/api";
import type { JobView } from "../jobs/api";
import { JobApiError } from "../jobs/confirm";
import type { JobsDb } from "../jobs/runner";
import { toJobView } from "../jobs/view";
import { actorOf, logSend } from "./log";
import { patientReadiness } from "./readiness";
import { connectionSystem } from "./step";
import type { SendJobOptions } from "./types";
import { PENDING_PREFIX } from "./types";

/** Most patients one send may pick by id (a mission may hold more). */
export const MAX_PICKED_PATIENTS = 1_000;
/** Most patients in one send job. */
export const MAX_SEND_PATIENTS = 10_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SendJobActor {
  userId: string;
  name: string | null;
  /** The command-line key that started it (Phase 8, CD9). */
  cli?: { keyId: string };
}

function dbOf(db?: JobsDb): JobsDb {
  return db ?? (appDb as unknown as JobsDb);
}

/** Checks the body's shape; throws JobApiError(400) with plain words. */
export function parseSelection(value: unknown): SendSelection {
  if (!value || typeof value !== "object") throw new JobApiError(400, "Pick patients or a mission to send");
  const v = value as Record<string, unknown>;
  if (Array.isArray(v.patientIds)) {
    const ids = v.patientIds;
    if (ids.length === 0) throw new JobApiError(400, "Pick at least one patient");
    if (ids.length > MAX_PICKED_PATIENTS) throw new JobApiError(400, `Pick at most ${MAX_PICKED_PATIENTS} patients at once`);
    if (!ids.every((id) => typeof id === "string" && UUID_RE.test(id))) throw new JobApiError(400, "Unknown patient");
    return { patientIds: [...new Set(ids.map((id) => (id as string).toLowerCase()))] };
  }
  if (typeof v.missionId === "string") {
    if (!UUID_RE.test(v.missionId)) throw new JobApiError(400, "Unknown mission");
    return { missionId: v.missionId };
  }
  throw new JobApiError(400, "Pick patients or a mission to send");
}

/** Patient ids in send order: as picked, or a mission's by record number. */
export async function resolveSelection(selection: SendSelection, db?: JobsDb): Promise<string[]> {
  const d = dbOf(db);
  if ("patientIds" in selection) {
    const rows = await d.select({ id: patients.id }).from(patients).where(inArray(patients.id, selection.patientIds));
    const found = new Set(rows.map((r) => r.id));
    const missing = selection.patientIds.filter((id) => !found.has(id));
    if (missing.length) throw new JobApiError(400, "Some picked patients don't exist", [`${missing.length} not found`]);
    return selection.patientIds;
  }
  const [mission] = await d.select({ id: missions.id }).from(missions).where(eq(missions.id, selection.missionId)).limit(1);
  if (!mission) throw new JobApiError(400, "Unknown mission");
  const rows = await d
    .select({ id: patients.id })
    .from(patients)
    .where(eq(patients.missionId, selection.missionId))
    .orderBy(asc(patients.mrn), asc(patients.id))
    .limit(MAX_SEND_PATIENTS + 1);
  if (rows.length > MAX_SEND_PATIENTS) throw new JobApiError(400, `A send can hold at most ${MAX_SEND_PATIENTS} patients`);
  return rows.map((r) => r.id);
}

async function signedInConnection(d: JobsDb) {
  const [connection] = await d.select().from(fhirConnections).limit(1);
  if (!connection) throw new JobApiError(409, "Connect an OpenEMR server first");
  return connection;
}

/** The readiness list for the confirm step. */
export async function readinessFor(selection: SendSelection, db?: JobsDb): Promise<ReadinessResponse> {
  const d = dbOf(db);
  const connection = await signedInConnection(d);
  const ids = await resolveSelection(selection, d);
  const rows: ReadinessRow[] = [];
  const system = connectionSystem(connection);
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const found = await d
      .select({
        id: patients.id,
        firstName: patients.firstName,
        lastName: patients.lastName,
        gender: patients.gender,
        dob: patients.dob,
        mrn: patients.mrn,
      })
      .from(patients)
      .where(inArray(patients.id, chunk));
    const sent = await d
      .select({ localId: externalIdentifiers.localId, externalId: externalIdentifiers.externalId })
      .from(externalIdentifiers)
      .where(
        and(
          eq(externalIdentifiers.system, system),
          eq(externalIdentifiers.resourceType, "Patient"),
          inArray(externalIdentifiers.localId, chunk),
          isNotNull(externalIdentifiers.externalId),
        ),
      );
    const sentIds = new Set(sent.filter((s) => !s.externalId.startsWith(PENDING_PREFIX)).map((s) => s.localId));
    const byId = new Map(found.map((p) => [p.id, p]));
    for (const id of chunk) {
      const p = byId.get(id);
      if (!p) continue;
      const r = patientReadiness(p);
      rows.push({
        patientId: p.id,
        name: `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim(),
        recordNumber: typeof p.mrn === "number" ? formatMrn(p.mrn) : null,
        ready: r.ready,
        reasons: r.reasons,
        alreadySent: sentIds.has(p.id),
      });
    }
  }
  return { rows, serverName: connection.baseUrl };
}

/** Create a send job (stepped with /jobs/{id}/step). */
export async function createSendJob(actor: SendJobActor, request: SendRequest, db?: JobsDb): Promise<JobView> {
  const d = dbOf(db);
  if (!request || typeof request !== "object") throw new JobApiError(400, "Pick patients or a mission to send");
  const selection = parseSelection(request.selection);
  if (request.overwrite !== undefined && typeof request.overwrite !== "boolean") {
    throw new JobApiError(400, "overwrite must be true or false");
  }
  const connection = await signedInConnection(d);
  if (!connection.refreshTokenEnc) throw new JobApiError(409, "Sign in to OpenEMR first");
  const patientIds = await resolveSelection(selection, d);
  if (patientIds.length === 0) throw new JobApiError(400, "No patients to send");

  const options: SendJobOptions = { selection, patientIds, overwrite: request.overwrite === true };
  const [job] = await d
    .insert(fhirJobs)
    .values({
      kind: "send",
      createdById: actor.userId,
      cliKeyId: actor.cli?.keyId ?? null,
      connectionId: connection.id,
      options: options as unknown as Record<string, unknown>,
    })
    .returning();
  await logSend(d, { ...((await actorOf(d, actor.userId)) ?? actor), cli: actor.cli }, {
    outcome: "started",
    jobId: job.id,
    connectionId: connection.id,
    counts: { patients: patientIds.length, overwrite: options.overwrite ? 1 : 0 },
  });
  return toJobView(job, actor.name, new Date());
}

/**
 * Create a send job for patient ids chosen on the server (Phase 6: the "send the existing patients
 * now" run, Q112/Q126). Overwrite is always off; the ids are sent in the order given. Writes the
 * same "send started" log row as a manual send. Pass a transaction as `db` to create the job
 * together with other writes.
 */
export async function createSendJobFor(
  actor: SendJobActor,
  patientIds: readonly string[],
  selection: SendJobOptions["selection"],
  db?: JobsDb,
): Promise<JobView> {
  const d = dbOf(db);
  const ids = [...new Set(patientIds.map((id) => id.toLowerCase()))];
  if (ids.length === 0) throw new JobApiError(400, "No patients to send");
  if (!ids.every((id) => UUID_RE.test(id))) throw new JobApiError(400, "Unknown patient");
  if (ids.length > MAX_SEND_PATIENTS) throw new JobApiError(400, `A send can hold at most ${MAX_SEND_PATIENTS} patients`);
  const connection = await signedInConnection(d);
  if (!connection.refreshTokenEnc) throw new JobApiError(409, "Sign in to OpenEMR first");

  const options: SendJobOptions = { selection, patientIds: ids, overwrite: false };
  const [job] = await d
    .insert(fhirJobs)
    .values({
      kind: "send",
      createdById: actor.userId,
      connectionId: connection.id,
      options: options as unknown as Record<string, unknown>,
    })
    .returning();
  await logSend(d, (await actorOf(d, actor.userId)) ?? actor, {
    outcome: "started",
    jobId: job.id,
    connectionId: connection.id,
    counts: { patients: ids.length, overwrite: 0 },
  });
  return toJobView(job, actor.name, new Date());
}
