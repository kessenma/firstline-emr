// Push monitoring and push devices on the phone (admin-parity M2): the counts and health the
// web shows, each device action sent and the list read again after it, and the answer of a
// refused action kept for the device's card.
import { act, renderHook, waitFor } from '@testing-library/react-native';

jest.mock('../../../utils/admin/notificationsAdminApi', () => ({
  getPushServerHealth: jest.fn(),
  getPushGatewayHealth: jest.fn(),
  getPushStats: jest.fn(),
  getPushDevices: jest.fn(),
  setPushDeviceActive: jest.fn(),
  deletePushDevice: jest.fn(),
  sendTestPush: jest.fn(),
}));

import { usePushDevicesViewModel } from '../usePushDevicesViewModel';
import { PUSH_MONITOR_REFRESH_MS, usePushMonitorViewModel } from '../usePushMonitorViewModel';
import { NO_CONNECTION_MESSAGE } from '../../../utils/apiFailure';

const api = jest.requireMock('../../../utils/admin/notificationsAdminApi') as Record<string, jest.Mock>;

const device = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  userId: 'u1',
  platform: 'ios',
  environment: 'prod',
  isActive: true,
  lastSeenAt: '2026-12-01T10:00:00.000Z',
  deviceId: null,
  deviceModel: 'iPhone',
  appVersion: null,
  buildNumber: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  userName: 'Omar Haddad',
  userEmail: 'omar@example.org',
  ...over,
});

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
});

describe('usePushDevicesViewModel', () => {
  beforeEach(() => {
    api.getPushDevices.mockResolvedValue({
      ok: true,
      data: { devices: [device('a'), device('b', { platform: 'android', isActive: false })], stats: { totalDevices: 2 } },
    });
  });

  it('lists the devices with their counts and filters them', async () => {
    const { result } = renderHook(() => usePushDevicesViewModel());
    await waitFor(() => expect(result.current.devices).toHaveLength(2));
    expect(result.current.stats).toEqual({ totalDevices: 2 });
    act(() => result.current.setFilter('status', 'inactive'));
    expect(result.current.shown.map(d => d.id)).toEqual(['b']);
    act(() => result.current.resetFilters());
    expect(result.current.shown).toHaveLength(2);
  });

  it('turns a device off, then reads the list again', async () => {
    api.setPushDeviceActive.mockResolvedValue({ ok: true, data: { success: true } });
    const { result } = renderHook(() => usePushDevicesViewModel());
    await waitFor(() => expect(api.getPushDevices).toHaveBeenCalledTimes(1));
    await act(async () => {
      await result.current.run('a', 'deactivate');
    });
    expect(api.setPushDeviceActive).toHaveBeenCalledWith('a', false);
    expect(api.getPushDevices).toHaveBeenCalledTimes(2);
    expect(result.current.lastResult).toMatchObject({ deviceId: 'a', action: 'deactivate', ok: true });
    expect(result.current.busyId).toBeNull();
  });

  it('turns one back on and deletes one through their own calls', async () => {
    api.setPushDeviceActive.mockResolvedValue({ ok: true, data: { success: true } });
    api.deletePushDevice.mockResolvedValue({ ok: true, data: { success: true } });
    const { result } = renderHook(() => usePushDevicesViewModel());
    await waitFor(() => expect(api.getPushDevices).toHaveBeenCalledTimes(1));
    await act(async () => {
      await result.current.run('b', 'reactivate');
      await result.current.run('b', 'delete');
    });
    expect(api.setPushDeviceActive).toHaveBeenCalledWith('b', true);
    expect(api.deletePushDevice).toHaveBeenCalledWith('b');
  });

  it("sends a test without reading the list again, and keeps a refusal's sentence", async () => {
    api.sendTestPush
      .mockResolvedValueOnce({ ok: true, data: { success: true } })
      .mockResolvedValueOnce({ ok: false, error: 'Failed to send notification', offline: false, status: 500 });
    const { result } = renderHook(() => usePushDevicesViewModel());
    await waitFor(() => expect(api.getPushDevices).toHaveBeenCalledTimes(1));
    await act(async () => {
      await result.current.run('a', 'test');
    });
    expect(api.sendTestPush).toHaveBeenCalledWith('a');
    expect(api.getPushDevices).toHaveBeenCalledTimes(1);
    expect(result.current.lastResult).toMatchObject({ ok: true, text: 'Test notification sent to the push server.' });
    await act(async () => {
      await result.current.run('a', 'test');
    });
    expect(result.current.lastResult).toEqual({
      deviceId: 'a',
      action: 'test',
      ok: false,
      text: 'Test not sent: Failed to send notification',
    });
  });

  it('says "no connection" when the list got no answer', async () => {
    api.getPushDevices.mockResolvedValue({ ok: false, error: NO_CONNECTION_MESSAGE, offline: true, status: 0 });
    const { result } = renderHook(() => usePushDevicesViewModel());
    await waitFor(() => expect(result.current.offline).toBe(true));
    expect(result.current.error).toBe(NO_CONNECTION_MESSAGE);
  });

  it('reads nothing on a demo or while its tab is closed', async () => {
    renderHook(() => usePushDevicesViewModel(false));
    await act(async () => undefined);
    expect(api.getPushDevices).not.toHaveBeenCalled();
  });
});

describe('usePushMonitorViewModel', () => {
  const healthy = () => {
    api.getPushServerHealth.mockResolvedValue({ ok: true, data: { status: 'healthy', uptime: 90 } });
    api.getPushGatewayHealth.mockResolvedValue({ ok: true, data: { status: 'healthy' } });
    api.getPushStats.mockResolvedValue({
      ok: true,
      data: { total_sent: 5, ios_sent: 3, android_sent: 2, failed: 0, last_24h: 1, last_hour: 0 },
    });
  };

  it('reads health and counts on open', async () => {
    healthy();
    const { result } = renderHook(() => usePushMonitorViewModel());
    await waitFor(() => expect(result.current.lastChecked).not.toBeNull());
    expect(result.current.server?.uptime).toBe(90);
    expect(result.current.gateway?.status).toBe('healthy');
    expect(result.current.stats?.total_sent).toBe(5);
    expect(result.current.error).toBeNull();
  });

  it('keeps the last answer and says what failed', async () => {
    healthy();
    const { result } = renderHook(() => usePushMonitorViewModel());
    await waitFor(() => expect(result.current.server).not.toBeNull());
    api.getPushGatewayHealth.mockResolvedValue({ ok: false, error: NO_CONNECTION_MESSAGE, offline: true, status: 0 });
    await act(async () => {
      await result.current.check();
    });
    expect(result.current.gateway?.status).toBe('healthy');
    expect(result.current.error).toBe(NO_CONNECTION_MESSAGE);
    expect(result.current.offline).toBe(true);
  });

  it('checks every 30 seconds only while that is switched on', async () => {
    jest.useFakeTimers();
    try {
      healthy();
      const { result } = renderHook(() => usePushMonitorViewModel());
      await act(async () => undefined);
      expect(api.getPushServerHealth).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(PUSH_MONITOR_REFRESH_MS);
      });
      expect(api.getPushServerHealth).toHaveBeenCalledTimes(1);
      act(() => result.current.setAutoRefresh(true));
      await act(async () => {
        jest.advanceTimersByTime(PUSH_MONITOR_REFRESH_MS);
      });
      expect(api.getPushServerHealth).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
