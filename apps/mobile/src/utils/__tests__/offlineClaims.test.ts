// Tests for the shared claim queue (utils/offlineClaims.ts, My cases Q28): the lead on a patient
// and "I can take it" on a case call read their answers the same way, queue offline, and tell
// the person once when a claim made offline was lost or refused.
import {
  CALL_ANSWER_OPERATION,
  claimNowOrQueue,
  drainClaims,
  lostClaimText,
  readClaimAnswer,
  type ClaimNotice,
  type ClaimQueueDeps,
} from '../offlineClaims';
import { NOT_ON_MISSION, isNotOnMission, missionAnswerText } from '../myCases/notOnMission';

describe('readClaimAnswer', () => {
  it('lead: a conflict answer means someone else also took the lead', () => {
    expect(readClaimAnswer('lead', 200, { conflict: true })).toEqual({ kind: 'lost', takenByName: null });
    expect(readClaimAnswer('lead', 201, { id: 'x' })).toEqual({ kind: 'won' });
  });

  it('call answer: taken (200 with answeredAt, or 409 without) is lost, with who took it', () => {
    expect(readClaimAnswer('call_answer', 200, { outcome: 'taken', assignment: null, takenByName: 'Dr Lina Farah' })).toEqual({ kind: 'lost', takenByName: 'Dr Lina Farah' });
    expect(readClaimAnswer('call_answer', 409, { code: 'taken', error: 'Taken' })).toEqual({ kind: 'lost', takenByName: null });
    expect(readClaimAnswer('call_answer', 200, { outcome: 'on' })).toEqual({ kind: 'won' });
  });

  it('no answer, 401, 408, 429 and 5xx wait; other refusals are said once', () => {
    for (const s of [0, 401, 408, 429, 500, 503]) expect(readClaimAnswer('call_answer', s, null).kind).toBe('retry');
    expect(readClaimAnswer('call_answer', 403, { error: 'Not allowed.' })).toEqual({ kind: 'refused', message: 'Not allowed.' });
  });

  it('404 Mission Not Found: not on this mission, refused with the plain sentence', () => {
    expect(readClaimAnswer('call_answer', 404, { error: 'Mission Not Found', code: 'not_found' })).toEqual({ kind: 'refused', message: NOT_ON_MISSION });
    expect(isNotOnMission(404, 'Mission Not Found')).toBe(true);
    expect(isNotOnMission(404, 'Case Not Found')).toBe(false);
    expect(missionAnswerText(403, 'Not allowed.')).toBe('Not allowed.');
  });

  it('words for a lost claim', () => {
    expect(lostClaimText('call_answer', 'the anesthesia place on Hip repair (AB)', 'Dr Lina Farah').text).toMatch(/^Dr Lina Farah took the anesthesia place on Hip repair \(AB\) before your answer arrived/);
    expect(lostClaimText('lead', 'patient AB', null).text).toMatch(/took the lead on patient AB/);
  });
});

/** An in-memory offline_queue. */
function fakeDb() {
  const rows: Array<{ id: string; operation: string; table_name: string; record_id: string; data: string; retry_count: number; created_at: string; error?: string | null }> = [];
  return {
    rows,
    query: async <T,>(sql: string, params: unknown[] = []): Promise<T[]> => {
      if (sql.includes('LIMIT 1')) return rows.filter((r) => r.operation === params[0] && r.record_id === params[1]).map((r) => ({ id: r.id })) as T[];
      return rows.filter((r) => r.operation === params[0]).sort((a, b) => a.created_at.localeCompare(b.created_at)) as unknown as T[];
    },
    execute: async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('INSERT')) {
        const [id, operation, table_name, record_id, data, retry_count, created_at] = params as [string, string, string, string, string, number, string];
        rows.push({ id, operation, table_name, record_id, data, retry_count, created_at });
      } else if (sql.startsWith('DELETE')) {
        const i = rows.findIndex((r) => r.id === params[0]);
        if (i >= 0) rows.splice(i, 1);
      } else if (sql.startsWith('UPDATE')) {
        const r = rows.find((x) => x.id === params[1]);
        if (r) r.retry_count += 1;
      }
      return undefined;
    },
  };
}

function deps(db: ReturnType<typeof fakeDb>, answers: Array<{ status: number; body: unknown }>, notices: ClaimNotice[], sent: Array<{ id: string; at: string | null }>): ClaimQueueDeps {
  let n = 0;
  return {
    db,
    table: 'offline_queue',
    kind: 'call_answer',
    operation: CALL_ANSWER_OPERATION,
    tableName: 'case_calls',
    send: async (id, at) => {
      sent.push({ id, at });
      return answers.shift() ?? { status: 0, body: null };
    },
    notify: (x) => notices.push(x),
    now: () => new Date('2026-12-28T09:15:00.000Z'),
    newId: () => `id${++n}`,
  };
}

describe('claim queue: an offline "I can take it" that wins and one that loses', () => {
  it('offline: queued with the tap time, once; back online it goes out with answeredAt and wins', async () => {
    const db = fakeDb();
    const notices: ClaimNotice[] = [];
    const sent: Array<{ id: string; at: string | null }> = [];
    const d = deps(db, [{ status: 0, body: null }], notices, sent);
    expect(await claimNowOrQueue(d, 'call-1', 'the surgeon place on Hip repair (AB)')).toEqual({ kind: 'queued' });
    expect(await claimNowOrQueue(d, 'call-1', 'again')).toEqual({ kind: 'queued' }); // a second tap: no second row
    expect(db.rows).toHaveLength(1);
    expect(JSON.parse(db.rows[0]!.data).claimedAt).toBe('2026-12-28T09:15:00.000Z');

    const online = deps(db, [{ status: 200, body: { outcome: 'on', assignment: {} } }], notices, sent);
    const s = await drainClaims(online);
    expect(s).toMatchObject({ sent: 1, won: 1, lost: 0, refused: 0 });
    expect(sent[sent.length - 1]).toEqual({ id: 'call-1', at: '2026-12-28T09:15:00.000Z' });
    expect(db.rows).toHaveLength(0);
    expect(notices).toHaveLength(0);
  });

  it('lost: the gap was filled meanwhile; the row goes and the person is told who took it', async () => {
    const db = fakeDb();
    const notices: ClaimNotice[] = [];
    const sent: Array<{ id: string; at: string | null }> = [];
    await claimNowOrQueue(deps(db, [{ status: 0, body: null }], notices, sent), 'call-2', 'the anesthesia place on Cleft lip repair (RN)');
    const s = await drainClaims(deps(db, [{ status: 200, body: { outcome: 'taken', assignment: null, takenByName: 'Dr Omar Saleh' } }], notices, sent));
    expect(s).toMatchObject({ lost: 1, won: 0 });
    expect(db.rows).toHaveLength(0);
    expect(notices).toEqual([expect.objectContaining({ kind: 'call_answer', recordId: 'call-2', title: 'Someone else took it first' })]);
    expect(notices[0]!.text).toMatch(/^Dr Omar Saleh took the anesthesia place on Cleft lip repair \(RN\)/);
  });

  it('still offline: the row stays and counts a retry; not a member: dropped and told', async () => {
    const db = fakeDb();
    const notices: ClaimNotice[] = [];
    const sent: Array<{ id: string; at: string | null }> = [];
    await claimNowOrQueue(deps(db, [{ status: 0, body: null }], notices, sent), 'call-3', 'x');
    expect(await drainClaims(deps(db, [{ status: 503, body: null }], notices, sent))).toMatchObject({ stoppedEarly: true });
    expect(db.rows[0]!.retry_count).toBe(1);
    await drainClaims(deps(db, [{ status: 404, body: { error: 'Mission Not Found' } }], notices, sent));
    expect(db.rows).toHaveLength(0);
    expect(notices[0]!.text).toContain(NOT_ON_MISSION);
  });

  it('online and in time: answered at once, nothing queued', async () => {
    const db = fakeDb();
    expect(await claimNowOrQueue(deps(db, [{ status: 200, body: { outcome: 'on' } }], [], []), 'call-4', 'x')).toEqual({ kind: 'won' });
    expect(db.rows).toHaveLength(0);
  });
});
