// The built-in address and forgetting a server (demo plan D12; contract section 6).

// The store lives inside the factory: the config module reads storage while it loads,
// before anything declared in this file exists.
jest.mock('../../utils/storage', () => {
  const memory = new Map<string, string | boolean>();
  return {
    __memory: memory,
    storage: {
      getString: (key: string) => {
        const value = memory.get(key);
        return typeof value === 'string' ? value : undefined;
      },
      getBoolean: (key: string) => {
        const value = memory.get(key);
        return typeof value === 'boolean' ? value : undefined;
      },
      set: (key: string, value: string | boolean) => {
        memory.set(key, value);
      },
      remove: (key: string) => {
        memory.delete(key);
      },
      contains: (key: string) => memory.has(key),
    },
  };
});

import {
  API_CONFIG,
  DEMO_SERVER_URL,
  chooseServer,
  forgetServer,
  getActiveBaseUrl,
  getActiveServerId,
  getActiveServerUrls,
  getRecentServers,
  isServerChosen,
} from '../index';

const ORG = 'https://emr.example.org';
const mockMemory: Map<string, string | boolean> = jest.requireMock('../../utils/storage').__memory;

describe('the built-in server', () => {
  beforeEach(() => mockMemory.clear());

  it('is the demo address, in one constant', () => {
    expect(DEMO_SERVER_URL).toBe('https://demo.firstline.care');
    expect(API_CONFIG.PROD.BASE_URL).toBe(DEMO_SERVER_URL);
    expect(API_CONFIG.PROD.API_URL).toBe(`${DEMO_SERVER_URL}/api`);
    expect(API_CONFIG.PROD.WS_URL).toBe('wss://demo.firstline.care');
  });

  it('is what a new install points at until a server is chosen', () => {
    expect(isServerChosen()).toBe(false);
    expect(getActiveServerId()).toBe('production');
    expect(getActiveServerUrls().BASE_URL).toBe(DEMO_SERVER_URL);
  });

  it('is chosen as the built-in server, and an organization as a custom one', () => {
    chooseServer(DEMO_SERVER_URL, { displayName: 'Demo Clinic' });
    expect(getActiveServerId()).toBe('production');
    expect(getActiveBaseUrl()).toBe(DEMO_SERVER_URL);

    chooseServer(ORG, { displayName: 'Example Clinic' });
    expect(getActiveServerId()).toBe('custom');
    expect(getActiveBaseUrl()).toBe(ORG);
    expect(getActiveServerUrls().API_URL).toBe(`${ORG}/api`);
  });
});

describe('forgetServer', () => {
  beforeEach(() => mockMemory.clear());

  it('asks for an address again after the active server is forgotten', () => {
    chooseServer(ORG, { displayName: 'Example Clinic' });
    chooseServer(DEMO_SERVER_URL, { displayName: 'Demo Clinic' });
    expect(isServerChosen()).toBe(true);

    forgetServer(DEMO_SERVER_URL);

    expect(isServerChosen()).toBe(false);
    // The organization used before is still offered under "Recent".
    expect(getRecentServers().map((s) => s.baseUrl)).toEqual([ORG]);
  });

  it('only drops a server that is not the active one from the recent list', () => {
    chooseServer(DEMO_SERVER_URL, { displayName: 'Demo Clinic' });
    chooseServer(ORG, { displayName: 'Example Clinic' });

    forgetServer(DEMO_SERVER_URL);

    expect(isServerChosen()).toBe(true);
    expect(getActiveBaseUrl()).toBe(ORG);
    expect(getRecentServers().map((s) => s.baseUrl)).toEqual([ORG]);
  });
});
