// apps/mobile/src/services/offlineClaims.ts
// The app's side of the shared claim queue (utils/offlineClaims.ts): the local database, the
// call answer route and the notices. "I can take it" on a case call goes through here: sent at
// once when online, queued offline and sent with `answeredAt` when the phone is back; if the gap
// was filled meanwhile the server answers "taken" and the person is told (contract: Round 2,
// Late call answers). The lead on a patient uses the same answer reader and notices from the
// upload connector (PowerSyncService.processCareTeamChange).
import { TABLES } from '../db/powerSyncSchema';
import {
  CALL_ANSWER_OPERATION,
  claimNowOrQueue,
  drainClaims,
  type ClaimDrainSummary,
  type ClaimOutcome,
  type ClaimQueueDb,
  type ClaimQueueDeps,
} from '../utils/offlineClaims';
import { apiClient } from './api';
import { TokenStorage } from './TokenStorage';
import { sessionEvents } from './sessionEvents';
import { claimEvents } from './offlineClaimEvents';

export { claimEvents };

/** POST /api/my-cases/calls/{callId}/answer, with the tap's time for a queued answer. */
async function sendCallAnswer(callId: string, answeredAt: string | null): Promise<{ status: number; body: unknown }> {
  const token = TokenStorage.getAuthToken();
  if (!token) return { status: 401, body: null };
  let res: Response;
  try {
    res = await fetch(`${apiClient.getBaseUrl()}/api/my-cases/calls/${callId}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(answeredAt ? { answeredAt } : {}),
    });
  } catch {
    return { status: 0, body: null };
  }
  if (res.status === 401) sessionEvents.emitUnauthorized();
  return { status: res.status, body: await res.json().catch(() => null) };
}

function callDeps(db: ClaimQueueDb): ClaimQueueDeps {
  return {
    db,
    table: TABLES.OFFLINE_QUEUE,
    kind: 'call_answer',
    operation: CALL_ANSWER_OPERATION,
    tableName: 'case_calls',
    send: sendCallAnswer,
    notify: (n) => claimEvents.notice(n),
  };
}

/** "I can take it": answered now, or queued until the phone is online. */
export async function answerCallOrQueue(db: ClaimQueueDb, callId: string, what: string): Promise<ClaimOutcome> {
  const out = await claimNowOrQueue(callDeps(db), callId, what);
  if (out.kind === 'queued') claimEvents.queued();
  return out;
}

let draining: Promise<ClaimDrainSummary> | null = null;

/** Sends the queued call answers; a second call while one runs waits for that one. */
export function drainQueuedClaims(db: ClaimQueueDb): Promise<ClaimDrainSummary> {
  if (!draining) {
    draining = drainClaims(callDeps(db)).finally(() => {
      draining = null;
    });
  }
  return draining;
}
