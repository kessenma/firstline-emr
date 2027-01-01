// The admin calls behind the phone's Modules section (utils/admin/modulesApi.ts).
import { applyPreset, loadModules, moduleLastChange, modulesAnswer, modulesIntro, setModule } from '../modulesApi';
import type { AdminCallDeps } from '../betaFeaturesApi';

describe('the admin calls behind Modules', () => {
  const answer = {
    modules: [
      {
        key: 'surgery', title: 'Surgery and theatre', description: 'd', beta: false, requires: [], defaultOn: true,
        enabled: false, on: false, changedAt: '2027-01-03T14:05:00.000Z', changedById: 'u', changedByName: 'Amira Haddad',
      },
    ],
    preset: 'telehealth',
    workStyle: 'programs',
    missionWord: 'program',
    specialtyFields: [{ key: 'orthopedics', name: 'Orthopedics', inUse: false }],
  };
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;
  const no = (status: number, text: string) => ({ ok: false, status, json: async () => JSON.parse(text), text: async () => text }) as unknown as Response;
  const deps = (fetch: jest.Mock): AdminCallDeps => ({ fetch, apiUrl: (e) => `https://server.test/api${e}`, token: 'tok' });

  test('the list is read from the admin route with the account’s token', async () => {
    const fetch = jest.fn(async () => ok(answer));
    await expect(loadModules(deps(fetch))).resolves.toEqual(answer);
    expect(fetch).toHaveBeenCalledWith('https://server.test/api/admin/GET/modules', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
    });
  });

  test('a switch posts the key and the new state; a preset posts the preset', async () => {
    const fetch = jest.fn(async () => ok(answer));
    await setModule(deps(fetch), 'surgery', false);
    await applyPreset(deps(fetch), 'telehealth');
    const bodies = fetch.mock.calls.map((c) => {
      const [url, init] = c as unknown as [string, RequestInit];
      return [url, init.method, JSON.parse(init.body as string)];
    });
    expect(bodies).toEqual([
      ['https://server.test/api/admin/POST/modules', 'POST', { key: 'surgery', enabled: false }],
      ['https://server.test/api/admin/POST/modules', 'POST', { preset: 'telehealth' }],
    ]);
  });

  test('a refusal is thrown as the server’s sentence (the demo’s, for one)', async () => {
    const refused = jest.fn(async () => no(403, '{"message":"Not available in the demo"}'));
    await expect(applyPreset(deps(refused), 'both')).rejects.toThrow('Not available in the demo');
  });

  test('an answer missing its lists reads as empty lists and today’s defaults', () => {
    expect(modulesAnswer({})).toEqual({ modules: [], preset: null, workStyle: 'missions', missionWord: 'mission', specialtyFields: [] });
  });

  test('the wording: intro without switching sentences on a demo; who switched it and when', () => {
    expect(modulesIntro(true)).toBe('Parts of Firstline your organization switches on or off as a whole.');
    expect(modulesIntro(false)).toContain('nothing recorded is removed');
    expect(moduleLastChange(answer.modules[0])).toMatch(/^Switched off by Amira Haddad on /);
    expect(moduleLastChange({ ...answer.modules[0], changedAt: null })).toBe('Never switched. On by default.');
  });
});
