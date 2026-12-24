// The addresses the app uses for a chosen server, by kind of build: a release build skips
// stored http:// sync and call addresses (src/utils/encryptedTransport.ts) and falls back to
// the ones it derives from the server's https address. A development build uses them.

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

import { chooseServer, getActiveServerUrls } from '../index';

const ORG = 'https://emr.example.org';
const mockMemory: Map<string, string | boolean> = jest.requireMock('../../utils/storage').__memory;
const g = globalThis as { __DEV__?: boolean };
const devBefore = g.__DEV__;

function chooseWithPlainAddresses() {
  // As an earlier development build could have stored them.
  chooseServer(ORG, {
    displayName: 'Example Clinic',
    services: { powersync: 'http://192.168.1.20:6061', livekit: 'ws://192.168.1.20:7880' },
    powersyncOverride: 'http://192.168.1.20:6062',
  });
}

describe('service addresses of the chosen server', () => {
  beforeEach(() => mockMemory.clear());
  afterEach(() => {
    g.__DEV__ = devBefore;
  });

  it('release build: stored http:// and ws:// addresses are not used', () => {
    chooseWithPlainAddresses();
    g.__DEV__ = false;
    const urls = getActiveServerUrls();
    expect(urls.BASE_URL).toBe(ORG);
    expect(urls.POWERSYNC_URL).toBe('https://sync.emr.example.org');
    expect(urls.LIVEKIT_URL).toBe('wss://livekit.emr.example.org');
  });

  it('release build: stored https:// and wss:// addresses are used', () => {
    chooseServer(ORG, {
      displayName: 'Example Clinic',
      services: { powersync: 'https://ps.example.net', livekit: 'wss://lk.example.net' },
    });
    g.__DEV__ = false;
    const urls = getActiveServerUrls();
    expect(urls.POWERSYNC_URL).toBe('https://ps.example.net');
    expect(urls.LIVEKIT_URL).toBe('wss://lk.example.net');
  });

  it('development build: the manual PowerSync address and advertised call address are used', () => {
    chooseWithPlainAddresses();
    const urls = getActiveServerUrls();
    expect(urls.POWERSYNC_URL).toBe('http://192.168.1.20:6062');
    expect(urls.LIVEKIT_URL).toBe('ws://192.168.1.20:7880');
  });
});
