// The patient chat as a whole: what the thread shows in the demo, and that nothing queued
// can carry a file out of a demo server.

jest.mock('../../../../../hooks/powersync', () => {
  const state = {
    isConnected: true,
    execute: jest.fn(async () => undefined),
    queue: [] as Array<Record<string, unknown>>,
    refetch: jest.fn(async () => undefined),
  };
  const service = { execute: state.execute, query: jest.fn(async () => []) };
  return {
    __state: state,
    usePowerSync: () => ({ service }),
    useSyncConnection: () => ({ isConnected: state.isConnected }),
    usePowerSyncQuery: () => ({ data: state.queue, isLoading: false, error: null, refetch: state.refetch }),
  };
});

jest.mock('../../../../../db', () => ({ TABLES: { OFFLINE_QUEUE: 'offline_queue' } }));

jest.mock('../../../../../config', () => ({
  getApiUrl: (path: string) => `https://demo.example.org/api${path}`,
}));

jest.mock('../../../../../utils/storage', () => ({ getStoredToken: jest.fn(async () => 'token-1') }));

jest.mock('../../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { first_name: 'Dana', last_name: 'Reviewer' } }),
}));

jest.mock('../../../../../services/TelegramMediaCacheService', () => ({
  getCachedMedia: jest.fn(async () => null),
}));

jest.mock('../../../../../services/OrgProfileService', () => ({
  orgProfileStore: { isDemo: jest.fn(() => false) },
}));

jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/caches',
  mkdir: jest.fn(async () => undefined),
  exists: jest.fn(async () => false),
  moveFile: jest.fn(async () => undefined),
  unlink: jest.fn(async () => undefined),
}));

jest.mock('../../utils/telegramMessageCache', () => ({
  telegramMessageCache: { invalidateMessages: jest.fn() },
}));

// The thread's own list comes from the local database; here it is two fixed messages,
// both well before the moment the tests run.
jest.mock('../useTelegramMessageLoading', () => {
  const state = {
    messages: [
      { _id: 'm-1', text: 'Hello', sender: 'Patient', timestamp: new Date('2026-01-05T09:00:00Z'), isSelf: false, type: 'text' },
      { _id: 'm-2', text: 'Hi', sender: 'Dana Reviewer', timestamp: new Date('2026-01-05T09:05:00Z'), isSelf: true, type: 'text' },
    ],
    setMessages: jest.fn(),
  };
  return {
    __state: state,
    useTelegramMessageLoading: () => ({
      messages: state.messages,
      setMessages: state.setMessages,
      isLoading: false,
      error: null,
      setError: jest.fn(),
      loadMessages: jest.fn(async () => state.messages),
      threadInfo: null,
    }),
  };
});

jest.mock('../useTelegramMessageSending', () => ({
  useTelegramMessageSending: () => ({
    newMessage: '',
    setNewMessage: jest.fn(),
    sendMessage: jest.fn(),
    sendTranslatedMessage: jest.fn(),
    translateForSend: jest.fn(),
    isSending: false,
    sendError: null,
    isLanguageMismatch: false,
  }),
}));

jest.mock('../useTelegramRealtime', () => ({ useTelegramRealtime: () => ({ isConnected: true }) }));

jest.mock('../useTelegramTranslation', () => ({
  useTelegramTranslation: () => ({
    translateMessages: jest.fn(),
    isTranslating: false,
    toggleTranslation: jest.fn(),
    translationError: null,
    isOfflineTranslation: false,
  }),
}));

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { updateTranslationsBody } from '@firstline/shared/messaging';
import { installRecordingFormData } from '../../../../../testing/recordingFormData';
import { clearDemoMedia } from '../../../../../services/demoMedia';
import { installDemoUploadGuard } from '../../../../../services/demoUploads';
import { orgProfileStore } from '../../../../../services/OrgProfileService';
import { useTelegramMessagesViewModel } from '../useTelegramMessagesViewModel';

const powersync = jest.requireMock('../../../../../hooks/powersync').__state as {
  isConnected: boolean;
  execute: jest.Mock;
  queue: Array<Record<string, unknown>>;
};
const thread = jest.requireMock('../useTelegramMessageLoading').__state as {
  messages: Array<{ _id: string }>;
  setMessages: jest.Mock;
};

const setDemo = (demo: boolean) => (orgProfileStore.isDemo as jest.Mock).mockReturnValue(demo);

const CHAT = 'chat-42';
let restoreFormData: () => void;
/** What would really go out: the app's fetch guard sits in front of it, as in App.tsx. */
let network: jest.Mock;

const renderChat = () =>
  renderHook(() => useTelegramMessagesViewModel({ telegramChatId: CHAT, patientId: 'patient-1' }));

beforeAll(() => {
  restoreFormData = installRecordingFormData();
});

afterAll(() => restoreFormData());

beforeEach(async () => {
  setDemo(false);
  await clearDemoMedia();
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  powersync.isConnected = true;
  powersync.queue = [];
  network = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ signedUrl: 'https://files.example.org/x', filePath: 'prod/x' }) }));
  const target = globalThis as unknown as { fetch: unknown };
  target.fetch = network;
  installDemoUploadGuard(target as any);
});

afterEach(() => jest.restoreAllMocks());

describe('the thread on screen', () => {
  it('outside the demo, is the stored thread itself', () => {
    const { result } = renderChat();
    expect(result.current.messages).toBe(thread.messages);
  });

  it('in the demo, shows a tried photo and voice note after the stored messages, labelled', async () => {
    setDemo(true);
    const { result } = renderChat();

    await act(async () => {
      await result.current.sendImage('file:///tmp/picked/knee.jpg');
      await result.current.sendAudio('file:///caches/voice_msg_1.wav', 7);
    });

    expect(result.current.messages.map((m) => m.type)).toEqual(['text', 'text', 'image', 'audio']);
    const [photo, voice] = result.current.messages.slice(2);
    expect(photo).toMatchObject({ isSelf: true, demoLocal: true, sender: 'Dana Reviewer' });
    expect(photo.signedUrl).toMatch(/^file:\/\/\/caches\/demo-media\/.+\.jpg$/);
    expect(photo.mediaUrl).toBeUndefined();
    expect(voice).toMatchObject({ demoLocal: true, text: 'Audio message (7 seconds)', format: 'wav' });
    expect(voice.signedUrl).toMatch(/^file:\/\/\/caches\/demo-media\/.+\.wav$/);

    // Not written into the thread's own list, not sent, not queued.
    expect(thread.setMessages).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
    expect(powersync.execute).not.toHaveBeenCalled();
    expect(result.current.isSending).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('shows only the stored thread again once the visitor leaves or signs out', async () => {
    setDemo(true);
    const { result } = renderChat();
    await act(async () => {
      await result.current.sendImage('file:///tmp/picked/knee.jpg');
    });
    expect(result.current.messages).toHaveLength(3);

    await act(async () => {
      await clearDemoMedia();
    });

    expect(result.current.messages).toBe(thread.messages);
  });
});

describe('a file waiting in the queue', () => {
  const queued = [
    {
      id: 'queue-tg-media-1',
      operation: 'send_telegram_image',
      table_name: 'telegram_threads',
      record_id: CHAT,
      data: JSON.stringify({ localUri: 'file:///tmp/picked/knee.jpg', mediaType: 'image' }),
    },
    {
      id: 'queue-tg-media-2',
      operation: 'send_telegram_audio',
      table_name: 'telegram_threads',
      record_id: CHAT,
      data: JSON.stringify({ localUri: 'file:///caches/voice_msg_1.wav', mediaType: 'audio', duration: 7 }),
    },
  ];

  it('outside the demo, is uploaded when the phone is online (as before)', async () => {
    powersync.queue = queued;
    renderChat();

    await waitFor(() => expect(powersync.execute).toHaveBeenCalledTimes(2));

    const urls = network.mock.calls.map((call) => call[0]);
    expect(urls).toEqual([
      'https://demo.example.org/api/telegram-thread/chat-42/upload-photo',
      'https://demo.example.org/api/telegram-thread/chat-42/send-photo',
      'https://demo.example.org/api/telegram-thread/chat-42/upload-audio',
      'https://demo.example.org/api/telegram-thread/chat-42/send-audio',
    ]);
  });

  it('on a demo server, never leaves the phone: the request is not made', async () => {
    setDemo(true);
    powersync.queue = queued;
    renderChat();

    await act(async () => {
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
    });

    expect(network).not.toHaveBeenCalled();
    // Not marked as sent: each row is kept with the demo's words, so it no longer holds up
    // the items queued after it and the chat can say why it wasn't sent (edge audit API-18).
    const writes = powersync.execute.mock.calls.map((call: any[]) => [call[0], call[1][0], call[1][2]]);
    expect(writes).toEqual([
      ['UPDATE offline_queue SET error = ?, attempted_at = ? WHERE id = ?', 'Not available in the demo', 'queue-tg-media-1'],
      ['UPDATE offline_queue SET error = ?, attempted_at = ? WHERE id = ?', 'Not available in the demo', 'queue-tg-media-2'],
    ]);
  });
});

describe('translations waiting in the queue', () => {
  const SAVE_URL = 'https://demo.example.org/api/telegram-thread/chat-42/update-translations';
  const row = (id: string, data: string) => ({
    id,
    operation: 'update_telegram_translations',
    table_name: 'telegram_threads',
    record_id: CHAT,
    data,
  });
  const today = updateTranslationsBody([{ id: 'm-1', translatedText: 'Hello' }]);
  const removed = () =>
    powersync.execute.mock.calls
      .filter((call: any[]) => call[0] === 'DELETE FROM offline_queue WHERE id = ?')
      .map((call: any[]) => call[1][0]);

  it('a row queued in the earlier shape (messageId) is sent in the shape the route reads, then removed', async () => {
    powersync.queue = [row('queue-translate-old', JSON.stringify({ translations: [{ messageId: 'm-1', translatedText: 'Hello' }] }))];
    network.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ success: true, updatedCount: 1, unknownIds: [] }) }));
    renderChat();

    await waitFor(() => expect(removed()).toEqual(['queue-translate-old']));

    expect(network).toHaveBeenCalledTimes(1);
    const [url, init] = network.mock.calls[0];
    expect(url).toBe(SAVE_URL);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual(today);
    expect(init.body).not.toContain('messageId');
  });

  it('a row queued in the shape of today is sent as it is', async () => {
    powersync.queue = [row('queue-translate-new', JSON.stringify(today))];
    network.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ success: true, updatedCount: 1, unknownIds: [] }) }));
    renderChat();

    await waitFor(() => expect(removed()).toEqual(['queue-translate-new']));

    expect(JSON.parse(network.mock.calls[0][1].body)).toEqual(today);
  });

  it('a row with nothing that can be saved is dropped with a line in the log, and no request is made', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    powersync.queue = [row('queue-translate-empty', 'not json'), row('queue-translate-new', JSON.stringify(today))];
    network.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ success: true, updatedCount: 1, unknownIds: [] }) }));
    renderChat();

    await waitFor(() => expect(removed()).toEqual(['queue-translate-empty', 'queue-translate-new']));

    // Only the second row reached the server.
    expect(network).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.map((call) => String(call[0]))).toEqual([
      '[Translation] Dropped a queued item with no translation that can be saved',
    ]);
  });

  it('the server refuses the row: it stays, marked with the server\'s sentence (as other queued items)', async () => {
    powersync.queue = [row('queue-translate-new', JSON.stringify(today))];
    network.mockImplementation(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: 'Made-up refusal' }),
      text: async () => JSON.stringify({ error: 'Made-up refusal' }),
    }));
    renderChat();

    await waitFor(() => expect(powersync.execute).toHaveBeenCalledTimes(1));

    expect(removed()).toEqual([]);
    const [sql, params] = powersync.execute.mock.calls[0];
    expect(sql).toBe('UPDATE offline_queue SET error = ?, attempted_at = ? WHERE id = ?');
    expect(params[0]).toBe('Made-up refusal');
    expect(params[2]).toBe('queue-translate-new');
  });
});
