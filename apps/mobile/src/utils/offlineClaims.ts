// apps/mobile/src/utils/offlineClaims.ts
//
// One offline queue with conflict handling for "claims": something a person takes while the
// phone may be offline, which someone else may take first (My cases Q28). Two use it:
//
//   lead          taking the lead on a patient (care team). The claim travels in PowerSync's own
//                 upload queue (a patient_care_team row); the server answers `{ conflict: true }`
//                 when another clinician took the lead meanwhile and records a care team conflict.
//   call_answer   "I can take it" on a case's open call. Sent at once when online; offline it waits
//                 in `offline_queue` (operation CALL_ANSWER_OPERATION, this feature's rows only)
//                 and goes out with `answeredAt` (the tap) when the phone is back online. The
//                 server answers `{ outcome: 'taken', takenByName }` when the gap was filled first.
//
// Both read the server's answer with `readClaimAnswer`, and both tell the person afterwards with
// `lostClaimText` (services/offlineClaims.ts raises the notice). The queue rules are the shared
// `drainQueue` (telegramQueueDrain.ts): no answer / 408 / 429 / 5xx = retry later, in order;
// a 401 also waits (the session is checked elsewhere); any other refusal is said and dropped.
// Later offline features add a ClaimKind and an answer reader here instead of a new queue.
//
// Pure: the database, the send and the notice come in as deps. Tests: __tests__/offlineClaims.test.ts.

import { drainQueue, queueFailureKind, type QueueDrainSummary, type QueueSendResult } from './telegramQueueDrain';
import { missionAnswerText, refusalTitle } from './myCases/notOnMission';

export type ClaimKind = 'lead' | 'call_answer';

export const CALL_ANSWER_OPERATION = 'answer_case_call';

/** What the server's answer to a claim means for the person. */
export type ClaimAnswer =
  | { kind: 'won' }
  /** Someone else took it first; the claim is over and the person is told. */
  | { kind: 'lost'; takenByName: string | null }
  /** Refused for another reason (not allowed, gone): said once, not sent again. */
  | { kind: 'refused'; message: string }
  /** No usable answer: keep it and send it again later. */
  | { kind: 'retry'; message: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * The answer to a claim: `status` from the HTTP answer (0 = no connection), `body` its JSON.
 * - lead: 2xx with `conflict: true` = lost (both claimed; the server keeps a conflict record).
 * - call_answer: 2xx with `outcome: 'taken'` = lost; 409 with `code: 'taken'` = lost too (an
 *   answer sent without `answeredAt`).
 */
export function readClaimAnswer(kind: ClaimKind, status: number, body: unknown): ClaimAnswer {
  const b = isObj(body) ? body : {};
  if (status >= 200 && status < 300) {
    if (kind === 'lead' && b.conflict === true) return { kind: 'lost', takenByName: null };
    if (kind === 'call_answer' && b.outcome === 'taken') return { kind: 'lost', takenByName: str(b.takenByName) };
    return { kind: 'won' };
  }
  // 404 Mission Not Found = not on this mission any more: refused (told once, dropped, no retry).
  const message = missionAnswerText(status, str(b.error)) ?? (status === 0 ? 'No connection to the server.' : `The server refused it (${status}).`);
  if (status === 401) return { kind: 'retry', message };
  if (kind === 'call_answer' && status === 409 && b.code === 'taken') return { kind: 'lost', takenByName: str(b.takenByName) };
  return queueFailureKind(status) === 'retry' ? { kind: 'retry', message } : { kind: 'refused', message };
}

export interface ClaimNotice {
  kind: ClaimKind;
  /** The patient (lead) or the call (call_answer). */
  recordId: string;
  title: string;
  text: string;
}

/** What the person is told when a claim made offline was lost. */
export function lostClaimText(kind: ClaimKind, what: string, takenByName: string | null): Omit<ClaimNotice, 'recordId'> {
  if (kind === 'lead') {
    return {
      kind,
      title: 'Someone else also took the lead',
      text: `Another clinician took the lead on ${what || 'this patient'} while your change was on its way. The care team shows a conflict until it is settled.`,
    };
  }
  return {
    kind,
    title: 'Someone else took it first',
    text: `${takenByName ? `${takenByName} took` : 'Someone else took'} ${what || 'the place'} before your answer arrived. You were not put on the case.`,
  };
}

/** What the person is told when a queued claim was refused for another reason. */
export function refusedClaimText(kind: ClaimKind, what: string, message: string): Omit<ClaimNotice, 'recordId'> {
  return {
    kind,
    title: refusalTitle(message, kind === 'lead' ? 'Lead not taken' : 'Answer not sent'),
    text: `${what ? `${what}: ` : ''}${message}`,
  };
}

// ─── The queue (offline_queue rows of one claim kind) ───────────────────────────────────────

export interface ClaimQueueDb {
  query: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
  execute: (sql: string, params?: unknown[]) => Promise<unknown>;
}

/** What a queued claim keeps: when it was made and the words to tell the person. */
export interface QueuedClaim {
  id: string;
  recordId: string;
  claimedAt: string;
  /** "the anesthesia place on Hip repair (AB), Tue 29 Dec": used in the notice. */
  what: string;
}

export interface ClaimQueueDeps {
  db: ClaimQueueDb;
  table: string;
  kind: ClaimKind;
  operation: string;
  /** The `table_name` the rows carry (what is claimed, for the unsent count). */
  tableName: string;
  /** Sends one claim; `claimedAt` is set for a queued one. */
  send: (recordId: string, claimedAt: string | null) => Promise<{ status: number; body: unknown }>;
  /** Tells the person about a lost or refused claim. */
  notify: (notice: ClaimNotice) => void;
  now?: () => Date;
  newId?: () => string;
}

interface Row {
  id: string;
  record_id: string | null;
  data: string | null;
  error?: string | null;
}

const defaultId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function parseQueuedClaim(row: Row): QueuedClaim | null {
  if (!row.record_id || !row.data) return null;
  try {
    const v = JSON.parse(row.data);
    if (isObj(v) && typeof v.claimedAt === 'string') return { id: row.id, recordId: row.record_id, claimedAt: v.claimedAt, what: typeof v.what === 'string' ? v.what : '' };
  } catch {
    // fall through
  }
  return null;
}

async function enqueue(deps: ClaimQueueDeps, recordId: string, claimedAt: string, what: string): Promise<string> {
  const id = `queue-${deps.operation}-${(deps.newId ?? defaultId)()}`;
  await deps.db.execute(
    `INSERT INTO ${deps.table} (id, operation, table_name, record_id, data, retry_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, deps.operation, deps.tableName, recordId, JSON.stringify({ claimedAt, what }), 0, claimedAt],
  );
  return id;
}

/** Is a claim for this record already waiting (so a second tap doesn't queue it twice)? */
export async function claimWaiting(deps: Pick<ClaimQueueDeps, 'db' | 'table' | 'operation'>, recordId: string): Promise<boolean> {
  const rows = await deps.db.query<{ id: string }>(`SELECT id FROM ${deps.table} WHERE operation = ? AND record_id = ? LIMIT 1`, [deps.operation, recordId]);
  return rows.length > 0;
}

export type ClaimOutcome = { kind: 'won' } | { kind: 'lost'; takenByName: string | null } | { kind: 'refused'; message: string } | { kind: 'queued' };

/**
 * Claim now: send it, or queue it when the server can't be reached (the tap's time goes with it
 * later). A lost or refused claim answered now is returned, not notified: the screen says it.
 */
export async function claimNowOrQueue(deps: ClaimQueueDeps, recordId: string, what: string): Promise<ClaimOutcome> {
  const claimedAt = (deps.now ?? (() => new Date()))().toISOString();
  if (await claimWaiting(deps, recordId)) return { kind: 'queued' };
  let answer: ClaimAnswer;
  try {
    const res = await deps.send(recordId, null);
    answer = readClaimAnswer(deps.kind, res.status, res.body);
  } catch (err) {
    answer = { kind: 'retry', message: err instanceof Error ? err.message : String(err) };
  }
  if (answer.kind === 'retry') {
    await enqueue(deps, recordId, claimedAt, what);
    return { kind: 'queued' };
  }
  return answer;
}

export interface ClaimDrainSummary extends QueueDrainSummary {
  won: number;
  lost: number;
}

/** Sends this kind's queued claims, oldest first; lost and refused ones are told and dropped. */
export async function drainClaims(deps: ClaimQueueDeps): Promise<ClaimDrainSummary> {
  const rows = await deps.db.query<Row>(
    `SELECT id, record_id, data, error FROM ${deps.table} WHERE operation = ? ORDER BY created_at ASC`,
    [deps.operation],
  );
  const remove = (id: string) => deps.db.execute(`DELETE FROM ${deps.table} WHERE id = ? AND operation = ?`, [id, deps.operation]);
  const byId = new Map(rows.map((r) => [r.id, parseQueuedClaim(r)]));
  let won = 0;
  let lost = 0;
  const summary = await drainQueue(rows, {
    send: async (row): Promise<QueueSendResult> => {
      const claim = byId.get(row.id);
      if (!claim) return { ok: false, status: 400, message: 'The queued answer is incomplete.' };
      const res = await deps.send(claim.recordId, claim.claimedAt);
      const answer = readClaimAnswer(deps.kind, res.status, res.body);
      if (answer.kind === 'won') {
        won += 1;
        return { ok: true };
      }
      if (answer.kind === 'lost') {
        lost += 1;
        deps.notify({ recordId: claim.recordId, ...lostClaimText(deps.kind, claim.what, answer.takenByName) });
        return { ok: true }; // over: the row goes
      }
      if (answer.kind === 'retry') return { ok: false, status: 0, message: answer.message };
      return { ok: false, status: 400, message: answer.message };
    },
    remove: async (id) => {
      await remove(id);
    },
    markRefused: async (id, message) => {
      const claim = byId.get(id);
      deps.notify({ recordId: claim?.recordId ?? id, ...refusedClaimText(deps.kind, claim?.what ?? '', message) });
      await remove(id);
    },
    countRetry: async (id) => {
      await deps.db
        .execute(`UPDATE ${deps.table} SET retry_count = retry_count + 1, attempted_at = ? WHERE id = ? AND operation = ?`, [
          (deps.now ?? (() => new Date()))().toISOString(),
          id,
          deps.operation,
        ])
        .catch(() => undefined);
    },
  });
  return { ...summary, won, lost };
}
