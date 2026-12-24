// The sign-out question (LocalDataGuard.askSignOut): keep or remove this phone's patient
// data, removing suggested once more than one account used the phone; unsent changes are
// settled (sent while still signed in, or discarded after a second confirmation) first.
import { Alert } from 'react-native';

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) },
}));
jest.mock('../../db/powerSyncSchema', () => ({ powerSyncSchema: {} }));
jest.mock('../localLeftovers', () => ({ removeLeftovers: jest.fn(async () => undefined) }));
jest.mock('../../config', () => ({
  clearLocalDataOwner: jest.fn(),
  countAccountsOnPhone: jest.fn(() => 1),
  getActiveBaseUrl: () => 'https://org.example.org',
  getLocalDataOwner: () => ({ server: 'https://org.example.org', lastUserByServer: {} }),
  getRecentServers: () => [],
  recordLocalDataOwner: jest.fn(),
}));
jest.mock('../powersync/PowerSyncService', () => {
  const service: any = {
    ready: true,
    pending: 0,
    isReady: jest.fn(() => service.ready),
    readUnsentOnDisk: jest.fn(async () => ({ changes: service.pending, queued: [] })),
    getPendingChangesCount: jest.fn(async () => service.pending),
    reconnect: jest.fn(async () => {
      service.pending = service.afterSend ?? 0;
    }),
  };
  return { PowerSyncService: { getInstance: () => service }, __service: service };
});

const { __service: powerSync } = jest.requireMock('../powersync/PowerSyncService');
const { countAccountsOnPhone } = jest.requireMock('../../config');

import { askSignOut } from '../LocalDataGuard';

/** Answer each Alert in turn by button text; records titles and offered buttons. */
function answerAlerts(answers: string[]) {
  const seen: { title: string; buttons: { text?: string; isPreferred?: boolean }[] }[] = [];
  jest.spyOn(Alert, 'alert').mockImplementation((title, _message, buttons) => {
    seen.push({ title, buttons: buttons ?? [] });
    const wanted = answers.shift();
    const button = (buttons ?? []).find((b) => b.text === wanted);
    if (!button) throw new Error(`No button "${wanted}" in "${title}"`);
    button.onPress?.();
  });
  return seen;
}

beforeEach(() => {
  jest.restoreAllMocks();
  powerSync.ready = true;
  powerSync.pending = 0;
  powerSync.afterSend = 0;
  countAccountsOnPhone.mockReturnValue(1);
});

describe('askSignOut', () => {
  it('keeps the data on a plain sign-out (suggested for a one-account phone)', async () => {
    const seen = answerAlerts(['Sign out']);
    await expect(askSignOut()).resolves.toEqual({ removeLocalData: false });
    expect(seen[0].buttons.find((b) => b.isPreferred)?.text).toBe('Sign out');
  });

  it('suggests removing the data once more than one account used the phone', async () => {
    countAccountsOnPhone.mockReturnValue(2);
    const seen = answerAlerts(['Sign out and remove data']);
    await expect(askSignOut()).resolves.toEqual({ removeLocalData: true });
    expect(seen[0].buttons.find((b) => b.isPreferred)?.text).toBe('Sign out and remove data');
  });

  it('cancel signs nobody out', async () => {
    answerAlerts(['Cancel']);
    await expect(askSignOut()).resolves.toBeNull();
  });

  it('sends unsent changes first when removing the data', async () => {
    powerSync.pending = 2;
    const seen = answerAlerts(['Sign out and remove data', 'Send now']);
    await expect(askSignOut()).resolves.toEqual({ removeLocalData: true });
    expect(seen[1].title).toBe('Unsent changes');
    expect(powerSync.reconnect).toHaveBeenCalled();
  });

  it('discarding unsent changes asks a second time', async () => {
    powerSync.pending = 1;
    powerSync.ready = false; // can't send
    const seen = answerAlerts(['Sign out and remove data', 'Discard', 'Discard']);
    await expect(askSignOut()).resolves.toEqual({ removeLocalData: true });
    expect(seen[1].buttons.map((b) => b.text)).toEqual(['Cancel', 'Discard']);
    expect(seen[2].title).toBe('Discard 1 change?');
  });

  it('cancel at the unsent-changes question keeps the person signed in', async () => {
    powerSync.pending = 3;
    answerAlerts(['Sign out and remove data', 'Cancel']);
    await expect(askSignOut()).resolves.toBeNull();
  });
});
