// apps/mobile/src/services/__tests__/backupExclusion.test.ts
// iOS: the key-value store's folder and the queued photos' folder carry the "excluded from
// backup" mark; elsewhere nothing is touched.
import { Platform } from 'react-native';

jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/docs',
  mkdir: jest.fn(async () => undefined),
}));

const { mkdir } = jest.requireMock('@dr.pogodin/react-native-fs') as { mkdir: jest.Mock };
const originalOS = Platform.OS;

function setOS(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
}

import { keepPrivateFoldersOutOfBackup, NOT_BACKED_UP } from '../backupExclusion';

afterEach(() => {
  setOS(originalOS);
  mkdir.mockClear();
});

describe('folders kept out of iOS backups', () => {
  test('iOS: the key-value store and the queued photos are marked', async () => {
    setOS('ios');
    await keepPrivateFoldersOutOfBackup();
    expect(mkdir.mock.calls).toEqual([
      ['/docs/mmkv', { NSURLIsExcludedFromBackupKey: true }],
      ['/docs/queued-photos', { NSURLIsExcludedFromBackupKey: true }],
    ]);
    expect(NOT_BACKED_UP).toEqual({ NSURLIsExcludedFromBackupKey: true });
  });

  test('a folder that cannot be marked does not stop the next one', async () => {
    setOS('ios');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mkdir.mockRejectedValueOnce(new Error('no space'));
    await expect(keepPrivateFoldersOutOfBackup()).resolves.toBeUndefined();
    expect(mkdir).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  test('Android: nothing to do (the manifest rules cover every file)', async () => {
    setOS('android');
    await keepPrivateFoldersOutOfBackup();
    expect(mkdir).not.toHaveBeenCalled();
  });
});
