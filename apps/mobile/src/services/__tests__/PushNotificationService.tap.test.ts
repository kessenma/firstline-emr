// A push tap and a Telegram go-link route through the notice router (notification taps D3):
// the same answer as a tap in the Notifications list, from push data that is all strings.

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: { onForegroundEvent: jest.fn(), onBackgroundEvent: jest.fn() },
  AndroidImportance: {},
  AndroidStyle: {},
  AuthorizationStatus: { AUTHORIZED: 1 },
  EventType: {},
}));
jest.mock('axios', () => ({ __esModule: true, default: { post: jest.fn(), delete: jest.fn(), isAxiosError: () => false } }));
jest.mock('react-native-device-info', () => ({ __esModule: true, default: {} }));
jest.mock('../../config', () => ({
  getApiUrl: () => 'https://clinic.example.org/api',
  getBaseUrl: () => 'https://clinic.example.org',
}));
jest.mock('../../utils/storage', () => ({ storageUtils: { getToken: () => 'auth-token-1' } }));
jest.mock('../TokenStorage', () => {
  const memory = { user: { id: 'u-1', isAdmin: false } as { id: string; isAdmin: boolean } };
  return { __memory: memory, TokenStorage: { getUser: () => memory.user, getAuthToken: () => 'auth-token-1' } };
});
jest.mock('../APNsDiagnostics', () => ({ apnsDiagnostics: { isAvailable: () => false } }));
jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: () => false } }));
jest.mock('../../utils/serverLinks', () => ({ openServerLinkOrSay: jest.fn(async () => true) }));

import { pushNotificationService, setNavigationRef } from '../PushNotificationService';
import { openServerLinkOrSay } from '../../utils/serverLinks';
import { noticeLink, noticeLinks } from '@firstline/shared/notifications';

const P = '6f1d2c3b-0000-4000-8000-000000000001';
const memory = jest.requireMock('../TokenStorage').__memory as { user: { id: string; isAdmin: boolean } };
const navigate = jest.fn();

beforeEach(() => {
  navigate.mockClear();
  (openServerLinkOrSay as jest.Mock).mockClear();
  memory.user = { id: 'u-1', isAdmin: false };
  setNavigationRef({ current: { navigate } });
});

describe('push taps go through targetFor', () => {
  it('a staff chat push opens its thread', () => {
    pushNotificationService.openNotificationTarget({ type: 'message', redirectTo: noticeLinks.messagesThread('t-1'), patientId: '', notificationId: 'n' });
    expect(navigate).toHaveBeenCalledWith('Messages', expect.objectContaining({ openThreadId: 't-1', fromNotification: true }));
  });

  it('a My cases push opens My cases with the dashboard under it', () => {
    pushNotificationService.openNotificationTarget({ type: 'case_list', redirectTo: noticeLink('case_list.put_on')!, patientId: P, kind: 'assigned' });
    expect(navigate).toHaveBeenCalledWith('Dashboard', {
      screen: 'MyCases',
      params: { fromNotification: true },
      initial: false,
    });
  });

  it('a patient push opens the chart with initial:false (it used to become the only screen)', () => {
    pushNotificationService.openNotificationTarget({ type: 'patient_update', redirectTo: noticeLink('patient.prescription_cancelled', { patientId: P })!, patientId: P });
    expect(navigate).toHaveBeenCalledWith('Dashboard', {
      screen: 'PatientChart',
      params: { patientId: P, initialTab: 'medications', fromNotification: true },
      initial: false,
    });
  });

  it('a two-factor reset push opens the admin section on the person, for an admin', () => {
    memory.user = { id: 'u-1', isAdmin: true };
    pushNotificationService.openNotificationTarget({
      type: 'two_factor_reset_request',
      redirectTo: noticeLink('admin.two_factor_reset_request', { email: 'ana@example.org' })!,
    });
    expect(navigate).toHaveBeenCalledWith('Admin', {
      screen: 'AdminDashboard',
      params: expect.objectContaining({ initialSection: 'pwReset', email: 'ana@example.org', fromNotification: true }),
    });
  });

  it('a non-admin is never sent to the Admin tab: the admins-only sheet opens on Notifications', () => {
    pushNotificationService.openNotificationTarget({ type: 'new_user_signup', redirectTo: noticeLink('admin.new_signup')! }, 'Nadia signed up');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('Notifications', {
      noticeSheet: { target: { sheet: 'adminOnly' }, notice: expect.objectContaining({ message: 'Nadia signed up' }) },
      at: expect.any(Number),
    });
  });

  it('a mission update push opens the mission sheet on Notifications, the mission by sourceId', () => {
    pushNotificationService.openNotificationTarget(
      { type: 'mission_updated', redirectTo: noticeLink('mission.updated')!, sourceId: 'm-1' },
      'Mission "Gaza" updated',
    );
    expect(navigate).toHaveBeenCalledWith(
      'Notifications',
      expect.objectContaining({
        noticeSheet: expect.objectContaining({
          target: expect.objectContaining({ sheet: 'mission', missionId: 'm-1', missionName: 'Gaza' }),
        }),
      }),
    );
  });

  it("redirectTo '' means no link: the type and patient decide", () => {
    pushNotificationService.openNotificationTarget({ type: 'alert', redirectTo: '', patientId: P, notificationId: 'n' });
    expect(navigate).toHaveBeenCalledWith('Dashboard', expect.objectContaining({ screen: 'PatientChart' }));
  });

  it('an unknown push opens the Notifications tab', () => {
    pushNotificationService.openNotificationTarget({ type: 'test' });
    expect(navigate).toHaveBeenCalledWith('Notifications', undefined);
  });

  it('nothing happens before the navigator is ready', () => {
    setNavigationRef(null);
    pushNotificationService.openNotificationTarget({ type: 'message' });
    expect(navigate).not.toHaveBeenCalled();
  });
});
