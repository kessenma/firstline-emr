// The admin calls behind the phone's Beta features section (utils/admin/betaFeaturesApi.ts).
import {
  betaFeaturesIntro,
  demoSwitchLine,
  lastChangeLine,
  limitChoiceInput,
  loadBetaFeatures,
  refusalText,
  saveLimitChoice,
  setBetaFeature,
  type AdminCallDeps,
} from '../betaFeaturesApi';

describe('the admin calls behind Beta features', () => {
  const feature = {
    key: 'anesthesia_record', title: 'Anesthesia record', description: 'd', enabled: true,
    changedAt: '2026-03-03T14:05:00.000Z', changedById: 'u', changedByName: 'Amira Haddad',
  };
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;
  const no = (status: number, text: string) => ({ ok: false, status, json: async () => JSON.parse(text), text: async () => text }) as unknown as Response;
  const deps = (fetch: jest.Mock, token: string | null = 'tok'): AdminCallDeps => ({ fetch, apiUrl: (e) => `https://server.test/api${e}`, token });

  test('the list is read from the admin route, with the account’s token', async () => {
    const fetch = jest.fn(async () => ok({ features: [feature] }));
    await expect(loadBetaFeatures(deps(fetch))).resolves.toEqual([feature]);
    expect(fetch).toHaveBeenCalledWith('https://server.test/api/admin/GET/beta-features', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
    });
    await expect(loadBetaFeatures(deps(jest.fn(async () => ok({}))))).resolves.toEqual([]);
  });

  test('a switch posts the key and the new state', async () => {
    const fetch = jest.fn(async () => ok({ features: [{ ...feature, enabled: false }] }));
    const next = await setBetaFeature(deps(fetch), { key: 'anesthesia_record', enabled: false });
    expect(next[0].enabled).toBe(false);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://server.test/api/admin/POST/beta-features');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ key: 'anesthesia_record', enabled: false });
  });

  test('a refusal is thrown as the server’s sentence, or a plain one', async () => {
    await expect(loadBetaFeatures(deps(jest.fn(async () => no(403, '{"message":"Admins only."}'))))).rejects.toThrow('Admins only.');
    expect(refusalText(403, '{"error":"The anesthesia record is switched off.","code":"feature_off"}')).toBe('The anesthesia record is switched off.');
    expect(refusalText(401, '')).toBe('Sign in again to change this.');
    expect(refusalText(403, '<html>')).toBe('Only an admin can change this.');
    expect(refusalText(500, '{}')).toBe('The server did not accept it (500).');
  });

  test('the limit-table choice: own rows travel only with the own table', async () => {
    const own = [{ name: 'Lidocaine', mgPerKg: '4', maxMg: '', epiMgPerKg: '', epiMaxMg: '' }];
    expect(limitChoiceInput({ tableId: 'statpearls', ownRows: own }, 'id-1')).toEqual({ id: 'id-1', tableId: 'statpearls', ownRows: [] });
    expect(limitChoiceInput({ tableId: null, ownRows: own }, 'id-1')).toEqual({ id: 'id-1', tableId: null, ownRows: [] });
    expect(limitChoiceInput({ tableId: 'own', ownRows: own }, 'id-1')).toEqual({ id: 'id-1', tableId: 'own', ownRows: own });

    const fetch = jest.fn(async () => ok({ current: { id: 'id-1', tableId: 'statpearls', ownRows: [], pickedById: 'u', pickedByName: 'Amira Haddad', pickedAt: 't' } }));
    const saved = await saveLimitChoice(deps(fetch), { tableId: 'statpearls', ownRows: [] }, 'id-1');
    expect(saved.current?.tableId).toBe('statpearls');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://server.test/api/anesthesia/limit-table');
    expect(JSON.parse(init.body as string)).toEqual({ id: 'id-1', tableId: 'statpearls', ownRows: [] });
  });

  test('who switched it last, and when', () => {
    expect(lastChangeLine(feature)).toMatch(/^Switched on by Amira Haddad on 3 Mar 2026, \d\d:\d\d$/);
    expect(lastChangeLine({ ...feature, enabled: false, changedByName: null })).toMatch(/^Switched off on 3 Mar 2026, /);
    expect(lastChangeLine({ enabled: false, changedAt: null, changedByName: null })).toBe('Never switched on.');
    expect(lastChangeLine({ enabled: false, changedAt: 'not a date', changedByName: null })).toBe('Never switched on.');
  });

  test('on a demo the line under a feature says why its switch is locked, in the web’s words', () => {
    // The anesthesia record is the one feature a demo has on for every visitor.
    expect(demoSwitchLine({ key: 'anesthesia_record', enabled: true })).toBe('Always on in the demo.');
    // Off on a demo (it should not happen), or a feature the demo does not switch on: the plain note.
    expect(demoSwitchLine({ key: 'anesthesia_record', enabled: false })).toBe('Not available in the demo');
    expect(demoSwitchLine({ key: 'something_else', enabled: true })).toBe('Not available in the demo');
  });

  test('on a demo the lines above the list leave out the sentences about switching', () => {
    expect(betaFeaturesIntro(true)).toBe('Built, and still being tried.');
    expect(betaFeaturesIntro(false)).toBe(
      'Built, and still being tried. Each one is off until an admin switches it on, for the whole organization. Switching one off hides it; nothing recorded is removed.',
    );
  });
});
