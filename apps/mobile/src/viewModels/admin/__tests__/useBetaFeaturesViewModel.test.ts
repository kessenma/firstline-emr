// The phone admin's Beta features view model: the last gate before a choice of limit table goes
// to the server. Nothing empty and nothing that is already in use is sent.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { LIMIT_CHOICE_UNCHANGED, OWN_TABLE_NEEDS_A_ROW, emptyOwnRow } from '@firstline/shared/anesthesia';

let mockSynced = {
  settings: { tableId: null as string | null, ownRows: [] as unknown[] },
  pickedByName: null as string | null,
  pickedAt: null as string | null,
};
jest.mock('../../../hooks/useAnesthesiaLimits', () => ({
  tableOf: () => null,
  useLimitSettings: () => ({ choice: mockSynced }),
}));
jest.mock('../../../config', () => ({ getApiUrl: (endpoint: string) => `https://server.test/api${endpoint}` }));
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../services/OrgProfileService', () => ({
  orgProfileStore: { betaFeaturesChanged: jest.fn(async () => {}) },
}));
jest.mock('../../../utils/anesthesia/ids', () => ({ newRecordId: () => 'id-1' }));

import { useBetaFeaturesViewModel } from '../useBetaFeaturesViewModel';

const feature = {
  key: 'anesthesia_record', title: 'Anesthesia record', description: 'd', enabled: true,
  changedAt: '2026-03-03T14:05:00.000Z', changedById: 'u', changedByName: 'Amira Haddad',
};
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;

describe('saving the limit table from the phone admin', () => {
  const realFetch = global.fetch;
  let posts: { url: string; body: unknown }[];

  beforeEach(() => {
    posts = [];
    mockSynced = { settings: { tableId: null, ownRows: [] }, pickedByName: null, pickedAt: null };
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(init.body as string);
        posts.push({ url, body });
        return ok({ current: { id: body.id, tableId: body.tableId, ownRows: body.ownRows, pickedById: 'u', pickedByName: 'Amira Haddad', pickedAt: '2026-03-03T14:06:00.000Z' } });
      }
      return ok({ features: [feature] });
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  const ready = async () => {
    const hook = renderHook(() => useBetaFeaturesViewModel());
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook;
  };
  const save = async (hook: Awaited<ReturnType<typeof ready>>, settings: Parameters<ReturnType<typeof useBetaFeaturesViewModel>['saveLimit']>[0]) => {
    let taken = false;
    await act(async () => {
      taken = await hook.result.current.saveLimit(settings);
    });
    return taken;
  };

  it('nobody has picked: an untouched "off" is not sent, so no empty row is made', async () => {
    const hook = await ready();
    expect(await save(hook, { tableId: null, ownRows: [] })).toBe(false);
    expect(hook.result.current.limitError).toBe(LIMIT_CHOICE_UNCHANGED);
    expect(posts).toEqual([]);
  });

  it('our own table without a complete row is not sent', async () => {
    const hook = await ready();
    expect(await save(hook, { tableId: 'own', ownRows: [] })).toBe(false);
    expect(hook.result.current.limitError).toBe(OWN_TABLE_NEEDS_A_ROW);
    expect(await save(hook, { tableId: 'own', ownRows: [emptyOwnRow()] })).toBe(false);
    expect(posts).toEqual([]);
  });

  it('the table already in use is not sent again; another one is, once', async () => {
    mockSynced = { settings: { tableId: 'statpearls', ownRows: [] }, pickedByName: 'Amira Haddad', pickedAt: '2026-03-03T14:05:00.000Z' };
    const hook = await ready();
    expect(await save(hook, { tableId: 'statpearls', ownRows: [] })).toBe(false);
    expect(posts).toEqual([]);
    expect(await save(hook, { tableId: 'load_calc', ownRows: [] })).toBe(true);
    expect(posts).toEqual([
      { url: 'https://server.test/api/anesthesia/limit-table', body: { id: 'id-1', tableId: 'load_calc', ownRows: [] } },
    ]);
    expect(hook.result.current.limitError).toBeNull();
    // What the server answered is now the choice in use, so the same choice is not sent twice.
    expect(hook.result.current.limitChoice.settings).toEqual({ tableId: 'load_calc', ownRows: [] });
    expect(await save(hook, { tableId: 'load_calc', ownRows: [] })).toBe(false);
    expect(posts).toHaveLength(1);
  });

  it('our own table with a complete row is sent as typed', async () => {
    const row = { ...emptyOwnRow(), name: 'Madeupcaine', mgPerKg: '4' };
    const hook = await ready();
    expect(await save(hook, { tableId: 'own', ownRows: [row] })).toBe(true);
    expect(posts.map((p) => p.body)).toEqual([{ id: 'id-1', tableId: 'own', ownRows: [row] }]);
  });
});

describe('switching a beta feature from the phone admin', () => {
  const realFetch = global.fetch;
  const changed: jest.Mock = jest.requireMock('../../../services/OrgProfileService').orgProfileStore.betaFeaturesChanged;
  const other = { ...feature, key: 'made_up_feature', title: 'Made-up feature', enabled: true };

  beforeEach(() => {
    changed.mockClear();
    changed.mockImplementation(async () => {});
    mockSynced = { settings: { tableId: null, ownRows: [] }, pickedByName: null, pickedAt: null };
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  const serverAnswers = (afterSwitch: () => Response | Promise<Response>) => {
    global.fetch = jest.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? afterSwitch() : ok({ features: [feature, other] }),
    ) as unknown as typeof fetch;
  };
  const ready = async () => {
    const hook = renderHook(() => useBetaFeaturesViewModel());
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return hook;
  };

  it('hands the keys the server says are on to this phone\'s copy of the profile, at once', async () => {
    serverAnswers(() => ok({ features: [{ ...feature, enabled: false }, other] }));
    const hook = await ready();
    await act(async () => {
      await hook.result.current.setEnabled('anesthesia_record', false);
    });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith(['made_up_feature']);
    expect(hook.result.current.notice).toBe('Anesthesia record is now off for everyone.');
    expect(hook.result.current.features.find((f) => f.key === 'anesthesia_record')?.enabled).toBe(false);
  });

  it('a refused switch changes nothing on the phone', async () => {
    serverAnswers(() => ({ ok: false, status: 403, text: async () => JSON.stringify({ message: 'Only an admin can change this.' }) }) as unknown as Response);
    const hook = await ready();
    await act(async () => {
      await hook.result.current.setEnabled('anesthesia_record', false);
    });
    expect(changed).not.toHaveBeenCalled();
    expect(hook.result.current.notice).toBe('Not changed. Only an admin can change this.');
  });

  it('trouble updating the copy does not read as "Not changed": the switch was made', async () => {
    serverAnswers(() => ok({ features: [{ ...feature, enabled: false }, other] }));
    changed.mockImplementation(async () => {
      throw new Error('storage is full');
    });
    const hook = await ready();
    await act(async () => {
      await hook.result.current.setEnabled('anesthesia_record', false);
    });
    expect(hook.result.current.notice).toBe('Anesthesia record is now off for everyone.');
  });
});
