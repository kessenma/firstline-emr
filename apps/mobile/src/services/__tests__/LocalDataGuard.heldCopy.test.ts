// Before held (refused) anesthesia changes are discarded, the question offers a copy (open-prs
// board PR-Q9): "Share a copy" opens the system share sheet with a text of them. Sharing never
// deletes anything and the same question comes back; Discard still asks a second time.
import { Alert, Platform, Share } from 'react-native';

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
    onDisk: { held: [], patients: [], cases: [] },
    isReady: jest.fn(() => service.ready),
    readUnsentOnDisk: jest.fn(async () => service.unsent),
    readHeldAnesthesiaOnDisk: jest.fn(async () => service.onDisk),
    getPendingChangesCount: jest.fn(async () => service.unsent.changes),
    reconnect: jest.fn(async () => {
      service.unsent = { ...service.unsent, changes: 0 };
    }),
    clearForNewAccount: jest.fn(async () => {}),
  };
  return { PowerSyncService: { getInstance: () => service }, __service: service };
});

const { __service: powerSync } = jest.requireMock('../powersync/PowerSyncService');

import { askSignOut, prepareSignIn } from '../LocalDataGuard';

const HELD = {
  id: 'case_events:e1',
  table: 'case_events',
  rowId: 'e1',
  caseId: 'c1',
  patientId: 'p1',
  op: 'PUT',
  data: { kind: 'note', detail: 'Gave 500 ml more fluid' },
  code: 'case_signed',
  message: 'This record is signed. A new entry must be marked as an addendum.',
  refusedAt: '2026-12-28T14:01:00.000Z',
};

type Seen = { title: string; message: string; buttons: string[] };

/** Answer each Alert in turn by button text; records what each one said. */
function answerAlerts(answers: string[]): Seen[] {
  const seen: Seen[] = [];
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

let share: jest.SpyInstance;
const originalOS = Platform.OS;

beforeEach(() => {
  jest.restoreAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as any);
  powerSync.ready = false;
  powerSync.unsent = { changes: 0, queued: [], heldAnesthesia: 1 };
  powerSync.onDisk = {
    held: [HELD],
    patients: [{ id: 'p1', first_name: 'Layla', last_name: 'Barakat', mrn: 42 }],
    cases: [{ id: 'c1', patient_id: 'p1', operation: 'Hernia repair', planned_on: '2026-12-28' }],
  };
  powerSync.clearForNewAccount.mockClear();
});

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
});

describe('another person signs in: Share a copy', () => {
  it('opens the share sheet with the copy, deletes nothing, and asks the same question again', async () => {
    const seen = answerAlerts(['Share a copy', 'Cancel']);
    await expect(prepareSignIn('person-b')).resolves.toBe(false);

    expect(share).toHaveBeenCalledTimes(1);
    const [content] = share.mock.calls[0];
    expect(content.title).toBe('Refused anesthesia record changes');
    expect(content.message).toContain('1. Layla Barakat, record number 000042');
    expect(content.message).toContain('Case: Hernia repair, 28 Dec 2026');
    expect(content.message).toContain('- Detail: Gave 500 ml more fluid');
    expect(content.message).toContain('This record is signed. A new entry must be marked as an addendum.');

    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[0].message).toContain('The copy includes patient details.');
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });

  it('after sharing, Discard still asks a second time, and only then clears', async () => {
    const seen = answerAlerts(['Share a copy', 'Discard', 'Keep them', 'Discard', 'Discard']);
    await expect(prepareSignIn('person-b')).resolves.toBe(true);
    expect(seen.map((s) => s.title)).toEqual([
      'Unsent changes',
      'Unsent changes',
      'Discard 1 refused anesthesia record change?',
      'Unsent changes',
      'Discard 1 refused anesthesia record change?',
    ]);
    expect(share).toHaveBeenCalledTimes(1);
    expect(powerSync.clearForNewAccount).toHaveBeenCalledTimes(1);
  });

  it('sharing can be done more than once; a failed share says nothing was deleted and asks again', async () => {
    share.mockRejectedValueOnce(new Error('no share sheet'));
    const seen = answerAlerts(['Share a copy', 'OK', 'Share a copy', 'Cancel']);
    await expect(prepareSignIn('person-b')).resolves.toBe(false);
    expect(seen[1]).toEqual({
      title: 'Could not share',
      message: 'The copy could not be shared. Nothing was deleted.',
      buttons: ['OK'],
    });
    expect(share).toHaveBeenCalledTimes(2);
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });

  it('is not offered when no anesthesia change is held', async () => {
    powerSync.unsent = { changes: 2, queued: [], heldAnesthesia: 0 };
    const seen = answerAlerts(['Cancel']);
    await prepareSignIn('person-b');
    expect(seen[0].buttons).toEqual(['Cancel', 'Discard']);
    expect(seen[0].message).not.toContain('patient details');
  });
});

describe('removing the data at sign-out: Share a copy', () => {
  it('shares, keeps everything, comes back to the same question', async () => {
    const seen = answerAlerts(['Sign out and remove data', 'Share a copy', 'Cancel']);
    await expect(askSignOut()).resolves.toBeNull();
    expect(share).toHaveBeenCalledTimes(1);
    expect(seen[1].buttons).toEqual(['Cancel', 'Discard', 'Share a copy']);
    expect(seen[2]).toEqual(seen[1]);
    expect(powerSync.clearForNewAccount).not.toHaveBeenCalled();
  });

  it('Android shows three buttons at most: next to Send now the copy waits for the next question', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    powerSync.ready = true;
    powerSync.unsent = { changes: 2, queued: [], heldAnesthesia: 1 };
    const seen = answerAlerts(['Sign out and remove data', 'Send now', 'Share a copy', 'Cancel']);
    await expect(askSignOut()).resolves.toBeNull();
    expect(seen[1].buttons).toEqual(['Cancel', 'Discard', 'Send now']);
    expect(seen[1].message).not.toContain('patient details');
    expect(seen[2].title).toBe('Not sent yet');
    expect(seen[2].buttons).toEqual(['Cancel', 'Discard', 'Share a copy']);
    expect(share).toHaveBeenCalledTimes(1);
  });
});
