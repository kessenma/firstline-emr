// What the phone posts to /api/translate from the patient chat when the on-device model is
// not downloaded. The body comes from the one definition the web route's test also uses
// (@firstline/shared/messaging), so the field names cannot differ between the two sides.

jest.mock('../../../../../hooks/powersync', () => ({
  usePowerSync: () => ({ service: { execute: jest.fn(async () => undefined) } }),
  useSyncConnection: () => ({ isConnected: true }),
}));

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
    isModelLoaded: jest.fn(async () => false),
    loadModel: jest.fn(async () => true),
    translate: jest.fn(async () => 'on-device'),
  },
}));

// No model on the phone: both hooks fall back to the server.
jest.mock('../../../../../services/TranslationModelService', () => ({
  TranslationModelService: {
    getInstance: () => ({ isModelReady: () => false, getModelPath: () => '/models/x' }),
  },
}));

import { act, renderHook } from '@testing-library/react-native';
import { translateRequestBody } from '@firstline/shared/messaging';
import type { TelegramMessage } from '../../utils/telegramTypes';
import { useTelegramMessageSending } from '../useTelegramMessageSending';
import { useTelegramTranslation } from '../useTelegramTranslation';

const TRANSLATE_URL = 'https://emr.example.org/api/translate';

let fetchMock: jest.Mock;

function jsonResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

function translateCalls() {
  return fetchMock.mock.calls.filter(([url]) => url === TRANSLATE_URL);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  fetchMock = jest.fn(async () => jsonResponse({ translatedText: 'translated' }));
  (globalThis as any).fetch = fetchMock;
});

afterEach(() => jest.restoreAllMocks());

describe('translate my reply (English to Arabic)', () => {
  it('asks the server for Arabic under the field name the route reads', async () => {
    const { result } = renderHook(() =>
      useTelegramMessageSending({
        telegramChatId: 'chat-42',
        currentUserName: 'Dana Reviewer',
        languageUsed: 'Arabic',
      }),
    );

    let translated = '';
    await act(async () => {
      translated = await result.current.translateForSend('Take one tablet after food');
    });

    expect(translated).toBe('translated');
    expect(translateCalls()).toHaveLength(1);
    const [, init] = translateCalls()[0];
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer token-1');
    const sent = JSON.parse(init.body);
    expect(sent).toEqual(translateRequestBody('Take one tablet after food', 'Arabic'));
    expect(sent.targetLang).toBe('Arabic');
    expect(Object.keys(sent).sort()).toEqual(['targetLang', 'text']);
  });
});

describe('read an incoming message (Arabic to English)', () => {
  it('asks the server for English with the same body shape', async () => {
    const incoming = {
      _id: 'msg-1',
      telegramChatId: 'chat-42',
      text: 'مرحبا',
      type: 'text',
      sender: 'patient',
      timestamp: new Date('2026-01-05T10:00:00Z'),
    } as unknown as TelegramMessage;
    const setMessages = jest.fn();
    const { result } = renderHook(() =>
      useTelegramTranslation({
        telegramChatId: 'chat-42',
        messages: [incoming],
        setMessages,
        service: { execute: jest.fn(async () => undefined) },
        isConnected: true,
      }),
    );

    await act(async () => {
      await result.current.translateMessages();
    });

    expect(translateCalls()).toHaveLength(1);
    const sent = JSON.parse(translateCalls()[0][1].body);
    expect(sent).toEqual(translateRequestBody('مرحبا', 'English'));
    expect(Object.keys(sent).sort()).toEqual(['targetLang', 'text']);
  });
});
