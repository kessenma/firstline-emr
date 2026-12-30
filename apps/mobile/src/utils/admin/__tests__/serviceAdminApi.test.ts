// serviceAdminApi: each call the phone's service sections make (admin-parity M5a): address,
// method, body and session header, and what they answer when the server refuses or can't be
// reached (D6: "no connection" is said, never shown as an empty list).

jest.mock('../../../config', () => ({
  getApiUrl: (path = '') => `https://clinic.example.test/api${path}`,
}));
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import {
  checkTotp,
  checkZitadel,
  getAuthMigrationStatus,
  getProcessedPage,
  getServerLinks,
  getStorageOwner,
  getSyncStats,
} from '../serviceAdminApi';
import { NO_PROCESSED_FILTERS } from '../powerSyncAdmin';
import { NO_CONNECTION_MESSAGE } from '../../apiFailure';

const { sessionEvents } = jest.requireMock('../../../services/sessionEvents') as {
  sessionEvents: { emitUnauthorized: jest.Mock };
};

function answer(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

let fetchMock: jest.Mock;
beforeEach(() => {
  fetchMock = jest.fn(async () => answer(200, {}));
  (globalThis as any).fetch = fetchMock;
  sessionEvents.emitUnauthorized.mockClear();
});

const lastCall = () => fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [string, RequestInit];

describe('reads', () => {
  it('sync stats: GET with the session header', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { tables: [], totalDiskBytes: 0, totalRows: 0, tableCount: 0 }));
    const res = await getSyncStats();
    expect(res.ok).toBe(true);
    const [url, init] = lastCall();
    expect(url).toBe('https://clinic.example.test/api/powersync/sync-stats');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('processed page: the paged address, the answer read with defaults', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { items: [{ id: 'a' }], hasMore: true, total: 30 }));
    const res = await getProcessedPage({ ...NO_PROCESSED_FILTERS, operation: 'create' }, 20);
    expect(lastCall()[0]).toBe(
      'https://clinic.example.test/api/powersync/processed-queue?limit=20&offset=20&operation=create',
    );
    expect(res.ok && res.data.items[0]).toMatchObject({ id: 'a', operation: 'update', source: 'web' });
  });

  it('storage owner: category, scope and (licences only) key, encoded', async () => {
    await getStorageOwner({ categoryId: 'medical-licenses', key: 'licenses/a b.pdf' });
    expect(lastCall()[0]).toBe(
      'https://clinic.example.test/api/admin/GET/image-storage/owner?category=medical-licenses&key=licenses%2Fa%20b.pdf',
    );
    await getStorageOwner({ categoryId: 'patient-photos', scopeId: 'p1' });
    expect(lastCall()[0]).toBe(
      'https://clinic.example.test/api/admin/GET/image-storage/owner?category=patient-photos&scopeId=p1',
    );
  });

  it('server links and the sign-in move status use the admin GET routes', async () => {
    await getServerLinks();
    expect(lastCall()[0]).toBe('https://clinic.example.test/api/admin/GET/server-links');
    await getAuthMigrationStatus();
    expect(lastCall()[0]).toBe('https://clinic.example.test/api/admin/GET/auth-migration/status');
  });
});

describe('sign-in move checks', () => {
  it('2FA: POSTs the trimmed email and the code as JSON', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { ok: false, error: 'Code did not validate.' }));
    const res = await checkTotp('  a@b.test ', '123456');
    const [url, init] = lastCall();
    expect(url).toBe('https://clinic.example.test/api/auth/verify/totp');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ email: 'a@b.test', code: '123456' });
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    // A wrong code is a normal answer, not a failed call.
    expect(res).toEqual({ ok: true, data: { ok: false, error: 'Code did not validate.' } });
  });

  it("2FA: the route's own words when it refuses", async () => {
    fetchMock.mockResolvedValueOnce(answer(404, { ok: false, error: 'No account found with this email' }));
    const res = await checkTotp('x@b.test', '123456');
    expect(res).toMatchObject({ ok: false, error: 'No account found with this email', offline: false, status: 404 });
    expect(sessionEvents.emitUnauthorized).not.toHaveBeenCalled();
  });

  it('Zitadel: GET', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { reachable: true, issuerMatches: true, domain: 'auth.example.test' }));
    const res = await checkZitadel();
    expect(lastCall()[0]).toBe('https://clinic.example.test/api/auth/verify/zitadel');
    expect(res.ok).toBe(true);
  });
});

describe('failures', () => {
  it('says no connection when the request never reaches the server', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    expect(await getSyncStats()).toEqual({ ok: false, error: NO_CONNECTION_MESSAGE, offline: true, status: 0 });
  });

  it('a 401 asks the app whether the session is over', async () => {
    fetchMock.mockResolvedValueOnce(answer(401, { error: 'Unauthorized' }));
    const res = await getServerLinks();
    expect(res.ok).toBe(false);
    expect(sessionEvents.emitUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('a 403 keeps the server words; a bad body is said, not shown as empty', async () => {
    fetchMock.mockResolvedValueOnce(answer(403, { error: 'Admins only' }));
    expect(await getSyncStats()).toMatchObject({ ok: false, error: 'Admins only', status: 403 });
    fetchMock.mockResolvedValueOnce(answer(200, '<html>'));
    expect(await getSyncStats()).toMatchObject({ ok: false, error: 'Could not load sync stats (unexpected answer)' });
  });
});
