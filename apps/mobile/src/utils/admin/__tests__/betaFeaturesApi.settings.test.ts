// The anesthesia record's two settings behind the phone's Beta features (admin parity M5b):
// the same routes and bodies as the web's section.
import {
  CLEARANCE_SAVED,
  loadClearanceSetting,
  loadLeadsSwitch,
  saveClearanceSetting,
  saveLeadsSwitch,
  type AdminCallDeps,
} from '../betaFeaturesApi';

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;
const no = (status: number, body: unknown) =>
  ({ ok: false, status, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;
const deps = (fetch: jest.Mock): AdminCallDeps => ({ fetch, apiUrl: (e) => `https://server.test/api${e}`, token: 'tok' });
const about = (leadsMayChange: unknown) => ({ changes: [], about: { as: 'admin', mayChange: ['drug_list', 'case_templates'], leadsMayChange } });

describe('the clearances needed before surgery', () => {
  test('read and saved at the anesthesia route, with the token', async () => {
    const fetch = jest.fn(async (_url: string, init?: RequestInit) => ok({ rule: init?.body ? 'both' : 'anesthesia', applied: true }));
    await expect(loadClearanceSetting(deps(fetch))).resolves.toEqual({ rule: 'anesthesia', applied: true });
    expect(fetch.mock.calls[0][0]).toBe('https://server.test/api/anesthesia/clearance-setting');
    expect(fetch.mock.calls[0][1]?.method).toBe('GET');

    await expect(saveClearanceSetting(deps(fetch), 'both')).resolves.toEqual({ rule: 'both', applied: true });
    const [url, init] = fetch.mock.calls[1];
    expect(url).toBe('https://server.test/api/anesthesia/clearance-setting');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ rule: 'both' });
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  test('an unknown rule from the server reads as the default', async () => {
    const fetch = jest.fn(async () => ok({ rule: 'nonsense' }));
    await expect(loadClearanceSetting(deps(fetch))).resolves.toEqual({ rule: 'triage', applied: false });
  });

  test("a refusal throws the server's sentence (anesthesia routes say it in `error`)", async () => {
    const fetch = jest.fn(async () => no(403, { error: 'Only an admin can change the clearance setting.' }));
    await expect(saveClearanceSetting(deps(fetch), 'both')).rejects.toThrow('Only an admin can change the clearance setting.');
  });

  test('the saved line is the web toast', () => {
    expect(CLEARANCE_SAVED).toBe(
      'The clearances needed before surgery are changed for everyone. It can take a minute to reach other screens.',
    );
  });
});

describe("the leads' switch", () => {
  test("is read from the History route's `about`, as on the web", async () => {
    const fetch = jest.fn(async (_url: string, _init?: RequestInit) => ok(about(true)));
    await expect(loadLeadsSwitch(deps(fetch))).resolves.toBe(true);
    expect(fetch.mock.calls[0][0]).toBe('https://server.test/api/anesthesia/list-changes?list=drug_list');
  });

  test('reads as unknown (null) when it cannot be read', async () => {
    await expect(loadLeadsSwitch(deps(jest.fn(async () => no(404, { error: 'Not found' }))))).resolves.toBeNull();
    await expect(loadLeadsSwitch(deps(jest.fn(async () => ok({ changes: [] }))))).resolves.toBeNull();
    await expect(loadLeadsSwitch(deps(jest.fn(async () => { throw new Error('offline'); })))).resolves.toBeNull();
  });

  test('is saved with the organization profile, then read back from the server', async () => {
    const fetch = jest.fn(async (url: string, _init?: RequestInit) => (url.endsWith('/org-profile') ? ok({ ok: true }) : ok(about(false))));
    await expect(saveLeadsSwitch(deps(fetch), false)).resolves.toBe(false);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://server.test/api/admin/POST/org-profile');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ anesthesiaLeadsEditLists: false });
    expect(fetch.mock.calls[1][0]).toBe('https://server.test/api/anesthesia/list-changes?list=drug_list');
  });

  test('a refused save throws and reads nothing back', async () => {
    const fetch = jest.fn(async () => no(403, { message: 'Not available in the demo.' }));
    await expect(saveLeadsSwitch(deps(fetch), true)).rejects.toThrow('Not available in the demo.');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
