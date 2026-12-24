// apps/mobile/src/utils/__tests__/displayFormatsStore.test.ts
//
// The person's display formats on the phone (README D21), kept like the units: shown at once,
// kept on the phone (per user), sent when the server can be reached, and the synced row wins
// once it shows the change.
import {
  DisplayFormatsStore,
  formatsSettingsBody,
  type DisplayFormatsStoreDeps,
} from '../displayFormatsStore';

function rig(opts: { userId?: string | null; token?: string | null; status?: number; offline?: boolean } = {}) {
  const kv = new Map<string, string>();
  const sent: { url: string; body: unknown }[] = [];
  let now = 1000;
  let userId = opts.userId === undefined ? 'u1' : opts.userId;
  const deps: DisplayFormatsStoreDeps = {
    storage: {
      getString: (k) => kv.get(k),
      set: (k, v) => {
        kv.set(k, v);
      },
      remove: (k) => {
        kv.delete(k);
      },
    },
    getUserId: () => userId,
    getToken: async () => (opts.token === undefined ? 'tok' : opts.token),
    settingsUrl: (id) => `https://x.test/api/user-settings/${id}`,
    fetchImpl: async (url, init) => {
      if (opts.offline) throw new Error('offline');
      sent.push({ url, body: JSON.parse(init.body) });
      return { ok: (opts.status ?? 200) < 400, status: opts.status ?? 200 };
    },
    now: () => now,
  };
  const store = new DisplayFormatsStore(deps);
  return {
    store,
    kv,
    sent,
    tick: (ms: number) => {
      now += ms;
    },
    switchUser: (id: string | null) => {
      userId = id;
    },
    goOnline: () => {
      opts.offline = false;
    },
  };
}

describe('display formats on the phone', () => {
  it('starts at the defaults: decimal point, month by name, 24-hour clock', () => {
    const { store } = rig();
    expect(store.getSnapshot()).toEqual({ number: 'point', date: 'month', time: '24h' });
    expect(rig({ userId: null }).store.getSnapshot()).toEqual({ number: 'point', date: 'month', time: '24h' });
  });

  it('a change shows at once and is sent with the settings route', async () => {
    const { store, sent } = rig();
    const seen: unknown[] = [];
    store.subscribe(() => seen.push(store.getSnapshot()));
    expect(await store.set({ number: 'comma' })).toBe(true);
    expect(store.getSnapshot()).toEqual({ number: 'comma', date: 'month', time: '24h' });
    expect(seen).toHaveLength(1);
    expect(sent).toEqual([
      { url: 'https://x.test/api/user-settings/u1', body: { settings: { numberFormat: 'comma' } } },
    ]);
  });

  it('the snapshot is the same object between changes (useSyncExternalStore)', () => {
    const { store } = rig();
    expect(store.getSnapshot()).toBe(store.getSnapshot());
  });

  it('offline: kept on the phone and sent on the next try', async () => {
    const r = rig({ offline: true });
    expect(await r.store.set({ date: 'iso', time: '12h' })).toBe(false);
    expect(r.store.getSnapshot()).toEqual({ number: 'point', date: 'iso', time: '12h' });
    // a new store on the same phone (the app was closed) still shows it
    const again = new DisplayFormatsStore((r.store as unknown as { deps: DisplayFormatsStoreDeps }).deps);
    expect(again.getSnapshot()).toEqual({ number: 'point', date: 'iso', time: '12h' });
    r.goOnline();
    expect(await r.store.flush()).toBe(true);
    expect(r.sent.map((s) => s.body)).toEqual([{ settings: { dateFormat: 'iso', timeFormat: '12h' } }]);
  });

  it('the synced row wins once it shows the change; a change made elsewhere shows', async () => {
    const r = rig();
    await r.store.set({ number: 'arabic' });
    r.store.observeSynced('u1', { number_format: 'point', date_format: 'month', time_format: '24h' });
    // the row hasn't caught up yet: the phone's change stays
    expect(r.store.getSnapshot().number).toBe('arabic');
    r.store.observeSynced('u1', { number_format: 'arabic', date_format: 'month', time_format: '24h' });
    expect(r.store.getSnapshot().number).toBe('arabic');
    // later changed on the web
    r.store.observeSynced('u1', { number_format: 'comma', date_format: 'dmy', time_format: '24h' });
    expect(r.store.getSnapshot()).toEqual({ number: 'comma', date: 'dmy', time: '24h' });
  });

  it('an unknown value in the row reads as its default', () => {
    const { store } = rig();
    store.observeSynced('u1', { number_format: 'roman', date_format: null, time_format: '12h' });
    expect(store.getSnapshot()).toEqual({ number: 'point', date: 'month', time: '12h' });
  });

  it('each person on a shared phone keeps their own', async () => {
    const r = rig();
    await r.store.set({ number: 'comma' });
    r.switchUser('u2');
    expect(r.store.getSnapshot().number).toBe('point');
    r.switchUser('u1');
    expect(r.store.getSnapshot().number).toBe('comma');
  });

  it('a refused change is not sent again', async () => {
    const r = rig({ status: 400 });
    expect(await r.store.set({ number: 'comma' })).toBe(true);
    expect(await r.store.flush()).toBe(true);
    expect(r.sent).toHaveLength(1);
  });

  it('builds the PATCH body with only what changed', () => {
    expect(formatsSettingsBody({ time: '12h' })).toEqual({ settings: { timeFormat: '12h' } });
  });
});
