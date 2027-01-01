// A tapped notification waits until the app can open it, then opens once (notification taps
// D8, Phase 3 edge cases): before sign-in, while a call screen is up, newest wins, old taps
// drop, the same tap twice opens once.

import { createPushTapQueue, PUSH_TAP_TTL_MS, type PushTap } from '../pushTapQueue';

const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup() {
  let clock = 1_000_000;
  const route = jest.fn();
  const queue = createPushTapQueue({ route, now: () => clock });
  const tap = (id: string, at = clock, data: Record<string, string> = { type: 'alert' }): PushTap => ({
    id,
    data,
    at,
    source: 'push',
  });
  return { queue, route, tap, advance: (ms: number) => (clock += ms), now: () => clock };
}

describe('push tap queue', () => {
  it('a tap before sign-in waits, then opens once when the app is ready', async () => {
    const { queue, route, tap } = setup();
    expect(queue.receive(tap('a'))).toBe('held');
    await flush();
    expect(route).not.toHaveBeenCalled();

    queue.setReady(true);
    await flush();
    expect(route).toHaveBeenCalledTimes(1);
    expect(route.mock.calls[0][0].id).toBe('a');

    // Signing out and in again opens nothing more.
    queue.setReady(false);
    queue.setReady(true);
    await flush();
    expect(route).toHaveBeenCalledTimes(1);
  });

  it('opens at once when the app is ready', async () => {
    const { queue, route, tap } = setup();
    queue.setReady(true);
    expect(queue.receive(tap('a'))).toBe('routed');
    await flush();
    expect(route).toHaveBeenCalledTimes(1);
  });

  it('several taps while waiting: only the newest opens', async () => {
    const { queue, route, tap, advance, now } = setup();
    queue.receive(tap('first', now()));
    advance(1000);
    queue.receive(tap('second', now()));
    queue.setReady(true);
    await flush();
    expect(route.mock.calls.map((c) => c[0].id)).toEqual(['second']);
  });

  it('a tap that waited in the native module and comes after a newer one is ignored', async () => {
    const { queue, route, tap, now } = setup();
    queue.receive(tap('newer', now()));
    expect(queue.receive(tap('older', now() - 5000))).toBe('older');
    queue.setReady(true);
    await flush();
    expect(route.mock.calls.map((c) => c[0].id)).toEqual(['newer']);
  });

  it('a tap that waited longer than 15 minutes is dropped', async () => {
    const { queue, route, tap, advance } = setup();
    queue.receive(tap('old'));
    advance(PUSH_TAP_TTL_MS + 1);
    queue.setReady(true);
    await flush();
    expect(route).not.toHaveBeenCalled();
    expect(queue.state().held).toBeNull();
  });

  it('the same tap reported twice opens once; the same id a while later opens again', async () => {
    const { queue, route, tap, advance } = setup();
    queue.setReady(true);
    queue.receive(tap('same'));
    expect(queue.receive(tap('same'))).toBe('duplicate');
    await flush();
    expect(route).toHaveBeenCalledTimes(1);
    // A daily local reminder keeps its id: the next day's tap opens.
    advance(2 * 60 * 1000);
    expect(queue.receive(tap('same'))).toBe('routed');
    await flush();
    expect(route).toHaveBeenCalledTimes(2);
  });

  it('taps without an id are never taken for duplicates', async () => {
    const { queue, route, now } = setup();
    queue.setReady(true);
    queue.receive({ data: {}, at: now(), source: 'local' });
    queue.receive({ data: {}, at: now(), source: 'local' });
    await flush();
    expect(route).toHaveBeenCalledTimes(2);
  });

  describe('call screen: the call wins', () => {
    it('a tap while a call screen is up waits, and opens once it closes', async () => {
      const { queue, route, tap } = setup();
      queue.setReady(true);
      queue.setCallOpen(true);
      expect(queue.receive(tap('during-call'))).toBe('held');
      await flush();
      expect(route).not.toHaveBeenCalled();
      queue.setCallOpen(false);
      await flush();
      expect(route).toHaveBeenCalledTimes(1);
    });

    it('a call that opens while signed out still holds the tap after sign-in', async () => {
      const { queue, route, tap } = setup();
      queue.receive(tap('a'));
      queue.setCallOpen(true);
      queue.setReady(true);
      await flush();
      expect(route).not.toHaveBeenCalled();
      queue.setCallOpen(false);
      await flush();
      expect(route).toHaveBeenCalledTimes(1);
    });

    it('a call that lasted longer than 15 minutes drops the tap', async () => {
      const { queue, route, tap, advance } = setup();
      queue.setReady(true);
      queue.setCallOpen(true);
      queue.receive(tap('a'));
      advance(PUSH_TAP_TTL_MS + 1);
      queue.setCallOpen(false);
      await flush();
      expect(route).not.toHaveBeenCalled();
    });
  });

  it('a failing route does not break the queue', async () => {
    const route = jest.fn().mockRejectedValueOnce(new Error('boom'));
    const queue = createPushTapQueue({ route });
    queue.setReady(true);
    queue.receive({ id: 'x', data: {}, at: Date.now(), source: 'push' });
    queue.receive({ id: 'y', data: {}, at: Date.now() + 1, source: 'push' });
    await flush();
    expect(route).toHaveBeenCalledTimes(2);
  });
});
