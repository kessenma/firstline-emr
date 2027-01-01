// Push taps reach JS through the native NotificationTaps module (notification taps D8):
// taps from the moment JS listens arrive as events, the ones that came before (a cold start)
// come from drain, and nothing is handed on after unsubscribing.

import { createNotificationTaps, NOTIFICATION_TAP_EVENT, type NativeNotificationTap } from '../NotificationTaps';

function fakeNative(waiting: NativeNotificationTap[] = []) {
  const listeners = new Map<string, Set<(tap: NativeNotificationTap) => void>>();
  let queue = [...waiting];
  const module = {
    drain: jest.fn(async () => {
      const taps = queue;
      queue = [];
      return taps;
    }),
  };
  const emitter = {
    addListener: jest.fn((event: string, listener: (tap: NativeNotificationTap) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
      return { remove: () => listeners.get(event)!.delete(listener) };
    }),
  };
  return {
    module,
    emitter,
    /** The module sends a tap as an event (JS is listening). */
    send: (tap: NativeNotificationTap) => listeners.get(NOTIFICATION_TAP_EVENT)?.forEach((l) => l(tap)),
    /** A tap arrives while JS isn't listening yet: the module keeps it. */
    keep: (tap: NativeNotificationTap) => queue.push(tap),
    listenerCount: () => listeners.get(NOTIFICATION_TAP_EVENT)?.size ?? 0,
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

const tap = (id: string, at = 1): NativeNotificationTap => ({
  id,
  title: 'T',
  body: 'B',
  data: { type: 'alert', notificationId: id },
  action: 'com.apple.UNNotificationDefaultActionIdentifier',
  at,
});

describe('NotificationTaps wrapper', () => {
  it('hands on the taps that waited for JS (cold start), oldest first, after listening', async () => {
    const native = fakeNative([tap('a', 1), tap('b', 2)]);
    const taps = createNotificationTaps(native.module, () => native.emitter);
    const got: string[] = [];
    taps.subscribe((t) => got.push(t.id!));
    expect(native.emitter.addListener).toHaveBeenCalledWith(NOTIFICATION_TAP_EVENT, expect.any(Function));
    // The listener is attached before the module is asked for what waited.
    expect(native.emitter.addListener.mock.invocationCallOrder[0]).toBeLessThan(native.module.drain.mock.invocationCallOrder[0]);
    await flush();
    expect(got).toEqual(['a', 'b']);
  });

  it('hands on live taps as events, and drains the store only once', async () => {
    const native = fakeNative([tap('cold')]);
    const taps = createNotificationTaps(native.module, () => native.emitter);
    const got: string[] = [];
    taps.subscribe((t) => got.push(t.id!));
    await flush();
    native.send(tap('warm'));
    expect(got).toEqual(['cold', 'warm']);
    expect(native.module.drain).toHaveBeenCalledTimes(1);
  });

  it('a tap kept between listening and draining is not lost', async () => {
    const native = fakeNative();
    const taps = createNotificationTaps(native.module, () => native.emitter);
    const got: string[] = [];
    native.keep(tap('in-between'));
    taps.subscribe((t) => got.push(t.id!));
    await flush();
    expect(got).toEqual(['in-between']);
  });

  it('nothing after unsubscribing, including taps the drain answers late', async () => {
    const native = fakeNative([tap('late')]);
    const taps = createNotificationTaps(native.module, () => native.emitter);
    const got: string[] = [];
    const off = taps.subscribe((t) => got.push(t.id!));
    off();
    await flush();
    native.send(tap('after'));
    expect(got).toEqual([]);
    expect(native.listenerCount()).toBe(0);
  });

  it('a failing handler does not stop the next tap', async () => {
    const native = fakeNative();
    const taps = createNotificationTaps(native.module, () => native.emitter);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const got: string[] = [];
    taps.subscribe((t) => {
      if (t.id === 'bad') throw new Error('boom');
      got.push(t.id!);
    });
    native.send(tap('bad'));
    native.send(tap('good'));
    expect(got).toEqual(['good']);
    warn.mockRestore();
  });

  it('a failed drain is logged, not thrown', async () => {
    const native = fakeNative();
    native.module.drain.mockRejectedValueOnce(new Error('no module'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const taps = createNotificationTaps(native.module, () => native.emitter);
    expect(() => taps.subscribe(() => {})).not.toThrow();
    await flush();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('without the module (Android, older builds) subscribe does nothing', () => {
    const makeEmitter = jest.fn();
    const taps = createNotificationTaps(undefined, makeEmitter);
    expect(taps.isAvailable()).toBe(false);
    const off = taps.subscribe(() => {});
    expect(makeEmitter).not.toHaveBeenCalled();
    expect(() => off()).not.toThrow();
  });
});
