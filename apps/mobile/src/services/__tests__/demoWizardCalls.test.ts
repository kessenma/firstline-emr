// What the demo's entry wizard and the Profile box ask a demo server, and where the phone keeps
// "same as last time" (docs/features/specialties-and-demo-entry, "What the server offers").
// Each request carries one closed field and nothing else.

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
jest.mock('../TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'auth-token-1' } }));

import { askDemoVisitor, demoChoiceStore, setOwnDemoAdminRights } from '../demoWizardCalls';
import { keepDemoVisitorId, demoVisitorId } from '../demoVisitor';
import { sessionEvents } from '../sessionEvents';
import { ACCOUNT_BOX_PROBLEMS, REMEMBERED_CHOICE_KEY, rememberChoice, rememberedAnswers } from '../../utils/demoWizard';
import type { DemoEntryInfo } from '@firstline/shared/demo';

const memory = () => jest.requireMock('../../utils/storage').__memory as Record<string, string>;
const ID = 'AbCdEfGhIjKlMnOpQrStUv';
const BASE = 'https://demo.example.org';

function answer(status: number, json: unknown) {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (json === undefined) throw new Error('not JSON');
      return json;
    },
  });
  (globalThis as { fetch: unknown }).fetch = fetchMock;
  return fetchMock;
}

const realFetch = globalThis.fetch;
beforeEach(() => {
  for (const k of Object.keys(memory())) delete memory()[k];
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
});

describe('does the server know this phone? (POST /api/demo/visitor)', () => {
  const known = { known: true, label: 'Clinician', field: 'Orthopedics', specialty: 'Spine', adminRights: true, lastUsed: '2026-12-22T09:00:00Z' };

  it('with no id kept, nothing is asked', async () => {
    const fetchMock = answer(200, known);
    expect(await askDemoVisitor(BASE)).toEqual({ known: false, reached: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the kept id and nothing else, without a session', async () => {
    keepDemoVisitorId(BASE, ID);
    const fetchMock = answer(200, known);
    expect(await askDemoVisitor(`${BASE}/`)).toEqual({ known: true, visitor: known });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/api/demo/visitor`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ visitor: ID });
    expect(init.headers.Authorization).toBeUndefined();
  });

  it('keeps only the words of the answer: nothing that names an account', async () => {
    keepDemoVisitorId(BASE, ID);
    answer(200, { ...known, id: 'user-1', email: 'doctor-0123456789abcdef@visitor.demo.firstline.local', token: 'x' });
    const check = await askDemoVisitor(BASE);
    expect(check).toEqual({ known: true, visitor: known });
  });

  it('a server that does not know the id says so, and the id stays for the entry to send', async () => {
    keepDemoVisitorId(BASE, ID);
    answer(200, { known: false });
    expect(await askDemoVisitor(BASE)).toEqual({ known: false, reached: true });
    expect(demoVisitorId(BASE)).toBe(ID);
  });

  it.each([
    ['no connection', () => ((globalThis as { fetch: unknown }).fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed')))],
    ['a server error', () => answer(500, { error: 'x' })],
    ['a server without the route', () => answer(404, undefined)],
    ['an answer that is not JSON', () => answer(200, undefined)],
  ])('%s counts as "not known, could not ask": the questions are asked', async (_name, arrange) => {
    keepDemoVisitorId(BASE, ID);
    arrange();
    expect(await askDemoVisitor(BASE)).toEqual({ known: false, reached: false });
  });
});

describe("the visitor's own admin rights (POST /api/demo/me)", () => {
  it('sends the one field with the session, and answers what the server says', async () => {
    const fetchMock = answer(200, { ok: true, adminRights: false });
    expect(await setOwnDemoAdminRights(`${BASE}/`, false)).toEqual({ ok: true, adminRights: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/api/demo/me`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ adminRights: false });
    expect(init.headers.Authorization).toBe('Bearer auth-token-1');
  });

  it("no connection and a refusal each have the web's sentence; the server's own is shown when it has one", async () => {
    (globalThis as { fetch: unknown }).fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    expect(await setOwnDemoAdminRights(BASE, true)).toEqual({ ok: false, error: ACCOUNT_BOX_PROBLEMS.noConnection });
    answer(500, undefined);
    expect(await setOwnDemoAdminRights(BASE, true)).toEqual({ ok: false, error: ACCOUNT_BOX_PROBLEMS.refused });
    answer(403, { error: 'Not available in the demo', code: 'DEMO_BLOCKED' });
    expect(await setOwnDemoAdminRights(BASE, true)).toEqual({ ok: false, error: 'Not available in the demo' });
    // An answer that does not say what the rights are now is not a success.
    answer(200, { ok: true });
    expect(await setOwnDemoAdminRights(BASE, true)).toEqual({ ok: false, error: ACCOUNT_BOX_PROBLEMS.refused });
  });

  it('refused as not signed in asks for a check of the session, like any other request', async () => {
    const asked = jest.fn();
    const off = sessionEvents.onUnauthorized(asked);
    answer(401, { error: 'Unauthorized' });
    expect((await setOwnDemoAdminRights(BASE, true)).ok).toBe(false);
    expect(asked).toHaveBeenCalledTimes(1);
    answer(500, {});
    await setOwnDemoAdminRights(BASE, true);
    expect(asked).toHaveBeenCalledTimes(1);
    off();
  });
});

describe('where "same as last time" is kept', () => {
  const ENTRY: DemoEntryInfo = {
    kinds: [
      { role: 'triage', label: 'Triage' },
      { role: 'doctor', label: 'Clinician', field: 'Orthopedics', specialties: ['Spine'] },
    ],
    guides: {},
  };
  const answers = { adminRights: true, label: 'Clinician', role: 'doctor', specialty: 'Spine' } as const;

  it("is the app's plain store, one entry per demo server: three plain choices, no id and no token", () => {
    rememberChoice(demoChoiceStore(`${BASE}/`), ENTRY, answers);
    expect(Object.keys(memory())).toEqual([`${REMEMBERED_CHOICE_KEY}:${BASE}`]);
    expect(JSON.parse(memory()[`${REMEMBERED_CHOICE_KEY}:${BASE}`])).toEqual({ adminRights: true, role: 'doctor', specialty: 'Spine' });
    expect(rememberedAnswers(demoChoiceStore(BASE), ENTRY)).toEqual(answers);
    // Another demo server has its own.
    expect(rememberedAnswers(demoChoiceStore('https://other-demo.example.org'), ENTRY)).toBeNull();
  });

  it('writes under no other key, and the visitor id is not part of it', () => {
    keepDemoVisitorId(BASE, ID);
    const store = demoChoiceStore(BASE);
    store.setItem('auth_token', 'x');
    store.setItem('demo_visitor', 'x');
    expect(Object.keys(memory())).toEqual([`demo_visitor:${BASE}`]);
    rememberChoice(store, ENTRY, answers);
    expect(memory()[`${REMEMBERED_CHOICE_KEY}:${BASE}`]).not.toContain(ID);
  });
});
