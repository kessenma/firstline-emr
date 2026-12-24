// What the phone sends to save the translations it made in a patient chat, online and from
// the offline queue. The body comes from the one definition the web route's test also uses
// (@firstline/shared/messaging): each message is named `id`, the name the route reads.

jest.mock('../../../../../db', () => ({ TABLES: { OFFLINE_QUEUE: 'offline_queue' } }));

jest.mock('../../../../../config', () => ({
  getApiUrl: (path: string) => `https://emr.example.org/api${path}`,
}));

jest.mock('../../../../../utils/storage', () => ({ getStoredToken: jest.fn(async () => 'token-1') }));

jest.mock('../../../../../utils/mmkv', () => ({
  storageHelpers: { getString: jest.fn(() => undefined), set: jest.fn() },
}));

jest.mock('../../../../../native/CTranslate2/NativeCTranslate2', () => ({
  CTranslate2: {
    isModelLoaded: jest.fn(async () => true),
    loadModel: jest.fn(async () => true),
    translate: jest.fn(async (text: string) => (text === 'مرحبا' ? 'Hello' : 'Thanks')),
  },
}));

// The model is on the phone: the translation itself needs no server.
jest.mock('../../../../../services/TranslationModelService', () => ({
  TranslationModelService: {
    getInstance: () => ({ isModelReady: () => true, getModelPath: () => '/models/x' }),
  },
}));

import { act, renderHook } from '@testing-library/react-native';
import { updateTranslationsBody } from '@firstline/shared/messaging';
import type { TelegramMessage } from '../../utils/telegramTypes';
import { useTelegramTranslation } from '../useTelegramTranslation';

const SAVE_URL = 'https://emr.example.org/api/telegram-thread/chat-42/update-translations';

const message = (id: string, text: string) =>
  ({
    _id: id,
    telegramChatId: 'chat-42',
    text,
    type: 'text',
    sender: 'patient',
    timestamp: new Date('2026-01-05T10:00:00Z'),
  }) as unknown as TelegramMessage;

const thread = [message('m-1', 'مرحبا'), message('m-2', 'شكرا'), message('m-3', 'Already English')];
const expected = updateTranslationsBody([
  { id: 'm-1', translatedText: 'Hello' },
  { id: 'm-2', translatedText: 'Thanks' },
]);

let fetchMock: jest.Mock;
let warn: jest.SpyInstance;

async function translateAll(isConnected: boolean, answer: unknown = { success: true, updatedCount: 2, unknownIds: [] }) {
  fetchMock = jest.fn(async () => ({ ok: true, status: 200, json: async () => answer }));
  (globalThis as any).fetch = fetchMock;
  const execute = jest.fn(async () => undefined);
  const { result } = renderHook(() =>
    useTelegramTranslation({
      telegramChatId: 'chat-42',
      messages: thread,
      setMessages: jest.fn(),
      service: { execute },
      isConnected,
    }),
  );
  await act(async () => {
    await result.current.translateMessages();
  });
  return { execute };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('saving the translations of a patient chat', () => {
  it('online: one PATCH whose body names each message by id', async () => {
    const { execute } = await translateAll(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(SAVE_URL);
    expect(init.method).toBe('PATCH');
    expect(init.headers.Authorization).toBe('Bearer token-1');
    const sent = JSON.parse(init.body);
    expect(sent).toEqual(expected);
    expect(Object.keys(sent.translations[0]).sort()).toEqual(['id', 'isTranslated', 'showTranslated', 'translatedText']);
    expect(execute).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('offline: the queued item holds the same body, for the same chat', async () => {
    const { execute } = await translateAll(false);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(1);
    const [sql, params] = execute.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('INSERT INTO offline_queue');
    expect(params[1]).toBe('update_telegram_translations');
    expect(params[3]).toBe('chat-42');
    expect(JSON.parse(params[4] as string)).toEqual(expected);
  });

  it('online, when the server stored fewer than were sent: says so in the log, not "saved"', async () => {
    const log = console.log as unknown as jest.Mock;
    await translateAll(true, { success: true, updatedCount: 1, unknownIds: ['m-2'] });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('1 of 2');
    expect(log.mock.calls.map((call) => String(call[0]))).not.toContain('[Translation] Saved translations to database');
  });
});
