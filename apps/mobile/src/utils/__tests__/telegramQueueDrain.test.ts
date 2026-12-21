import {
  drainQueue,
  queueFailureKind,
  refusedQueueSummary,
  type QueueSendResult,
} from '../telegramQueueDrain';

function deps(answers: Record<string, QueueSendResult | Error>) {
  const log: string[] = [];
  return {
    log,
    deps: {
      send: async (item: { id: string }) => {
        log.push(`send ${item.id}`);
        const a = answers[item.id];
        if (a instanceof Error) throw a;
        return a;
      },
      remove: async (id: string) => void log.push(`remove ${id}`),
      markRefused: async (id: string, message: string) => void log.push(`refused ${id}: ${message}`),
      countRetry: async (id: string) => void log.push(`retry ${id}`),
    },
  };
}

const ok: QueueSendResult = { ok: true };

describe('queueFailureKind', () => {
  it('tries again after no answer, a timeout, rate limiting or a server error', () => {
    for (const status of [0, 408, 429, 500, 502, 503]) expect(queueFailureKind(status)).toBe('retry');
  });
  it('counts other 4xx answers as refused', () => {
    for (const status of [400, 403, 404, 409, 413]) expect(queueFailureKind(status)).toBe('refused');
  });
});

describe('drainQueue', () => {
  it('sends in order and removes what was sent', async () => {
    const { deps: d, log } = deps({ a: ok, b: ok });
    expect(await drainQueue([{ id: 'a' }, { id: 'b' }], d)).toEqual({ sent: 2, refused: 0, stoppedEarly: false });
    expect(log).toEqual(['send a', 'remove a', 'send b', 'remove b']);
  });

  it('marks a refused item and carries on with the next one', async () => {
    const { deps: d, log } = deps({
      a: { ok: false, status: 403, message: 'Not available in the demo' },
      b: ok,
    });
    expect(await drainQueue([{ id: 'a' }, { id: 'b' }], d)).toEqual({ sent: 1, refused: 1, stoppedEarly: false });
    expect(log).toEqual(['send a', 'refused a: Not available in the demo', 'send b', 'remove b']);
  });

  it('stops at a send without a usable answer and leaves the rest in order', async () => {
    const { deps: d, log } = deps({ a: ok, b: { ok: false, status: 503, message: 'x' }, c: ok });
    expect(await drainQueue([{ id: 'a' }, { id: 'b' }, { id: 'c' }], d)).toEqual({
      sent: 1,
      refused: 0,
      stoppedEarly: true,
    });
    expect(log).toEqual(['send a', 'remove a', 'send b', 'retry b']);
  });

  it('treats a thrown error as no answer', async () => {
    const { deps: d, log } = deps({ a: new TypeError('Network request failed') });
    expect((await drainQueue([{ id: 'a' }], d)).stoppedEarly).toBe(true);
    expect(log).toEqual(['send a', 'retry a']);
  });

  it('skips items refused earlier', async () => {
    const { deps: d, log } = deps({ b: ok });
    await drainQueue([{ id: 'a', error: 'Chat not found' }, { id: 'b', error: null }], d);
    expect(log).toEqual(['send b', 'remove b']);
  });
});

describe('refusedQueueSummary', () => {
  it('says how many were refused and why', () => {
    expect(refusedQueueSummary([{ id: 'a' }])).toBeNull();
    expect(refusedQueueSummary([{ id: 'a', error: 'Chat not found' }, { id: 'b' }])).toBe(
      "1 queued item couldn't be sent: Chat not found",
    );
    expect(refusedQueueSummary([{ id: 'a', error: 'x' }, { id: 'b', error: 'y' }])).toBe(
      "2 queued items couldn't be sent: x",
    );
  });
});
