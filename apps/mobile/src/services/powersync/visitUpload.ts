// Docs: https://docs.firstline.care/clinicians/mobile-app/visits-and-vitals/
// apps/mobile/src/services/powersync/visitUpload.ts
// Upload of local visit and vitals writes (patient_encounters, patient_observations; OpenEMR
// plan Phase 4, P4-E) to the visit routes. Pure apart from the injected `fetch` and logger, so
// it is tested without React Native (__tests__/visitUpload.test.ts).
//
//   visit  INSERT → PUT   → POST  /patient/{pid}/encounters            {id, class, status, startAt, …}
//   visit  UPDATE → PATCH → PATCH /patient/{pid}/encounters/{id}       changed fields
//   vital  INSERT → PUT   → POST  /patient/{pid}/observations          {items:[{id, encounterId, …}],
//                                                                       localDate, utcOffsetMinutes}
//   vital  UPDATE → PATCH → PATCH /patient/{pid}/observations/{id}     changed fields
//          status entered_in_error → DELETE /patient/{pid}/observations/{id} (the route's remove)
//   any    DELETE → logged and skipped (the phone never deletes; a remove is an UPDATE)
//
// Paths are relative to the server's `/api`. Both POSTs are retry-safe: the server returns the
// existing row for an id it already has. Visits upload before their vitals (uploadsAfter in
// uploadRoutes.ts). A vital whose visit the server doesn't have (its upload was refused) is
// sent again without `encounterId`, so the server files it in the patient's open visit of that
// day or a new in-person one (Q73) instead of losing it.
//
// Logs carry only the table, operation, row id and HTTP status: never values, reasons or the
// server's error text (which may quote them).
import { syncTimestamp } from '@firstline/shared/clinical';
import { serverMessageFromJson, UploadRefusedError } from './uploadOutcome';
import { UploadRetryError } from './uploadRoutes';
import { removedAtFromResponse } from '../../utils/visitUndo';

export const ENCOUNTERS_TABLE = 'patient_encounters';
export const OBSERVATIONS_TABLE = 'patient_observations';
export type VisitTable = typeof ENCOUNTERS_TABLE | typeof OBSERVATIONS_TABLE;

/** How many times a 404 is retried while the row's patient is still uploading in the batch. */
export const MAX_VISIT_NOT_FOUND_RETRIES = 5;

type SyncValues = Record<string, unknown> | null | undefined;
type Json = Record<string, unknown>;

export interface VisitRequest {
  method: 'POST' | 'PATCH' | 'DELETE';
  /** Relative to the server's `/api`. */
  path: string;
  body?: Json;
}

export type VisitPlan =
  | { kind: 'request'; patientId: string; request: VisitRequest }
  | { kind: 'skip'; reason: string };

function text(v: unknown): string | null {
  if (typeof v === 'number') return String(v);
  return typeof v === 'string' && v.trim() !== '' ? v : null;
}

function has(obj: SyncValues, key: string): boolean {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

/** A REAL column (number, or numeric text as PowerSync streams `numeric`) → number or null. */
export function numberOrNull(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}

/** `components` as stored (JSON text) → the array the routes take, or null. */
export function componentsOrNull(v: unknown): unknown[] | null {
  let raw = v;
  if (typeof v === 'string') {
    if (v.trim() === '' || v.trim() === 'null') return null;
    try {
      raw = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(raw) || raw.length === 0) return null;
  return raw.map((c) =>
    c && typeof c === 'object' && 'value' in (c as Json)
      ? { ...(c as Json), value: numberOrNull((c as Json).value) }
      : c,
  );
}

/** The phone's local date (YYYY-MM-DD) of a moment, and its offset east of UTC in minutes. */
export function localDayOf(iso: string | null, fallback: Date): { localDate: string; utcOffsetMinutes: number } {
  const parsed = iso ? new Date(iso) : null;
  const d = parsed && !Number.isNaN(parsed.getTime()) ? parsed : fallback;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  return { localDate: `${y}-${m}-${day}`, utcOffsetMinutes: off === 0 ? 0 : off };
}

// ---------------------------------------------------------------------------------------------
// Visits
// ---------------------------------------------------------------------------------------------

/** Local column → API field for a visit; `ts` columns go through syncTimestamp. */
const ENCOUNTER_FIELDS: ReadonlyArray<[column: string, field: string, ts?: true]> = [
  ['class', 'class'],
  ['status', 'status'],
  ['start_at', 'startAt', true],
  ['end_at', 'endAt', true],
  ['reason_text', 'reasonText'],
  ['mission_id', 'missionId'],
  ['note', 'note'],
];

/** A PowerSync CRUD entry for patient_encounters → the request, or why it is skipped. */
export function buildEncounterRequest(
  op: string,
  id: string,
  opData: SyncValues,
  localRow: { patient_id?: unknown } | null | undefined,
): VisitPlan {
  if (op === 'DELETE') return { kind: 'skip', reason: 'local delete (visits are removed with status entered_in_error)' };

  if (op === 'PUT') {
    const patientId = text(opData?.patient_id);
    if (!patientId) return { kind: 'skip', reason: 'insert without patient_id' };
    if (opData?.status === 'entered_in_error') return { kind: 'skip', reason: 'inserted as entered_in_error' };
    const body: Json = { id };
    for (const [column, field, ts] of ENCOUNTER_FIELDS) {
      const v = ts ? syncTimestamp(opData?.[column]) : text(opData?.[column]);
      if (v !== null) body[field] = v;
    }
    if (!body.class) body.class = 'AMB';
    if (!body.startAt) return { kind: 'skip', reason: 'insert without start_at' };
    return { kind: 'request', patientId, request: { method: 'POST', path: `/patient/${patientId}/encounters`, body } };
  }

  if (op === 'PATCH') {
    const patientId = text(localRow?.patient_id) ?? text(opData?.patient_id);
    if (!patientId) return { kind: 'skip', reason: 'update of a visit with no local row' };
    const body: Json = {};
    for (const [column, field, ts] of ENCOUNTER_FIELDS) {
      if (!has(opData, column)) continue;
      const v = ts ? syncTimestamp(opData![column]) : text(opData![column]);
      if (v === null && (field === 'class' || field === 'status' || field === 'startAt')) continue;
      body[field] = v;
    }
    if (!Object.keys(body).length) return { kind: 'skip', reason: 'update changes no field the server accepts' };
    return {
      kind: 'request',
      patientId,
      request: { method: 'PATCH', path: `/patient/${patientId}/encounters/${id}`, body },
    };
  }

  return { kind: 'skip', reason: `unknown operation ${op}` };
}

// ---------------------------------------------------------------------------------------------
// Vitals and lab results
// ---------------------------------------------------------------------------------------------

const OBSERVATION_TEXT_FIELDS: ReadonlyArray<[column: string, field: string]> = [
  ['code_system', 'codeSystem'],
  ['code', 'code'],
  ['code_display', 'codeDisplay'],
  ['text', 'text'],
  ['unit', 'unit'],
  ['value_text', 'valueText'],
  ['reference_range_text', 'referenceRangeText'],
  ['note', 'note'],
];

/** A PowerSync CRUD entry for patient_observations → the request, or why it is skipped. */
export function buildObservationRequest(
  op: string,
  id: string,
  opData: SyncValues,
  localRow: { patient_id?: unknown } | null | undefined,
  now: Date = new Date(),
): VisitPlan {
  if (op === 'DELETE') {
    return { kind: 'skip', reason: 'local delete (vitals are removed with status entered_in_error)' };
  }

  if (op === 'PUT') {
    const patientId = text(opData?.patient_id);
    if (!patientId) return { kind: 'skip', reason: 'insert without patient_id' };
    if (opData?.status === 'entered_in_error') return { kind: 'skip', reason: 'inserted as entered_in_error' };
    const category = text(opData?.category);
    if (!category) return { kind: 'skip', reason: 'insert without category' };
    const effectiveAt = syncTimestamp(opData?.effective_at) ?? now.toISOString();
    const item: Json = { id, category, effectiveAt, text: text(opData?.text) ?? '' };
    const encounterId = text(opData?.encounter_id);
    if (encounterId) item.encounterId = encounterId;
    for (const [column, field] of OBSERVATION_TEXT_FIELDS) {
      if (field === 'text') continue;
      const v = text(opData?.[column]);
      if (v !== null) item[field] = v;
    }
    const valueNum = numberOrNull(opData?.value_num);
    if (valueNum !== null) item.valueNum = valueNum;
    const components = componentsOrNull(opData?.components);
    if (components) item.components = components;
    return {
      kind: 'request',
      patientId,
      request: {
        method: 'POST',
        path: `/patient/${patientId}/observations`,
        body: { items: [item], ...localDayOf(effectiveAt, now) },
      },
    };
  }

  if (op === 'PATCH') {
    const patientId = text(localRow?.patient_id) ?? text(opData?.patient_id);
    if (!patientId) return { kind: 'skip', reason: 'update of a vital with no local row' };
    if (opData?.status === 'entered_in_error') {
      return {
        kind: 'request',
        patientId,
        request: { method: 'DELETE', path: `/patient/${patientId}/observations/${id}` },
      };
    }
    const body: Json = {};
    for (const [column, field] of OBSERVATION_TEXT_FIELDS) {
      if (!has(opData, column)) continue;
      const v = text(opData![column]);
      if (v === null && field === 'text') continue;
      body[field] = v;
    }
    if (has(opData, 'value_num')) body.valueNum = numberOrNull(opData!.value_num);
    if (has(opData, 'components')) body.components = componentsOrNull(opData!.components);
    if (has(opData, 'effective_at')) {
      const ts = syncTimestamp(opData!.effective_at);
      if (ts) body.effectiveAt = ts;
    }
    if (has(opData, 'status')) {
      const s = text(opData!.status);
      if (s === 'final' || s === 'amended') body.status = s;
    }
    if (!Object.keys(body).length) return { kind: 'skip', reason: 'update changes no field the server accepts' };
    return {
      kind: 'request',
      patientId,
      request: { method: 'PATCH', path: `/patient/${patientId}/observations/${id}`, body },
    };
  }

  return { kind: 'skip', reason: `unknown operation ${op}` };
}

// ---------------------------------------------------------------------------------------------
// Answers and the upload itself
// ---------------------------------------------------------------------------------------------

export type VisitUploadOutcome = 'done' | 'retry' | 'drop';

/**
 * What to do with the server's answer (Q49), as for list items:
 * - 2xx: done.
 * - 401, 408, 429, 5xx: retry (sign-in refresh, overload, server down).
 * - 404: the patient (or the row) isn't on the server. Retried while the patient's own upload
 *   is in the same batch and `attempt` is within {@link MAX_VISIT_NOT_FOUND_RETRIES}; else
 *   dropped (retrying would block every later upload).
 * - 400, 409 and other 4xx: refused for good; dropped. PowerSync then puts the server's state
 *   back on the phone at the next sync, so the refused change disappears there too.
 * A dropped change is listed in the sync sheet: see {@link uploadVisitChange}.
 */
export function classifyVisitResponse(
  status: number,
  ctx: { patientPending: boolean; attempt: number },
): VisitUploadOutcome {
  if (status >= 200 && status < 300) return 'done';
  if (status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  if (status === 404) return ctx.patientPending && ctx.attempt <= MAX_VISIT_NOT_FOUND_RETRIES ? 'retry' : 'drop';
  return 'drop';
}

export interface VisitChange {
  op: string;
  id: string;
  opData?: SyncValues;
  /** PowerSync's client id of the CRUD entry, for counting retries per entry. */
  clientId?: number;
}

export interface VisitFetchResponse {
  ok: boolean;
  status: number;
  json?: () => Promise<unknown>;
}

export interface VisitUploadDeps {
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body?: string }) =>
    Promise<VisitFetchResponse>;
  apiUrl: (path: string) => string;
  headers: Record<string, string>;
  /** The local row's patient_id for a PATCH (opData holds only changed columns). */
  loadLocalRow: (table: VisitTable, id: string) => Promise<{ patient_id?: unknown } | null>;
  /** True while a create of this patient is in the batch being uploaded. */
  isPatientPending: (patientId: string) => boolean;
  /** Retry counter per CRUD entry; the connector keeps one map for the app's lifetime. */
  notFoundAttempts: Map<string, number>;
  /**
   * A visit removal (status entered_in_error) the server took, with the `removedAt` it
   * answered (null when it didn't say): the chart's undo starts from it (Q95).
   */
  onVisitRemoved?: (encounterId: string, removedAt: string | null) => void;
  /** A visit removal the server refused for good: no undo; the visit comes back on sync. */
  onVisitRemovalRefused?: (encounterId: string) => void;
  /** The same for a single vital or lab result removed on the phone (Q108). */
  onReadingRemoved?: (observationId: string, removedAt: string | null) => void;
  onReadingRemovalRefused?: (observationId: string) => void;
  now?: () => Date;
  log?: Pick<Console, 'log' | 'warn'>;
}

/** A server's answer: its status, and its JSON body (null when there is none). */
interface Answer {
  status: number;
  /** Safe to ask more than once: a fetch Response gives its body only once. */
  json: () => Promise<unknown>;
}

async function send(deps: VisitUploadDeps, request: VisitRequest, label: string): Promise<Answer> {
  let res: VisitFetchResponse;
  try {
    res = await deps.fetch(deps.apiUrl(request.path), {
      method: request.method,
      headers: deps.headers,
      ...(request.body ? { body: JSON.stringify(request.body) } : {}),
    });
  } catch {
    throw new UploadRetryError(`${label}: network error`);
  }
  let body: Promise<unknown> | undefined;
  return { status: res.status, json: () => (body ??= jsonOrNull(res)) };
}

async function jsonOrNull(res: VisitFetchResponse): Promise<unknown> {
  try {
    return res.json ? await res.json() : null;
  } catch {
    return null;
  }
}

async function errorCode(res: Answer): Promise<string | null> {
  const body = (await res.json()) as { code?: unknown } | null;
  return body && typeof body.code === 'string' ? body.code : null;
}

/**
 * Upload one patient_encounters or patient_observations change. Returns when it is done or
 * skipped. Throws {@link UploadRetryError} when it must be sent again (the connector then keeps
 * the batch), and {@link UploadRefusedError} when the server refused it for good: the connector
 * drops it from the queue and lists it in the sync sheet, as for every other table. A thrown
 * refusal can't be overlooked by a caller, which a returned 'drop' was.
 */
export async function uploadVisitChange(
  table: VisitTable,
  change: VisitChange,
  deps: VisitUploadDeps,
): Promise<'done' | 'skip'> {
  const log = deps.log ?? console;
  const { op, id } = change;
  const noun = table === ENCOUNTERS_TABLE ? 'visit' : 'vital';
  const label = `${noun} ${op} ${id}`;

  let localRow: { patient_id?: unknown } | null = null;
  if (op === 'PATCH') {
    try {
      localRow = await deps.loadLocalRow(table, id);
    } catch {
      throw new UploadRetryError(`${label}: local row could not be read`);
    }
  }

  const now = deps.now?.() ?? new Date();
  const plan =
    table === ENCOUNTERS_TABLE
      ? buildEncounterRequest(op, id, change.opData, localRow)
      : buildObservationRequest(op, id, change.opData, localRow, now);
  if (plan.kind === 'skip') {
    log.log(`⏭️ ${label} skipped: ${plan.reason}`);
    return 'skip';
  }

  const { patientId } = plan;
  let request = plan.request;
  let res = await send(deps, request, label);

  // The vital's visit isn't on the server (its own upload was refused): file the vital in the
  // day's visit instead (Q73), once.
  if (res.status === 409 && request.method === 'POST' && table === OBSERVATIONS_TABLE) {
    const code = await errorCode(res);
    const items = (request.body?.items as Json[] | undefined) ?? [];
    if (code === 'encounter_not_found' && items[0]?.encounterId) {
      const { encounterId: _dropped, ...item } = items[0];
      request = { ...request, body: { ...request.body, items: [item] } };
      log.log(`↪️ ${label}: visit not on the server, sending it for the day's visit`);
      res = await send(deps, request, label);
    }
  }

  const key = `${change.clientId ?? ''}:${table}:${op}:${id}`;
  const attempt = res.status === 404 ? (deps.notFoundAttempts.get(key) ?? 0) + 1 : 0;
  const outcome = classifyVisitResponse(res.status, {
    patientPending: deps.isPatientPending(patientId),
    attempt,
  });

  if (outcome === 'retry') {
    if (res.status === 404) deps.notFoundAttempts.set(key, attempt);
    throw new UploadRetryError(`${label}: ${res.status}, will retry`, res.status);
  }
  deps.notFoundAttempts.delete(key);
  if (outcome === 'drop') log.warn(`⚠️ ${label} refused by the server (${res.status}); dropped`);
  else log.log(`✅ ${label} synced (${request.method} ${res.status})`);

  // A removed visit (Q95) or reading (Q108): tell the chart when the server has it, so it can
  // offer the undo.
  if (op === 'PATCH' && change.opData?.status === 'entered_in_error') {
    const kind = table === ENCOUNTERS_TABLE ? 'visit' : 'reading';
    if (outcome === 'done') {
      const removedAt = removedAtFromResponse(await res.json(), kind);
      if (kind === 'visit') deps.onVisitRemoved?.(id, removedAt);
      else deps.onReadingRemoved?.(id, removedAt);
    } else if (kind === 'visit') {
      deps.onVisitRemovalRefused?.(id);
    } else {
      deps.onReadingRemovalRefused?.(id);
    }
  }
  if (outcome === 'drop') {
    // The server's sentence is for the person (the sync sheet); it is never logged.
    throw new UploadRefusedError(`${label}: refused (${res.status})`, res.status, serverMessageFromJson(await res.json(), res.status));
  }
  return 'done';
}
