// The phone admin's Beta features view model, the two anesthesia settings (admin parity M5b):
// read only while the record is on, saved through the web's routes, and what they are now is
// the server's answer.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { LEADS_SWITCH_NOT_SAVED, LEADS_SWITCH_SAVED_OFF, LEADS_SWITCH_SAVED_ON } from '@firstline/shared/anesthesia';

jest.mock('../../../hooks/useAnesthesiaLimits', () => ({
  tableOf: () => null,
  useLimitSettings: () => ({ choice: { settings: { tableId: null, ownRows: [] }, pickedByName: null, pickedAt: null } }),
}));
jest.mock('../../../config', () => ({ getApiUrl: (endpoint: string) => `https://server.test/api${endpoint}` }));
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../services/OrgProfileService', () => ({
  orgProfileStore: { betaFeaturesChanged: jest.fn(async () => {}) },
}));
jest.mock('../../../utils/anesthesia/ids', () => ({ newRecordId: () => 'id-1' }));

import { useBetaFeaturesViewModel } from '../useBetaFeaturesViewModel';
import { CLEARANCE_SAVED } from '../../../utils/admin/betaFeaturesApi';

const feature = (enabled: boolean) => ({
  key: 'anesthesia_record', title: 'Anesthesia record', description: 'd', enabled,
  changedAt: '2026-03-03T14:05:00.000Z', changedById: 'u', changedByName: 'Amira Haddad',
});
const answer = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;

describe('Beta features: the clearance setting and the leads switch', () => {
  const realFetch = global.fetch;
  let calls: { url: string; method: string; body?: unknown }[];
  let enabled: boolean;
  let rule: string;
  let leads: boolean;
  let refuse: Record<string, { status: number; body: unknown }>;

  beforeEach(() => {
    calls = [];
    enabled = true;
    rule = 'triage';
    leads = false;
    refuse = {};
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      calls.push({ url, method, body });
      const path = url.replace('https://server.test/api', '');
      const refusal = refuse[`${method} ${path}`];
      if (refusal) return answer(refusal.status, refusal.body);
      if (path === '/admin/GET/beta-features') return answer(200, { features: [feature(enabled)] });
      if (path === '/anesthesia/clearance-setting') {
        if (method === 'POST') rule = body.rule;
        return answer(200, { rule, applied: true });
      }
      if (path === '/anesthesia/list-changes?list=drug_list') {
        return answer(200, { changes: [], about: { as: 'admin', mayChange: [], leadsMayChange: leads } });
      }
      if (path === '/admin/POST/org-profile') {
        leads = body.anesthesiaLeadsEditLists;
        return answer(200, { ok: true });
      }
      return answer(404, {});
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

  it('reads both while the record is on', async () => {
    rule = 'both';
    leads = true;
    const { result } = await ready();
    await waitFor(() => expect(result.current.clearance).toEqual({ rule: 'both', applied: true }));
    expect(result.current.leadsMayChange).toBe(true);
    expect(result.current.settingsError).toBeNull();
  });

  it('reads neither while the record is off', async () => {
    enabled = false;
    const { result } = await ready();
    expect(result.current.clearance).toBeNull();
    expect(calls.map((c) => c.url).filter((u) => u.includes('/anesthesia/'))).toEqual([]);
  });

  it("reads all again when the dashboard's refresh draws the section afresh (M7)", async () => {
    // The dashboard keys the open section by its refresh count (AdminDashboardView), so a pull
    // to refresh unmounts this view model and mounts a new one: what changed elsewhere shows.
    const first = await ready();
    await waitFor(() => expect(first.result.current.clearance?.rule).toBe('triage'));
    expect(first.result.current.leadsMayChange).toBe(false);
    rule = 'both';
    leads = true;
    first.unmount();
    const reads = calls.length;
    const second = await ready();
    await waitFor(() => expect(second.result.current.clearance?.rule).toBe('both'));
    expect(second.result.current.leadsMayChange).toBe(true);
    const again = calls.slice(reads).map((c) => c.url.replace('https://server.test/api', ''));
    expect(again).toEqual(
      expect.arrayContaining([
        '/admin/GET/beta-features',
        '/anesthesia/clearance-setting',
        '/anesthesia/list-changes?list=drug_list',
      ]),
    );
  });

  it('saves a clearance choice and shows what the server saved', async () => {
    const { result } = await ready();
    await waitFor(() => expect(result.current.clearance?.rule).toBe('triage'));
    await act(async () => {
      await result.current.setClearance('anesthesia');
    });
    expect(calls.filter((c) => c.method === 'POST').map((c) => [c.url, c.body])).toEqual([
      ['https://server.test/api/anesthesia/clearance-setting', { rule: 'anesthesia' }],
    ]);
    expect(result.current.clearance?.rule).toBe('anesthesia');
    expect(result.current.settingsNotice).toBe(CLEARANCE_SAVED);
  });

  it("a refused clearance choice keeps what was there and says why", async () => {
    refuse['POST /anesthesia/clearance-setting'] = { status: 403, body: { error: 'Not available in the demo.' } };
    const { result } = await ready();
    await waitFor(() => expect(result.current.clearance?.rule).toBe('triage'));
    await act(async () => {
      await result.current.setClearance('both');
    });
    expect(result.current.clearance?.rule).toBe('triage');
    expect(result.current.settingsNotice).toBe('Not saved. Not available in the demo.');
  });

  it('switches the leads switch and takes its state from the server', async () => {
    const { result } = await ready();
    await waitFor(() => expect(result.current.leadsMayChange).toBe(false));
    await act(async () => {
      await result.current.setLeadsSwitch(true);
    });
    expect(calls.filter((c) => c.method === 'POST').map((c) => [c.url, c.body])).toEqual([
      ['https://server.test/api/admin/POST/org-profile', { anesthesiaLeadsEditLists: true }],
    ]);
    expect(result.current.leadsMayChange).toBe(true);
    expect(result.current.settingsNotice).toBe(LEADS_SWITCH_SAVED_ON);

    await act(async () => {
      await result.current.setLeadsSwitch(false);
    });
    expect(result.current.leadsMayChange).toBe(false);
    expect(result.current.settingsNotice).toBe(LEADS_SWITCH_SAVED_OFF);
  });

  it('a refused switch stays as it was and says so', async () => {
    refuse['POST /admin/POST/org-profile'] = { status: 403, body: { message: 'Not available in the demo.' } };
    const { result } = await ready();
    await waitFor(() => expect(result.current.leadsMayChange).toBe(false));
    await act(async () => {
      await result.current.setLeadsSwitch(true);
    });
    expect(result.current.leadsMayChange).toBe(false);
    expect(result.current.settingsNotice).toBe(LEADS_SWITCH_NOT_SAVED);
  });

  it('a clearance setting that cannot be read says so; the switch alone reads as unknown', async () => {
    refuse['GET /anesthesia/clearance-setting'] = { status: 500, body: { error: 'Something went wrong.' } };
    const { result } = await ready();
    await waitFor(() => expect(result.current.settingsError).toBe('Something went wrong.'));

    delete refuse['GET /anesthesia/clearance-setting'];
    refuse['GET /anesthesia/list-changes?list=drug_list'] = { status: 404, body: {} };
    await act(async () => {
      await result.current.reloadSettings();
    });
    expect(result.current.settingsError).toBeNull();
    expect(result.current.leadsMayChange).toBeNull();
  });
});
