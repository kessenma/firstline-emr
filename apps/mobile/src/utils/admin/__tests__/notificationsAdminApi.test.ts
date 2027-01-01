// notificationsAdminApi: each call Admin › Notifications makes on the phone (admin-parity M2):
// its address, method, body and session header, and what it answers when the server refuses or
// can't be reached (D6: "no connection" is said, never shown as an empty list).

jest.mock('../../../config', () => ({
  getApiUrl: (path = '') => `https://clinic.example.test/api${path}`,
}));
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import {
  deletePushDevice,
  getCentralNotifications,
  getPushDevices,
  getPushGatewayHealth,
  getPushServerHealth,
  getPushStats,
  getUserNotificationsPage,
  sendTestPush,
  setPushDeviceActive,
} from '../notificationsAdminApi';
import { NO_CENTRAL_FILTERS } from '../notificationsAdmin';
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
  fetchMock = jest.fn(async () => answer(200, { notifications: [], totalCount: 0, totalPages: 0 }));
  (globalThis as any).fetch = fetchMock;
  sessionEvents.emitUnauthorized.mockClear();
});

const lastCall = () => {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  return { url: url as string, init: init as RequestInit & { headers: Record<string, string> } };
};

describe('lists', () => {
  it('central notifications: GET with the filters and the page', async () => {
    const res = await getCentralNotifications({ ...NO_CENTRAL_FILTERS, type: 'alert' }, 2);
    expect(res).toEqual({ ok: true, data: { notifications: [], totalCount: 0, totalPages: 0 } });
    const { url, init } = lastCall();
    expect(url).toBe('https://clinic.example.test/api/admin/GET/central-notifications?type=alert&page=2&limit=15');
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(init.body).toBeUndefined();
  });

  it('notifications by person: GET with the person id and type', async () => {
    await getUserNotificationsPage({ userId: 'u-1', type: 'message' }, 1);
    expect(lastCall().url).toBe(
      'https://clinic.example.test/api/admin/GET/user-notifications?userId=u-1&type=message&page=1&limit=15',
    );
  });

  it('no answer at all is "no connection", not an empty list', async () => {
    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError('Network request failed');
    });
    expect(await getCentralNotifications(NO_CENTRAL_FILTERS, 1)).toEqual({
      ok: false,
      error: NO_CONNECTION_MESSAGE,
      offline: true,
      status: 0,
    });
  });

  it("a refusal carries the route's own sentence; a 401 asks whether the session ended", async () => {
    fetchMock.mockImplementationOnce(async () => answer(400, { error: 'userId must be an id.', field: 'userId' }));
    expect(await getUserNotificationsPage({ userId: 'x', type: null }, 1)).toEqual({
      ok: false,
      error: 'userId must be an id.',
      offline: false,
      status: 400,
    });
    fetchMock.mockImplementationOnce(async () => answer(401, { error: 'Unauthorized' }));
    await getCentralNotifications(NO_CENTRAL_FILTERS, 1);
    expect(sessionEvents.emitUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('an HTML page is never shown as the message', async () => {
    fetchMock.mockImplementationOnce(async () => answer(502, '<html>Bad gateway</html>'));
    const res = await getCentralNotifications(NO_CENTRAL_FILTERS, 1);
    expect(res).toMatchObject({ ok: false, error: "Couldn't load central notifications (502)" });
  });
});

describe('push monitoring', () => {
  it('reads the three routes the web monitor reads', async () => {
    fetchMock.mockImplementation(async () => answer(200, { status: 'healthy' }));
    await getPushServerHealth();
    expect(lastCall().url).toBe('https://clinic.example.test/api/notifications/health');
    await getPushGatewayHealth();
    expect(lastCall().url).toBe('https://clinic.example.test/api/notifications/gorush-health');
    await getPushStats();
    expect(lastCall().url).toBe('https://clinic.example.test/api/notifications/stats');
  });

  it('a 503 that says "unhealthy" is a status to show, not a failed call', async () => {
    fetchMock.mockImplementationOnce(async () =>
      answer(503, { status: 'unhealthy', service: 'notifications-server', error: 'connection refused' }),
    );
    expect(await getPushServerHealth()).toEqual({
      ok: true,
      data: { status: 'unhealthy', service: 'notifications-server', error: 'connection refused' },
    });
    fetchMock.mockImplementationOnce(async () => answer(403, { error: 'Admin access required' }));
    expect(await getPushGatewayHealth()).toMatchObject({ ok: false, error: 'Admin access required' });
  });
});

describe('push devices', () => {
  it('lists devices and counts, leaving out rows a card cannot show', async () => {
    fetchMock.mockImplementationOnce(async () =>
      answer(200, {
        devices: [{ id: 'd1', platform: 'ios', environment: 'prod' }, { platform: 'android' }],
        stats: { totalDevices: 2 },
      }),
    );
    const res = await getPushDevices();
    expect(lastCall().url).toBe('https://clinic.example.test/api/admin/push-devices');
    expect(res.ok && res.data.devices.map(d => d.id)).toEqual(['d1']);
    expect(res.ok && res.data.stats).toEqual({ totalDevices: 2 });
  });

  it('turns a device off and back on with PATCH and the action', async () => {
    fetchMock.mockImplementation(async () => answer(200, { success: true }));
    await setPushDeviceActive('d 1', false);
    let call = lastCall();
    expect(call.url).toBe('https://clinic.example.test/api/admin/push-devices/d%201');
    expect(call.init.method).toBe('PATCH');
    expect(JSON.parse(call.init.body as string)).toEqual({ action: 'deactivate' });
    expect(call.init.headers['Content-Type']).toBe('application/json');
    await setPushDeviceActive('d1', true);
    call = lastCall();
    expect(JSON.parse(call.init.body as string)).toEqual({ action: 'reactivate' });
  });

  it('deletes with DELETE and sends a test with POST to /test', async () => {
    fetchMock.mockImplementation(async () => answer(200, { success: true }));
    await deletePushDevice('d1');
    expect(lastCall().init.method).toBe('DELETE');
    expect(lastCall().url).toBe('https://clinic.example.test/api/admin/push-devices/d1');
    await sendTestPush('d1');
    expect(lastCall().init.method).toBe('POST');
    expect(lastCall().url).toBe('https://clinic.example.test/api/admin/push-devices/d1/test');
  });

  it("a test the push server refused says the route's sentence", async () => {
    fetchMock.mockImplementationOnce(async () =>
      answer(500, { error: 'Failed to send notification', details: 'fetch failed', status: 502 }),
    );
    expect(await sendTestPush('d1')).toEqual({
      ok: false,
      error: 'Failed to send notification',
      offline: false,
      status: 500,
    });
    fetchMock.mockImplementationOnce(async () =>
      answer(400, { error: 'Cannot send test notification to inactive device' }),
    );
    expect(await sendTestPush('d1')).toMatchObject({ error: 'Cannot send test notification to inactive device' });
  });
});
