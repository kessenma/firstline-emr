// The sync SDK's WebSocket stream must give up on a connection that closes while it is still
// opening. With @powersync/shared-internals 1.1.1 as published it waited forever: the SDK's
// retry loop stopped, the phone never synced again until the app was relaunched, and the next
// sign-in on the same database never started syncing (IOS3). The fix is the upstream one
// (1.5.0), applied through patches/@powersync__shared-internals@1.1.1.patch. This runs the
// installed SDK code with a stand-in WebSocket, so it fails again if the fix goes missing.
import fs from 'fs';
import path from 'path';

function installedWebSocketSupport(): any {
  const reactNative = fs.realpathSync(
    path.join(__dirname, '../../../../node_modules/@powersync/react-native'),
  );
  const file = path.join(reactNative, '..', 'shared-internals', 'dist', 'websockets.mjs');
  return require(file).WebSocketSupport;
}

/** A WebSocket that never opens: it only ever fires `close` (iOS) or nothing (Android). */
class StandInSocket {
  binaryType = '';
  closed = false;
  private listeners = new Map<string, Array<(e: any) => void>>();
  addEventListener(type: string, cb: (e: any) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), cb]);
  }
  removeEventListener(type: string, cb: (e: any) => void) {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((l) => l !== cb));
  }
  fire(type: string) {
    for (const cb of this.listeners.get(type) ?? []) cb({});
  }
  close() {
    this.closed = true;
  }
  send() {}
}

class SimpleQueue {
  private waiting: ((v: unknown) => void) | null = null;
  private pending: unknown[] = [];
  constructor(_options: unknown) {}
  get countOutstandingEvents() {
    return this.pending.length;
  }
  notify(value: unknown) {
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      w(value);
    } else this.pending.push(value);
  }
  waitForEvent() {
    if (this.pending.length) return Promise.resolve(this.pending.shift());
    return new Promise((resolve) => (this.waiting = resolve));
  }
}

class AbortOperation extends Error {}

function openStream(socket: StandInSocket, abortSignal: AbortSignal) {
  const WebSocketSupport = installedWebSocketSupport();
  const support = new WebSocketSupport({
    LogLevels: { trace: 0, debug: 1, info: 2, warn: 3, error: 4 },
    EventQueue: SimpleQueue,
    AbortOperation,
  });
  const remote = {
    logger: { log: jest.fn() },
    createSocket: () => socket,
    invalidateCredentials: jest.fn(),
  };
  return support.webSocketSyncStream({
    remote,
    buffered: true,
    abortSignal,
    requestPayload: {},
    request: {
      url: 'ws://sync.example.org/sync/stream',
      headers: { Authorization: 'Token test' },
      userAgent: 'test',
      path: '/sync/stream',
    },
  });
}

/** Settles within `ms` of fake time, or reports that it is still pending. */
async function outcomeAfter(promise: Promise<unknown>, ms: number): Promise<string> {
  let outcome = 'pending';
  promise.then(
    () => (outcome = 'resolved'),
    (e: Error) => (outcome = `rejected: ${e.message}`),
  );
  await jest.advanceTimersByTimeAsync(ms);
  return outcome;
}

describe('sync SDK: a WebSocket that closes while opening', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('fails at once when the socket only reports close (React Native iOS)', async () => {
    const socket = new StandInSocket();
    const stream = openStream(socket, new AbortController().signal);
    socket.fire('close');
    expect(await outcomeAfter(stream, 10)).toBe('rejected: WebSocket connection closed while opening');
  });

  it('fails after the 30 s silence check when the socket reports nothing (Android)', async () => {
    const socket = new StandInSocket();
    const stream = openStream(socket, new AbortController().signal);
    expect(await outcomeAfter(stream, 29_000)).toBe('pending');
    expect(await outcomeAfter(stream, 2_000)).toBe(
      'rejected: WebSocket connection closed while opening',
    );
    expect(socket.closed).toBe(true);
  });

  it('fails when sync is stopped while the socket is still opening (sign-out)', async () => {
    const socket = new StandInSocket();
    const controller = new AbortController();
    const stream = openStream(socket, controller.signal);
    controller.abort();
    expect(await outcomeAfter(stream, 10)).toMatch(/^rejected/);
  });
});
