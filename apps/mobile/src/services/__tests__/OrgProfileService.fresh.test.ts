// A beta feature switched by an admin reaches the phone without a restart:
// - every fetch of the profile asks the server itself, never the phone's HTTP cache (the server
//   lets clients keep its answer for a minute);
// - after a switch this phone made, its copy takes the server's answer at once and is fetched
//   again, not reusing a fetch that started before the switch;
// - a phone left open asks again when it comes to the foreground with a copy older than a minute.

// State lives inside the factories: the store reads its cache while the module loads,
// before anything declared in this file exists.
jest.mock('../../config', () => {
  const server = { baseUrl: 'https://clinic.example.org' };
  return {
    __server: server,
    getBaseUrl: () => server.baseUrl,
    setServerServices: jest.fn(),
  };
});

jest.mock('../../utils/storage', () => {
  const memory = new Map<string, string>();
  return {
    __memory: memory,
    storage: {
      getString: (key: string) => memory.get(key),
      set: (key: string, value: string) => {
        memory.set(key, value);
      },
    },
  };
});

import { isAnesthesiaOn } from '../../utils/anesthesia/feature';
import { parseOrgProfile } from '../../utils/orgProfile';
import { FOREGROUND_REFRESH_MS, orgProfileStore } from '../OrgProfileService';

const mockMemory: Map<string, string> = jest.requireMock('../../utils/storage').__memory;
const mockServer: { baseUrl: string } = jest.requireMock('../../config').__server;

const body = { name: 'Example Clinic', displayName: 'Example Clinic', logoHash: null, logoUrls: null };
const ON = ['anesthesia_record'];

const profileOf = (json: unknown) => {
  const profile = parseOrgProfile(json);
  if (!profile) throw new Error('test profile did not parse');
  return profile;
};
const answer = (betaFeatures: string[]) => ({ ok: true, status: 200, json: async () => ({ ...body, betaFeatures }) });
const recordOn = () => isAnesthesiaOn(orgProfileStore.getSnapshot().profile);
const calls = () => (globalThis.fetch as unknown as jest.Mock).mock.calls as [string, RequestInit][];

/** Each test gets a server of its own, so nothing a test fetched counts as "recent" in the next. */
let server = 0;

describe('the organization profile, fetched', () => {
  let now: jest.SpyInstance;
  let clock: number;

  beforeEach(() => {
    mockMemory.clear();
    server += 1;
    mockServer.baseUrl = `https://clinic-${server}.example.org`;
    orgProfileStore.syncServer();
    clock = 1_800_000_000_000;
    now = jest.spyOn(Date, 'now').mockImplementation(() => clock);
  });
  afterEach(() => now.mockRestore());

  it('asks the server itself: an address no cache has an answer for, and headers that say so', async () => {
    (globalThis as any).fetch = jest.fn(async () => answer([]));
    await orgProfileStore.refresh();
    clock += 1500;
    await orgProfileStore.refresh();

    const [first, second] = calls();
    expect(first[0]).toMatch(new RegExp(`^${mockServer.baseUrl}/api/org/profile\\?fresh=\\d+$`));
    expect(second[0]).not.toBe(first[0]);
    expect(first[1].headers).toEqual(expect.objectContaining({ 'Cache-Control': 'no-cache', Pragma: 'no-cache' }));
  });

  it('a switch this phone made shows at once, before the fetch after it has answered', async () => {
    orgProfileStore.adopt(mockServer.baseUrl, profileOf({ ...body, betaFeatures: [] }));
    expect(recordOn()).toBe(false);

    let release: (value: unknown) => void = () => undefined;
    (globalThis as any).fetch = jest.fn(() => new Promise((resolve) => (release = resolve)));
    const done = orgProfileStore.betaFeaturesChanged(ON);
    // Nothing has come back from the server yet.
    expect(recordOn()).toBe(true);
    expect(orgProfileStore.getSnapshot().profile?.displayName).toBe('Example Clinic');

    release(answer(ON));
    await done;
    expect(recordOn()).toBe(true);
    expect(calls()).toHaveLength(1);
  });

  it('and holds when that fetch fails: switching off hides the record without a restart', async () => {
    orgProfileStore.adopt(mockServer.baseUrl, profileOf({ ...body, betaFeatures: ON }));
    (globalThis as any).fetch = jest.fn().mockRejectedValue(new Error('Network request failed'));
    await orgProfileStore.betaFeaturesChanged([]);
    expect(recordOn()).toBe(false);
    // The copy on disk too: the next start of the app reads the same.
    orgProfileStore.syncServer();
    const kept = [...mockMemory.values()].map((raw) => JSON.parse(raw).profile.betaFeatures);
    expect(kept).toEqual([[]]);
  });

  it('a fetch that started before the switch is not reused: it is waited for, then asked again', async () => {
    orgProfileStore.adopt(mockServer.baseUrl, profileOf({ ...body, betaFeatures: [] }));
    const releases: ((value: unknown) => void)[] = [];
    (globalThis as any).fetch = jest.fn(() => new Promise((resolve) => releases.push(resolve)));

    const early = orgProfileStore.refresh();
    const afterSwitch = orgProfileStore.betaFeaturesChanged(ON);
    expect(calls()).toHaveLength(1);
    // The early fetch answers with what the server said before the switch.
    releases[0](answer([]));
    await early;
    await Promise.resolve();
    await Promise.resolve();
    expect(calls()).toHaveLength(2);
    releases[1](answer(ON));
    await afterSwitch;
    expect(recordOn()).toBe(true);
  });

  it('with no profile cached (an older server) there is nothing to change, and nothing breaks', async () => {
    (globalThis as any).fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => null }));
    await orgProfileStore.betaFeaturesChanged(ON);
    expect(orgProfileStore.getSnapshot().profile).toBeNull();
    expect(recordOn()).toBe(false);
  });

  it('back in the foreground: a copy older than a minute is fetched again, a newer one is not', async () => {
    expect(FOREGROUND_REFRESH_MS).toBe(60_000);
    (globalThis as any).fetch = jest.fn(async () => answer([]));
    await orgProfileStore.refresh();
    expect(calls()).toHaveLength(1);

    clock += 59_000;
    await orgProfileStore.refreshIfStale();
    expect(calls()).toHaveLength(1);

    // An admin switched the record on from another device meanwhile.
    (globalThis as any).fetch = jest.fn(async () => answer(ON));
    clock += 2_000;
    await orgProfileStore.refreshIfStale();
    expect(calls()).toHaveLength(1);
    expect(recordOn()).toBe(true);
  });
});
