import * as fs from 'fs';
import * as path from 'path';
import { renderHook, waitFor } from '@testing-library/react-native';
import { resolveTelegramMedia, unavailableMediaMessage } from '../telegramMedia';
import { useTelegramMediaViewModel } from '../../components/patient-chart/media-gallery/hooks/useTelegramMediaViewModel';

jest.mock('../../config', () => ({
  getApiUrl: (p: string) => `https://clinic.example.org/api${p}`,
}));
jest.mock('../../utils/storage', () => ({
  getStoredToken: async () => 'made-up-token',
}));
jest.mock('../../db', () => ({ TABLES: { MEDIA_CACHE: 'media_cache' } }));

const mockDb = { execute: async () => undefined, query: async () => [] };
jest.mock('../../components/patient-chart/PatientChartContext', () => ({
  usePatientChart: () => ({ patientInfo: { telegramChatId: '900000042' } }),
}));
jest.mock('../../hooks/powersync', () => ({
  usePowerSync: () => ({ service: mockDb }),
  useSyncConnection: () => ({ isConnected: true }),
}));

const SRC = path.resolve(__dirname, '../..');
const WEB_API = path.resolve(__dirname, '../../../../web/app/api');
const VM = 'components/patient-chart/media-gallery/hooks/useTelegramMediaViewModel.ts';

const PHOTO = 'telegram/900000042/zz-photo.jpg';
const REFUSED = 'telegram/900000042/zz-letter.pdf';

describe('resolveTelegramMedia', () => {
  const media = [
    { id: 'm1', type: 'image', mediaUrl: PHOTO },
    { id: 'm2', type: 'file', mediaUrl: REFUSED },
    { id: 'm3', type: 'text', mediaUrl: null },
  ];

  it('uses the address the media route returns and counts refused files', async () => {
    const getSignedUrl = jest.fn(async (key: string) =>
      key === PHOTO ? 'https://storage.example.org/p.jpg?sig=1' : null,
    );
    const cacheImage = jest.fn();
    const out = await resolveTelegramMedia(media, {
      getCachedMedia: async () => null,
      getSignedUrl,
      isConnected: true,
      cacheImage,
    });
    expect(out.items).toEqual([
      { id: 'm1', uri: 'https://storage.example.org/p.jpg?sig=1', type: 'image' },
    ]);
    expect(out.unavailable).toBe(1);
    expect(getSignedUrl).toHaveBeenCalledWith(PHOTO);
    expect(getSignedUrl).toHaveBeenCalledWith(REFUSED);
    expect(cacheImage).toHaveBeenCalledTimes(1);
    expect(cacheImage).toHaveBeenCalledWith(PHOTO);
  });

  it('offline shows cached copies only and asks the server for nothing', async () => {
    const getSignedUrl = jest.fn(async () => 'https://storage.example.org/x');
    const out = await resolveTelegramMedia(media, {
      getCachedMedia: async (key) => (key === PHOTO ? 'data:image/jpeg;base64,AAAA' : null),
      getSignedUrl,
      isConnected: false,
    });
    expect(out.items).toEqual([{ id: 'm1', uri: 'data:image/jpeg;base64,AAAA', type: 'image' }]);
    expect(out.unavailable).toBe(0);
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  it('treats a request that throws like a refusal', async () => {
    const out = await resolveTelegramMedia([{ id: 'm2', type: 'file', mediaUrl: REFUSED }], {
      getCachedMedia: async () => null,
      getSignedUrl: async () => {
        throw new Error('offline');
      },
      isConnected: true,
    });
    expect(out).toEqual({ items: [], unavailable: 1 });
  });

  it('says plainly how many files are not available', () => {
    expect(unavailableMediaMessage(0)).toBeNull();
    expect(unavailableMediaMessage(1)).toBe('1 file is not available');
    expect(unavailableMediaMessage(3)).toBe('3 files are not available');
  });
});

describe('Telegram media gallery', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('loads file addresses from /api/media/get-signed-url (a 404 is "not available")', async () => {
    const calls: string[] = [];
    global.fetch = jest.fn(async (input: unknown) => {
      const url = String(input);
      calls.push(url);
      const reply = (status: number, body: unknown) => ({
        ok: status === 200,
        status,
        json: async () => body,
      });
      if (url.includes('/api/telegram-thread/list-media?')) {
        return reply(200, {
          media: [
            { id: 'm1', type: 'image', mediaUrl: PHOTO },
            { id: 'm2', type: 'file', mediaUrl: REFUSED },
          ],
        });
      }
      if (url === `https://clinic.example.org/api/media/get-signed-url?filePath=${encodeURIComponent(PHOTO)}`) {
        return reply(200, { signedUrl: 'https://storage.example.org/p.jpg?sig=1' });
      }
      // The refused file, and any route the server doesn't have.
      return reply(404, { error: 'Not found' });
    }) as unknown as typeof fetch;

    const { result } = renderHook(() => useTelegramMediaViewModel(false));
    await waitFor(() => expect(result.current.items.length).toBe(1));
    expect(result.current.items[0]).toEqual({
      id: 'm1',
      uri: 'https://storage.example.org/p.jpg?sig=1',
      type: 'image',
    });
    expect(result.current.error).toBe('1 file is not available');
    expect(calls.some((u) => u.includes('/telegram-thread/get-media'))).toBe(false);
  });

  it('calls only routes the server has', () => {
    const vm = fs.readFileSync(path.join(SRC, VM), 'utf8');
    expect(vm.includes('/telegram-thread/get-media')).toBe(false);
    expect(fs.existsSync(path.join(WEB_API, 'telegram-thread/get-media'))).toBe(false);
    expect(fs.existsSync(path.join(WEB_API, 'telegram-thread/list-media/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(WEB_API, 'media/get-signed-url/route.ts'))).toBe(true);
  });
});

describe('profile photo removal', () => {
  it('uses DELETE /api/user/delete-photo, which the server has', () => {
    const hook = fs.readFileSync(
      path.join(SRC, 'screens/user-profile/hooks/useProfilePhoto.ts'),
      'utf8',
    );
    // The hook sends the request utils/profilePhoto.ts builds.
    expect(hook.includes('profilePhotoDeleteRequest(getApiUrl, token)')).toBe(true);
    expect(/\/user\/\$\{[^}]*\}\/photo/.test(hook)).toBe(false);
    const helper = fs.readFileSync(path.join(SRC, 'utils/profilePhoto.ts'), 'utf8');
    expect(helper.includes("PROFILE_PHOTO_DELETE_PATH = '/user/delete-photo'")).toBe(true);
    const route = fs.readFileSync(path.join(WEB_API, 'user/delete-photo/route.ts'), 'utf8');
    expect(route.includes('export async function DELETE')).toBe(true);
    expect(fs.existsSync(path.join(WEB_API, 'user/[id]/photo'))).toBe(false);
  });
});
