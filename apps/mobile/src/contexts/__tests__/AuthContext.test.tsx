// AuthContext as the one owner of the signed-in user (edge audit Phase 2): sign-in for
// pending and approved accounts, approval in the waiting room, the one sign-out, and the
// rights refresh from the server. Services are mocked; the provider runs for real.
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AuthProvider, useAuth } from '../AuthContext';
import { CLINICIAN } from '@firstline/shared/user';
import { sessionEvents } from '../../services/sessionEvents';
import { appTooOld } from '../../services/appTooOld';
import { orgProfileStore } from '../../services/OrgProfileService';

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn(async () => ({ type: 'wifi' })) },
  NetInfoStateType: { wifi: 'wifi' },
}));
jest.mock('../../utils/storage', () => ({ forgetLegacyToken: jest.fn() }));
jest.mock('../../utils/mmkv', () => ({ storage: { getString: () => undefined } }));
jest.mock('../../db/powerSyncSchema', () => ({ powerSyncSchema: {} }));
jest.mock('../../config', () => ({
  API_CONFIG: { current: { POWERSYNC_URL: 'https://sync.example.org' } },
  getBaseUrl: () => 'https://org.example.org',
}));
jest.mock('../../services/powersync/PowerSyncService', () => {
  const service: any = {
    ready: false,
    isReady: jest.fn(() => service.ready),
    initialize: jest.fn(async () => {
      service.ready = true;
    }),
    closeForSignOut: jest.fn(async () => {
      service.ready = false;
    }),
    getDatabase: jest.fn(() => null),
    query: jest.fn(async () => []),
  };
  return { PowerSyncService: { getInstance: () => service }, __service: service };
});
jest.mock('../../services/powersync/OfflineAccountSwitcherService', () => ({
  offlineAccountSwitcher: {
    getPendingCount: jest.fn(async () => 0),
    processPendingQueue: jest.fn(),
  },
}));
jest.mock('../../services/powersync/SyncNetworkController', () => ({
  syncNetworkController: { start: jest.fn(), stop: jest.fn(), setWifiOnlyPreference: jest.fn() },
}));
jest.mock('../../services/TranslationModelService', () => ({
  TranslationModelService: { getInstance: jest.fn() },
}));
jest.mock('../../utils/dataOnboarding', () => ({
  getPendingTranslationModelDownloads: () => [],
  hasCompletedDataOnboarding: jest.fn(() => true),
  setPendingTranslationModelDownloads: jest.fn(),
}));
jest.mock('../../hooks/useTranslationModelWifiOnly', () => ({
  TRANSLATION_MODEL_WIFI_ONLY_KEY: 'translation_model_wifi_only',
}));
jest.mock('../../services/LocalDataGuard', () => ({
  ensureLocalDataBelongsTo: jest.fn(async () => true),
  clearLocalData: jest.fn(async () => {}),
}));
jest.mock('../../services/AuthService', () => ({
  authService: {
    setBaseUrl: jest.fn(),
    restoreSession: jest.fn(async () => ({ success: false, error: 'No stored session' })),
    logout: jest.fn(async () => {}),
    setCurrentUser: jest.fn(),
  },
}));
jest.mock('../../services/TokenStorage', () => ({
  TokenStorage: { setUser: jest.fn(), clearAll: jest.fn(), load: jest.fn(async () => {}) },
}));
jest.mock('../../services/PushNotificationService', () => ({
  pushNotificationService: {
    initialize: jest.fn(async () => {}),
    unregisterDeviceToken: jest.fn(async () => true),
  },
}));
jest.mock('../../services/sessionRights', () => ({ fetchServerUser: jest.fn() }));

const { __service: powerSync } = jest.requireMock('../../services/powersync/PowerSyncService');
const { authService } = jest.requireMock('../../services/AuthService');
const { TokenStorage } = jest.requireMock('../../services/TokenStorage');
const { fetchServerUser } = jest.requireMock('../../services/sessionRights');
const { pushNotificationService } = jest.requireMock('../../services/PushNotificationService');
const { clearLocalData } = jest.requireMock('../../services/LocalDataGuard');
const { syncNetworkController } = jest.requireMock(
  '../../services/powersync/SyncNetworkController',
);
const { hasCompletedDataOnboarding } = jest.requireMock('../../utils/dataOnboarding');

const approved = {
  id: 'u1',
  email: 'doc@example.org',
  firstName: 'Dana',
  lastName: 'Haddad',
  accountType: CLINICIAN,
  city: '',
  countries: [],
  languages: [],
  doctorSpecialty: ['Orthopedics'],
  isAdmin: true,
  authorized: true,
};
const pending = { ...approved, id: 'u2', email: 'new@example.org', isAdmin: false, authorized: false };

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

async function renderAuth() {
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.isRestoring).toBe(false));
  return hook;
}

let appStateHandler: ((state: string) => void) | null = null;

beforeEach(() => {
  jest.clearAllMocks();
  powerSync.ready = false;
  appStateHandler = null;
  authService.restoreSession.mockResolvedValue({ success: false, error: 'No stored session' });
  fetchServerUser.mockResolvedValue({ status: 200, body: { id: approved.id } });
  // Sync starts only in the tests that turn this on (its timer outlives short tests).
  hasCompletedDataOnboarding.mockReturnValue(false);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, handler: any) => {
    appStateHandler = handler;
    return { remove: jest.fn() };
  }) as any);
});

afterEach(() => {
  jest.restoreAllMocks();
  // Timers the provider scheduled (sync start, push) may log after a test: keep quiet.
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('restoring the session at launch', () => {
  it('restores the stored user without its tokens and starts sync', async () => {
    hasCompletedDataOnboarding.mockReturnValue(true);
    authService.restoreSession.mockResolvedValue({
      success: true,
      user: { ...approved, token: 'api', authToken: 'api', powerSyncToken: 'sync' },
    });
    const { result } = await renderAuth();

    expect(result.current.user).toEqual(approved);
    expect(result.current.isAuthenticated).toBe(true);
    await waitFor(() => expect(powerSync.initialize).toHaveBeenCalledTimes(1), { timeout: 3000 });
  });

  it('signs out when the stored user has no id or email', async () => {
    authService.restoreSession.mockResolvedValue({ success: true, user: { email: 'x@y.z' } });
    const { result } = await renderAuth();

    expect(result.current.user).toBeNull();
    expect(TokenStorage.clearAll).toHaveBeenCalled();
  });

  it('stays signed out without a stored session', async () => {
    const { result } = await renderAuth();
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });
});

describe('sign-in', () => {
  it('takes a pending account but does not sync or ask for rights', async () => {
    hasCompletedDataOnboarding.mockReturnValue(true);
    const { result } = await renderAuth();
    await act(async () => {
      await result.current.login(pending);
    });

    expect(result.current.user).toEqual(pending);
    expect(TokenStorage.setUser).toHaveBeenCalledWith(pending);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(powerSync.initialize).not.toHaveBeenCalled();
    expect(fetchServerUser).not.toHaveBeenCalled();
  });

  it('starts sync for an approved account', async () => {
    hasCompletedDataOnboarding.mockReturnValue(true);
    const { result } = await renderAuth();
    await act(async () => {
      await result.current.login(approved);
    });
    await waitFor(() => expect(powerSync.initialize).toHaveBeenCalledTimes(1), { timeout: 3000 });
  });
});

describe('approval in the waiting room', () => {
  it('signs the account in fully and starts sync without relaunch', async () => {
    hasCompletedDataOnboarding.mockReturnValue(true);
    fetchServerUser.mockResolvedValue({ status: 200, body: { id: pending.id, authorized: true } });
    const { result } = await renderAuth();
    await act(async () => {
      await result.current.login(pending);
    });
    await act(async () => {
      await result.current.markApproved();
    });

    expect(result.current.user?.authorized).toBe(true);
    expect(TokenStorage.setUser).toHaveBeenLastCalledWith({ ...pending, authorized: true });
    expect(fetchServerUser).toHaveBeenCalledWith(pending.id);
    await waitFor(() => expect(powerSync.initialize).toHaveBeenCalledTimes(1), { timeout: 3000 });
  });
});

describe('sign-out', () => {
  it('clears the session, closes the database and tells App.tsx once', async () => {
    hasCompletedDataOnboarding.mockReturnValue(true);
    const signedOut = jest.fn();
    const unsubscribe = sessionEvents.onSignedOut(signedOut);
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    const { result } = await renderAuth();
    await waitFor(() => expect(powerSync.initialize).toHaveBeenCalled(), { timeout: 3000 });

    await act(async () => {
      await result.current.logout();
    });

    expect(syncNetworkController.stop).toHaveBeenCalled();
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(powerSync.closeForSignOut).toHaveBeenCalledTimes(1);
    expect(result.current.user).toBeNull();
    expect(signedOut).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('removes this phone from push before the tokens are cleared, and keeps the data', async () => {
    const order: string[] = [];
    pushNotificationService.unregisterDeviceToken.mockImplementationOnce(async () => {
      order.push('push');
      return true;
    });
    authService.logout.mockImplementationOnce(async () => {
      order.push('tokens');
    });
    const { result } = await renderAuth();
    await act(async () => {
      await result.current.login(approved);
      await result.current.logout();
    });
    expect(order).toEqual(['push', 'tokens']);
    expect(clearLocalData).not.toHaveBeenCalled();
  });

  it('signs out even when push removal fails', async () => {
    pushNotificationService.unregisterDeviceToken.mockRejectedValueOnce(new Error('offline'));
    const { result } = await renderAuth();
    await act(async () => {
      await result.current.login(approved);
      await result.current.logout();
    });
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(result.current.user).toBeNull();
  });

  it('removes the local data after closing the database when asked to', async () => {
    const order: string[] = [];
    powerSync.closeForSignOut.mockImplementationOnce(async () => {
      order.push('close');
    });
    clearLocalData.mockImplementationOnce(async () => {
      order.push('clear');
    });
    const { result } = await renderAuth();
    await act(async () => {
      await result.current.login(approved);
      await result.current.logout({ removeLocalData: true });
    });
    expect(order).toEqual(['close', 'clear']);
    expect(result.current.user).toBeNull();
  });

  it('reads the stored tokens before restoring the session', async () => {
    const order: string[] = [];
    TokenStorage.load.mockImplementationOnce(async () => {
      order.push('load');
    });
    authService.restoreSession.mockImplementationOnce(async () => {
      order.push('restore');
      return { success: false, error: 'No stored session' };
    });
    await renderAuth();
    expect(order).toEqual(['load', 'restore']);
  });

  it('does not start a sync that was scheduled before signing out', async () => {
    hasCompletedDataOnboarding.mockReturnValue(true);
    const { result } = await renderAuth();
    await act(async () => {
      await result.current.login(approved);
      await result.current.logout();
    });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(powerSync.initialize).not.toHaveBeenCalled();
  });

  it('ignores a late updateUser after sign-out', async () => {
    const { result } = await renderAuth();
    await act(async () => {
      await result.current.login(pending);
      await result.current.logout();
    });
    TokenStorage.setUser.mockClear();
    await act(async () => {
      await result.current.updateUser({ ...pending, accountType: 'Triage' });
    });
    expect(result.current.user).toBeNull();
    expect(TokenStorage.setUser).not.toHaveBeenCalled();
  });
});

describe('rights from the server', () => {
  it('asks the server at launch and takes a removed admin right', async () => {
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    fetchServerUser.mockResolvedValue({
      status: 200,
      body: { id: approved.id, isAdmin: false, accountType: CLINICIAN, authorized: true },
    });
    const { result } = await renderAuth();

    await waitFor(() => expect(result.current.user?.isAdmin).toBe(false));
    expect(TokenStorage.setUser).toHaveBeenLastCalledWith({ ...approved, isAdmin: false });
  });

  it('signs out cleanly when the server refuses the session', async () => {
    const signedOut = jest.fn();
    const unsubscribe = sessionEvents.onSignedOut(signedOut);
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    fetchServerUser.mockResolvedValue({ status: 401, body: { error: 'Unauthorized' } });
    const { result } = await renderAuth();

    await waitFor(() => expect(result.current.user).toBeNull());
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(signedOut).toHaveBeenCalledTimes(1);
    expect(Alert.alert).toHaveBeenCalledWith(
      'Signed out',
      'Your session has ended. Sign in again to continue.',
    );
    unsubscribe();
  });

  it('says why when the server names the reason', async () => {
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    fetchServerUser.mockResolvedValue({
      status: 401,
      body: { error: 'Unauthorized', code: 'SIGNED_OUT_ELSEWHERE' },
    });
    const { result } = await renderAuth();

    await waitFor(() => expect(result.current.user).toBeNull());
    expect(Alert.alert).toHaveBeenCalledWith(
      'Signed out',
      'You were signed out because your password changed or you signed out on all devices. ' +
        'Sign in again to continue.',
    );
  });

  it('an app too old for the server: signed out once, no alert, and the server is remembered', async () => {
    appTooOld.clear();
    const signedOut = jest.fn();
    const unsubscribe = sessionEvents.onSignedOut(signedOut);
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    fetchServerUser.mockResolvedValue({
      status: 401,
      body: { error: 'This app is too old for this server. Update the app.', code: 'APP_TOO_OLD' },
    });
    const { result } = await renderAuth();

    await waitFor(() => expect(result.current.user).toBeNull());
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(signedOut).toHaveBeenCalledTimes(1);
    // The full screen says it (App.tsx reads this), so no alert sits on top of it.
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(appTooOld.getSnapshot()).toBe('https://org.example.org');
    // Local data is treated as for any session the server ended: closed, not removed.
    expect(powerSync.closeForSignOut).toHaveBeenCalledTimes(1);
    expect(clearLocalData).not.toHaveBeenCalled();
    // Signed out: nothing asks the server again.
    expect(fetchServerUser).toHaveBeenCalledTimes(1);
    unsubscribe();
    appTooOld.clear();
  });

  it('any other ended session leaves the "too old" screen alone', async () => {
    appTooOld.clear();
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    fetchServerUser.mockResolvedValue({ status: 401, body: { error: 'Unauthorized', code: 'SESSION_EXPIRED' } });
    const { result } = await renderAuth();
    await waitFor(() => expect(result.current.user).toBeNull());
    expect(appTooOld.getSnapshot()).toBeNull();
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  });

  describe("the server's profile states a higher data shape number than the app's", () => {
    const state = (dataShape?: number) => ({
      serverKey: 'https://org.example.org',
      profile: { displayName: 'Example Clinic', ...(dataShape ? { dataShape } : {}) },
      logoUri: null,
    });
    let tellProfileChanged: () => void = () => {};
    let snapshot: ReturnType<typeof state>;

    beforeEach(() => {
      snapshot = state(1);
      jest.spyOn(orgProfileStore, 'getSnapshot').mockImplementation(() => snapshot as never);
      jest.spyOn(orgProfileStore, 'subscribe').mockImplementation((listener: () => void) => {
        tellProfileChanged = listener;
        return () => {};
      });
    });

    it('asks the server about the session once, however often the profile is read again', async () => {
      let now = 1_000_000_000;
      jest.spyOn(Date, 'now').mockImplementation(() => now);
      const { result } = await renderAuth();
      await act(async () => {
        await result.current.login(approved);
      });
      expect(fetchServerUser).not.toHaveBeenCalled();

      // The same number, a profile without the number: nothing is asked.
      await act(async () => tellProfileChanged());
      snapshot = state();
      await act(async () => tellProfileChanged());
      expect(fetchServerUser).not.toHaveBeenCalled();

      // The server was updated while this session was open. It still answers this session
      // (in this test), so the session stays: the profile alone ends nothing.
      now += 60_000;
      snapshot = state(2);
      await act(async () => tellProfileChanged());
      expect(fetchServerUser).toHaveBeenCalledTimes(1);
      await act(async () => tellProfileChanged());
      await act(async () => tellProfileChanged());
      expect(fetchServerUser).toHaveBeenCalledTimes(1);
      expect(result.current.user).not.toBeNull();
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('and the session ends when the server answers that the app is too old', async () => {
      appTooOld.clear();
      const { result } = await renderAuth();
      await act(async () => {
        await result.current.login(approved);
      });
      fetchServerUser.mockResolvedValue({ status: 401, body: { error: 'x', code: 'APP_TOO_OLD' } });
      snapshot = state(2);
      await act(async () => tellProfileChanged());
      await waitFor(() => expect(result.current.user).toBeNull());
      expect(fetchServerUser).toHaveBeenCalledTimes(1);
      expect(authService.logout).toHaveBeenCalledTimes(1);
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(appTooOld.getSnapshot()).toBe('https://org.example.org');
      appTooOld.clear();
    });

    it('a pending account is not asked (the route answers 401 to them)', async () => {
      snapshot = state(2);
      const { result } = await renderAuth();
      await act(async () => {
        await result.current.login(pending);
      });
      await act(async () => tellProfileChanged());
      expect(fetchServerUser).not.toHaveBeenCalled();
    });
  });

  it('says the account is no longer approved when the server answers authorized: false', async () => {
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    fetchServerUser.mockResolvedValue({
      status: 200,
      body: { id: approved.id, authorized: false },
    });
    const { result } = await renderAuth();

    await waitFor(() => expect(result.current.user).toBeNull());
    expect(Alert.alert).toHaveBeenCalledWith(
      'Signed out',
      'Your account is no longer approved. Ask an admin if you think this is a mistake.',
    );
  });

  it('keeps the user when the server cannot be reached', async () => {
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    fetchServerUser.mockResolvedValue(null);
    const { result } = await renderAuth();

    await waitFor(() => expect(fetchServerUser).toHaveBeenCalled());
    expect(result.current.user).toEqual(approved);
  });

  it('never asks for a pending account (the route answers 401 to them)', async () => {
    authService.restoreSession.mockResolvedValue({ success: true, user: pending });
    await renderAuth();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchServerUser).not.toHaveBeenCalled();
  });

  it('asks again on foreground only after five minutes', async () => {
    let now = 1_000_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    await renderAuth();
    await waitFor(() => expect(fetchServerUser).toHaveBeenCalledTimes(1));

    now += 60_000;
    await act(async () => {
      appStateHandler?.('active');
    });
    expect(fetchServerUser).toHaveBeenCalledTimes(1);

    now += 5 * 60_000;
    await act(async () => {
      appStateHandler?.('active');
    });
    await waitFor(() => expect(fetchServerUser).toHaveBeenCalledTimes(2));
  });

  it('checks the session when a request was refused', async () => {
    let now = 1_000_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const { result } = await renderAuth();
    await act(async () => {
      await result.current.login(approved);
    });
    expect(fetchServerUser).not.toHaveBeenCalled();

    now += 60_000;
    fetchServerUser.mockResolvedValue({ status: 401, body: null });
    await act(async () => {
      sessionEvents.emitUnauthorized();
    });
    await waitFor(() => expect(result.current.user).toBeNull());
  });

  it('keeps an admin signed in when a refused request finds the session still good', async () => {
    let now = 1_000_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const { result } = await renderAuth();
    const admin = { ...approved, isAdmin: true };
    await act(async () => {
      await result.current.login(admin);
    });

    // An admin route answered 401 (adminApi asks for the check); the server still knows the
    // session and the admin right.
    now += 60_000;
    fetchServerUser.mockResolvedValue({ status: 200, body: { id: admin.id, authorized: true, isAdmin: true } });
    await act(async () => {
      sessionEvents.emitUnauthorized();
    });
    await waitFor(() => expect(fetchServerUser).toHaveBeenCalledTimes(1));
    expect(result.current.user?.id).toBe(admin.id);
    expect(result.current.user?.isAdmin).toBe(true);
  });

  it('drops an answer that is older than a change made meanwhile', async () => {
    let answer: (value: unknown) => void = () => {};
    fetchServerUser.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    authService.restoreSession.mockResolvedValue({ success: true, user: approved });
    const { result } = await renderAuth();
    await waitFor(() => expect(fetchServerUser).toHaveBeenCalled());

    // The account switcher stores Triage while the request is out.
    await act(async () => {
      await result.current.updateUser({ ...approved, accountType: 'Triage' });
    });
    await act(async () => {
      answer({ status: 200, body: { id: approved.id, accountType: CLINICIAN, isAdmin: true } });
    });
    expect(result.current.user?.accountType).toBe('Triage');
  });
});
