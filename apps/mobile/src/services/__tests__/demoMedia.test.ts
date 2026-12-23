// Photos and voice notes a demo visitor tries: kept on the phone, shown in one place,
// gone on Leave the demo, on sign-out and at app start. Nothing here may reach a server.

jest.mock('@dr.pogodin/react-native-fs', () => {
  const files = new Set<string>();
  const under = (path: string) => [...files].filter((f) => f === path || f.startsWith(`${path}/`));
  return {
    __files: files,
    CachesDirectoryPath: '/caches',
    mkdir: jest.fn(async () => undefined),
    exists: jest.fn(async (path: string) => under(path).length > 0),
    moveFile: jest.fn(async (from: string, to: string) => {
      if (!files.has(from)) throw new Error('ENOENT');
      files.delete(from);
      files.add(to);
    }),
    unlink: jest.fn(async (path: string) => {
      const found = under(path);
      if (found.length === 0) throw new Error('ENOENT');
      found.forEach((f) => files.delete(f));
    }),
  };
});

jest.mock('../OrgProfileService', () => {
  const listeners = new Set<() => void>();
  return {
    __listeners: listeners,
    orgProfileStore: {
      isDemo: jest.fn(() => true),
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
});

jest.mock('../../config', () => ({
  getActiveBaseUrl: () => 'https://demo.example.org',
  forgetServer: jest.fn(),
}));

jest.mock('../LocalDataGuard', () => ({ clearLocalData: jest.fn(async () => undefined) }));

// Leaving also lets the visitor's own demo account go (services/demoVisitor.ts).
jest.mock('../demoVisitor', () => ({ letDemoVisitorGo: jest.fn(async () => undefined) }));
jest.mock('../demoBannerClosed', () => ({ forgetDemoBannerClosed: jest.fn() }));

import { leaveDemo } from '../DemoService';
import {
  DEMO_MEDIA_LABEL,
  clearDemoMedia,
  demoMediaFor,
  demoMediaStore,
  installDemoMediaCleanup,
  keepDemoMedia,
} from '../demoMedia';
import { orgProfileStore } from '../OrgProfileService';
import { sessionEvents } from '../sessionEvents';

const fsMock = jest.requireMock('@dr.pogodin/react-native-fs') as {
  __files: Set<string>;
  moveFile: jest.Mock;
  unlink: jest.Mock;
  exists: jest.Mock;
};
const profileListeners = jest.requireMock('../OrgProfileService').__listeners as Set<() => void>;

const setDemo = (demo: boolean) => (orgProfileStore.isDemo as jest.Mock).mockReturnValue(demo);

const CHART = { kind: 'chart', patientId: 'patient-1' } as const;
const CHAT = { kind: 'chat', telegramChatId: 'chat-42' } as const;
const FOLDER = '/caches/demo-media';

/** A file the camera or the recorder left on the phone. */
function fileOnPhone(path: string): string {
  fsMock.__files.add(path);
  return `file://${path}`;
}

let fetchMock: jest.Mock;

beforeEach(async () => {
  setDemo(true);
  await clearDemoMedia({ sweepFolder: true });
  fsMock.__files.clear();
  jest.clearAllMocks();
  setDemo(true);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  fetchMock = jest.fn();
  (globalThis as any).fetch = fetchMock;
});

afterEach(() => {
  // Whatever a test did, nothing asked the network for anything.
  expect(fetchMock).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

describe('the label', () => {
  it('is the exact wording', () => {
    expect(DEMO_MEDIA_LABEL).toBe('Demo: kept on this device, not uploaded');
  });
});

describe('keepDemoMedia', () => {
  it('moves a photo into the demo folder and lists it for its chart only', async () => {
    const uri = fileOnPhone('/tmp/camera/shot.jpg');

    const item = await keepDemoMedia({ type: 'image', place: CHART, uri, fileName: 'shot.jpg' });

    expect(item).toMatchObject({ type: 'image', place: CHART, fileName: 'shot.jpg', sample: false });
    expect(item!.uri).toBe(`file://${FOLDER}/${item!.id}.jpg`);
    expect([...fsMock.__files]).toEqual([`${FOLDER}/${item!.id}.jpg`]);

    expect(demoMediaFor(CHART)).toEqual([item]);
    expect(demoMediaFor({ kind: 'chart', patientId: 'patient-2' })).toEqual([]);
    expect(demoMediaFor(CHAT)).toEqual([]);
  });

  it('keeps a voice note with its length, for its chat only', async () => {
    const uri = fileOnPhone('/caches/voice_msg_1.wav');

    const item = await keepDemoMedia({ type: 'audio', place: CHAT, uri, durationSeconds: 7 });

    expect(item).toMatchObject({ type: 'audio', durationSeconds: 7, sample: false });
    expect(item!.uri).toBe(`file://${FOLDER}/${item!.id}.wav`);
    expect(demoMediaFor(CHAT)).toEqual([item]);
    expect(demoMediaFor({ kind: 'chat', telegramChatId: 'chat-43' })).toEqual([]);
  });

  it('leaves a sample that ships with the app where it is', async () => {
    const item = await keepDemoMedia({
      type: 'image',
      place: CHART,
      uri: 'file:///app/assets/demo-sample-photo.jpg',
      fileName: 'demo-sample-photo.jpg',
      sample: true,
    });

    expect(item).toMatchObject({ uri: 'file:///app/assets/demo-sample-photo.jpg', sample: true });
    expect(fsMock.moveFile).not.toHaveBeenCalled();
  });

  it('keeps the file where it is when it cannot be moved', async () => {
    const uri = fileOnPhone('/tmp/camera/shot.jpg');
    fsMock.moveFile.mockRejectedValueOnce(new Error('no space'));

    const item = await keepDemoMedia({ type: 'image', place: CHART, uri });

    expect(item!.uri).toBe(uri);
    expect(demoMediaFor(CHART)).toHaveLength(1);
  });

  it('keeps nothing on a server that is not a demo', async () => {
    setDemo(false);
    const uri = fileOnPhone('/tmp/camera/shot.jpg');

    expect(await keepDemoMedia({ type: 'image', place: CHART, uri })).toBeNull();

    expect(demoMediaStore.getSnapshot()).toEqual([]);
    expect(fsMock.moveFile).not.toHaveBeenCalled();
    expect([...fsMock.__files]).toEqual(['/tmp/camera/shot.jpg']);
  });

  it('tells the screens that show the items', async () => {
    const listener = jest.fn();
    const unsubscribe = demoMediaStore.subscribe(listener);

    await keepDemoMedia({ type: 'image', place: CHART, uri: fileOnPhone('/tmp/a.jpg') });
    expect(listener).toHaveBeenCalledTimes(1);

    await clearDemoMedia();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('shows nothing once the app points at a server that is not a demo', async () => {
    await keepDemoMedia({ type: 'image', place: CHART, uri: fileOnPhone('/tmp/a.jpg') });
    setDemo(false);
    expect(demoMediaFor(CHART)).toEqual([]);
  });
});

describe('clearDemoMedia', () => {
  it('empties the list at once and deletes the files', async () => {
    await keepDemoMedia({ type: 'image', place: CHART, uri: fileOnPhone('/tmp/a.jpg') });
    await keepDemoMedia({ type: 'audio', place: CHAT, uri: fileOnPhone('/caches/voice_msg_1.wav') });
    expect(fsMock.__files.size).toBe(2);

    const cleared = clearDemoMedia();
    expect(demoMediaStore.getSnapshot()).toEqual([]);

    await cleared;
    expect(fsMock.__files.size).toBe(0);
  });

  it('also deletes a file that could not be moved into the folder', async () => {
    const uri = fileOnPhone('/tmp/camera/shot.jpg');
    fsMock.moveFile.mockRejectedValueOnce(new Error('no space'));
    await keepDemoMedia({ type: 'image', place: CHART, uri });

    await clearDemoMedia();

    expect(fsMock.__files.size).toBe(0);
  });

  it('never deletes a sample that ships with the app', async () => {
    fsMock.__files.add('/app/assets/demo-sample-photo.jpg');
    await keepDemoMedia({
      type: 'image',
      place: CHART,
      uri: 'file:///app/assets/demo-sample-photo.jpg',
      sample: true,
    });

    await clearDemoMedia();

    expect([...fsMock.__files]).toEqual(['/app/assets/demo-sample-photo.jpg']);
  });

  it('drops a file that was still being moved when the visitor left', async () => {
    const uri = fileOnPhone('/tmp/camera/shot.jpg');
    let finishMove: () => void = () => {};
    fsMock.moveFile.mockImplementationOnce(async (from: string, to: string) => {
      await new Promise<void>((resolve) => {
        finishMove = resolve;
      });
      fsMock.__files.delete(from);
      fsMock.__files.add(to);
    });

    const keeping = keepDemoMedia({ type: 'image', place: CHART, uri });
    await Promise.resolve();
    await Promise.resolve();
    const cleared = clearDemoMedia();
    finishMove();

    expect(await keeping).toBeNull();
    await cleared;
    expect(demoMediaStore.getSnapshot()).toEqual([]);
    expect(fsMock.__files.size).toBe(0);
  });

  it('touches no files when nothing was kept', async () => {
    await clearDemoMedia();
    expect(fsMock.exists).not.toHaveBeenCalled();
    expect(fsMock.unlink).not.toHaveBeenCalled();
  });

  it('does not throw when the folder cannot be removed', async () => {
    await keepDemoMedia({ type: 'image', place: CHART, uri: fileOnPhone('/tmp/a.jpg') });
    fsMock.unlink.mockRejectedValueOnce(new Error('busy'));
    await expect(clearDemoMedia()).resolves.toBeUndefined();
    expect(demoMediaStore.getSnapshot()).toEqual([]);
  });
});

describe('when the items are cleared', () => {
  it('at app start: the folder an earlier run left is emptied', async () => {
    fsMock.__files.add(`${FOLDER}/demo-media-1-1.jpg`);
    fsMock.__files.add(`${FOLDER}/demo-media-1-2.wav`);

    installDemoMediaCleanup();
    await new Promise((resolve) => setImmediate(resolve));

    expect(fsMock.__files.size).toBe(0);
  });

  it('on sign-out', async () => {
    installDemoMediaCleanup();
    await keepDemoMedia({ type: 'image', place: CHART, uri: fileOnPhone('/tmp/a.jpg') });

    sessionEvents.emitSignedOut();

    expect(demoMediaStore.getSnapshot()).toEqual([]);
    await new Promise((resolve) => setImmediate(resolve));
    expect(fsMock.__files.size).toBe(0);
  });

  it('when the local database is cleared for another organization or person', async () => {
    installDemoMediaCleanup();
    await keepDemoMedia({ type: 'audio', place: CHAT, uri: fileOnPhone('/caches/voice_msg_1.wav') });

    sessionEvents.emitLocalDataCleared();

    expect(demoMediaStore.getSnapshot()).toEqual([]);
  });

  it('when the app points at a server that is not a demo', async () => {
    installDemoMediaCleanup();
    await keepDemoMedia({ type: 'image', place: CHART, uri: fileOnPhone('/tmp/a.jpg') });

    setDemo(false);
    profileListeners.forEach((listener) => listener());

    expect(demoMediaStore.getSnapshot()).toEqual([]);
  });

  it('stays while the visitor is still in the demo and the profile is refreshed', async () => {
    installDemoMediaCleanup();
    await keepDemoMedia({ type: 'image', place: CHART, uri: fileOnPhone('/tmp/a.jpg') });

    profileListeners.forEach((listener) => listener());

    expect(demoMediaStore.getSnapshot()).toHaveLength(1);
  });

  it('on Leave the demo, before the sign-out even starts', async () => {
    await keepDemoMedia({ type: 'image', place: CHART, uri: fileOnPhone('/tmp/a.jpg') });
    await keepDemoMedia({ type: 'audio', place: CHAT, uri: fileOnPhone('/caches/voice_msg_1.wav') });
    let leftAtSignOut = -1;

    await leaveDemo(async () => {
      leftAtSignOut = demoMediaStore.getSnapshot().length;
    });

    expect(leftAtSignOut).toBe(0);
    expect(demoMediaStore.getSnapshot()).toEqual([]);
    expect(fsMock.__files.size).toBe(0);
  });
});
