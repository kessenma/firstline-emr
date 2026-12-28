// apps/mobile/src/services/powersync/draftUpload.ts
// Upload of a planner's case-list drafts edited on the phone (My cases D4, D10; contract: Drafts
// and Publish). The phone keeps one row per mission and day in `case_list_drafts` and edits it
// offline; the upload connector sends the whole draft each time:
//
//   local INSERT / UPDATE → PowerSync PUT / PATCH → PUT  /my-cases/drafts
//                                                   { missionId, day, data, editedOn: 'phone',
//                                                     seenEditedAt }
//   local DELETE          → PowerSync DELETE      → POST /my-cases/drafts/discard { missionId, day }
//
// PATCH entries carry only the changed columns, so the draft is read from the local row at upload
// time (the newest version: two saves in one batch send the same, newest draft twice, which the
// server's field-by-field merge takes as one). `seenEditedAt` is the server's `edited_at` the
// phone last had before it edited (the local `case_draft_seen` table): the server keeps a change
// only in its stored draft when someone made it after that, so a change the planner took back on
// the phone isn't brought back by the merge.
//
// The route merges, so sending again is safe. Paths are relative to the server's `/api`.
// Logs carry the operation, the row id and the HTTP status only (no draft content).
import { UploadRetryError } from './uploadRoutes';
import { UploadRefusedError, serverMessageFrom, classifyUploadStatus } from './uploadOutcome';
import { missionAnswerText } from '../../utils/myCases/notOnMission';

export const DRAFTS_TABLE = 'case_list_drafts';
export const DRAFT_SEEN_TABLE = 'case_draft_seen';

export interface DraftLocalRow {
  mission_id?: unknown;
  day?: unknown;
  data?: unknown;
}

export type DraftUploadPlan =
  | { kind: 'request'; method: 'PUT' | 'POST'; path: string; body: Record<string, unknown> }
  | { kind: 'skip'; reason: string };

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

function draftJson(v: unknown): Record<string, unknown> | null {
  let parsed: unknown = v;
  if (typeof v === 'string') {
    try {
      parsed = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
}

/**
 * A CRUD entry for case_list_drafts → the request to send. `localRow` is the row as it is on the
 * phone now (null after a delete); `opData` is the entry's own data (a DELETE has none, so the
 * mission and day of a discarded draft come from the entry's `previous` values or the seen table).
 */
export function buildDraftRequest(
  op: string,
  input: { localRow: DraftLocalRow | null; opData?: Record<string, unknown> | null; seenEditedAt: string | null; discardOf?: { missionId: string | null; day: string } | null },
): DraftUploadPlan {
  if (op === 'DELETE') {
    const of = input.discardOf;
    if (!of) return { kind: 'skip', reason: 'discard of a draft whose day is unknown' };
    return { kind: 'request', method: 'POST', path: '/my-cases/drafts/discard', body: { missionId: of.missionId, day: of.day } };
  }
  if (op !== 'PUT' && op !== 'PATCH') return { kind: 'skip', reason: `unknown operation ${op}` };
  const row = input.localRow ?? input.opData ?? null;
  if (!row) return { kind: 'skip', reason: 'the draft is no longer on the phone' };
  const day = text(row.day)?.slice(0, 10) ?? null;
  const data = draftJson(row.data);
  if (!day || !data) return { kind: 'skip', reason: 'draft without a day or data' };
  return {
    kind: 'request',
    method: 'PUT',
    path: '/my-cases/drafts',
    body: {
      missionId: text(row.mission_id),
      day,
      data,
      editedOn: 'phone',
      ...(input.seenEditedAt ? { seenEditedAt: input.seenEditedAt } : {}),
    },
  };
}

export interface DraftUploadDeps {
  fetch: (url: string, init: RequestInit) => Promise<{ status: number; ok?: boolean; text: () => Promise<string> }>;
  apiUrl: (path: string) => string;
  headers: Record<string, string>;
}

/**
 * Sends one planned request. 2xx done; no answer, 401, 408, 429 and 5xx: sent again later
 * (UploadRetryError); any other 4xx (the person is no longer a planner, the draft is invalid):
 * refused for good (UploadRefusedError), dropped and listed in the sync sheet. The connector's
 * 5xx clock is not used here: a draft is small and the route idempotent, so retrying is cheap.
 */
export async function sendDraftRequest(what: string, plan: DraftUploadPlan, deps: DraftUploadDeps): Promise<'done' | 'skipped'> {
  if (plan.kind === 'skip') {
    console.log(`⏭️ ${what}: skipped (${plan.reason})`);
    return 'skipped';
  }
  let res: Awaited<ReturnType<DraftUploadDeps['fetch']>>;
  try {
    res = await deps.fetch(deps.apiUrl(plan.path), { method: plan.method, headers: deps.headers, body: JSON.stringify(plan.body) });
  } catch {
    throw new UploadRetryError(`${what}: network error`);
  }
  const kind = classifyUploadStatus(res.status);
  if (kind === 'done') return 'done';
  if (kind === 'retry' || kind === 'serverError') throw new UploadRetryError(`${what}: ${res.status}, will retry`, res.status);
  const body = await res.text().catch(() => '');
  // Not a member of the mission any more (404 Mission Not Found): dropped like any refusal, with
  // the plain sentence in the sync sheet's list.
  const message = serverMessageFrom(body, res.status);
  throw new UploadRefusedError(`${what}: refused (${res.status})`, res.status, missionAnswerText(res.status, message) ?? message);
}
