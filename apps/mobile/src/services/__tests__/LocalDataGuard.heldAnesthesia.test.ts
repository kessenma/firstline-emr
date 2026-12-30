// Anesthesia changes the server refused are held on the phone in a table of their own
// (anesthesia_unsent: "held, never dropped") until they are sent again from their case. When
// another person signed in on that phone, or the data was removed at sign-out, the table was
// cleared with the rest of the database and nobody was asked. Now the guard counts them and
// asks first, with the same question as for queued messages (sync rig F5).
import { Alert } from 'react-native';

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) },
}));
jest.mock('../../db/powerSyncSchema', () => ({ powerSyncSchema: {} }));
jest.mock('../localLeftovers', () => ({ removeLeftovers: jest.fn(async () => undefined) }));
jest.mock('../../config', () => ({
  clearLocalDataOwner: jest.fn(),
  countAccountsOnPhone: jest.fn(() => 2),
  getActiveBaseUrl: () => 'https://org.example.org',
  getLocalDataOwner: () => ({
    server: 'https://org.example.org',
    lastUserByServer: { 'https://org.example.org': 'person-a' },
  }),
  getRecentServers: () => [],
  recordLocalDataOwner: jest.fn(),
}));
jest.mock('../powersync/PowerSyncService', () => {
  const service: any = {
    ready: false,
    unsent: { changes: 0, queued: [], heldAnesthesia: 0 },
    isReady: jest.fn(() => service.ready),
    readUnsentOnDisk: jest.fn(async () => service.unsent),
    getPendingChangesCount: jest.fn(async () => service.unsent.changes),
    // PowerSync uploads the changes; held anesthesia changes are not in its queue.
    reconnect: jest.fn(async () => {
      service.unsent = { ...service.unsent, changes: 0 };
    }),
    clearForNewAccount: jest.fn(async () => {}),
  };
  return { PowerSyncService: { getInstance: () => service }, __service: service };
});

const { __service: powerSync } = jest.requireMock('../powersync/PowerSyncService');

import { askSignOut, ensureLocalDataBelongsTo, prepareLocalData, prepareSignIn } from '../LocalDataGuard';

/** The question's line about the copy it offers (PR-Q9). */
const SHARE_NOTE = '\n\nShare a copy keeps them as text. The copy includes patient details.';

/** Answer each Alert in turn by button text; records what each one said. */
function answerAlerts(answers: string[]) {
  const seen: { title: string; message: string; buttons: string[] }[] = [];
  jest.spyOn(Alert, 'alert').mockImplementation((title, message, buttons) => {
    seen.push({ title, message: message ?? '', buttons: (buttons ?? []).map((b) => b.text ?? '') });
    if (!buttons?.length) return;
    const wanted = answers.shift();
    const button = buttons.find((b) => b.text === wanted);
    if (!button) throw new Error(`No button "${wanted}" in "${title}"`);
    button.onPress?.();
  });
  return seen;
}

beforeEach(() => {
  jest.restoreAllMocks();
  powerSync.ready = false;
  powerSync.unsent = { changes: 0, queued: [], heldAnesthesia: 0 };
  powerSync.clearForNewAccount.mockClear();
});

describe('another person signs in on this phone', () => {
  it('is asked about the held anesthesia changes, by name, and can cancel', async () => {
    powerSync.unsent = { changes: 0, queued: [], heldAnesthesia: 2 };
    const seen = answerAlerts(['Cancel']);
    await expect(prepareSignIn('person-b')).resolves.toBe(false);
    expect(seen).toHaveLength(1);
    expect(seen[0].title).toBe('Unsent changes');
    expect(seen[0].message).toBe(
      "2 refused anesthesia record changes from the last person who signed in here haven't been sent yet. " +
        'They can sign in to send them. Or discard them to continue.' +
        SHARE_NOTE,
    );
    expect(seen[0].buttons).toEqual(['Cancel', 'Discard', 'Share a copy']);
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });

  it('discarding them asks a second time, naming them, and only then clears', async () => {
    powerSync.unsent = { changes: 1, queued: [], heldAnesthesia: 1 };
    const seen = answerAlerts(['Discard', 'Discard']);
    await expect(prepareSignIn('person-b')).resolves.toBe(true);
    expect(seen[1].title).toBe('Discard 1 change and 1 refused anesthesia record change?');
    expect(powerSync.clearForNewAccount).toHaveBeenCalledTimes(1);
  });

  it('the safety net before sync starts does not clear them either', async () => {
    powerSync.unsent = { changes: 0, queued: [], heldAnesthesia: 3 };
    const seen = answerAlerts([]);
    await expect(ensureLocalDataBelongsTo('person-b')).resolves.toBe(false);
    expect(seen[0].message).toContain(
      "This phone has 3 refused anesthesia record changes from another sign-in that haven't been sent.",
    );
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });
});

describe('switching server while signed in', () => {
  it('says they are sent again from their case, and offers no "Send now" for them', async () => {
    powerSync.ready = true;
    powerSync.unsent = { changes: 0, queued: [], heldAnesthesia: 2 };
    const seen = answerAlerts(['Cancel']);
    await expect(
      prepareLocalData({ nextServer: 'https://other.example.org', ownerSignedIn: true }),
    ).resolves.toBe('cancel');
    expect(seen[0].message).toBe(
      "2 refused anesthesia record changes on this phone haven't been sent to org.example.org yet. " +
        'Refused anesthesia record changes are sent again from their case. Cancel to go back, or discard them.' +
        SHARE_NOTE,
    );
    expect(seen[0].buttons).toEqual(['Cancel', 'Discard', 'Share a copy']);
  });
});

describe('removing the data at sign-out', () => {
  it('asks about them; after "Send now" sent the changes, they are named as still there', async () => {
    powerSync.ready = true;
    powerSync.unsent = { changes: 2, queued: [], heldAnesthesia: 1 };
    const seen = answerAlerts(['Sign out and remove data', 'Send now', 'Cancel']);
    await expect(askSignOut()).resolves.toBeNull();
    expect(seen[1].message).toBe(
      "2 changes and 1 refused anesthesia record change on this phone haven't been sent yet. " +
        'Send them before removing the data?' +
        SHARE_NOTE,
    );
    expect(seen[1].buttons).toEqual(['Cancel', 'Discard', 'Send now', 'Share a copy']);
    expect(seen[2].title).toBe('Not sent yet');
    expect(seen[2].message).toBe(
      "1 refused anesthesia record change still haven't been sent. Refused anesthesia record changes " +
        'are sent again from their case. Cancel to go back, or discard them with the data.' +
        SHARE_NOTE,
    );
    expect(seen[2].buttons).toEqual(['Cancel', 'Discard', 'Share a copy']);
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });

  it('a plain sign-out keeps the data, and the held changes with it', async () => {
    powerSync.unsent = { changes: 0, queued: [], heldAnesthesia: 4 };
    const seen = answerAlerts(['Sign out, keep data']);
    await expect(askSignOut()).resolves.toEqual({ removeLocalData: false });
    expect(seen).toHaveLength(1);
  });
});
