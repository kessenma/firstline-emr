// apps/mobile/src/services/__tests__/localLeftovers.test.ts
// What removing the phone's data clears besides the database: picker copies, the network
// cache and cookies, and the bytes of removed key-value entries (the store's file is
// rewritten with only the entries still there).
import { Platform, TurboModuleRegistry } from 'react-native';
import { AppendOnlyStore } from '../../testing/appendOnlyStore';

jest.mock('react-native-mmkv', () => {
  const { AppendOnlyStore: Store } = jest.requireActual('../../testing/appendOnlyStore');
  const stores = new Map<string, unknown>();
  return {
    __stores: stores,
    createMMKV: jest.fn(({ id }: { id: string }) => {
      if (!stores.has(id)) stores.set(id, new Store());
      return stores.get(id);
    }),
    deleteMMKV: jest.fn((id: string) => stores.delete(id)),
  };
});
jest.mock('../../utils/mmkv', () => {
  const { AppendOnlyStore: Store } = jest.requireActual('../../testing/appendOnlyStore');
  return { storage: new Store() };
});
jest.mock('../pickedFiles', () => ({ removePickerFiles: jest.fn(async () => 2) }));
jest.mock('@dr.pogodin/react-native-fs', () => {
  const files = new Set<string>();
  return {
    __files: files,
    CachesDirectoryPath: '/cache',
    exists: jest.fn(async (p: string) => files.has(p)),
    unlink: jest.fn(async (p: string) => {
      files.delete(p);
    }),
  };
});

import {
  SCRUB_FILLER_BYTES,
  SCRUB_STORE_ID,
  removeLeftovers,
  removeNetworkCache,
  scrubKeyValueStore,
} from '../localLeftovers';

const mmkv = jest.requireMock('react-native-mmkv') as { __stores: Map<string, unknown>; deleteMMKV: jest.Mock };
const fs = jest.requireMock('@dr.pogodin/react-native-fs') as { __files: Set<string> };
const { removePickerFiles } = jest.requireMock('../pickedFiles') as { removePickerFiles: jest.Mock };
const originalOS = Platform.OS;

function setOS(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
}

/** A store that held a signed-in person's record, removed at sign-out. */
function storeAfterSignOut(): AppendOnlyStore {
  const store = new AppendOnlyStore();
  store.set('@fajr_emr:activeServer', 'custom');
  store.set('user', JSON.stringify({ email: 'staff.person@example.org', firstName: 'Testname' }));
  store.set('data_settings_onboarded', 'true');
  store.remove('user');
  return store;
}

let clearCookies: jest.Mock;

beforeEach(() => {
  mmkv.__stores.clear();
  mmkv.deleteMMKV.mockClear();
  fs.__files.clear();
  clearCookies = jest.fn((done: (ok: boolean) => void) => done(true));
  jest.spyOn(TurboModuleRegistry, 'get').mockImplementation(((name: string) =>
    name === 'Networking' ? { clearCookies } : null) as typeof TurboModuleRegistry.get);
  setOS('android');
});
afterEach(() => {
  jest.restoreAllMocks();
  setOS(originalOS);
});

describe('scrubKeyValueStore', () => {
  test('after the rewrite the file holds only the kept entries', () => {
    const store = storeAfterSignOut();
    expect(store.bytes).toContain('staff.person@example.org');
    expect(scrubKeyValueStore(store as never)).toBe(true);

    expect(store.bytes).not.toContain('staff.person@example.org');
    expect(store.bytes).not.toContain('Testname');
    expect(store.getAllKeys().sort()).toEqual(['@fajr_emr:activeServer', 'data_settings_onboarded']);
    expect(store.getString('@fajr_emr:activeServer')).toBe('custom');
    // The spare store is emptied and deleted.
    expect(mmkv.deleteMMKV).toHaveBeenCalledWith(SCRUB_STORE_ID);
    expect(SCRUB_FILLER_BYTES).toBeGreaterThan(16 * 1024);
  });

  test('a failure half way puts the entries back', () => {
    const store = storeAfterSignOut();
    const realSet = store.set.bind(store);
    jest.spyOn(store, 'set').mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(scrubKeyValueStore(store as never)).toBe(false);
    store.set = realSet;
    expect(store.getAllKeys().sort()).toEqual(['@fajr_emr:activeServer', 'data_settings_onboarded']);
  });
});

describe('removeNetworkCache', () => {
  test("Android: the HTTP and image caches go, other cache files stay; cookies are cleared", async () => {
    ['/cache/http-cache', '/cache/image_cache', '/cache/notifee_core_database.lck'].forEach((f) => fs.__files.add(f));
    await removeNetworkCache();
    expect([...fs.__files]).toEqual(['/cache/notifee_core_database.lck']);
    expect(clearCookies).toHaveBeenCalledTimes(1);
  });

  test('iOS: cookies are cleared, no cache folder is touched', async () => {
    setOS('ios');
    fs.__files.add('/cache/http-cache');
    await removeNetworkCache();
    expect([...fs.__files]).toEqual(['/cache/http-cache']);
    expect(clearCookies).toHaveBeenCalledTimes(1);
  });

  test('a cookie store that never answers does not hold sign-out up', async () => {
    jest.useFakeTimers();
    clearCookies.mockImplementation(() => undefined);
    const done = removeNetworkCache();
    await jest.advanceTimersByTimeAsync(5000);
    await expect(done).resolves.toBeUndefined();
    jest.useRealTimers();
  });
});

describe('removeLeftovers', () => {
  test('runs every part and never throws', async () => {
    removePickerFiles.mockRejectedValueOnce(new Error('no folder'));
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    fs.__files.add('/cache/http-cache');
    await expect(removeLeftovers()).resolves.toBeUndefined();
    expect(fs.__files.size).toBe(0);
    expect(clearCookies).toHaveBeenCalled();
    expect(mmkv.deleteMMKV).toHaveBeenCalledWith(SCRUB_STORE_ID);
  });
});
