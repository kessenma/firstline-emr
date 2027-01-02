// NotificationsView on the phone (admin-parity M2): the web's parts under tabs, the whole send
// form with a picture from the photo picker, the server lists that say when there is no
// connection, the screen protection on the lists that can name patients, delete that asks
// first, and the demo notes for the two push parts.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
jest.mock('../../../../../hooks/powersync', () => {
  const query = { data: [], error: null, loading: false, isRefetching: false, refetch: jest.fn() };
  return { usePowerSync: () => ({ isInitialized: true }), usePowerSyncQuery: () => query };
});
const mockDemo = { current: false };
jest.mock('../../../../../hooks/useOrgProfile', () => ({ useIsDemo: () => mockDemo.current }));
jest.mock('../../../../../hooks/useSecureScreen', () => ({ useSecureScreen: jest.fn() }));
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: jest.fn() }));
jest.mock('../../../../../services/pickedFiles', () => ({ discardPickedFile: jest.fn(async () => undefined) }));
jest.mock('../../../../../services/demoUploads', () => ({ assertUploadAllowed: jest.fn() }));
jest.mock('../../../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'tok', getUser: () => ({ id: 'admin-1' }) },
}));
jest.mock('../../../../../config', () => ({
  getBaseUrl: () => 'https://clinic.example.test',
  getApiUrl: (p = '') => `https://clinic.example.test/api${p}`,
}));
jest.mock('../../../../../utils/admin/notificationsAdminApi', () => ({
  getCentralNotifications: jest.fn(),
  getUserNotificationsPage: jest.fn(),
  getPushServerHealth: jest.fn(),
  getPushGatewayHealth: jest.fn(),
  getPushStats: jest.fn(),
  getPushDevices: jest.fn(),
  setPushDeviceActive: jest.fn(),
  deletePushDevice: jest.fn(),
  sendTestPush: jest.fn(),
}));

import { NotificationsView } from '../NotificationsView';
import { DEMO_ADMIN_PART_DESCRIPTIONS } from '@firstline/shared/admin';
import { NO_CONNECTION_MESSAGE } from '../../../../../utils/apiFailure';

const api = jest.requireMock('../../../../../utils/admin/notificationsAdminApi') as Record<string, jest.Mock>;
const { useSecureScreen } = jest.requireMock('../../../../../hooks/useSecureScreen') as { useSecureScreen: jest.Mock };
const { launchImageLibrary } = jest.requireMock('react-native-image-picker') as { launchImageLibrary: jest.Mock };
const { discardPickedFile } = jest.requireMock('../../../../../services/pickedFiles') as { discardPickedFile: jest.Mock };

const device = {
  id: 'd1',
  userId: 'u1',
  platform: 'ios',
  environment: 'prod',
  isActive: true,
  lastSeenAt: '2026-12-01T10:00:00.000Z',
  deviceId: 'X',
  deviceModel: 'iPhone 17',
  appVersion: '1.0.1',
  buildNumber: '9',
  createdAt: '2026-11-01T10:00:00.000Z',
  userName: 'Omar Haddad',
  userEmail: 'omar@example.org',
};

let fetchMock: jest.Mock;
beforeEach(() => {
  mockDemo.current = false;
  for (const fn of Object.values(api)) fn.mockReset();
  useSecureScreen.mockClear();
  launchImageLibrary.mockReset();
  fetchMock = jest.fn(async () => ({
    ok: true,
    status: 201,
    json: async () => ({ filePath: 'admin-notifications/p.png', fileName: 'p.png', fileSize: 4096, contentType: 'image/png' }),
    text: async () => '{}',
  }));
  (globalThis as any).fetch = fetchMock;
  api.getPushDevices.mockResolvedValue({ ok: true, data: { devices: [device], stats: { totalDevices: 1, activeDevices: 1, inactiveDevices: 0, iosDevices: 1, androidDevices: 0, devEnvironment: 0, prodEnvironment: 1 } } });
  api.deletePushDevice.mockResolvedValue({ ok: true, data: { success: true } });
  api.sendTestPush.mockResolvedValue({ ok: true, data: { success: true } });
});

describe('NotificationsView', () => {
  it('opens on the whole send form', () => {
    const view = render(<NotificationsView />);
    for (const label of ['Message', 'Description', 'Action address']) {
      expect(view.getByLabelText(label)).toBeTruthy();
    }
    expect(view.getByText('Add link')).toBeTruthy();
    expect(view.getByText('Add picture')).toBeTruthy();
    expect(view.getByText('Bullet list')).toBeTruthy();
    fireEvent.press(view.getByText('Add link'));
    expect(view.getByLabelText('Link 1 name')).toBeTruthy();
    expect(view.getByLabelText('Link 1 address')).toBeTruthy();
  });

  it('attaches a picture from the photo picker the app already has', async () => {
    launchImageLibrary.mockResolvedValue({
      assets: [{ uri: 'file:///tmp/P.png', fileName: 'p.png', type: 'image/png', fileSize: 4096 }],
    });
    const view = render(<NotificationsView />);
    await act(async () => {
      fireEvent.press(view.getByText('Add picture'));
    });
    expect(launchImageLibrary).toHaveBeenCalledWith({ mediaType: 'photo', selectionLimit: 1 });
    expect(fetchMock.mock.calls[0][0]).toBe('https://clinic.example.test/api/notifications/admin/upload-image');
    await waitFor(() => expect(view.getByText('p.png')).toBeTruthy());
    expect(view.getByText('4 KB')).toBeTruthy();
    // The picker's copy goes once the server has the picture.
    expect(discardPickedFile).toHaveBeenCalledWith('file:///tmp/P.png');
  });

  it('the central list says "no connection" and holds the screen protection while it shows', async () => {
    api.getCentralNotifications.mockResolvedValue({ ok: false, error: NO_CONNECTION_MESSAGE, offline: true, status: 0 });
    const view = render(<NotificationsView />);
    expect(useSecureScreen).toHaveBeenLastCalledWith(false);
    fireEvent.press(view.getByText('Central'));
    await waitFor(() => expect(view.getByText(`No connection. ${NO_CONNECTION_MESSAGE}`)).toBeTruthy());
    expect(view.getByText('This list is read from the server and is not kept on the phone.')).toBeTruthy();
    expect(useSecureScreen).toHaveBeenLastCalledWith(true);
  });

  it('shows central rows with the web words and their read counts', async () => {
    api.getCentralNotifications.mockResolvedValue({
      ok: true,
      data: {
        totalPages: 1,
        totalCount: 1,
        notifications: [
          {
            id: 'n1',
            type: 'message',
            message: 'New case requires attention for your specialty: Cardiology.',
            createdAt: '2026-12-01T10:00:00.000Z',
            recipientCount: 4,
            readCount: 1,
          },
        ],
      },
    });
    const view = render(<NotificationsView initialPart="central" />);
    await waitFor(() => expect(view.getByText('Specialty Cardiology assigned')).toBeTruthy());
    expect(view.getByText('1 of 4 read')).toBeTruthy();
    expect(view.getByText('1 of 1')).toBeTruthy();
  });

  it('asks before deleting a device, and deletes only after "Delete"', async () => {
    const view = render(<NotificationsView initialPart="devices" />);
    await waitFor(() => expect(view.getByText('Omar Haddad')).toBeTruthy());
    fireEvent.press(view.getByLabelText('Delete the device of Omar Haddad'));
    expect(view.getByText('Delete this device?')).toBeTruthy();
    expect(api.deletePushDevice).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(view.getByText('Delete'));
    });
    expect(api.deletePushDevice).toHaveBeenCalledWith('d1');
  });

  it('says a device was deleted once its card is gone', async () => {
    const other = { ...device, id: 'd2', userName: 'Sara Odeh', userEmail: 'sara@example.org' };
    api.getPushDevices.mockResolvedValue({ ok: true, data: { devices: [device, other], stats: null } });
    const view = render(<NotificationsView initialPart="devices" />);
    await waitFor(() => expect(view.getByText('Sara Odeh')).toBeTruthy());
    api.getPushDevices.mockResolvedValue({ ok: true, data: { devices: [other], stats: null } });
    fireEvent.press(view.getByLabelText('Delete the device of Omar Haddad'));
    await act(async () => {
      fireEvent.press(view.getByText('Delete'));
    });
    await waitFor(() => expect(view.queryByText('Omar Haddad')).toBeNull());
    expect(view.getByText('Device deleted.')).toBeTruthy();
  });

  it('sends a test push and shows what the route answered', async () => {
    const view = render(<NotificationsView initialPart="devices" />);
    await waitFor(() => expect(view.getByText('Send a test')).toBeTruthy());
    await act(async () => {
      fireEvent.press(view.getByText('Send a test'));
    });
    expect(api.sendTestPush).toHaveBeenCalledWith('d1');
    expect(view.getByText('Test notification sent to the push server.')).toBeTruthy();
  });

  it('on a demo, the two push parts show what they do and read nothing', async () => {
    mockDemo.current = true;
    const view = render(<NotificationsView initialPart="push-status" />);
    expect(view.getByText(DEMO_ADMIN_PART_DESCRIPTIONS['notifications/push-monitoring'])).toBeTruthy();
    fireEvent.press(view.getByText('Devices'));
    expect(view.getByText(DEMO_ADMIN_PART_DESCRIPTIONS['notifications/push-devices'])).toBeTruthy();
    await act(async () => undefined);
    expect(api.getPushServerHealth).not.toHaveBeenCalled();
    expect(api.getPushDevices).not.toHaveBeenCalled();
  });
});
