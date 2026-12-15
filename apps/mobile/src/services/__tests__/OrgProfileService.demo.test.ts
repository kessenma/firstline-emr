// The one source of "is this server a demo?" outside React: orgProfileStore.isDemo().

// State lives inside the factories: the store reads its cache while the module loads,
// before anything declared in this file exists.
jest.mock('../../config', () => {
  const server = { baseUrl: 'https://demo.example.org' };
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

import { parseOrgProfile } from '../../utils/orgProfile';
import { orgProfileStore } from '../OrgProfileService';

const mockMemory: Map<string, string> = jest.requireMock('../../utils/storage').__memory;
const mockServer: { baseUrl: string } = jest.requireMock('../../config').__server;

const body = {
  name: 'Example Clinic',
  displayName: 'Example Clinic',
  logoHash: null,
  logoUrls: null,
};
const demo = { roles: ['admin'], notice: 'Demo. Made-up patients.' };

const profileOf = (json: unknown) => {
  const profile = parseOrgProfile(json);
  if (!profile) throw new Error('test profile did not parse');
  return profile;
};

function answerProfile(status: number, json: unknown) {
  (globalThis as any).fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => json,
  });
}

describe('orgProfileStore.isDemo', () => {
  beforeEach(() => {
    mockMemory.clear();
    mockServer.baseUrl = 'https://demo.example.org';
    orgProfileStore.syncServer();
  });

  it('is false with nothing cached', () => {
    mockServer.baseUrl = 'https://fresh.example.org';
    expect(orgProfileStore.isDemo()).toBe(false);
    expect(orgProfileStore.getDemo()).toBeNull();
  });

  it('is false for a profile without the field (older servers)', () => {
    orgProfileStore.adopt(mockServer.baseUrl, profileOf(body));
    expect(orgProfileStore.isDemo()).toBe(false);
  });

  it('is true as soon as a checked demo profile is adopted', () => {
    orgProfileStore.adopt(mockServer.baseUrl, profileOf({ ...body, demo }));
    expect(orgProfileStore.isDemo()).toBe(true);
    expect(orgProfileStore.getDemo()).toEqual(demo);
  });

  it('belongs to the active server only', () => {
    orgProfileStore.adopt(mockServer.baseUrl, profileOf({ ...body, demo }));
    mockServer.baseUrl = 'https://emr.example.org';
    expect(orgProfileStore.isDemo()).toBe(false);
    mockServer.baseUrl = 'https://demo.example.org';
    expect(orgProfileStore.isDemo()).toBe(true);
  });

  it('follows what the server says on the next fetch', async () => {
    answerProfile(200, { ...body, demo });
    await orgProfileStore.refresh();
    expect(orgProfileStore.isDemo()).toBe(true);

    answerProfile(200, body);
    await orgProfileStore.refresh();
    expect(orgProfileStore.isDemo()).toBe(false);
  });

  it('keeps the last answer when the server cannot be reached', async () => {
    orgProfileStore.adopt(mockServer.baseUrl, profileOf({ ...body, demo }));
    (globalThis as any).fetch = jest.fn().mockRejectedValue(new Error('Network request failed'));
    await orgProfileStore.refresh();
    expect(orgProfileStore.isDemo()).toBe(true);
  });

  it('is false for a server without a profile route (404)', async () => {
    orgProfileStore.adopt(mockServer.baseUrl, profileOf({ ...body, demo }));
    answerProfile(404, null);
    await orgProfileStore.refresh();
    expect(orgProfileStore.isDemo()).toBe(false);
  });
});
