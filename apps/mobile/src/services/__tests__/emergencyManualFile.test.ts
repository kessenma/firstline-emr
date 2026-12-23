// Where the Stanford Emergency Manual is found on each kind of build. It ships inside the app:
// no signed-in phone downloads it, so it opens with no connection.

jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/caches',
  exists: jest.fn(async () => false),
  stat: jest.fn(async () => ({ size: 0 })),
  mkdir: jest.fn(async () => undefined),
  copyFileRes: jest.fn(async () => undefined),
}));

import { Image } from 'react-native';
import { EMERGENCY_MANUAL_FILE } from '../../utils/anesthesia/emergencyManual';
import { emergencyManualSource } from '../emergencyManualFile';

const fsMock = jest.requireMock('@dr.pogodin/react-native-fs') as {
  exists: jest.Mock;
  stat: jest.Mock;
  mkdir: jest.Mock;
  copyFileRes: jest.Mock;
};

const COPY = `/caches/stanford-emergency-manual/${EMERGENCY_MANUAL_FILE.name}`;

let resolve: jest.SpyInstance;
const builtAs = (uri: string | undefined) =>
  resolve.mockImplementation(() => (uri === undefined ? undefined : { uri, width: 1, height: 1, scale: 1 }));

/** The copy in the cache folder: absent, or there with this many bytes. */
const copyOnDisk = (bytes: number | null) => {
  fsMock.exists.mockImplementation(async () => bytes !== null);
  fsMock.stat.mockImplementation(async () => ({ size: bytes ?? 0 }));
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  resolve = jest.spyOn(Image, 'resolveAssetSource');
  copyOnDisk(null);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the emergency manual’s file', () => {
  it('iPhone: the file inside the app, opened where it is', async () => {
    builtAs('file:///var/containers/Firstline.app/assets/src/assets/stanford-emergency-manual/SEM_interactive.pdf');
    expect(await emergencyManualSource()).toEqual({
      uri: 'file:///var/containers/Firstline.app/assets/src/assets/stanford-emergency-manual/SEM_interactive.pdf',
    });
    expect(fsMock.copyFileRes).not.toHaveBeenCalled();
  });

  it('Android: copied out of the app’s resources once, whole', async () => {
    builtAs('src_assets_stanfordemergencymanual_sem_interactive');
    fsMock.copyFileRes.mockImplementation(async () => copyOnDisk(EMERGENCY_MANUAL_FILE.bytes));
    expect(await emergencyManualSource()).toEqual({ uri: `file://${COPY}` });
    expect(fsMock.mkdir).toHaveBeenCalledWith('/caches/stanford-emergency-manual');
    expect(fsMock.copyFileRes).toHaveBeenCalledWith('src_assets_stanfordemergencymanual_sem_interactive.pdf', COPY);

    // The next opening finds the whole copy and does not copy again.
    fsMock.copyFileRes.mockClear();
    expect(await emergencyManualSource()).toEqual({ uri: `file://${COPY}` });
    expect(fsMock.copyFileRes).not.toHaveBeenCalled();
  });

  it('Android: a copy of the wrong size (cut short) is replaced, never opened', async () => {
    builtAs('src_assets_stanfordemergencymanual_sem_interactive');
    copyOnDisk(1024);
    fsMock.copyFileRes.mockImplementation(async () => copyOnDisk(EMERGENCY_MANUAL_FILE.bytes));
    expect(await emergencyManualSource()).toEqual({ uri: `file://${COPY}` });
    expect(fsMock.copyFileRes).toHaveBeenCalledTimes(1);
  });

  it('Android: when the copy cannot be made whole, there is no manual rather than part of one', async () => {
    builtAs('src_assets_stanfordemergencymanual_sem_interactive');
    fsMock.copyFileRes.mockImplementation(async () => copyOnDisk(1024));
    expect(await emergencyManualSource()).toBeNull();

    fsMock.copyFileRes.mockRejectedValueOnce(new Error('no space left'));
    copyOnDisk(null);
    expect(await emergencyManualSource()).toBeNull();
  });

  it('development: the dev server’s address, kept after the first fetch', async () => {
    builtAs('http://localhost:8081/assets/src/assets/stanford-emergency-manual/SEM_interactive.pdf?platform=ios');
    expect(await emergencyManualSource()).toEqual({
      uri: 'http://localhost:8081/assets/src/assets/stanford-emergency-manual/SEM_interactive.pdf?platform=ios',
      cache: true,
    });
  });

  it('not found: no manual', async () => {
    builtAs(undefined);
    expect(await emergencyManualSource()).toBeNull();
    resolve.mockImplementation(() => {
      throw new Error('no such asset');
    });
    expect(await emergencyManualSource()).toBeNull();
  });
});
