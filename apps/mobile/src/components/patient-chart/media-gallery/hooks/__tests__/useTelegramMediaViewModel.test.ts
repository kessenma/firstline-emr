// The chart's "Telegram Media" grid: the server's list as before, plus what a demo visitor
// tried in this patient's chat.

jest.mock('../../../PatientChartContext', () => ({
  usePatientChart: () => ({ patientInfo: { id: 'patient-1', telegramChatId: 'chat-42' } }),
}));

jest.mock('../../../../../hooks/powersync', () => {
  const service = { execute: jest.fn(), query: jest.fn(async () => []) };
  return {
    usePowerSync: () => ({ service }),
    useSyncConnection: () => ({ isConnected: true }),
  };
});

jest.mock('../../../../../config', () => ({
  getApiUrl: (path: string) => `https://demo.example.org/api${path}`,
}));

// MediaService names its cache table through db/, which loads PowerSync (ESM jest can't parse).
jest.mock('../../../../../db', () => ({ TABLES: { MEDIA_CACHE: 'media_cache' } }));

jest.mock('../../../../../utils/storage', () => ({ getStoredToken: jest.fn(async () => 'token-1') }));

jest.mock('../../../../../services/TelegramMediaCacheService', () => ({
  getCachedMedia: jest.fn(async () => null),
  downloadAndCacheMedia: jest.fn(async () => null),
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

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { clearDemoMedia, keepDemoMedia } from '../../../../../services/demoMedia';
import { orgProfileStore } from '../../../../../services/OrgProfileService';
import { useTelegramMediaViewModel } from '../useTelegramMediaViewModel';

const setDemo = (demo: boolean) => (orgProfileStore.isDemo as jest.Mock).mockReturnValue(demo);
const CHAT = { kind: 'chat', telegramChatId: 'chat-42' } as const;

let fetchMock: jest.Mock;

beforeEach(async () => {
  setDemo(false);
  await clearDemoMedia();
  jest.clearAllMocks();
  fetchMock = jest.fn(async (url: string) => {
    if (url.includes('/telegram-thread/list-media')) {
      return { ok: true, status: 200, json: async () => ({ media: [{ id: 'tg-1', mediaUrl: 'prod/telegram/a.jpg', type: 'image' }] }) };
    }
    return { ok: true, status: 200, json: async () => ({ signedUrl: 'https://files.example.org/a' }) };
  });
  (globalThis as any).fetch = fetchMock;
});

async function renderMedia() {
  const hook = renderHook(() => useTelegramMediaViewModel(false));
  await waitFor(() => expect(hook.result.current.items.length).toBeGreaterThan(0));
  return hook;
}

describe('useTelegramMediaViewModel', () => {
  it('outside the demo, shows the stored media and nothing else', async () => {
    const { result } = await renderMedia();
    expect(result.current.items).toEqual([{ id: 'tg-1', uri: 'https://files.example.org/a', type: 'image' }]);
  });

  it('in the demo, puts what the visitor tried in the chat first, with the label', async () => {
    setDemo(true);
    const { result } = await renderMedia();
    const requestsBefore = fetchMock.mock.calls.length;

    await act(async () => {
      await keepDemoMedia({ type: 'image', place: CHAT, uri: 'file:///tmp/picked/knee.jpg' });
      await keepDemoMedia({ type: 'audio', place: CHAT, uri: 'file:///caches/voice_msg_1.wav', durationSeconds: 7 });
      // The chart's own media is another place.
      await keepDemoMedia({ type: 'image', place: { kind: 'chart', patientId: 'patient-1' }, uri: 'file:///tmp/x.jpg' });
    });

    expect(result.current.items.map((item) => item.type)).toEqual(['audio', 'image', 'image']);
    expect(result.current.items[0]).toMatchObject({
      caption: 'Demo: kept on this device, not uploaded',
      demoLocal: true,
    });
    expect(result.current.items[1].uri).toMatch(/^file:\/\/\/caches\/demo-media\/.+\.jpg$/);
    expect(result.current.items[2]).toEqual({ id: 'tg-1', uri: 'https://files.example.org/a', type: 'image' });

    // Showing them asked the server for nothing.
    expect(fetchMock.mock.calls.length).toBe(requestsBefore);

    act(() => result.current.setMediaFilter('audio'));
    expect(result.current.items.map((item) => item.type)).toEqual(['audio']);
  });
});
