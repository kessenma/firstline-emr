// Queued sends of other features (rows of the shared offline_queue: messages, photos, …) are
// part of what the guard asks about before this phone's local database is cleared. Before, it
// counted unsent changes (ps_crud) only, so the queued sends went without a question when
// another person signed in or the data was removed at sign-out (sync rig F5).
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
    unsent: { changes: 0, queued: [] },
    isReady: jest.fn(() => service.ready),
    readUnsentOnDisk: jest.fn(async () => service.unsent),
    getPendingChangesCount: jest.fn(async () => service.unsent.changes),
    // PowerSync uploads the changes; the queued sends are not its to send.
    reconnect: jest.fn(async () => {
      service.unsent = { ...service.unsent, changes: 0 };
    }),
    clearForNewAccount: jest.fn(async () => {}),
  };
  return { PowerSyncService: { getInstance: () => service }, __service: service };
});

const { __service: powerSync } = jest.requireMock('../powersync/PowerSyncService');

import { askSignOut, ensureLocalDataBelongsTo, prepareSignIn } from '../LocalDataGuard';

const staffMessages = (count: number) => ({ operation: 'send_message', tableName: 'internal_message_threads', count });
const patientPhotos = (count: number) => ({ operation: 'upload_patient_photo', tableName: 'patient_media', count });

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
  powerSync.unsent = { changes: 0, queued: [] };
  powerSync.clearForNewAccount.mockClear();
  powerSync.reconnect.mockClear();
});

describe('another person signs in on this phone', () => {
  it('is asked about the last person\'s queued sends, by name, and can cancel', async () => {
    powerSync.unsent = { changes: 0, queued: [staffMessages(2), patientPhotos(1)] };
    const seen = answerAlerts(['Cancel']);
    await expect(prepareSignIn('person-b')).resolves.toBe(false);
    expect(seen).toHaveLength(1);
    expect(seen[0].title).toBe('Unsent changes');
    expect(seen[0].message).toBe(
      "2 messages and 1 photo from the last person who signed in here haven't been sent yet. " +
        'They can sign in to send them. Or discard them to continue.',
    );
    expect(seen[0].buttons).toEqual(['Cancel', 'Discard']);
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });

  it('discarding them asks a second time, naming them, and only then clears', async () => {
    powerSync.unsent = { changes: 0, queued: [staffMessages(2), patientPhotos(1)] };
    const seen = answerAlerts(['Discard', 'Discard']);
    await expect(prepareSignIn('person-b')).resolves.toBe(true);
    expect(seen[1].title).toBe('Discard 2 messages and 1 photo?');
    expect(powerSync.clearForNewAccount).toHaveBeenCalledTimes(1);
  });

  it('names unsent changes and queued sends together', async () => {
    powerSync.unsent = { changes: 3, queued: [staffMessages(1)] };
    const seen = answerAlerts(['Cancel']);
    await prepareSignIn('person-b');
    expect(seen[0].message).toContain('3 changes and 1 message from the last person who signed in here');
  });

  it('with nothing unsent the database is cleared without a question, as before', async () => {
    const seen = answerAlerts([]);
    await expect(prepareSignIn('person-b')).resolves.toBe(true);
    expect(seen).toHaveLength(0);
    expect(powerSync.clearForNewAccount).toHaveBeenCalledTimes(1);
  });

  it('the same person signing in again keeps everything and is not asked', async () => {
    powerSync.unsent = { changes: 1, queued: [staffMessages(2)] };
    const seen = answerAlerts([]);
    await expect(prepareSignIn('person-a')).resolves.toBe(true);
    expect(seen).toHaveLength(0);
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });

  it('the safety net before sync starts does not clear queued sends either', async () => {
    powerSync.unsent = { changes: 0, queued: [patientPhotos(2)] };
    const seen = answerAlerts([]);
    await expect(ensureLocalDataBelongsTo('person-b')).resolves.toBe(false);
    expect(seen[0].message).toContain("This phone has 2 photos from another sign-in that haven't been sent.");
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });
});

describe('removing the data at sign-out', () => {
  it('asks about queued sends too; "Send now" cannot send messages and says where they go', async () => {
    powerSync.ready = true;
    powerSync.unsent = { changes: 2, queued: [staffMessages(1)] };
    const seen = answerAlerts(['Sign out and remove data', 'Send now', 'Discard', 'Discard']);
    await expect(askSignOut()).resolves.toEqual({ removeLocalData: true });
    expect(seen[1].message).toBe(
      "2 changes and 1 message on this phone haven't been sent yet. Send them before removing the data?",
    );
    // The changes went; the message is still there, and trying again would not send it.
    expect(seen[2].title).toBe('Not sent yet');
    expect(seen[2].message).toBe(
      "1 message still haven't been sent. Messages and other chat items are sent when their chat is " +
        'opened online. Cancel to go back, or discard them with the data.',
    );
    expect(seen[2].buttons).toEqual(['Cancel', 'Discard']);
    expect(seen[3].title).toBe('Discard 1 message?');
  });

  it('cancelling keeps the person signed in and the data on the phone', async () => {
    powerSync.ready = true;
    powerSync.unsent = { changes: 0, queued: [staffMessages(2)] };
    const seen = answerAlerts(['Sign out and remove data', 'Cancel']);
    await expect(askSignOut()).resolves.toBeNull();
    expect(seen[1].message).toBe(
      "2 messages on this phone haven't been sent yet. Messages and other chat items are sent when " +
        'their chat is opened online. Cancel to go back, or discard them with the data.',
    );
    expect(seen[1].buttons).toEqual(['Cancel', 'Discard']);
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });

  it('a plain sign-out keeps the data and asks nothing more', async () => {
    powerSync.unsent = { changes: 0, queued: [staffMessages(4)] };
    const seen = answerAlerts(['Sign out, keep data']);
    await expect(askSignOut()).resolves.toEqual({ removeLocalData: false });
    expect(seen).toHaveLength(1);
  });
});
