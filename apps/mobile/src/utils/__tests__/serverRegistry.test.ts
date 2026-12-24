import {
  MAX_RECENT_SERVERS,
  addRecentServer,
  parseRecentServers,
  parseStoredServices,
  planUpgrade,
  removeRecentServer,
  resolveServiceUrls,
  type RecentServer,
} from '../serverRegistry';

const entry = (baseUrl: string, lastUsedAt: number, displayName: string | null = null): RecentServer => ({
  baseUrl,
  displayName,
  lastUsedAt,
});

describe('recent servers', () => {
  it('puts the newest first, one entry per server', () => {
    let list: RecentServer[] = [];
    list = addRecentServer(list, entry('https://a.example.org', 1, 'A'));
    list = addRecentServer(list, entry('https://b.example.org', 2, 'B'));
    list = addRecentServer(list, entry('https://A.example.org/', 3, null));
    expect(list.map((s) => s.baseUrl)).toEqual(['https://a.example.org', 'https://b.example.org']);
    // A null name keeps the one we had.
    expect(list[0].displayName).toBe('A');
  });

  it('keeps at most five', () => {
    let list: RecentServer[] = [];
    for (let i = 0; i < 8; i++) list = addRecentServer(list, entry(`https://s${i}.example.org`, i));
    expect(list).toHaveLength(MAX_RECENT_SERVERS);
    expect(list[0].baseUrl).toBe('https://s7.example.org');
    expect(list[4].baseUrl).toBe('https://s3.example.org');
  });

  it('treats different ports as different servers', () => {
    let list: RecentServer[] = [];
    list = addRecentServer(list, entry('http://localhost:3000', 1));
    list = addRecentServer(list, entry('http://localhost:3300', 2));
    expect(list).toHaveLength(2);
  });

  it('parses what was stored and drops junk', () => {
    const raw = JSON.stringify([
      entry('https://a.example.org', 1, 'A'),
      { baseUrl: 'http://evil.example', displayName: 'x', lastUsedAt: 5 },
      { nope: true },
      entry('https://b.example.org', 9, '  '),
    ]);
    const list = parseRecentServers(raw);
    expect(list.map((s) => s.baseUrl)).toEqual(['https://b.example.org', 'https://a.example.org']);
    expect(list[0].displayName).toBeNull();
    expect(parseRecentServers('not json')).toEqual([]);
    expect(parseRecentServers(undefined)).toEqual([]);
    expect(parseRecentServers('{}')).toEqual([]);
  });

  it('removes one server', () => {
    const list = [entry('https://a.example.org', 2), entry('https://b.example.org', 1)];
    expect(removeRecentServer(list, 'a.example.org').map((s) => s.baseUrl)).toEqual([
      'https://b.example.org',
    ]);
  });
});

describe('resolveServiceUrls', () => {
  const derived = {
    BASE_URL: 'https://emr.example.org',
    POWERSYNC_URL: 'https://sync.emr.example.org',
    LIVEKIT_URL: 'wss://livekit.emr.example.org',
  };

  it('uses what the server advertises over the guess', () => {
    const r = resolveServiceUrls(
      derived,
      { powersync: 'https://ps.example.net', livekit: 'https://lk.example.net' },
      false,
    );
    expect(r.POWERSYNC_URL).toBe('https://ps.example.net');
    expect(r.LIVEKIT_URL).toBe('wss://lk.example.net');
    expect(r.BASE_URL).toBe(derived.BASE_URL);
  });

  it('keeps a manual PowerSync override from Settings', () => {
    const r = resolveServiceUrls(
      { ...derived, POWERSYNC_URL: 'http://10.0.0.5:6061' },
      { powersync: 'https://ps.example.net', livekit: null },
      true,
    );
    expect(r.POWERSYNC_URL).toBe('http://10.0.0.5:6061');
    expect(r.LIVEKIT_URL).toBe(derived.LIVEKIT_URL);
  });

  it('release build: skips advertised http:// and ws:// addresses', () => {
    const r = resolveServiceUrls(
      derived,
      { powersync: 'http://192.168.1.20:6061', livekit: 'ws://192.168.1.20:7880' },
      false,
      false,
    );
    expect(r.POWERSYNC_URL).toBe(derived.POWERSYNC_URL);
    expect(r.LIVEKIT_URL).toBe(derived.LIVEKIT_URL);
  });

  it('development build: uses advertised plain addresses', () => {
    const r = resolveServiceUrls(
      derived,
      { powersync: 'http://localhost:6061', livekit: 'http://localhost:7880' },
      false,
      true,
    );
    expect(r.POWERSYNC_URL).toBe('http://localhost:6061');
    expect(r.LIVEKIT_URL).toBe('ws://localhost:7880');
  });

  it('falls back to the guess when nothing is advertised', () => {
    expect(resolveServiceUrls(derived, null, false)).toEqual(derived);
    expect(resolveServiceUrls(derived, { powersync: null, livekit: null }, false)).toEqual(derived);
  });

  it('parses stored services', () => {
    expect(parseStoredServices('{"powersync":"https://p","livekit":null}')).toEqual({
      powersync: 'https://p',
      livekit: null,
    });
    expect(parseStoredServices('nope')).toBeNull();
    expect(parseStoredServices(null)).toBeNull();
  });
});

describe('planUpgrade', () => {
  const base = { activeBaseUrl: 'https://firstline.care', hasOtherSignsOfUse: false, storedUserId: null };

  it('runs once', () => {
    expect(planUpgrade({ ...base, alreadyDone: true, storedUserId: 'u1' })).toBeNull();
  });

  it('keeps a signed-in install on its server, owned by that user', () => {
    expect(planUpgrade({ ...base, alreadyDone: false, storedUserId: 'u1' })).toEqual({
      markChosen: true,
      localDataServer: 'https://firstline.care',
      localDataUserId: 'u1',
    });
  });

  it('keeps a used but signed-out install on its server', () => {
    expect(
      planUpgrade({
        ...base,
        alreadyDone: false,
        hasOtherSignsOfUse: true,
        activeBaseUrl: 'http://192.168.1.20:3000/',
      }),
    ).toEqual({
      markChosen: true,
      localDataServer: 'http://192.168.1.20:3000',
      localDataUserId: null,
    });
  });

  it('asks a new install to choose', () => {
    expect(planUpgrade({ ...base, alreadyDone: false })).toEqual({
      markChosen: false,
      localDataServer: null,
      localDataUserId: null,
    });
  });
});
