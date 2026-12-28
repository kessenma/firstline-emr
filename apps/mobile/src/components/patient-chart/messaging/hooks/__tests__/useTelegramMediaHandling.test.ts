// Photos and voice notes in the patient chat: what is sent, and what is queued.

jest.mock('../../../../../hooks/powersync', () => {
  const state = {
    isConnected: true,
    execute: jest.fn(async () => undefined),
  };
  return {
    __state: state,
    usePowerSync: () => ({ service: { execute: state.execute, query: jest.fn(async () => []) } }),
    useSyncConnection: () => ({ isConnected: state.isConnected }),
  };
});

jest.mock('../../../../../db', () => ({ TABLES: { OFFLINE_QUEUE: 'offline_queue' } }));

jest.mock('../../../../../config', () => ({
  getApiUrl: (path: string) => `https://emr.example.org/api${path}`,
}));

jest.mock('../../../../../utils/storage', () => ({ getStoredToken: jest.fn(async () => 'token-1') }));

jest.mock('../../../../../services/TelegramMediaCacheService', () => ({
  getCachedMedia: jest.fn(async () => null),
}));

jest.mock('../../../../../services/OrgProfileService', () => ({
  orgProfileStore: { isDemo: jest.fn(() => false) },
}));

jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/caches',
  TemporaryDirectoryPath: '/app-tmp/',
  mkdir: jest.fn(async () => undefined),
  exists: jest.fn(async () => false),
  moveFile: jest.fn(async () => undefined),
  unlink: jest.fn(async () => undefined),
}));

import { Image } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { installRecordingFormData, partsOf } from '../../../../../testing/recordingFormData';
import { clearDemoMedia, demoMediaFor, demoMediaStore } from '../../../../../services/demoMedia';
import { samplePhotoUri, sampleVoiceNoteUri } from '../../../../../services/demoSamples';
import { orgProfileStore } from '../../../../../services/OrgProfileService';
import { useTelegramMediaHandling } from '../useTelegramMediaHandling';

const setDemo = (demo: boolean) => (orgProfileStore.isDemo as jest.Mock).mockReturnValue(demo);
const fsMock = jest.requireMock('@dr.pogodin/react-native-fs') as { moveFile: jest.Mock };

const powersync = jest.requireMock('../../../../../hooks/powersync').__state as {
  isConnected: boolean;
  execute: jest.Mock;
};

const NOW = 1765800000000;
const CHAT = 'chat-42';
const PHOTO = 'file:///tmp/picked/knee.jpg';
const VOICE = 'file:///caches/voice_msg_1.wav';

let restoreFormData: () => void;
let fetchMock: jest.Mock;
const onMediaSent = jest.fn();
const onMediaQueued = jest.fn();

function jsonResponse(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 500, json: async () => body } as unknown as Response;
}

function renderMedia() {
  return renderHook(() =>
    useTelegramMediaHandling({
      telegramChatId: CHAT,
      currentUserName: 'Dana Reviewer',
      onMediaSent,
      onMediaQueued,
    }),
  );
}

beforeAll(() => {
  restoreFormData = installRecordingFormData();
});

afterAll(() => restoreFormData());

beforeEach(async () => {
  setDemo(false);
  await clearDemoMedia();
  jest.clearAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  powersync.isConnected = true;
  fetchMock = jest.fn();
  (globalThis as any).fetch = fetchMock;
});

afterEach(() => jest.restoreAllMocks());

describe('outside the demo: a photo in the patient chat', () => {
  it('uploads the file, then sends it to the patient', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ filePath: 'prod/telegram/knee.jpg', signedUrl: 'https://files.example.org/knee' }))
      .mockResolvedValueOnce(jsonResponse({ message: { _id: 'msg-1' } }));
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendImage(PHOTO);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [uploadUrl, uploadInit] = fetchMock.mock.calls[0];
    expect(uploadUrl).toBe('https://emr.example.org/api/telegram-thread/chat-42/upload-photo');
    expect(uploadInit.method).toBe('POST');
    expect(uploadInit.headers).toEqual({ Authorization: 'Bearer token-1' });
    expect(partsOf(uploadInit.body)).toEqual([
      { fieldName: 'file', uri: PHOTO, type: 'image/jpeg', name: `photo_${NOW}.jpg` },
      { fieldName: 'telegramChatId', string: CHAT },
    ]);

    const [sendUrl, sendInit] = fetchMock.mock.calls[1];
    expect(sendUrl).toBe('https://emr.example.org/api/telegram-thread/chat-42/send-photo');
    expect(sendInit.method).toBe('POST');
    expect(sendInit.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer token-1',
    });
    expect(JSON.parse(sendInit.body)).toEqual({
      mediaUrl: 'https://files.example.org/knee',
      caption: '',
    });

    expect(onMediaSent).toHaveBeenCalledTimes(1);
    expect(onMediaSent.mock.calls[0][0]).toMatchObject({
      _id: 'msg-1',
      telegramChatId: CHAT,
      text: 'Image',
      sender: 'Dana Reviewer',
      isSelf: true,
      type: 'image',
      mediaUrl: 'prod/telegram/knee.jpg',
      signedUrl: 'https://files.example.org/knee',
    });
    expect(powersync.execute).not.toHaveBeenCalled();
    expect(onMediaQueued).not.toHaveBeenCalled();
  });

  it('queues the photo for later when offline, and sends nothing now', async () => {
    powersync.isConnected = false;
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendImage(PHOTO);
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(powersync.execute).toHaveBeenCalledTimes(1);
    const [sql, params] = powersync.execute.mock.calls[0];
    expect(sql).toContain('INSERT INTO offline_queue');
    expect(params[0]).toMatch(/^queue-tg-media-/);
    expect(params.slice(1, 4)).toEqual(['send_telegram_image', 'telegram_threads', CHAT]);
    expect(JSON.parse(params[4])).toEqual({ localUri: PHOTO, mediaType: 'image' });
    expect(params[5]).toBe(0);

    expect(onMediaQueued).toHaveBeenCalledTimes(1);
    expect(onMediaQueued.mock.calls[0][0]).toMatchObject({
      _id: `queued-img-${NOW}`,
      text: 'Image (queued for upload)',
      type: 'image',
      signedUrl: PHOTO,
    });
    expect(onMediaSent).not.toHaveBeenCalled();
  });

  it('reports a failed upload and sends nothing to the patient', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, false));
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendImage(PHOTO);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.uploadError).toBe('Failed to upload image');
    expect(onMediaSent).not.toHaveBeenCalled();
  });
});

describe("the picker's copy of a chat photo", () => {
  // iOS picker copies are <UUID>.<ext> in the app's temporary folder (utils/pickerFiles.ts).
  const PICKED = `file:///app-tmp/${['00000000', '0000', '4000', '8000', '000000000004'].join('-')}.jpg`;
  const fs = () => jest.requireMock('@dr.pogodin/react-native-fs') as { exists: jest.Mock; unlink: jest.Mock };

  beforeEach(() => fs().exists.mockResolvedValue(true));
  afterEach(() => fs().exists.mockResolvedValue(false));

  it('is deleted after sending, whether the send worked or not', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ filePath: 'prod/telegram/p.jpg', signedUrl: 'https://files.example.org/p' }))
      .mockResolvedValueOnce(jsonResponse({ message: { _id: 'msg-2' } }))
      .mockResolvedValueOnce(jsonResponse({}, false));
    const { result } = renderMedia();
    await act(async () => {
      await result.current.sendImage(PICKED);
    });
    expect(fs().unlink).toHaveBeenCalledWith(PICKED.slice('file://'.length));

    fs().unlink.mockClear();
    await act(async () => {
      await result.current.sendImage(PICKED);
    });
    expect(fs().unlink).toHaveBeenCalledWith(PICKED.slice('file://'.length));
  });

  it('is kept while offline: the queued send reads it later', async () => {
    powersync.isConnected = false;
    const { result } = renderMedia();
    await act(async () => {
      await result.current.sendImage(PICKED);
    });
    expect(fs().unlink).not.toHaveBeenCalled();
  });
});

describe('outside the demo: a voice note in the patient chat', () => {
  it('uploads the recording, then sends it to the patient', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ filePath: 'prod/telegram/note.wav', signedUrl: 'https://files.example.org/note' }))
      .mockResolvedValueOnce(jsonResponse({ message: { _id: 'msg-2' } }));
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendAudio(VOICE, 7);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [uploadUrl, uploadInit] = fetchMock.mock.calls[0];
    expect(uploadUrl).toBe('https://emr.example.org/api/telegram-thread/chat-42/upload-audio');
    expect(uploadInit.method).toBe('POST');
    expect(uploadInit.headers).toEqual({ Authorization: 'Bearer token-1' });
    expect(partsOf(uploadInit.body)).toEqual([
      { fieldName: 'file', uri: VOICE, type: 'audio/wav', name: `audio_${NOW}.wav` },
      { fieldName: 'telegramChatId', string: CHAT },
      { fieldName: 'duration', string: '7' },
    ]);

    const [sendUrl, sendInit] = fetchMock.mock.calls[1];
    expect(sendUrl).toBe('https://emr.example.org/api/telegram-thread/chat-42/send-audio');
    expect(JSON.parse(sendInit.body)).toEqual({
      mediaUrl: 'https://files.example.org/note',
      caption: 'Audio message (7 seconds)',
    });

    expect(onMediaSent).toHaveBeenCalledTimes(1);
    expect(onMediaSent.mock.calls[0][0]).toMatchObject({
      _id: 'msg-2',
      text: 'Audio message (7 seconds)',
      type: 'audio',
      mediaUrl: 'prod/telegram/note.wav',
      signedUrl: 'https://files.example.org/note',
      format: 'wav',
    });
    expect(powersync.execute).not.toHaveBeenCalled();
  });

  it('queues the voice note for later when offline, and sends nothing now', async () => {
    powersync.isConnected = false;
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendAudio(VOICE, 7);
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(powersync.execute).toHaveBeenCalledTimes(1);
    const [sql, params] = powersync.execute.mock.calls[0];
    expect(sql).toContain('INSERT INTO offline_queue');
    expect(params.slice(1, 4)).toEqual(['send_telegram_audio', 'telegram_threads', CHAT]);
    expect(JSON.parse(params[4])).toEqual({ localUri: VOICE, mediaType: 'audio', duration: 7 });

    expect(onMediaQueued).toHaveBeenCalledTimes(1);
    expect(onMediaQueued.mock.calls[0][0]).toMatchObject({
      _id: `queued-audio-${NOW}`,
      type: 'audio',
    });
  });

  it('keeps nothing in the demo list', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ filePath: 'prod/telegram/knee.jpg', signedUrl: 'https://files.example.org/knee' }))
      .mockResolvedValueOnce(jsonResponse({ message: { _id: 'msg-1' } }));
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendImage(PHOTO);
    });

    expect(demoMediaStore.getSnapshot()).toEqual([]);
    expect(fsMock.moveFile).not.toHaveBeenCalled();
  });
});

describe('in the demo: a photo or voice note in the patient chat stays on the phone', () => {
  const PLACE = { kind: 'chat', telegramChatId: CHAT } as const;

  /** Nothing went to the server, now or for later, and the thread was told nothing was sent. */
  const expectNothingSentOrQueued = () => {
    expect(fetchMock).not.toHaveBeenCalled();
    expect(powersync.execute).not.toHaveBeenCalled();
    expect(onMediaSent).not.toHaveBeenCalled();
    expect(onMediaQueued).not.toHaveBeenCalled();
  };

  beforeEach(() => setDemo(true));

  it('keeps a photo locally and makes no request', async () => {
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendImage(PHOTO);
    });

    expectNothingSentOrQueued();
    const kept = demoMediaFor(PLACE);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ type: 'image', sample: false });
    expect(fsMock.moveFile).toHaveBeenCalledWith('/tmp/picked/knee.jpg', `/caches/demo-media/${kept[0].id}.jpg`);
    expect(kept[0].uri).toBe(`file:///caches/demo-media/${kept[0].id}.jpg`);
    expect(result.current.uploadError).toBeNull();
    expect(result.current.isUploading).toBe(false);
  });

  it('keeps a voice note locally, with its length, and makes no request', async () => {
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendAudio(VOICE, 7);
    });

    expectNothingSentOrQueued();
    const kept = demoMediaFor(PLACE);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ type: 'audio', durationSeconds: 7, sample: false });
    expect(kept[0].uri).toBe(`file:///caches/demo-media/${kept[0].id}.wav`);
  });

  it('queues nothing when offline either: no row for a later upload', async () => {
    powersync.isConnected = false;
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendImage(PHOTO);
      await result.current.sendAudio(VOICE, 7);
    });

    expectNothingSentOrQueued();
    expect(demoMediaFor(PLACE).map((item) => item.type)).toEqual(['image', 'audio']);
  });

  it('attaches the samples that ship with the app, left where the app keeps them', async () => {
    const resolve = jest.spyOn(Image, 'resolveAssetSource');
    resolve.mockReturnValue({ uri: 'file:///app/assets/demo-sample-photo.jpg', width: 1200, height: 900, scale: 1 });
    const photo = samplePhotoUri()!;
    resolve.mockReturnValue({ uri: 'file:///app/assets/demo-sample-voice-note.m4a', width: 0, height: 0, scale: 1 });
    const voice = (await sampleVoiceNoteUri())!;
    const { result } = renderMedia();

    await act(async () => {
      await result.current.sendImage(photo);
      await result.current.sendAudio(voice, 8);
    });

    expectNothingSentOrQueued();
    expect(fsMock.moveFile).not.toHaveBeenCalled();
    expect(demoMediaFor(PLACE)).toEqual([
      expect.objectContaining({ type: 'image', uri: photo, fileName: 'demo-sample-photo.jpg', sample: true }),
      expect.objectContaining({
        type: 'audio',
        uri: voice,
        fileName: 'demo-sample-voice-note.m4a',
        durationSeconds: 8,
        sample: true,
      }),
    ]);
  });
});
