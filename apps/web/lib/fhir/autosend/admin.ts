// lib/fhir/autosend/admin.ts
// What the admin routes for automatic sending do (P6-C; shapes in ./api.ts, phase file → Admin
// screen): the card's status, turning it on/off and the scope, the Q112 question after turning it
// on, pause/resume, retry and the queue lists. The routes in app/api/admin/data-exchange/auto-send
// check the session and admin first and parse the body with the parse* functions here.
//
// - Turning on or widening the scope needs the connection's address typed back (`confirmServer`),
//   a send sign-in and OpenEMR 8.5 or newer (409 otherwise).
// - Off drops the waiting rows; on again starts from now (`on_since`) and asks Q112 again.
// - "Send the existing patients now" (Q126): patients in scope never sent to this server, ready,
//   not from a file. It is a normal send job (overwrite off), listed in Past runs.
// - Log rows (AD12): on, off, scope, pause, resume, retry and the Q112 answer as `auto_send` rows
//   with counts only. Reads (status, lists) write none.

import { and, asc, desc, eq, gt, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { db as appDb } from "@/db";
import { missions, patients, users } from "@/db/schema";
import {
  dataExchangeLog,
  externalIdentifiers,
  fhirAutoSend,
  fhirConnections,
  fhirJobs,
  fhirOutbox,
  type FhirConnection,
} from "@/db/schema/dataExchange";
import { formatMrn } from "@firstline/shared/clinical";
import { JobApiError } from "../jobs/confirm";
import type { JobsDb } from "../jobs/runner";
import type { SendPatientReport } from "../jobs/types";
import { MIN_SEND_VERSION, versionParts } from "../remote/discovery";
import { createSendJobFor, type SendJobActor } from "../send/job";
import { displayName } from "../send/names";
import { patientReadiness } from "../send/readiness";
import { PENDING_PREFIX } from "../send/types";
import { normalizeServerUrl } from "../systems";
import type {
  AutoSendSettingsRequest,
  AutoSendStatus,
  CatchUp,
  QueueListResponse,
  QueueRow,
  RetryRequest,
  StartChoiceRequest,
  StartChoiceResponse,
  StartPrompt,
  StartRun,
} from "./api";
import { QUEUE_PAGE_SIZE } from "./api";
import { attentionReasons, autoSendState, canAdminResume, isTickerSilent, patientSendKind, type PatientLinkFact } from "./rules";
import { settingsFromRow } from "./settings";
import {
  AUTO_SEND_LOG_ACTION,
  AUTO_SEND_MODES,
  OUTBOX_STATES,
  START_CHOICES,
  type AutoSendMode,
  type AutoSendSettings,
  type OutboxState,
  type PauseReason,
} from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60_000;
const HOUR_MS = 60 * 60_000;
/** Most missions one scope may name. */
export const MAX_SCOPE_MISSIONS = 200;
/** The reason a file-imported patient waits for a person (Q111). */
export const FROM_FILE_REASON = "Came from a file. Check it isn't in OpenEMR already, then send it by hand";
/** Why Resume can't lift a pause that clears itself (AD8). */
export const RESUME_REFUSED: Record<Exclude<PauseReason, "admin" | "restore">, string> = {
  sign_in: "Sign in to OpenEMR again; sending resumes by itself after that",
  certificate: "Check OpenEMR's certificate in the connection above; sending resumes by itself after that",
  version: "OpenEMR needs version 8.5 or newer; sending resumes by itself after an update",
};

export interface AdminCtx {
  db?: JobsDb;
  now?: () => Date;
}

function ctxOf(ctx: AdminCtx = {}): { d: JobsDb; now: Date } {
  return { d: ctx.db ?? (appDb as unknown as JobsDb), now: (ctx.now ?? (() => new Date()))() };
}

function iso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// ── Parsing (400s) ──

/** Checks a PUT body; throws JobApiError(400) with plain words. */
export function parseSettingsRequest(body: unknown): AutoSendSettingsRequest {
  if (!body || typeof body !== "object") throw new JobApiError(400, "Send JSON { mode, missionIds?, confirmServer? }");
  const b = body as Record<string, unknown>;
  if (typeof b.mode !== "string" || !(AUTO_SEND_MODES as readonly string[]).includes(b.mode)) {
    throw new JobApiError(400, "Choose off, all patients or chosen missions");
  }
  const mode = b.mode as AutoSendMode;
  if (b.confirmServer !== undefined && typeof b.confirmServer !== "string") {
    throw new JobApiError(400, "confirmServer must be the server's address");
  }
  let missionIds: string[] = [];
  if (mode === "missions") {
    if (!Array.isArray(b.missionIds) || b.missionIds.length === 0) throw new JobApiError(400, "Choose at least one mission");
    if (!b.missionIds.every((m) => typeof m === "string" && UUID_RE.test(m))) throw new JobApiError(400, "Unknown mission");
    missionIds = [...new Set((b.missionIds as string[]).map((m) => m.toLowerCase()))];
    if (missionIds.length > MAX_SCOPE_MISSIONS) throw new JobApiError(400, `Choose at most ${MAX_SCOPE_MISSIONS} missions`);
  }
  return { mode, missionIds, confirmServer: typeof b.confirmServer === "string" ? b.confirmServer : undefined };
}

export function parseStartChoice(body: unknown): StartChoiceRequest {
  const choice = body && typeof body === "object" ? (body as Record<string, unknown>).choice : undefined;
  if (typeof choice !== "string" || !(START_CHOICES as readonly string[]).includes(choice)) {
    throw new JobApiError(400, "Choose send_existing or changes_only");
  }
  return { choice: choice as StartChoiceRequest["choice"] };
}

export function parseRetryRequest(body: unknown): RetryRequest {
  if (body === null || body === undefined) return {};
  if (typeof body !== "object") throw new JobApiError(400, "Send JSON { patientId? }");
  const id = (body as Record<string, unknown>).patientId;
  if (id === undefined || id === null) return {};
  if (typeof id !== "string" || !UUID_RE.test(id)) throw new JobApiError(400, "Unknown patient");
  return { patientId: id.toLowerCase() };
}

export interface QueueQuery {
  state: OutboxState;
  offset: number;
}

const MAX_OFFSET = 100_000;

export function encodeCursor(offset: number): string {
  return Buffer.from(`o:${offset}`, "utf8").toString("base64url");
}

/** `?state=&cursor=` of the list route. */
export function parseQueueQuery(url: URL | string): QueueQuery {
  const u = typeof url === "string" ? new URL(url) : url;
  const state = u.searchParams.get("state");
  if (!state || !(OUTBOX_STATES as readonly string[]).includes(state)) {
    throw new JobApiError(400, `state must be one of ${OUTBOX_STATES.join(", ")}`);
  }
  const cursor = u.searchParams.get("cursor");
  let offset = 0;
  if (cursor) {
    const m = /^o:(\d{1,6})$/.exec(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!m || Number(m[1]) > MAX_OFFSET) throw new JobApiError(400, "Unknown cursor");
    offset = Number(m[1]);
  }
  return { state: state as OutboxState, offset };
}

// ── Pure rules ──

type Scope = Pick<AutoSendSettings, "mode" | "missionIds">;

/** Does the new scope take in patients the old one didn't (turning on counts)? Then the confirm step and Q112 apply. */
export function widensScope(prev: Scope, next: Scope): boolean {
  if (next.mode === "off") return false;
  if (prev.mode === "off") return true;
  if (next.mode === "all") return prev.mode !== "all";
  if (prev.mode === "all") return false;
  return next.missionIds.some((m) => !prev.missionIds.includes(m));
}

/** OpenEMR older than 8.5 takes no sends (the same rule manual sending shows). Unknown: allowed. */
export function belowSendVersion(version: string | null | undefined): boolean {
  const v = versionParts(version);
  if (!v) return false;
  for (let i = 0; i < 3; i++) if (v[i] !== MIN_SEND_VERSION[i]) return v[i] < MIN_SEND_VERSION[i];
  return false;
}

function sameScope(prev: Scope, next: Scope): boolean {
  if (prev.mode !== next.mode) return false;
  if (next.mode !== "missions") return true;
  return prev.missionIds.length === next.missionIds.length && next.missionIds.every((m) => prev.missionIds.includes(m));
}

function isSendReport(v: unknown): v is SendPatientReport {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return typeof r.ready === "boolean" && Array.isArray(r.reasons) && Array.isArray(r.items);
}

/** The content-free reasons a queue row shows. */
export function rowReasons(row: {
  state: OutboxState;
  lastResult: unknown;
  lastError: string | null;
  liveReadinessReasons: string[];
}): string[] {
  const out = new Set<string>();
  if (row.state === "from_file") out.add(FROM_FILE_REASON);
  const report = isSendReport(row.lastResult) ? row.lastResult : null;
  if (row.state === "needs_attention" || row.state === "failed" || row.state === "not_ready") {
    if (report) for (const r of attentionReasons(report)) out.add(r);
  }
  if (row.state === "not_ready" && (!report || report.ready)) for (const r of row.liveReadinessReasons) out.add(r);
  if ((row.state === "failed" || row.state === "waiting") && row.lastError) out.add(row.lastError);
  return [...out];
}

// ── Reads ──

async function loadConnection(d: JobsDb): Promise<FhirConnection | null> {
  const [c] = await d.select().from(fhirConnections).limit(1);
  return c ?? null;
}

async function mustConnection(d: JobsDb): Promise<FhirConnection> {
  const c = await loadConnection(d);
  if (!c) throw new JobApiError(409, "Connect an OpenEMR server first");
  return c;
}

async function loadSettings(d: JobsDb, connectionId: string, forUpdate = false): Promise<{ exists: boolean; s: AutoSendSettings }> {
  const q = d.select().from(fhirAutoSend).where(eq(fhirAutoSend.connectionId, connectionId)).limit(1);
  const [row] = forUpdate ? await q.for("update") : await q;
  return { exists: !!row, s: settingsFromRow(row, connectionId) };
}

/** Patients in scope that "send the existing patients now" would send, and those it leaves out (Q126). */
export async function existingPatients(
  d: JobsDb,
  connection: FhirConnection,
  scope: Scope,
): Promise<{ sendIds: string[]; prompt: StartPrompt }> {
  const empty = { sendIds: [], prompt: { neverSent: 0, notReady: 0, fromFile: 0 } };
  if (scope.mode === "off" || (scope.mode === "missions" && scope.missionIds.length === 0)) return empty;
  const inScope = scope.mode === "missions" ? inArray(patients.missionId, scope.missionIds) : undefined;
  const people = await d
    .select({
      id: patients.id,
      firstName: patients.firstName,
      lastName: patients.lastName,
      gender: patients.gender,
      dob: patients.dob,
    })
    .from(patients)
    .where(inScope)
    .orderBy(asc(patients.mrn), asc(patients.id));
  if (people.length === 0) return empty;
  const linkRows = await d
    .select({
      localId: externalIdentifiers.localId,
      system: externalIdentifiers.system,
      externalId: externalIdentifiers.externalId,
      jobKind: fhirJobs.kind,
    })
    .from(externalIdentifiers)
    .leftJoin(fhirJobs, eq(fhirJobs.id, externalIdentifiers.createdByJobId))
    .where(
      and(
        eq(externalIdentifiers.resourceType, "Patient"),
        inScope ? inArray(externalIdentifiers.localId, d.select({ id: patients.id }).from(patients).where(inScope)) : undefined,
      ),
    );
  const links = new Map<string, PatientLinkFact[]>();
  for (const l of linkRows) {
    const list = links.get(l.localId) ?? [];
    list.push({
      system: normalizeServerUrl(l.system),
      fromSend: l.jobKind === "send" || l.externalId.startsWith(PENDING_PREFIX),
    });
    links.set(l.localId, list);
  }
  const system = normalizeServerUrl(connection.baseUrl);
  const sendIds: string[] = [];
  let notReady = 0;
  let fromFile = 0;
  for (const p of people) {
    const kind = patientSendKind(links.get(p.id) ?? [], system);
    if (kind === "from_file") fromFile++;
    else if (kind === "never_sent") {
      if (patientReadiness(p).ready) sendIds.push(p.id);
      else notReady++;
    }
  }
  return { sendIds, prompt: { neverSent: sendIds.length, notReady, fromFile } };
}

function emptyCounts(): Record<OutboxState, number> {
  return Object.fromEntries(OUTBOX_STATES.map((s) => [s, 0])) as Record<OutboxState, number>;
}

/**
 * The bounded part of the queue (`CatchUp`): rows whose wait is over and still waiting, and rows
 * finished since the oldest of those came due. Null when nothing is due.
 */
async function catchUpFacts(d: JobsDb, connectionId: string, now: Date): Promise<CatchUp | null> {
  const [due] = await d
    .select({ n: sql<number>`count(*)::int`, since: sql<unknown>`min(${fhirOutbox.dueAt})` })
    .from(fhirOutbox)
    .where(and(eq(fhirOutbox.connectionId, connectionId), eq(fhirOutbox.state, "waiting"), lte(fhirOutbox.dueAt, now)));
  const since = iso(due?.since);
  const n = Number(due?.n ?? 0);
  if (!n || !since) return null;
  const [done] = await d
    .select({ n: sql<number>`count(*)::int` })
    .from(fhirOutbox)
    .where(
      and(
        eq(fhirOutbox.connectionId, connectionId),
        ne(fhirOutbox.state, "waiting"),
        gte(fhirOutbox.updatedAt, new Date(since)),
        // Rows a manual send created (patients never queued) aren't part of it.
        sql`not (coalesce(${fhirOutbox.lastSource}, '') = 'manual' and ${fhirOutbox.createdAt} >= ${since}::timestamptz)`,
      ),
    );
  return { due: n, done: Number(done?.n ?? 0), since };
}

/**
 * A send job row → `StartRun`: patients found not ready are left out, done never above total.
 * Before its first step a job has no counts: the total is then the patients it was given.
 */
export function startRunFrom(job: {
  id: string;
  status: StartRun["status"];
  counts: Record<string, number> | null;
  options?: unknown;
  error?: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}): StartRun {
  const n = (k: string) => {
    const v = Number(job.counts?.[k] ?? 0);
    return Number.isFinite(v) && v > 0 ? v : 0;
  };
  const given = (job.options as { patientIds?: unknown } | null | undefined)?.patientIds;
  const all = n("patients") || (Array.isArray(given) ? given.length : 0);
  const notReady = Math.min(n("notReady"), all);
  const total = all - notReady;
  const done = Math.min(total, Math.max(0, Math.min(n("patientsDone"), all) - notReady));
  return {
    jobId: job.id,
    status: job.status,
    done,
    total,
    startedAt: (job.startedAt ?? job.createdAt).toISOString(),
    finishedAt: job.finishedAt ? job.finishedAt.toISOString() : null,
    error: job.error ?? null,
  };
}

async function loadStartRun(d: JobsDb, jobId: string): Promise<StartRun | null> {
  const [job] = await d
    .select({
      id: fhirJobs.id,
      status: fhirJobs.status,
      counts: fhirJobs.counts,
      options: fhirJobs.options,
      error: fhirJobs.error,
      createdAt: fhirJobs.createdAt,
      startedAt: fhirJobs.startedAt,
      finishedAt: fhirJobs.finishedAt,
    })
    .from(fhirJobs)
    .where(eq(fhirJobs.id, jobId))
    .limit(1);
  return job ? startRunFrom(job) : null;
}

/** GET /auto-send. */
export async function getAutoSendStatus(ctx: AdminCtx = {}): Promise<AutoSendStatus> {
  const { d, now } = ctxOf(ctx);
  const connection = await loadConnection(d);
  const signedIn = !!connection?.refreshTokenEnc;
  const s = connection ? (await loadSettings(d, connection.id)).s : settingsFromRow(null, "");
  const counts = emptyCounts();
  let sentLast24h = 0;
  let sentLastHour = 0;
  let catchUp: CatchUp | null = null;
  let oldestWaitingSince: string | null = null;
  let nextDueAt: string | null = null;
  if (connection) {
    const byState = await d
      .select({ state: fhirOutbox.state, n: sql<number>`count(*)::int` })
      .from(fhirOutbox)
      .where(eq(fhirOutbox.connectionId, connection.id))
      .groupBy(fhirOutbox.state);
    for (const r of byState) if (r.state in counts) counts[r.state] = Number(r.n);
    const [w] = await d
      .select({ oldest: sql<unknown>`min(${fhirOutbox.firstChangedAt})`, next: sql<unknown>`min(${fhirOutbox.dueAt})` })
      .from(fhirOutbox)
      .where(and(eq(fhirOutbox.connectionId, connection.id), eq(fhirOutbox.state, "waiting")));
    oldestWaitingSince = iso(w?.oldest);
    nextDueAt = iso(w?.next);
    const [sent] = await d
      .select({
        day: sql<number>`count(*)::int`,
        hour: sql<number>`(count(*) filter (where ${fhirOutbox.lastSentAt} > ${new Date(now.getTime() - HOUR_MS).toISOString()}::timestamptz))::int`,
      })
      .from(fhirOutbox)
      .where(and(eq(fhirOutbox.connectionId, connection.id), gt(fhirOutbox.lastSentAt, new Date(now.getTime() - DAY_MS))));
    sentLast24h = Number(sent?.day ?? 0);
    sentLastHour = Number(sent?.hour ?? 0);
    catchUp = await catchUpFacts(d, connection.id, now);
  }
  const startRun = s.mode !== "off" && s.startJobId ? await loadStartRun(d, s.startJobId) : null;
  let changedByName: string | null = null;
  if (s.changedById) {
    const [u] = await d
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(eq(users.id, s.changedById))
      .limit(1);
    changedByName = u ? displayName(u.firstName, u.lastName) : null;
  }
  const open = connection && s.mode !== "off" && s.startChoice === null;
  return {
    connected: !!connection,
    signedIn,
    serverName: connection?.baseUrl ?? null,
    mode: s.mode,
    missionIds: s.missionIds,
    state: autoSendState(s, connection ? { signedIn } : null, now),
    pausedReason: s.mode === "off" ? null : s.pausedReason,
    pausedAt: s.mode === "off" ? null : iso(s.pausedAt),
    retryAt: iso(s.retryAt),
    stuckSince: s.mode === "off" ? null : iso(s.stuckSince),
    counts,
    sentLast24h,
    oldestWaitingSince,
    nextDueAt,
    tickerSeenAt: iso(s.tickerSeenAt),
    tickerSilent: isTickerSilent(s.tickerSeenAt, now),
    lastTickAt: iso(s.lastTickAt),
    quietMinutes: Math.round(s.quietSeconds / 60),
    maxWaitMinutes: Math.round(s.maxWaitSeconds / 60),
    startChoice: s.mode === "off" ? null : s.startChoice,
    startPrompt: open ? (await existingPatients(d, connection, s)).prompt : null,
    startJobId: s.startJobId,
    changedByName,
    changedAt: iso(s.changedAt),
    serverTime: now.toISOString(),
    sentLastHour,
    catchUp: s.mode === "off" ? null : catchUp,
    startRun,
  };
}

// ── Writes ──

async function logAutoSend(
  d: JobsDb,
  actor: SendJobActor,
  connectionId: string,
  detail: string,
  counts?: Record<string, number>,
  jobId?: string | null,
): Promise<void> {
  try {
    await d.insert(dataExchangeLog).values({
      action: AUTO_SEND_LOG_ACTION,
      outcome: "succeeded",
      userId: actor.userId,
      userName: actor.name,
      connectionId,
      jobId: jobId ?? null,
      counts: counts ?? null,
      detail,
      cliKeyId: actor.cli?.keyId ?? null,
    });
  } catch {
    console.error(`[auto-send] could not write the exchange log for ${detail}`);
  }
}

function asTx<T>(tx: T): JobsDb {
  return tx as unknown as JobsDb;
}

/** PUT /auto-send: on, off or a new scope. */
export async function updateAutoSendSettings(
  actor: SendJobActor,
  request: AutoSendSettingsRequest,
  ctx: AdminCtx = {},
): Promise<AutoSendStatus> {
  const { d, now } = ctxOf(ctx);
  const next: Scope = { mode: request.mode, missionIds: request.mode === "missions" ? (request.missionIds ?? []) : [] };
  await d.transaction(async (raw) => {
    const tx = asTx(raw);
    const connection = await mustConnection(tx);
    const { exists, s } = await loadSettings(tx, connection.id, true);
    if (sameScope(s, next)) return;

    if (next.mode === "missions") {
      const found = await tx.select({ id: missions.id }).from(missions).where(inArray(missions.id, next.missionIds));
      if (found.length !== next.missionIds.length) throw new JobApiError(400, "Unknown mission");
    }

    const turningOn = s.mode === "off" && next.mode !== "off";
    if (widensScope(s, next)) {
      if (!connection.refreshTokenEnc) throw new JobApiError(409, "Sign in to OpenEMR first");
      if (belowSendVersion(connection.serverVersion)) {
        throw new JobApiError(409, `Automatic sending needs OpenEMR ${MIN_SEND_VERSION.join(".")} or newer`);
      }
      const typed = request.confirmServer?.trim();
      if (!typed || normalizeServerUrl(typed) !== normalizeServerUrl(connection.baseUrl)) {
        throw new JobApiError(400, "Confirm the server's address to send to it");
      }
    }

    const values = {
      mode: next.mode,
      missionIds: next.missionIds,
      changedById: actor.userId,
      changedAt: now,
      updatedAt: now,
      ...(next.mode === "off"
        ? // Off: nothing found or sent; "on" again means changes from then (AD8).
          { onSince: null, startChoice: null, pausedReason: null, pausedAt: null, retryAt: null, failures: 0, stuckSince: null, stuckNotifiedAt: null, scannedUntil: null }
        : turningOn
          ? { onSince: now, startChoice: null, startJobId: null, pausedReason: null, pausedAt: null, retryAt: null, failures: 0, stuckSince: null, stuckNotifiedAt: null, scannedUntil: null }
          : widensScope(s, next)
            ? // A wider scope asks Q112 again for the patients it adds (AD16).
              { startChoice: null }
            : {}),
    };
    if (exists) await tx.update(fhirAutoSend).set(values).where(eq(fhirAutoSend.connectionId, connection.id));
    else await tx.insert(fhirAutoSend).values({ connectionId: connection.id, ...values });

    if (next.mode === "off") {
      await tx.delete(fhirOutbox).where(and(eq(fhirOutbox.connectionId, connection.id), eq(fhirOutbox.state, "waiting")));
    }
    const detail = next.mode === "off" ? "off" : turningOn ? `on ${next.mode}` : `scope ${next.mode}`;
    await logAutoSend(tx, actor, connection.id, detail, next.mode === "missions" ? { missions: next.missionIds.length } : undefined);
  });
  return getAutoSendStatus(ctx);
}

/** POST /auto-send/start: the Q112 answer. */
export async function chooseStart(
  actor: SendJobActor,
  request: StartChoiceRequest,
  ctx: AdminCtx = {},
): Promise<StartChoiceResponse> {
  const { d, now } = ctxOf(ctx);
  const jobId = await d.transaction(async (raw) => {
    const tx = asTx(raw);
    const connection = await mustConnection(tx);
    const { s } = await loadSettings(tx, connection.id, true);
    if (s.mode === "off") throw new JobApiError(409, "Automatic sending is off");
    if (s.startChoice) {
      // A second click with the same answer: nothing new.
      if (s.startChoice === request.choice) return s.startChoice === "send_existing" ? s.startJobId : null;
      throw new JobApiError(409, "This was already answered");
    }
    let started: string | null = null;
    let patientsCount = 0;
    if (request.choice === "send_existing") {
      const { sendIds } = await existingPatients(tx, connection, s);
      patientsCount = sendIds.length;
      if (sendIds.length > 0) {
        const job = await createSendJobFor(actor, sendIds, { autoSendStart: { mode: s.mode, missionIds: s.missionIds } }, tx);
        started = job.id;
      }
    }
    await tx
      .update(fhirAutoSend)
      .set({ startChoice: request.choice, startJobId: started ?? s.startJobId, updatedAt: now })
      .where(eq(fhirAutoSend.connectionId, connection.id));
    await logAutoSend(tx, actor, connection.id, `start ${request.choice}`, { patients: patientsCount }, started);
    return started;
  });
  return { status: await getAutoSendStatus(ctx), jobId };
}

/** POST /auto-send/pause. A pause already in place is kept (its reason says more). */
export async function pauseAutoSend(actor: SendJobActor, ctx: AdminCtx = {}): Promise<AutoSendStatus> {
  const { d, now } = ctxOf(ctx);
  await d.transaction(async (raw) => {
    const tx = asTx(raw);
    const connection = await mustConnection(tx);
    const { s } = await loadSettings(tx, connection.id, true);
    if (s.mode === "off") throw new JobApiError(409, "Automatic sending is off");
    if (s.pausedReason) return;
    await tx
      .update(fhirAutoSend)
      .set({ pausedReason: "admin", pausedAt: now, updatedAt: now })
      .where(eq(fhirAutoSend.connectionId, connection.id));
    await logAutoSend(tx, actor, connection.id, "pause");
  });
  return getAutoSendStatus(ctx);
}

/** POST /auto-send/resume. Lifts only `admin` and `restore`; after `restore` Q112 opens again (Q128). */
export async function resumeAutoSend(actor: SendJobActor, ctx: AdminCtx = {}): Promise<AutoSendStatus> {
  const { d, now } = ctxOf(ctx);
  await d.transaction(async (raw) => {
    const tx = asTx(raw);
    const connection = await mustConnection(tx);
    const { s } = await loadSettings(tx, connection.id, true);
    if (s.mode === "off") throw new JobApiError(409, "Automatic sending is off");
    if (!s.pausedReason) return;
    if (!canAdminResume(s.pausedReason)) {
      throw new JobApiError(409, RESUME_REFUSED[s.pausedReason as keyof typeof RESUME_REFUSED] ?? "This pause lifts by itself");
    }
    await tx
      .update(fhirAutoSend)
      .set({
        pausedReason: null,
        pausedAt: null,
        stuckSince: null,
        stuckNotifiedAt: null,
        updatedAt: now,
        ...(s.pausedReason === "restore" ? { startChoice: null } : {}),
      })
      .where(eq(fhirAutoSend.connectionId, connection.id));
    await logAutoSend(tx, actor, connection.id, s.pausedReason === "restore" ? "resume restore" : "resume");
  });
  return getAutoSendStatus(ctx);
}

/** States a single row's Retry accepts; without a patient, every failed and needs-attention row. */
const RETRY_ONE: readonly OutboxState[] = ["failed", "needs_attention", "not_ready"];
const RETRY_ALL: readonly OutboxState[] = ["failed", "needs_attention"];

/** POST /auto-send/retry: the row(s) wait again, due now. */
export async function retryAutoSend(actor: SendJobActor, request: RetryRequest, ctx: AdminCtx = {}): Promise<AutoSendStatus> {
  const { d, now } = ctxOf(ctx);
  const connection = await mustConnection(d);
  const { s } = await loadSettings(d, connection.id);
  if (s.mode === "off") throw new JobApiError(409, "Automatic sending is off");
  const where = request.patientId
    ? and(eq(fhirOutbox.connectionId, connection.id), eq(fhirOutbox.patientId, request.patientId))
    : and(eq(fhirOutbox.connectionId, connection.id), inArray(fhirOutbox.state, [...RETRY_ALL]));
  if (request.patientId) {
    const [row] = await d.select({ state: fhirOutbox.state }).from(fhirOutbox).where(where).limit(1);
    if (!row) throw new JobApiError(404, "That patient isn't in the list");
    if (!RETRY_ONE.includes(row.state)) throw new JobApiError(409, "Nothing to retry for this patient");
  }
  const changed = await d
    .update(fhirOutbox)
    .set({ state: "waiting", dueAt: now, attempts: 0, lastError: null, updatedAt: now })
    .where(request.patientId ? and(where, inArray(fhirOutbox.state, [...RETRY_ONE])) : where)
    .returning({ id: fhirOutbox.id });
  await logAutoSend(d, actor, connection.id, "retry", { patients: changed.length });
  return getAutoSendStatus(ctx);
}

/** GET /auto-send/patients: one page of one list. A read; no log row. */
export async function listQueue(query: QueueQuery, ctx: AdminCtx = {}): Promise<QueueListResponse> {
  const { d } = ctxOf(ctx);
  const connection = await loadConnection(d);
  if (!connection) return { rows: [], nextCursor: null };
  const order =
    query.state === "waiting"
      ? [asc(fhirOutbox.firstChangedAt), asc(fhirOutbox.id)]
      : [desc(fhirOutbox.updatedAt), desc(fhirOutbox.id)];
  const found = await d
    .select({
      patientId: fhirOutbox.patientId,
      state: fhirOutbox.state,
      firstChangedAt: fhirOutbox.firstChangedAt,
      updatedAt: fhirOutbox.updatedAt,
      dueAt: fhirOutbox.dueAt,
      attempts: fhirOutbox.attempts,
      lastSentAt: fhirOutbox.lastSentAt,
      lastSource: fhirOutbox.lastSource,
      lastResult: fhirOutbox.lastResult,
      lastError: fhirOutbox.lastError,
      firstName: patients.firstName,
      lastName: patients.lastName,
      mrn: patients.mrn,
      gender: patients.gender,
      dob: patients.dob,
    })
    .from(fhirOutbox)
    .innerJoin(patients, eq(patients.id, fhirOutbox.patientId))
    .where(and(eq(fhirOutbox.connectionId, connection.id), eq(fhirOutbox.state, query.state)))
    .orderBy(...order)
    .limit(QUEUE_PAGE_SIZE + 1)
    .offset(query.offset);
  const page = found.slice(0, QUEUE_PAGE_SIZE);
  const rows: QueueRow[] = page.map((r) => ({
    patientId: r.patientId,
    recordNumber: typeof r.mrn === "number" ? formatMrn(r.mrn) : null,
    name: displayName(r.firstName, r.lastName) ?? "Unnamed",
    state: r.state,
    since: (r.state === "waiting" ? r.firstChangedAt : r.updatedAt).toISOString(),
    dueAt: r.state === "waiting" ? r.dueAt.toISOString() : null,
    lastSentAt: iso(r.lastSentAt),
    lastSource: r.lastSource ?? null,
    reasons: rowReasons({
      state: r.state,
      lastResult: r.lastResult,
      lastError: r.lastError,
      liveReadinessReasons: r.state === "not_ready" ? patientReadiness(r).reasons : [],
    }),
    attempts: r.attempts,
  }));
  return { rows, nextCursor: found.length > QUEUE_PAGE_SIZE ? encodeCursor(query.offset + QUEUE_PAGE_SIZE) : null };
}
