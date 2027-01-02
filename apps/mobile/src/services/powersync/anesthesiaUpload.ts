// Docs: https://docs.firstline.care/clinicians/anesthesia/during/
// apps/mobile/src/services/powersync/anesthesiaUpload.ts
// Upload of local writes to the anesthesia record's tables (docs/features/anesthesia/contract.md,
// "What the phone changes"). Pure apart from the injected `fetch`, `hold` and logger, so it is
// tested without React Native (__tests__/anesthesiaUpload.test.ts).
//
//   surgical_cases  INSERT → PUT   → POST  /anesthesia/cases             the row as it is
//   surgical_cases  UPDATE → PATCH → PATCH /anesthesia/cases/{id}        only fields a case may change
//   an entry table  INSERT → PUT   → POST  /anesthesia/{segment}         the row as it is
//   an entry table  UPDATE → PATCH → PATCH /anesthesia/{segment}/{id}    the strike (staff: until_at)
//   any             DELETE → logged and skipped (the phone never deletes these rows)
//
// Paths are relative to the server's `/api`. Every POST is safe to send twice: the server
// answers the stored row for an id it already has.
//
// Answers (contract, "Uploads"):
//   200, 201                      done
//   401, 408, 429, 5xx, network   try again (the batch stays queued)
//   404                           try again while the row's case or patient is still uploading
//                                 in the same batch; else refused
//   403 feature_off, 400, 409,
//   any other 4xx                 refused for good. NOT retried (a retry would hold every other
//                                 upload behind it) and NOT dropped: the change is handed to
//                                 `hold`, which keeps it on the phone in `anesthesia_unsent`, so
//                                 the case shows it as "Not on the server".
//
// Logs carry only the table, operation, row id, HTTP status and the server's code: never values
// or the server's sentence.
import { ANESTHESIA_TABLES, SERVER_ENTRY_ROUTE_SEGMENTS, type ServerEntrySegment } from '@firstline/shared/anesthesia';
import { UploadRetryError } from './uploadRoutes';

/** The tables the phone writes. The organization's lists are read-only here. */
export const ANESTHESIA_UPLOAD_TABLES = [
  ANESTHESIA_TABLES.CASES,
  // Every entry table the server's routes take: round 1's eight, and round 2's drip steps
  // and handoffs (/anesthesia/infusion-steps, /anesthesia/handoffs).
  ...Object.values(SERVER_ENTRY_ROUTE_SEGMENTS),
] as const;

export type AnesthesiaUploadTable = (typeof ANESTHESIA_UPLOAD_TABLES)[number];

export function isAnesthesiaUploadTable(table: string): table is AnesthesiaUploadTable {
  return (ANESTHESIA_UPLOAD_TABLES as readonly string[]).includes(table);
}

/** The last part of an entry table's route: `case_infusion_steps` → `infusion-steps`. */
function entrySegmentOf(table: AnesthesiaUploadTable): ServerEntrySegment {
  return (Object.keys(SERVER_ENTRY_ROUTE_SEGMENTS) as ServerEntrySegment[]).find((s) => SERVER_ENTRY_ROUTE_SEGMENTS[s] === table) as ServerEntrySegment;
}

/** How many times a 404 is retried while the row's case or patient is uploading in the batch. */
export const MAX_ANESTHESIA_NOT_FOUND_RETRIES = 5;

type SyncValues = Record<string, unknown> | null | undefined;
type Json = Record<string, unknown>;

export interface AnesthesiaRequest {
  method: 'POST' | 'PATCH';
  /** Relative to the server's `/api`. */
  path: string;
  body: Json;
}

export type AnesthesiaPlan =
  | { kind: 'request'; request: AnesthesiaRequest; caseId: string | null; patientId: string | null }
  | { kind: 'skip'; reason: string };

function text(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null;
}

function has(obj: SyncValues, key: string): boolean {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

/** Columns of a case the server lets a PATCH change, besides who is charting. */
const CASE_PATCH_COLUMNS = ['skipped_steps', 'status', 'signed_at', 'signed_by_name', 'encounter_id'] as const;
const CHARTING_COLUMNS = ['charting_user_id', 'charting_user_name', 'charting_device_id', 'charting_since'] as const;

/**
 * A PowerSync CRUD entry for one of the anesthesia tables → the request to send, or why it is
 * skipped. `localRow` is the row as the phone holds it now (a PATCH's `opData` has only the
 * changed columns); `deviceId` is this phone.
 */
export function buildAnesthesiaRequest(
  table: AnesthesiaUploadTable,
  op: string,
  id: string,
  opData: SyncValues,
  localRow: SyncValues,
  deviceId: string,
): AnesthesiaPlan {
  if (op === 'DELETE') return { kind: 'skip', reason: 'local delete (anesthesia rows are never deleted, only struck)' };
  const isCase = table === ANESTHESIA_TABLES.CASES;
  const caseId = isCase ? id : (text(opData?.case_id) ?? text(localRow?.case_id));
  const patientId = text(opData?.patient_id) ?? text(localRow?.patient_id);

  if (op === 'PUT') {
    if (!opData) return { kind: 'skip', reason: 'insert without data' };
    const path = isCase ? '/anesthesia/cases' : `/anesthesia/${entrySegmentOf(table)}`;
    return { kind: 'request', caseId, patientId, request: { method: 'POST', path, body: { ...opData, id } } };
  }

  if (op !== 'PATCH') return { kind: 'skip', reason: `unknown operation ${op}` };

  if (isCase) {
    const body: Json = {};
    for (const column of CASE_PATCH_COLUMNS) if (has(opData, column)) body[column] = opData![column];
    // A signature needs its time even when only the status column changed in this entry.
    if (body.status === 'signed' && !body.signed_at) {
      body.signed_at = localRow?.signed_at ?? null;
      if (!has(body, 'signed_by_name') && localRow?.signed_by_name) body.signed_by_name = localRow.signed_by_name;
    }
    // Who is charting: the four columns go together, with the device that sends the change.
    // They are read from the row as it is now, so a change of only one column (the same person
    // on another phone) still says in full who charts where.
    if (CHARTING_COLUMNS.some((c) => has(opData, c))) {
      for (const column of CHARTING_COLUMNS) {
        body[column] = has(localRow, column) ? localRow![column] : (opData?.[column] ?? null);
      }
      body.device_id = deviceId;
    }
    if (Object.keys(body).length === 0) return { kind: 'skip', reason: 'update changes no field a case may change' };
    return { kind: 'request', caseId, patientId, request: { method: 'PATCH', path: `/anesthesia/cases/${id}`, body } };
  }

  const segment = entrySegmentOf(table);
  const body: Json = {};
  if (opData?.status === 'entered_in_error') {
    body.status = 'entered_in_error';
    body.struck_at = opData.struck_at ?? localRow?.struck_at ?? null;
    const by = opData.struck_by_name ?? localRow?.struck_by_name;
    if (by) body.struck_by_name = by;
  }
  if (table === ANESTHESIA_TABLES.STAFF && text(opData?.until_at)) body.until_at = opData!.until_at;
  if (Object.keys(body).length === 0) return { kind: 'skip', reason: 'an entry is never edited, only struck' };
  return { kind: 'request', caseId, patientId, request: { method: 'PATCH', path: `/anesthesia/${segment}/${id}`, body } };
}

export type AnesthesiaUploadOutcome = 'done' | 'retry' | 'hold';

/** What to do with the server's answer. See the table at the top of this file. */
export function classifyAnesthesiaResponse(
  status: number,
  ctx: { parentPending: boolean; attempt: number },
): AnesthesiaUploadOutcome {
  if (status >= 200 && status < 300) return 'done';
  if (status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  if (status === 404) return ctx.parentPending && ctx.attempt <= MAX_ANESTHESIA_NOT_FOUND_RETRIES ? 'retry' : 'hold';
  return 'hold';
}

/** A change the server refused for good, as it is kept on the phone. */
export interface HeldAnesthesiaChange {
  table: AnesthesiaUploadTable;
  rowId: string;
  caseId: string | null;
  patientId: string | null;
  op: 'PUT' | 'PATCH';
  /** The row's columns (PUT) or the changed columns (PATCH), as they were sent. */
  data: Json;
  /** The server's code (`feature_off`, `case_signed`, …), or `refused` when it gave none. */
  code: string;
  /** The server's sentence, for the person. Empty when it gave none. */
  message: string;
  status: number;
}

export interface AnesthesiaChange {
  op: string;
  id: string;
  opData?: SyncValues;
  /** PowerSync's client id of the CRUD entry, for counting retries per entry. */
  clientId?: number;
}

export interface AnesthesiaFetchResponse {
  ok: boolean;
  status: number;
  json?: () => Promise<unknown>;
}

export interface AnesthesiaUploadDeps {
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body?: string }) =>
    Promise<AnesthesiaFetchResponse>;
  apiUrl: (path: string) => string;
  headers: Record<string, string>;
  /** This phone's id, sent with a change of who is charting. */
  deviceId: () => Promise<string>;
  /** The row as the phone holds it now (null when it is gone). */
  loadLocalRow: (table: AnesthesiaUploadTable, id: string) => Promise<Record<string, unknown> | null>;
  /** True while a create of this case or patient is in the batch being uploaded. */
  isParentPending: (ids: { caseId: string | null; patientId: string | null }) => boolean;
  /** Retry counter per CRUD entry; the connector keeps one map for the app's lifetime. */
  notFoundAttempts: Map<string, number>;
  /** Keeps a refused change on the phone. Must not lose it: a failure here is retried. */
  hold: (change: HeldAnesthesiaChange) => Promise<void>;
  log?: Pick<Console, 'log' | 'warn'>;
}

async function refusalOf(res: AnesthesiaFetchResponse): Promise<{ code: string; message: string }> {
  let body: { code?: unknown; error?: unknown } | null = null;
  if (res.json) {
    try {
      body = (await res.json()) as { code?: unknown; error?: unknown } | null;
    } catch {
      body = null;
    }
  }
  return {
    code: body && typeof body.code === 'string' && body.code !== '' ? body.code : res.status === 404 ? 'not_found' : 'refused',
    message: body && typeof body.error === 'string' ? body.error : '',
  };
}

/**
 * Upload one anesthesia change. Returns when it is done, skipped or held on the phone; throws
 * {@link UploadRetryError} when it must be sent again (the connector then keeps the batch).
 */
export async function uploadAnesthesiaChange(
  table: AnesthesiaUploadTable,
  change: AnesthesiaChange,
  deps: AnesthesiaUploadDeps,
): Promise<'done' | 'skip' | 'held'> {
  const log = deps.log ?? console;
  const { op, id } = change;
  const label = `${table} ${op} ${id}`;

  let localRow: Record<string, unknown> | null = null;
  if (op === 'PATCH') {
    try {
      localRow = await deps.loadLocalRow(table, id);
    } catch {
      throw new UploadRetryError(`${label}: local row could not be read`);
    }
  }

  let deviceId = '';
  try {
    deviceId = await deps.deviceId();
  } catch {
    deviceId = '';
  }
  const plan = buildAnesthesiaRequest(table, op, id, change.opData, localRow, deviceId);
  if (plan.kind === 'skip') {
    log.log(`⏭️ ${label} skipped: ${plan.reason}`);
    return 'skip';
  }

  const { request } = plan;
  let res: AnesthesiaFetchResponse;
  try {
    res = await deps.fetch(deps.apiUrl(request.path), {
      method: request.method,
      headers: deps.headers,
      body: JSON.stringify(request.body),
    });
  } catch {
    throw new UploadRetryError(`${label}: network error`);
  }

  const key = `${change.clientId ?? ''}:${table}:${op}:${id}`;
  const attempt = res.status === 404 ? (deps.notFoundAttempts.get(key) ?? 0) + 1 : 0;
  const outcome = classifyAnesthesiaResponse(res.status, {
    parentPending: deps.isParentPending({ caseId: plan.caseId, patientId: plan.patientId }),
    attempt,
  });

  if (outcome === 'retry') {
    if (res.status === 404) deps.notFoundAttempts.set(key, attempt);
    throw new UploadRetryError(`${label}: ${res.status}, will retry`, res.status);
  }
  deps.notFoundAttempts.delete(key);
  if (outcome === 'done') {
    log.log(`✅ ${label} synced (${request.method} ${res.status})`);
    return 'done';
  }

  const refusal = await refusalOf(res);
  try {
    await deps.hold({
      table,
      rowId: id,
      caseId: plan.caseId,
      patientId: plan.patientId,
      op: op === 'PUT' ? 'PUT' : 'PATCH',
      data: op === 'PUT' ? { ...(change.opData ?? {}), id } : request.body,
      code: refusal.code,
      message: refusal.message,
      status: res.status,
    });
  } catch {
    // Keeping it failed: don't complete the batch, or the change would be lost.
    throw new UploadRetryError(`${label}: refused (${res.status}) and could not be kept; will retry`);
  }
  log.warn(`⚠️ ${label} refused by the server (${res.status} ${refusal.code}); kept on the phone, not retried`);
  return 'held';
}
