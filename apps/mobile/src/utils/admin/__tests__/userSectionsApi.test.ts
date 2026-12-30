// userSectionsApi: each call of the phone admin's user sections (admin parity M1b) goes to the
// route the web uses, with the method and body that route reads, and answers a result the
// screen can show (the server's sentence, or the no-connection line) instead of throwing.
jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'admin-token' },
}));
jest.mock('../../../config', () => ({
  getApiUrl: (endpoint = '') => `https://clinic.example.test/api${endpoint}`,
}));
jest.mock('../../../services/sessionEvents', () => ({
  sessionEvents: { emitUnauthorized: jest.fn() },
}));

import {
  clearSignInLimit,
  fetchAllUsersLog,
  fetchCallLog,
  fetchMedicalLicences,
  fetchPendingAdminCreated,
  fetchSignupTelegram,
  searchPeople,
  sendFollowUpEmail,
} from '../userSectionsApi';
import { sessionEvents } from '../../../services/sessionEvents';
import { NO_CONNECTION_MESSAGE } from '../../apiFailure';

const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

function lastCall(): { url: string; method: string; body: unknown; auth: string | undefined } {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  return {
    url,
    method: init.method,
    body: init.body === undefined ? undefined : JSON.parse(init.body),
    auth: init.headers.Authorization,
  };
}

const BASE = 'https://clinic.example.test/api';

beforeEach(() => {
  fetchMock.mockReset();
  (globalThis as { fetch: unknown }).fetch = fetchMock;
  (sessionEvents.emitUnauthorized as jest.Mock).mockClear();
});

describe('new signups', () => {
  it('reads the staff bot links from GET new-users, by id', async () => {
    fetchMock.mockResolvedValue(
      answer(200, {
        users: [
          { id: 'u1', telegramLinked: 'l1', telegramUsername: 'noor', telegramFirstName: 'Noor' },
          { id: 'u2', telegramLinked: null, telegramUsername: null, telegramFirstName: null },
        ],
        totalPages: 1,
        currentPage: 1,
      }),
    );
    const result = await fetchSignupTelegram();
    expect(lastCall()).toMatchObject({
      url: `${BASE}/admin/GET/new-users?page=1&limit=100`,
      method: 'GET',
      auth: 'Bearer admin-token',
    });
    expect(result).toEqual({
      ok: true,
      data: {
        u1: { telegramLinked: 'l1', telegramUsername: 'noor', telegramFirstName: 'Noor' },
        u2: { telegramLinked: null, telegramUsername: null, telegramFirstName: null },
      },
    });
  });

  it('asks the licence route for the person', async () => {
    fetchMock.mockResolvedValue(answer(200, { licenses: [], userId: 'u 1', userName: 'Noor Test' }));
    await fetchMedicalLicences('u 1');
    expect(lastCall()).toMatchObject({ url: `${BASE}/admin/get-medical-license?userId=u%201`, method: 'GET' });
  });

  it("says the route's words when there is no licence (404)", async () => {
    fetchMock.mockResolvedValue(answer(404, { error: 'User has no medical licenses' }));
    expect(await fetchMedicalLicences('u1')).toEqual({
      ok: false,
      status: 404,
      message: 'User has no medical licenses',
    });
  });
});

describe('create user', () => {
  it('lists the pending admin-created accounts', async () => {
    fetchMock.mockResolvedValue(answer(200, { success: true, pendingUsers: [] }));
    const result = await fetchPendingAdminCreated();
    expect(lastCall()).toMatchObject({ url: `${BASE}/admin-signup/pending-users`, method: 'GET' });
    expect(result).toEqual({ ok: true, data: { success: true, pendingUsers: [] } });
  });

  it('sends a follow-up with the user id only', async () => {
    fetchMock.mockResolvedValue(answer(200, { success: true }));
    await sendFollowUpEmail('u1');
    expect(lastCall()).toMatchObject({
      url: `${BASE}/admin-signup/send-follow-up`,
      method: 'POST',
      body: { userId: 'u1' },
    });
  });
});

describe('admin management', () => {
  it('searches by name or email with ?query=', async () => {
    fetchMock.mockResolvedValue(
      answer(200, { users: [{ id: 'u1', email: 'sara@example.org', firstName: 'Sara', lastName: 'Ali' }] }),
    );
    const result = await searchPeople('  Sara Ali ');
    expect(lastCall()).toMatchObject({ url: `${BASE}/admin/GET/search-users?query=Sara%20Ali`, method: 'GET' });
    expect(result.ok && result.data.map(u => u.id)).toEqual(['u1']);
  });
});

describe('password reset', () => {
  it('clears the sign-in lock with the user id', async () => {
    fetchMock.mockResolvedValue(answer(200, { success: true }));
    await clearSignInLimit('u1');
    expect(lastCall()).toMatchObject({
      url: `${BASE}/admin/POST/clear-sign-in-limit`,
      method: 'POST',
      body: { userId: 'u1' },
    });
  });

  it("gives the demo's own words for a refused change", async () => {
    fetchMock.mockResolvedValue(
      answer(403, { error: 'Not available in the demo', demo: true, code: 'demo_blocked' }),
    );
    const result = await clearSignInLimit('u1');
    expect(result).toEqual({ ok: false, status: 403, message: 'Not available in the demo' });
  });
});

describe('user logs', () => {
  it('pages the all-users edit log', async () => {
    fetchMock.mockResolvedValue(answer(200, { logs: [], pagination: { total: 0, page: 2, limit: 25, totalPages: 0 } }));
    await fetchAllUsersLog(2);
    expect(lastCall()).toMatchObject({ url: `${BASE}/user-profile-logs?page=2&limit=25`, method: 'GET' });
  });

  it('pages the call log, with the status filter only when one is chosen', async () => {
    fetchMock.mockResolvedValue(answer(200, { calls: [], pagination: { total: 0, page: 1, limit: 25, totalPages: 0 } }));
    await fetchCallLog(1);
    expect(lastCall().url).toBe(`${BASE}/admin/GET/call-logs?page=1&limit=25`);
    await fetchCallLog(3, 'missed');
    expect(lastCall().url).toBe(`${BASE}/admin/GET/call-logs?page=3&limit=25&status=missed`);
  });
});

describe('failures', () => {
  it('no answer: the no-connection line, status 0', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    expect(await fetchAllUsersLog(1)).toEqual({ ok: false, status: 0, message: NO_CONNECTION_MESSAGE });
  });

  it('401: asks AuthContext to check the session', async () => {
    fetchMock.mockResolvedValue(answer(401, { error: 'Unauthorized' }));
    const result = await fetchPendingAdminCreated();
    expect(result.ok).toBe(false);
    expect(sessionEvents.emitUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('an HTML error page never reaches the screen', async () => {
    fetchMock.mockResolvedValue(answer(500, '<html>oops</html>'));
    const result = await fetchCallLog(1);
    expect(result).toEqual({ ok: false, status: 500, message: "Couldn't load the call log (500)" });
  });
});
