// The phone's units setting (Q74): what shows, what is kept while offline, what is sent.
import {
  PENDING_SENT_TTL_MS,
  UnitSystemStore,
  effectiveUnitSystem,
  parsePendingUnitChange,
  reconcilePendingUnitChange,
  unitSettingsBody,
} from '../unitSystemStore';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getString: (k: string) => map.get(k),
    set: (k: string, v: string) => void map.set(k, v),
    remove: (k: string) => void map.delete(k),
  };
}

function makeStore(opts: { ok?: boolean; status?: number; throws?: boolean; token?: string | null } = {}) {
  const storage = memoryStorage();
  let now = 1_000_000;
  const calls: { url: string; body: unknown; auth: string }[] = [];
  const store = new UnitSystemStore({
    storage,
    getUserId: () => 'u1',
    getToken: async () => (opts.token === undefined ? 'tok' : opts.token),
    settingsUrl: (id) => `https://example.test/api/user-settings/${id}`,
    fetchImpl: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
      if (opts.throws) throw new Error('Network request failed');
      return { ok: opts.ok ?? true, status: opts.status ?? 200 };
    },
    now: () => now,
  });
  return { store, storage, calls, advance: (ms: number) => (now += ms) };
}

describe('pure rules', () => {
  it('shows a pending change, else the synced row, else the last value seen, else metric', () => {
    const pending = { value: 'us' as const, sent: false, at: 1 };
    expect(effectiveUnitSystem({ pending, synced: 'metric', cached: 'metric' })).toBe('us');
    expect(effectiveUnitSystem({ pending: null, synced: 'us', cached: 'metric' })).toBe('us');
    expect(effectiveUnitSystem({ pending: null, synced: undefined, cached: 'us' })).toBe('us');
    expect(effectiveUnitSystem({ pending: null, synced: 'imperial', cached: undefined })).toBe('metric');
  });

  it('keeps an unsent change; drops a sent one once the row shows it or it is old', () => {
    const unsent = { value: 'us' as const, sent: false, at: 0 };
    const sent = { value: 'us' as const, sent: true, at: 0 };
    expect(reconcilePendingUnitChange(unsent, 'metric', 10 * PENDING_SENT_TTL_MS)).toBe(unsent);
    expect(reconcilePendingUnitChange(sent, 'us', 1)).toBeNull();
    expect(reconcilePendingUnitChange(sent, 'metric', 1)).toBe(sent);
    expect(reconcilePendingUnitChange(sent, 'metric', PENDING_SENT_TTL_MS + 1)).toBeNull();
  });

  it('reads stored changes defensively and builds the route body', () => {
    expect(parsePendingUnitChange('{"value":"us","sent":true,"at":5}')).toEqual({ value: 'us', sent: true, at: 5 });
    expect(parsePendingUnitChange('{"value":"stone","at":5}')).toBeNull();
    expect(parsePendingUnitChange('not json')).toBeNull();
    expect(unitSettingsBody('us')).toEqual({ settings: { unitSystem: 'us' } });
  });
});

describe('UnitSystemStore', () => {
  it('starts on metric, follows the synced row, and tells subscribers', () => {
    const { store } = makeStore();
    const seen: string[] = [];
    store.subscribe(() => seen.push(store.getSnapshot()));
    expect(store.getSnapshot()).toBe('metric');
    store.observeSynced('u1', 'us');
    expect(store.getSnapshot()).toBe('us');
    expect(seen).toEqual(['us']);
  });

  it('sends a change with PATCH and keeps it until the row catches up', async () => {
    const { store, calls } = makeStore();
    store.observeSynced('u1', 'metric');
    await expect(store.set('us')).resolves.toBe(true);
    expect(calls).toEqual([
      { url: 'https://example.test/api/user-settings/u1', body: { settings: { unitSystem: 'us' } }, auth: 'Bearer tok' },
    ]);
    // The row hasn't caught up yet: the choice doesn't flip back
    store.observeSynced('u1', 'metric');
    expect(store.getSnapshot()).toBe('us');
    store.observeSynced('u1', 'us');
    expect(store.getSnapshot()).toBe('us');
    // A later change on the web wins
    store.observeSynced('u1', 'metric');
    expect(store.getSnapshot()).toBe('metric');
  });

  it('offline: shows the change at once, keeps it, and sends it on the next flush', async () => {
    const offline = makeStore({ throws: true });
    offline.store.observeSynced('u1', 'metric');
    await expect(offline.store.set('us')).resolves.toBe(false);
    expect(offline.store.getSnapshot()).toBe('us');
    // Still pending after the row reports the old value again
    offline.advance(PENDING_SENT_TTL_MS * 3);
    offline.store.observeSynced('u1', 'metric');
    expect(offline.store.getSnapshot()).toBe('us');
    const stored = JSON.parse(offline.storage.map.get('unit_system_pending:u1')!);
    expect(stored).toMatchObject({ value: 'us', sent: false });
  });

  it('retries after a server error, not after a refusal (older server)', async () => {
    const down = makeStore({ ok: false, status: 503 });
    await expect(down.store.set('us')).resolves.toBe(false);
    await down.store.flush();
    expect(down.calls).toHaveLength(2);

    const old = makeStore({ ok: false, status: 400 });
    await expect(old.store.set('us')).resolves.toBe(true);
    await old.store.flush();
    expect(old.calls).toHaveLength(1);
    // Kept on this phone even though that server has no such setting
    old.advance(PENDING_SENT_TTL_MS + 1);
    old.store.observeSynced('u1', null);
    expect(old.store.getSnapshot()).toBe('us');
  });

  it('sends nothing without a session token, and nothing when picking what the server has', async () => {
    const signedOut = makeStore({ token: null });
    await expect(signedOut.store.set('us')).resolves.toBe(false);
    expect(signedOut.calls).toHaveLength(0);

    const same = makeStore();
    same.store.observeSynced('u1', 'us');
    await expect(same.store.set('us')).resolves.toBe(true);
    expect(same.calls).toHaveLength(0);
  });
});
