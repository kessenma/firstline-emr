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

import { act, renderHook } from '@testing-library/react-native';
import { installRecordingFormData, partsOf } from '../../../../../testing/recordingFormData';
import { useTelegramMediaHandling } from '../useTelegramMediaHandling';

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

beforeEach(() => {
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
});
