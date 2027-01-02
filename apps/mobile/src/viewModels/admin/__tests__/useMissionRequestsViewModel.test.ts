// useMissionRequestsViewModel (admin parity M3): Mission Join Requests reads the synced
// mission_requests with their users and missions, filters like the web, and sends a decision to
// the review route with the web's body. A sent decision shows at once and gives way to the
// synced row once sync brings it.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { CLINICIAN } from '@firstline/shared/user';

type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[]; run(...params: unknown[]): unknown };
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };

const mockDb: { current: Db | null } = { current: null };

jest.mock('../../../hooks/powersync', () => ({
  usePowerSync: () => ({ isInitialized: true }),
  usePowerSyncQuery: (sql: string) => {
    try {
      return { data: mockDb.current!.prepare(sql).all(), error: null, loading: false, isRefetching: false, refetch: jest.fn() };
    } catch (error) {
      return { data: undefined, error, loading: false, isRefetching: false, refetch: jest.fn() };
    }
  },
}));
const mockToken: { value: string | null } = { value: 't' };
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => mockToken.value } }));
jest.mock('../../../config', () => ({
  getApiUrl: (path = '') => `https://clinic.example.test/api${path}`,
}));

import { useMissionRequestsViewModel } from '../useMissionRequestsViewModel';

function seed(): Db {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE mission_requests (id TEXT PRIMARY KEY, user_id TEXT, mission_id TEXT,
    status TEXT, reviewed_by TEXT, reviewed_at TEXT, review_notes TEXT, created_at TEXT, updated_at TEXT)`);
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, first_name TEXT, last_name TEXT, email TEXT, account_type TEXT)');
  db.exec('CREATE TABLE missions (id TEXT PRIMARY KEY, name TEXT, country TEXT)');
  db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run('u1', 'Sara', 'Khalil', 'sara@example.org', CLINICIAN);
  db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run('u2', 'Omar', 'Haddad', 'omar@example.org', CLINICIAN);
  db.prepare('INSERT INTO missions VALUES (?, ?, ?)').run('m1', 'Amman Spring', 'Jordan');
  const add = db.prepare(
    'INSERT INTO mission_requests (id, user_id, mission_id, status, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  add.run('r1', 'u1', 'm1', 'pending', '2026-12-10 09:00:00Z');
  add.run('r2', 'u2', 'm1', 'pending', '2026-12-11 09:00:00Z');
  add.run('r3', 'u2', 'm1', 'denied', '2026-11-11 09:00:00Z');
  return db;
}

function answer(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
    json: () => Promise.resolve(body),
  });
}

describe('useMissionRequestsViewModel', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    mockDb.current = seed();
    mockToken.value = 't';
    fetchMock.mockReset();
    (global as unknown as { fetch: unknown }).fetch = fetchMock;
  });

  it('counts every status, shows pending first, and searches like the web', async () => {
    const { result } = renderHook(() => useMissionRequestsViewModel());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.counts).toEqual({ pending: 2, approved: 0, denied: 1 });
    expect(result.current.total).toBe(3);
    expect(result.current.filter).toBe('pending');
    expect(result.current.requests.map((r) => r.id)).toEqual(['r2', 'r1']);

    act(() => result.current.setFilter('all'));
    act(() => result.current.setSearchTerm('sara'));
    expect(result.current.requests.map((r) => r.id)).toEqual(['r1']);
    expect(result.current.requests[0]).toMatchObject({ missionName: 'Amman Spring', userEmail: 'sara@example.org' });
  });

  it("sends the web's body to the review route and shows the decision until sync brings it", async () => {
    fetchMock.mockReturnValueOnce(answer(200, { message: 'ok' }));
    const { result, rerender } = renderHook(() => useMissionRequestsViewModel());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.review('r1', 'approve', '  welcome ');
    });
    expect(outcome).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://clinic.example.test/api/admin/POST/review-mission-request');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer t');
    expect(JSON.parse(init.body)).toEqual({ requestId: 'r1', action: 'approve', reviewNotes: 'welcome' });

    // Laid over the synced (still pending) row: it leaves the pending list at once.
    expect(result.current.counts).toEqual({ pending: 1, approved: 1, denied: 1 });
    expect(result.current.requests.map((r) => r.id)).toEqual(['r2']);
    act(() => result.current.setFilter('approved'));
    expect(result.current.requests[0]).toMatchObject({ id: 'r1', reviewNotes: 'welcome', waitingForSync: true });

    // Sync brings the server's row: shown as it is, no longer waiting.
    mockDb.current!.prepare("UPDATE mission_requests SET status = 'approved', review_notes = 'welcome' WHERE id = 'r1'").run();
    rerender({});
    await waitFor(() => expect(result.current.requests[0].waitingForSync).toBe(false));
    expect(result.current.requests[0]).toMatchObject({ id: 'r1', status: 'approved' });
  });

  it("shows the route's own sentence when it refuses, and changes nothing", async () => {
    fetchMock.mockReturnValueOnce(answer(400, { message: 'Request has already been reviewed' }));
    const { result } = renderHook(() => useMissionRequestsViewModel());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.review('r2', 'deny');
    });
    expect(outcome).toEqual({ ok: false, message: 'Request has already been reviewed' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ requestId: 'r2', action: 'deny' });
    expect(result.current.counts.pending).toBe(2);
    expect(result.current.processingId).toBeNull();
  });

  it('says so when there is no connection or no session', async () => {
    fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError('Network request failed')));
    const { result } = renderHook(() => useMissionRequestsViewModel());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    let outcome: { ok: boolean; message?: string } | undefined;
    await act(async () => {
      outcome = await result.current.review('r2', 'approve');
    });
    expect(outcome?.ok).toBe(false);
    expect(outcome?.message).toMatch(/Couldn't reach the server/);

    mockToken.value = null;
    await act(async () => {
      outcome = await result.current.review('r2', 'approve');
    });
    expect(outcome?.message).toMatch(/signed out/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows an error when the local table cannot be read', async () => {
    mockDb.current = new DatabaseSync(':memory:');
    const { result } = renderHook(() => useMissionRequestsViewModel());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.isLoading).toBe(false);
  });
});
