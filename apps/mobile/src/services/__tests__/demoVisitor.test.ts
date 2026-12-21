// The phone's visitor id on a demo server (docs/features/demo-per-visitor.md): kept per server,
// sent on entry, and on "Leave the demo" the server is told and the id forgotten.

jest.mock('../../utils/storage', () => {
  const memory: Record<string, string> = {};
  return {
    __memory: memory,
    storage: {
      getString: (key: string) => memory[key],
      set: (key: string, value: string) => {
        memory[key] = value;
      },
      remove: (key: string) => {
        delete memory[key];
      },
    },
  };
});

import {
  demoVisitorId,
  forgetDemoVisitorId,
  isDemoVisitorId,
  keepDemoVisitorId,
  letDemoVisitorGo,
} from '../demoVisitor';

const memory = () => jest.requireMock('../../utils/storage').__memory as Record<string, string>;
const ID = 'AbCdEfGhIjKlMnOpQrStUv';
const BASE = 'https://demo.example.org';

describe('the demo visitor id', () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    for (const k of Object.keys(memory())) delete memory()[k];
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    jest.restoreAllMocks();
  });

  it('is kept per server, whatever the address looks like', () => {
    keepDemoVisitorId(`${BASE}/`, ID);
    expect(demoVisitorId(BASE)).toBe(ID);
    expect(demoVisitorId('HTTPS://DEMO.EXAMPLE.ORG')).toBe(ID);
    expect(demoVisitorId('https://other.example.org')).toBeNull();
  });

  it('keeps only a value the server could have made', () => {
    for (const bad of [undefined, null, 42, 'short', 'has spaces in it xxxxxxxxx', 'x'.repeat(65)]) {
      keepDemoVisitorId(BASE, bad);
      expect(demoVisitorId(BASE)).toBeNull();
      expect(isDemoVisitorId(bad)).toBe(false);
    }
  });

  it('can be forgotten', () => {
    keepDemoVisitorId(BASE, ID);
    forgetDemoVisitorId(BASE);
    expect(demoVisitorId(BASE)).toBeNull();
  });

  it('leaving tells the server which copy to let go, then forgets the id', async () => {
    keepDemoVisitorId(BASE, ID);
    const fetchMock = jest.fn(async () => ({ ok: true, status: 200 }));
    (globalThis as { fetch: unknown }).fetch = fetchMock;

    await letDemoVisitorGo(BASE);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/api/demo/leave`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ visitor: ID });
    expect(demoVisitorId(BASE)).toBeNull();
  });

  it('leaving offline still forgets the id and never throws', async () => {
    keepDemoVisitorId(BASE, ID);
    (globalThis as { fetch: unknown }).fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    await expect(letDemoVisitorGo(BASE)).resolves.toBeUndefined();
    expect(demoVisitorId(BASE)).toBeNull();
  });

  it('with no id kept, leaving sends nothing', async () => {
    const fetchMock = jest.fn();
    (globalThis as { fetch: unknown }).fetch = fetchMock;
    await letDemoVisitorGo(BASE);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
