// The phone's record of chart opens: sent at once, queued offline, sent later with the time
// the chart was opened, only this feature's queue rows touched.
import {
  CHART_OPEN_OPERATION,
  drainChartOpens,
  parseQueuedOpen,
  recordChartOpen,
  type ChartOpenDeps,
} from '../chartOpenRecord';

type Row = Record<string, any>;

/** A tiny offline_queue: understands the statements the module sends. */
function fakeDb(initial: Row[] = []) {
  const rows: Row[] = initial.map(r => ({ ...r }));
  return {
    rows,
    query: async <T,>(sql: string, params: unknown[] = []): Promise<T[]> => {
      expect(sql).toMatch(/WHERE operation = \?/);
      return rows
        .filter(r => r.operation === params[0])
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))) as T[];
    },
    execute: async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('INSERT')) {
        const [id, operation, table_name, record_id, data, retry_count, created_at] = params;
        rows.push({ id, operation, table_name, record_id, data, retry_count, created_at });
      } else if (sql.startsWith('DELETE')) {
        expect(sql).toMatch(/AND operation = \?/);
        const i = rows.findIndex(r => r.id === params[0] && r.operation === params[1]);
        if (i >= 0) rows.splice(i, 1);
      } else if (sql.startsWith('UPDATE')) {
        expect(sql).toMatch(/AND operation = \?/);
        const r = rows.find(x => x.id === params[1] && x.operation === params[2]);
        if (r) r.retry_count += 1;
      }
      return undefined;
    },
  };
}

const P = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-21T10:00:00.000Z');

function deps(db: ReturnType<typeof fakeDb>, send: ChartOpenDeps['send']): ChartOpenDeps {
  let n = 0;
  return { db, table: 'offline_queue', send, now: () => NOW, newId: () => `id${++n}` };
}

describe('chart open record', () => {
  it('sends an open at once when the server answers', async () => {
    const db = fakeDb();
    const send = jest.fn().mockResolvedValue({ ok: true });
    expect(await recordChartOpen(deps(db, send), P)).toBe('sent');
    expect(send).toHaveBeenCalledWith(P, {
      action: 'open',
      occurredAt: NOW.toISOString(),
      clientEventId: 'open-id1',
    });
    expect(db.rows).toHaveLength(0);
  });

  it('queues the open when the phone is offline or the session expired', async () => {
    const db = fakeDb();
    const offline = jest.fn().mockResolvedValue({ ok: false, status: 0, message: 'Network request failed' });
    expect(await recordChartOpen(deps(db, offline), P)).toBe('queued');
    const expired = jest.fn().mockResolvedValue({ ok: false, status: 401, message: 'Unauthorized' });
    expect(await recordChartOpen(deps(db, expired), P)).toBe('queued');
    const thrown = jest.fn().mockRejectedValue(new Error('boom'));
    expect(await recordChartOpen(deps(db, thrown), P)).toBe('queued');
    expect(db.rows).toHaveLength(3);
    expect(db.rows.every(r => r.operation === CHART_OPEN_OPERATION && r.record_id === P)).toBe(true);
    expect(parseQueuedOpen(db.rows[0].data)?.occurredAt).toBe(NOW.toISOString());
  });

  it('drops an open the server refuses (a patient that is gone)', async () => {
    const db = fakeDb();
    const gone = jest.fn().mockResolvedValue({ ok: false, status: 404, message: 'Patient Not Found' });
    expect(await recordChartOpen(deps(db, gone), P)).toBe('dropped');
    expect(db.rows).toHaveLength(0);
  });

  it('drains only its own rows, oldest first, with the time the chart was opened', async () => {
    const other = { id: 'tg-1', operation: 'send_telegram_message', record_id: 'chat', data: '{}', created_at: '2026-12-20T00:00:00Z', retry_count: 0 };
    const db = fakeDb([
      other,
      { id: 'o2', operation: CHART_OPEN_OPERATION, record_id: P, data: JSON.stringify({ action: 'open', occurredAt: '2026-12-21T08:00:00.000Z', clientEventId: 'open-b' }), created_at: '2026-12-21T08:00:00.000Z', retry_count: 0 },
      { id: 'o1', operation: CHART_OPEN_OPERATION, record_id: P, data: JSON.stringify({ action: 'open', occurredAt: '2026-12-21T07:00:00.000Z', clientEventId: 'open-a' }), created_at: '2026-12-21T07:00:00.000Z', retry_count: 0 },
    ]);
    const send = jest.fn().mockResolvedValue({ ok: true });
    const summary = await drainChartOpens(deps(db, send));
    expect(summary.sent).toBe(2);
    expect(send.mock.calls.map(c => c[1].clientEventId)).toEqual(['open-a', 'open-b']);
    expect(send.mock.calls[0][1].occurredAt).toBe('2026-12-21T07:00:00.000Z');
    // The Telegram row is untouched.
    expect(db.rows).toEqual([other]);
  });

  it('stops at the first open without an answer and keeps the rest in order', async () => {
    const db = fakeDb([
      { id: 'o1', operation: CHART_OPEN_OPERATION, record_id: P, data: JSON.stringify({ action: 'open', occurredAt: 'a', clientEventId: 'open-a' }), created_at: '1', retry_count: 0 },
      { id: 'o2', operation: CHART_OPEN_OPERATION, record_id: P, data: JSON.stringify({ action: 'open', occurredAt: 'b', clientEventId: 'open-b' }), created_at: '2', retry_count: 0 },
    ]);
    const send = jest.fn().mockResolvedValue({ ok: false, status: 503, message: 'later' });
    const summary = await drainChartOpens(deps(db, send));
    expect(summary).toMatchObject({ sent: 0, stoppedEarly: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(db.rows.map(r => r.id)).toEqual(['o1', 'o2']);
    expect(db.rows[0].retry_count).toBe(1);
  });

  it('drops refused and broken rows instead of keeping them', async () => {
    const db = fakeDb([
      { id: 'bad', operation: CHART_OPEN_OPERATION, record_id: P, data: 'not json', created_at: '1', retry_count: 0 },
      { id: 'gone', operation: CHART_OPEN_OPERATION, record_id: P, data: JSON.stringify({ action: 'open', occurredAt: 'a', clientEventId: 'open-a' }), created_at: '2', retry_count: 0 },
    ]);
    const send = jest.fn().mockResolvedValue({ ok: false, status: 404, message: 'Patient Not Found' });
    const summary = await drainChartOpens(deps(db, send));
    expect(summary.refused).toBe(2);
    expect(db.rows).toHaveLength(0);
  });
});
