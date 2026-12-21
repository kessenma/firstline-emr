// apps/mobile/__mocks__/react-native-keychain.js
//
// In-memory stand-in for the Keychain / Keystore in jest (used automatically for every
// suite: a mock next to node_modules applies without jest.mock). Tests read and steer it
// through `__store` and `__failNext`.

const store = new Map();
const failNext = { set: 0, get: 0, reset: 0 };

function takeFailure(kind) {
  if (failNext[kind] > 0) {
    failNext[kind] -= 1;
    return true;
  }
  return false;
}

const ACCESSIBLE = {
  WHEN_UNLOCKED: 'AccessibleWhenUnlocked',
  AFTER_FIRST_UNLOCK: 'AccessibleAfterFirstUnlock',
  ALWAYS: 'AccessibleAlways',
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'AccessibleWhenPasscodeSetThisDeviceOnly',
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'AccessibleWhenUnlockedThisDeviceOnly',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AccessibleAfterFirstUnlockThisDeviceOnly',
};

const STORAGE_TYPE = {
  AES_CBC: 'KeystoreAESCBC',
  AES_GCM_NO_AUTH: 'KeystoreAESGCM_NoAuth',
  AES_GCM: 'KeystoreAESGCM',
  RSA: 'KeystoreRSAECB',
};

module.exports = {
  ACCESSIBLE,
  STORAGE_TYPE,
  setGenericPassword: jest.fn(async (username, password, options = {}) => {
    if (takeFailure('set')) throw new Error('keychain write failed (test)');
    store.set(options.service || 'default', { username, password, options });
    return { service: options.service || 'default', storage: options.storage || 'test' };
  }),
  getGenericPassword: jest.fn(async (options = {}) => {
    if (takeFailure('get')) throw new Error('keychain read failed (test)');
    const item = store.get(options.service || 'default');
    return item
      ? { service: options.service || 'default', username: item.username, password: item.password, storage: 'test' }
      : false;
  }),
  resetGenericPassword: jest.fn(async (options = {}) => {
    if (takeFailure('reset')) throw new Error('keychain reset failed (test)');
    store.delete(options.service || 'default');
    return true;
  }),
  hasGenericPassword: jest.fn(async (options = {}) => store.has(options.service || 'default')),
  __store: store,
  __failNext: failNext,
};
