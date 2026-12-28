// apps/mobile/src/services/__tests__/pickedFiles.test.ts
// The photo picker's copies: one goes once its upload is made; all go on removal. Nothing
// that isn't a picker copy is deleted.
import { Platform } from 'react-native';

jest.mock('@dr.pogodin/react-native-fs', () => {
  const files = new Set<string>();
  return {
    __files: files,
    CachesDirectoryPath: '/data/user/0/com.fajremr/cache',
    TemporaryDirectoryPath: '/private/var/app/tmp/',
    exists: jest.fn(async (p: string) => files.has(p)),
    unlink: jest.fn(async (p: string) => {
      files.delete(p);
    }),
    readDir: jest.fn(async (dir: string) =>
      [...files]
        .filter((p) => p.slice(0, p.lastIndexOf('/')) === dir.replace(/\/$/, ''))
        .map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1), path: p, isFile: () => true })),
    ),
  };
});

import { discardPickedFile, removePickerFiles } from '../pickedFiles';

const fs = jest.requireMock('@dr.pogodin/react-native-fs') as { __files: Set<string>; unlink: jest.Mock };
const CACHE = '/data/user/0/com.fajremr/cache';
const originalOS = Platform.OS;

function setOS(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
}

beforeEach(() => {
  fs.__files.clear();
  fs.unlink.mockClear();
  setOS('android');
});
afterAll(() => setOS(originalOS));

describe('discardPickedFile', () => {
  test('deletes the picker copy it is given', async () => {
    fs.__files.add(`${CACHE}/rn_image_picker_lib_temp_a.jpg`);
    fs.__files.add(`${CACHE}/rn_image_picker_lib_temp_b.jpg`);
    await discardPickedFile(`file://${CACHE}/rn_image_picker_lib_temp_a.jpg`);
    expect([...fs.__files]).toEqual([`${CACHE}/rn_image_picker_lib_temp_b.jpg`]);
  });

  test('leaves anything else alone', async () => {
    fs.__files.add(`${CACHE}/notes.jpg`);
    await discardPickedFile(`file://${CACHE}/notes.jpg`);
    await discardPickedFile('content://media/picker/0/1');
    await discardPickedFile(undefined);
    expect(fs.unlink).not.toHaveBeenCalled();
  });
});

describe('removePickerFiles', () => {
  test('Android: every picker copy in the cache folder, nothing else', async () => {
    fs.__files.add(`${CACHE}/rn_image_picker_lib_temp_a.jpg`);
    fs.__files.add(`${CACHE}/rn_image_picker_lib_temp_b.jpg`);
    fs.__files.add(`${CACHE}/notifee_core_database.lck`);
    expect(await removePickerFiles()).toBe(2);
    expect([...fs.__files]).toEqual([`${CACHE}/notifee_core_database.lck`]);
  });

  test('iOS: picker copies in the temporary folder', async () => {
    setOS('ios');
    const name = `${['00000000', '0000', '4000', '8000', '000000000002'].join('-')}.jpg`;
    fs.__files.add(`/private/var/app/tmp/${name}`);
    fs.__files.add('/private/var/app/tmp/other.txt');
    expect(await removePickerFiles()).toBe(1);
    expect([...fs.__files]).toEqual(['/private/var/app/tmp/other.txt']);
  });
});
