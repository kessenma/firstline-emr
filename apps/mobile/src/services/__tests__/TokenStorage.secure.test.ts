// TokenStorage keeps the sign-in tokens in the Keychain/Keystore (mocked in memory by
// __mocks__/react-native-keychain.js), with the same synchronous API as before, and moves
// tokens older builds left in MMKV without signing anyone out.

jest.mock('../../utils/mmkv', () => {
  const memory = new Map<string, string>();
  return {
    __memory: memory,
    storage: {
      getString: (k: string) => memory.get(k),
      set: (k: string, v: string) => {
        memory.set(k, String(v));
      },
      remove: (k: string) => {
        memory.delete(k);
      },
      contains: (k: string) => memory.has(k),
    },
  };
});

type TokenStorageModule = typeof import('../TokenStorage');

const SERVICE = 'firstline-session';

/** A JWT-shaped token that expires in an hour (TokenStorage checks expiry on read). */
function jwt(tag: string, expSeconds = Math.floor(Date.now() / 1000) + 3600): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
  return `${b64({ alg: 'HS256' })}.${b64({ sub: tag, email: `${tag}@example.org`, exp: expSeconds })}.sig`;
}

function freshModules(): {
  TokenStorage: TokenStorageModule['TokenStorage'];
  mmkv: Map<string, string>;
  keychain: any;
} {
  jest.resetModules();
  // After resetModules, require() (not requireMock) returns the instances TokenStorage uses.
  const { TokenStorage } = require('../TokenStorage') as TokenStorageModule;
  const keychain = require('react-native-keychain');
  const mmkv: Map<string, string> = require('../../utils/mmkv').__memory;
  keychain.__store.clear();
  mmkv.clear();
  return { TokenStorage, mmkv, keychain };
}

function stored(keychain: any): Record<string, string> | null {
  const item = keychain.__store.get(SERVICE);
  return item ? JSON.parse(item.password) : null;
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('TokenStorage in the secure store', () => {
  it('writes tokens to the secure store, this device only, and nowhere in MMKV', async () => {
    const { TokenStorage, mmkv, keychain } = freshModules();
    await TokenStorage.load();
    const auth = jwt('auth');
    TokenStorage.setAuthToken(auth);
    // Synchronous API: readable at once.
    expect(TokenStorage.getAuthToken()).toBe(auth);
    await TokenStorage.flush();

    expect(stored(keychain)).toEqual({ auth_token: auth });
    const options = keychain.setGenericPassword.mock.calls.slice(-1)[0][2];
    expect(options.accessible).toBe('AccessibleAfterFirstUnlockThisDeviceOnly');
    expect(options.storage).toBe('KeystoreAESGCM_NoAuth');
    expect(mmkv.has('auth_token')).toBe(false);
  });

  it('reads the session back on the next launch', async () => {
    const first = freshModules();
    await first.TokenStorage.load();
    const auth = jwt('auth');
    const ps = jwt('ps');
    first.TokenStorage.setAuthToken(auth);
    first.TokenStorage.setPowerSyncToken(ps);
    await first.TokenStorage.flush();

    // "Relaunch": new module state, same keychain.
    const store = new Map(first.keychain.__store);
    const second = freshModules();
    store.forEach((v, k) => second.keychain.__store.set(k, v));
    await second.TokenStorage.load();
    expect(second.TokenStorage.getAuthToken()).toBe(auth);
    expect(second.TokenStorage.getPowerSyncToken()).toBe(ps);
    expect(second.TokenStorage.needsPowerSyncRefresh()).toBe(false);
  });

  it('moves an older build’s MMKV tokens on first launch without signing out', async () => {
    const { TokenStorage, mmkv, keychain } = freshModules();
    const auth = jwt('auth');
    mmkv.set('auth_token', auth);
    mmkv.set('powersync_token', jwt('ps'));
    mmkv.set('powersync_token_expiry', String(Date.now() + 1000));
    mmkv.set('user', JSON.stringify({ id: 'u1' }));

    // Readable even before load() (anything that runs before the session is restored).
    expect(TokenStorage.getAuthToken()).toBe(auth);

    await TokenStorage.load();
    await TokenStorage.flush();
    expect(TokenStorage.getAuthToken()).toBe(auth);
    expect(stored(keychain)?.auth_token).toBe(auth);
    expect(stored(keychain)?.powersync_token).toBeTruthy();
    expect(mmkv.has('auth_token')).toBe(false);
    expect(mmkv.has('powersync_token')).toBe(false);
    expect(mmkv.has('powersync_token_expiry')).toBe(false);
    // The user record stays where it was.
    expect(mmkv.get('user')).toBe(JSON.stringify({ id: 'u1' }));
  });

  it('clearAll removes the secure item', async () => {
    const { TokenStorage, keychain } = freshModules();
    await TokenStorage.load();
    TokenStorage.setAuthToken(jwt('auth'));
    TokenStorage.setPowerSyncToken(jwt('ps'));
    await TokenStorage.flush();
    expect(stored(keychain)).not.toBeNull();

    TokenStorage.clearAll();
    expect(TokenStorage.getAuthToken()).toBeNull();
    await TokenStorage.flush();
    expect(stored(keychain)).toBeNull();
  });

  it('keeps the session in MMKV when the secure store refuses a write, and moves it later', async () => {
    const first = freshModules();
    await first.TokenStorage.load();
    const auth = jwt('auth');
    first.keychain.__failNext.set = 1;
    first.TokenStorage.setAuthToken(auth);
    await first.TokenStorage.flush();
    expect(first.mmkv.get('auth_token')).toBe(auth);
    expect(first.mmkv.get('session_secrets_fallback')).toBe('1');

    // Next launch: the store works again; the token moves and the person stays signed in.
    const mmkvCopy = new Map(first.mmkv);
    const second = freshModules();
    mmkvCopy.forEach((v, k) => second.mmkv.set(k, v));
    await second.TokenStorage.load();
    await second.TokenStorage.flush();
    expect(second.TokenStorage.getAuthToken()).toBe(auth);
    expect(stored(second.keychain)?.auth_token).toBe(auth);
    expect(second.mmkv.has('auth_token')).toBe(false);
    expect(second.mmkv.has('session_secrets_fallback')).toBe(false);
  });

  it('a sign-out that fell back to MMKV is not undone by the older secure copy', async () => {
    const first = freshModules();
    await first.TokenStorage.load();
    first.TokenStorage.setAuthToken(jwt('auth'));
    await first.TokenStorage.flush();
    first.keychain.__failNext.reset = 1;
    first.TokenStorage.clearAuthToken();
    await first.TokenStorage.flush();
    expect(stored(first.keychain)?.auth_token).toBeTruthy(); // the reset failed

    const keychainCopy = new Map(first.keychain.__store);
    const mmkvCopy = new Map(first.mmkv);
    const second = freshModules();
    keychainCopy.forEach((v, k) => second.keychain.__store.set(k, v));
    mmkvCopy.forEach((v, k) => second.mmkv.set(k, v));
    await second.TokenStorage.load();
    await second.TokenStorage.flush();
    expect(second.TokenStorage.getAuthToken()).toBeNull();
    expect(stored(second.keychain)).toBeNull();
  });

  it('a token written before load() finished is not replaced by the stored one', async () => {
    const { TokenStorage, keychain } = freshModules();
    keychain.__store.set(SERVICE, {
      username: 'session',
      password: JSON.stringify({ auth_token: jwt('older') }),
      options: {},
    });
    const newer = jwt('newer');
    TokenStorage.setAuthToken(newer); // before anyone called load()
    await TokenStorage.load();
    await TokenStorage.flush();
    expect(TokenStorage.getAuthToken()).toBe(newer);
    expect(stored(keychain)?.auth_token).toBe(newer);
  });

  it('an unreadable secure store at launch signs nobody out and erases nothing', async () => {
    const { TokenStorage, keychain } = freshModules();
    keychain.__store.set(SERVICE, {
      username: 'session',
      password: JSON.stringify({ auth_token: jwt('kept') }),
      options: {},
    });
    keychain.__failNext.get = 1;
    await TokenStorage.load();
    await TokenStorage.flush();
    expect(TokenStorage.getAuthToken()).toBeNull();
    expect(stored(keychain)?.auth_token).toBeTruthy();
    expect(keychain.resetGenericPassword).not.toHaveBeenCalled();
  });

  it('getStoredToken and storageUtils.getToken read the same token', async () => {
    const { TokenStorage } = freshModules();
    const { getStoredToken, storageUtils } = require('../../utils/storage');
    await TokenStorage.load();
    const auth = jwt('auth');
    TokenStorage.setAuthToken(auth);
    expect(await getStoredToken()).toBe(auth);
    expect(storageUtils.getToken()).toBe(auth);
  });
});
