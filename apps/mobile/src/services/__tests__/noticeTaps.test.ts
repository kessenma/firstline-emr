// Taps on notifications are heard once, from app start (notification taps D8): never again
// per sign-in, a tap before sign-in opens once signed in, a tap during a call opens after it,
// and a tapped push loads its notice before opening it.

jest.mock('@notifee/react-native', () => {
  const unsubscribe = jest.fn();
  return {
    __esModule: true,
    default: {
      requestPermission: jest.fn(async () => ({ authorizationStatus: 1 })),
      onForegroundEvent: jest.fn(() => unsubscribe),
      onBackgroundEvent: jest.fn(),
      getInitialNotification: jest.fn(async () => null),
    },
    AndroidImportance: {},
    AndroidStyle: {},
    AuthorizationStatus: { AUTHORIZED: 1 },
    EventType: { DISMISSED: 0, PRESS: 1 },
  };
});
jest.mock('../NotificationTaps', () => {
  const state: { callback: ((tap: unknown) => void) | null; subscribes: number } = { callback: null, subscribes: 0 };
  return {
    __state: state,
    notificationTaps: {
      isAvailable: () => true,
      subscribe: jest.fn((cb: (tap: unknown) => void) => {
        state.subscribes += 1;
        state.callback = cb;
        return () => {
          state.callback = null;
        };
      }),
    },
  };
});
jest.mock('../noticeApi', () => ({
  fetchNotice: jest.fn(async () => ({ ok: false, status: 404 })),
  markNoticeRead: jest.fn(async () => true),
}));
jest.mock('axios', () => ({ __esModule: true, default: { post: jest.fn(async () => ({})), delete: jest.fn(), isAxiosError: () => false } }));
jest.mock('react-native-device-info', () => ({ __esModule: true, default: { getUniqueId: async () => 'd' } }));
jest.mock('../../config', () => ({
  getApiUrl: () => 'https://clinic.example.org/api',
  getBaseUrl: () => 'https://clinic.example.org',
}));
jest.mock('../TokenStorage', () => {
  const memory = { token: null as string | null, user: { id: 'u-1', isAdmin: false } };
  return {
    __memory: memory,
    TokenStorage: {
      getUser: () => memory.user,
      getAuthToken: () => memory.token,
      getDeviceToken: jest.fn(async () => null),
      setDeviceToken: jest.fn(),
      clearDeviceToken: jest.fn(),
      getLastRegisteredDeviceToken: jest.fn(() => null),
      setLastRegisteredDeviceToken: jest.fn(),
    },
  };
});
jest.mock('../APNsDiagnostics', () => ({ apnsDiagnostics: { isAvailable: () => false } }));
jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: () => false } }));
jest.mock('../StaffBotService', () => ({ serverSupportsApplePush: jest.fn(async () => false) }));
jest.mock('../../utils/serverLinks', () => ({ openServerLinkOrSay: jest.fn(async () => true) }));

import notifee from '@notifee/react-native';
import { noticeLinks, SAMPLE_IDS } from '@firstline/shared/notifications';
import {
  installNoticeBackgroundHandler,
  installNoticeTaps,
  noticeTapQueue,
  setNoticeTapsReady,
  tapFromNotifee,
} from '../noticeTaps';
import { pushNotificationService, setNavigationRef } from '../PushNotificationService';
import { fetchNotice, markNoticeRead } from '../noticeApi';
import { setCallScreenOpen } from '../../utils/notifications/callScreen';
import { noticeEvents } from '../../utils/notifications/noticeEvents';

jest.setTimeout(30_000);

const nativeState = jest.requireMock('../NotificationTaps').__state as { callback: ((tap: unknown) => void) | null; subscribes: number };
const memory = jest.requireMock('../TokenStorage').__memory as { token: string | null; user: { id: string; isAdmin: boolean } };
const navigate = jest.fn();
const flush = async () => {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
};
const ID = '6f1d2c3b-0000-4000-8000-0000000000bb';
let seq = 0;
/** The native module hands JS a tap (a new request id each time). */
const nativeTap = (data: Record<string, string>, body = 'Alert') => {
  seq += 1;
  nativeState.callback?.({ id: `req-${seq}`, title: 't', body, data, at: Date.now() });
};
const token = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64')}.y`;

beforeAll(() => {
  installNoticeTaps();
});

beforeEach(() => {
  navigate.mockClear();
  (fetchNotice as jest.Mock).mockClear();
  (markNoticeRead as jest.Mock).mockClear();
  setNavigationRef({ current: { navigate } });
  setNoticeTapsReady(false);
  noticeTapQueue.setCallOpen(false);
});

describe('registered once', () => {
  it('installing again (a remount, a sign-in) adds no second listener', () => {
    installNoticeTaps();
    installNoticeTaps();
    expect(nativeState.subscribes).toBe(1);
    expect(notifee.onForegroundEvent).toHaveBeenCalledTimes(1);
  });

  it('sign-in, sign-out and a new user never add tap listeners', async () => {
    const fg = (notifee.onForegroundEvent as jest.Mock).mock.calls.length;
    memory.token = token('user-a');
    await pushNotificationService.initialize();
    pushNotificationService.reset();
    memory.token = token('user-b');
    await pushNotificationService.initialize();
    expect((notifee.onForegroundEvent as jest.Mock).mock.calls.length).toBe(fg);
    expect(notifee.onBackgroundEvent).not.toHaveBeenCalled();
  });

  it("notifee's background handler is set once (index.js)", () => {
    installNoticeBackgroundHandler();
    installNoticeBackgroundHandler();
    expect(notifee.onBackgroundEvent).toHaveBeenCalledTimes(1);
  });
});

describe('a tap before sign-in', () => {
  it('waits, then loads and opens once the main navigator is up, and only once', async () => {
    (fetchNotice as jest.Mock).mockResolvedValueOnce({
      ok: true,
      notice: { _id: ID, notificationId: ID, type: 'message', redirectTo: noticeLinks.messagesThread('t-9'), category: 'internal_message', message: 'Hi' },
    });
    nativeTap({ type: 'message', notificationId: ID, redirectTo: noticeLinks.messagesThread('t-9') });
    await flush();
    expect(fetchNotice).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    setNoticeTapsReady(true);
    await flush();
    expect(fetchNotice).toHaveBeenCalledWith(ID);
    expect(markNoticeRead).toHaveBeenCalledWith(ID);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('Messages', expect.objectContaining({ openThreadId: 't-9', fromNotification: true }));

    // Sign out and in again: nothing opens a second time.
    setNoticeTapsReady(false);
    setNoticeTapsReady(true);
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});

describe('fetch, then route; fallback from the push data', () => {
  beforeEach(() => setNoticeTapsReady(true));

  it('a bogus id (404) opens from the push data', async () => {
    nativeTap({ type: 'patient_update', notificationId: ID, redirectTo: noticeLinks.patient(SAMPLE_IDS.patient), patientId: SAMPLE_IDS.patient });
    await flush();
    expect(fetchNotice).toHaveBeenCalledWith(ID);
    expect(markNoticeRead).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('Dashboard', {
      screen: 'PatientChart',
      params: { patientId: SAMPLE_IDS.patient, fromNotification: true },
      initial: false,
    });
  });

  it('a push-only patient message opens the chart without a load', async () => {
    nativeTap({ type: 'patient_message', patientId: SAMPLE_IDS.patient });
    await flush();
    expect(fetchNotice).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('Dashboard', expect.objectContaining({ screen: 'PatientChart' }));
  });

  it('closes an open notice sheet before opening', async () => {
    const closed = jest.fn();
    const off = noticeEvents.onCloseSheet(closed);
    nativeTap({ type: 'missed_call', notificationId: ID, redirectTo: noticeLinks.messages() });
    await flush();
    off();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('Messages', expect.objectContaining({ fromNotification: true }));
  });

  it('a sheet answer takes the open sheet\'s place: no close first', async () => {
    const closed = jest.fn();
    const off = noticeEvents.onCloseSheet(closed);
    nativeTap({ type: 'mission_member_added', redirectTo: noticeLinks.myProfile() });
    await flush();
    off();
    expect(closed).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('Notifications', expect.objectContaining({ noticeSheet: expect.anything() }));
  });

  it("the app's own alert (notifee press) goes the same way", async () => {
    expect(tapFromNotifee({ type: 0 as never, detail: {} }, 1)).toBeNull();
    const fg = (notifee.onForegroundEvent as jest.Mock).mock.calls[0][0];
    fg({ type: 1, detail: { notification: { id: 'local-1', body: 'Call notes ready', data: { type: 'transcription_complete', patientId: SAMPLE_IDS.patient } } } });
    await flush();
    expect(navigate).toHaveBeenCalledWith('Dashboard', expect.objectContaining({ screen: 'PatientChart' }));
    // A dismiss opens nothing.
    navigate.mockClear();
    fg({ type: 0, detail: { notification: { id: 'local-2', data: {} } } });
    await flush();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('call screen: the call wins', () => {
  it('a tap while a call screen is up opens once the call screen closes', async () => {
    setNoticeTapsReady(true);
    // AudioCallModal / VideoCallSheet mark themselves open (useCallScreenOpen).
    setCallScreenOpen('call-1', true);
    nativeTap({ type: 'missed_call', notificationId: ID, redirectTo: noticeLinks.messages() });
    await flush();
    expect(navigate).not.toHaveBeenCalled();
    expect(fetchNotice).not.toHaveBeenCalled();

    setCallScreenOpen('call-1', false);
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('Messages', expect.objectContaining({ fromNotification: true }));
  });

  it('two call screens: the tap waits until the last one closes', async () => {
    setNoticeTapsReady(true);
    setCallScreenOpen('audio', true);
    setCallScreenOpen('video', true);
    nativeTap({ type: 'missed_call', redirectTo: noticeLinks.messages() });
    setCallScreenOpen('audio', false);
    await flush();
    expect(navigate).not.toHaveBeenCalled();
    setCallScreenOpen('video', false);
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
