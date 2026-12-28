// Docs: https://docs.firstline.care/clinicians/mobile-app/lists-and-adding-patients/
// apps/mobile/src/services/powersync/listItemUpload.ts
// Upload of local patient_list_items writes (problems, surgeries, family history, allergies,
// medicines) to the list-item routes. Pure apart from the injected `fetch` and logger, so it
// is tested without React Native (__tests__/listItemUpload.test.ts) and the phase-5 e2e
// script can replay the same requests.
//
//   local INSERT → PowerSync PUT    → POST  /patient/{patientId}/list-items  { items: [ {id, …} ] }
//   local UPDATE → PowerSync PATCH  → PATCH /patient/{patientId}/list-items/{id}  changed fields
//   local DELETE → PowerSync DELETE → logged and skipped (the phone never deletes; a remove is
//                                     an UPDATE to status entered_in_error)
//
// Paths are relative to the server's `/api` (the app's getApiUrl adds it). POST is retry-safe:
// the server returns the existing row for an id it already has.
//
// Logs never carry item text, notes or the server's error body (which may quote them): only
// the operation, the item id and the HTTP status.
import { LIST_ITEM_FIELD_COLUMNS, syncDate } from '@firstline/shared/clinical';
import type { ListItemInput, UpdateListItemRequest } from '@firstline/shared/clinical';
import { serverMessageFromJson, UploadRefusedError } from './uploadOutcome';
import { UploadRetryError } from './uploadRoutes';

export const LIST_ITEMS_TABLE = 'patient_list_items';

/** How many times a 404 is retried while the item's patient is still uploading in the batch. */
export const MAX_NOT_FOUND_RETRIES = 5;

type Field = keyof UpdateListItemRequest;
type SyncValues = Record<string, unknown> | null | undefined;

/** Local column → API field, for the fields a client may send (no source, timestamps, …). */
const COLUMN_FIELDS: ReadonlyArray<[column: string, field: Field]> = (
  Object.entries(LIST_ITEM_FIELD_COLUMNS) as [Field, string][]
).map(([field, column]) => [column, field]);

const DATE_FIELDS: ReadonlySet<Field> = new Set<Field>(['startDate', 'endDate']);

export interface ListItemRequest {
  method: 'POST' | 'PATCH';
  /** Relative to the server's `/api`. */
  path: string;
  body: { items: ListItemInput[] } | UpdateListItemRequest;
}

export type ListItemPlan =
  | { kind: 'request'; patientId: string; request: ListItemRequest }
  | { kind: 'skip'; reason: string };

function text(v: unknown): string | null {
  if (typeof v === 'number') return String(v);
  return typeof v === 'string' && v.trim() !== '' ? v : null;
}

function fieldValue(field: Field, v: unknown): string | null {
  return DATE_FIELDS.has(field) ? syncDate(v) : text(v);
}

/**
 * A PowerSync CRUD entry for patient_list_items → the request to send, or why it is skipped.
 *
 * - `PUT` (insert): `opData` holds every non-null column, `patient_id` included. The body is
 *   one item with the row's id and its non-empty fields.
 * - `PATCH` (update): `opData` holds only the changed columns, so `patient_id` comes from the
 *   local row. The body holds only the changed fields; `null` clears one. A change to nothing
 *   the route accepts (e.g. only `updated_at`) is skipped.
 * - `DELETE`: skipped.
 */
export function buildListItemRequest(
  op: string,
  id: string,
  opData: SyncValues,
  localRow: { patient_id?: unknown } | null | undefined,
): ListItemPlan {
  if (op === 'DELETE') {
    return { kind: 'skip', reason: 'local delete (the phone removes items with status entered_in_error)' };
  }

  if (op === 'PUT') {
    const patientId = text(opData?.patient_id);
    if (!patientId) return { kind: 'skip', reason: 'insert without patient_id' };
    const kind = text(opData?.kind);
    if (!kind) return { kind: 'skip', reason: 'insert without kind' };
    if (opData?.status === 'entered_in_error') {
      return { kind: 'skip', reason: 'inserted as entered_in_error (nothing to create)' };
    }
    const item: Record<string, unknown> = { id, kind, text: text(opData?.text) ?? '' };
    for (const [column, field] of COLUMN_FIELDS) {
      if (field === 'text') continue;
      const value = fieldValue(field, opData?.[column]);
      if (value !== null) item[field] = value;
    }
    return {
      kind: 'request',
      patientId,
      request: {
        method: 'POST',
        path: `/patient/${patientId}/list-items`,
        body: { items: [item as unknown as ListItemInput] },
      },
    };
  }

  if (op === 'PATCH') {
    const patientId = text(localRow?.patient_id) ?? text(opData?.patient_id);
    if (!patientId) return { kind: 'skip', reason: 'update of an item with no local row' };
    const body: Record<string, string | null> = {};
    for (const [column, field] of COLUMN_FIELDS) {
      if (!opData || !Object.prototype.hasOwnProperty.call(opData, column)) continue;
      body[field] = fieldValue(field, opData[column]);
    }
    if (Object.keys(body).length === 0) {
      return { kind: 'skip', reason: 'update changes no field the server accepts' };
    }
    return {
      kind: 'request',
      patientId,
      request: {
        method: 'PATCH',
        path: `/patient/${patientId}/list-items/${id}`,
        body: body as UpdateListItemRequest,
      },
    };
  }

  return { kind: 'skip', reason: `unknown operation ${op}` };
}

export type UploadOutcome = 'done' | 'retry' | 'drop';

/**
 * What to do with the server's answer (Q49):
 * - 2xx: done.
 * - 401, 408, 429, 5xx: retry (sign-in refresh, overload, server down).
 * - 404: the patient (or the item) isn't on the server. Retried while the patient's own
 *   upload is in the same batch and `attempt` is within {@link MAX_NOT_FOUND_RETRIES};
 *   otherwise it can't clear, and retrying would block every later upload, so it is dropped.
 * - 400, 409 and other 4xx: refused for good; dropped (logged without item text).
 * A dropped change is listed in the sync sheet: see {@link uploadListItemChange}.
 */
export function classifyListItemResponse(
  status: number,
  ctx: { patientPending: boolean; attempt: number },
): UploadOutcome {
  if (status >= 200 && status < 300) return 'done';
  if (status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  if (status === 404) {
    return ctx.patientPending && ctx.attempt <= MAX_NOT_FOUND_RETRIES ? 'retry' : 'drop';
  }
  return 'drop';
}

export interface ListItemChange {
  op: string;
  id: string;
  opData?: SyncValues;
  /** PowerSync's client id of the CRUD entry, for counting retries per entry. */
  clientId?: number;
}

export interface ListItemUploadDeps {
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body: string }) =>
    Promise<{ ok: boolean; status: number; json?: () => Promise<unknown> }>;
  apiUrl: (path: string) => string;
  headers: Record<string, string>;
  /** The local row's patient_id for a PATCH (opData holds only changed columns). */
  loadLocalRow: (id: string) => Promise<{ patient_id?: unknown } | null>;
  /** True while a create of this patient is in the batch being uploaded. */
  isPatientPending: (patientId: string) => boolean;
  /** Retry counter per CRUD entry; the connector keeps one map for the app's lifetime. */
  notFoundAttempts: Map<string, number>;
  log?: Pick<Console, 'log' | 'warn'>;
}

/**
 * Upload one patient_list_items change. Returns when it is done or skipped. Throws
 * {@link UploadRetryError} when it must be sent again (the connector then keeps the batch), and
 * {@link UploadRefusedError} when the server refused it for good: the connector drops it from
 * the queue and lists it in the sync sheet, as for every other table. A thrown refusal can't be
 * overlooked by a caller, which a returned 'drop' was.
 */
export async function uploadListItemChange(
  change: ListItemChange,
  deps: ListItemUploadDeps,
): Promise<'done' | 'skip'> {
  const log = deps.log ?? console;
  const { op, id } = change;

  let localRow: { patient_id?: unknown } | null = null;
  if (op === 'PATCH') {
    try {
      localRow = await deps.loadLocalRow(id);
    } catch {
      throw new UploadRetryError(`list item ${id}: local row could not be read`);
    }
  }

  const plan = buildListItemRequest(op, id, change.opData, localRow);
  if (plan.kind === 'skip') {
    log.log(`⏭️ list item ${op} ${id} skipped: ${plan.reason}`);
    return 'skip';
  }

  const { request, patientId } = plan;
  let response: Awaited<ReturnType<ListItemUploadDeps['fetch']>>;
  try {
    response = await deps.fetch(deps.apiUrl(request.path), {
      method: request.method,
      headers: deps.headers,
      body: JSON.stringify(request.body),
    });
  } catch {
    throw new UploadRetryError(`list item ${op} ${id}: network error`);
  }
  const { status } = response;

  const key = `${change.clientId ?? ''}:${op}:${id}`;
  const attempt = status === 404 ? (deps.notFoundAttempts.get(key) ?? 0) + 1 : 0;
  const outcome = classifyListItemResponse(status, {
    patientPending: deps.isPatientPending(patientId),
    attempt,
  });

  if (outcome === 'retry') {
    if (status === 404) deps.notFoundAttempts.set(key, attempt);
    throw new UploadRetryError(`list item ${op} ${id}: ${status}, will retry`, status);
  }
  deps.notFoundAttempts.delete(key);
  if (outcome === 'drop') {
    log.warn(`⚠️ list item ${op} ${id} refused by the server (${status}); dropped`);
    // The server's sentence is for the person (the sync sheet); it is never logged.
    const answer = await response.json?.().catch(() => null);
    throw new UploadRefusedError(`list item ${op} ${id}: refused (${status})`, status, serverMessageFromJson(answer, status));
  }
  log.log(`✅ list item ${op} ${id} synced (${request.method} ${status})`);
  return 'done';
}
