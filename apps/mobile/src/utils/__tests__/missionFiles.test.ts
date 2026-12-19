import * as fs from 'fs';
import * as path from 'path';
import { openMissionFile } from '../missionFiles';
import { getSignedUrl } from '../../services/MediaService';

jest.mock('../../config', () => ({
  getApiUrl: (p: string) => `https://clinic.example.org/api${p}`,
}));
jest.mock('../../utils/storage', () => ({
  getStoredToken: async () => 'made-up-token',
}));
jest.mock('../../db', () => ({ TABLES: { MEDIA_CACHE: 'media_cache' } }));

const KEY = 'prod/missions/9d1e6b35-383f-4e11-96b2-73c8b353c16d/zz briefing.pdf';
const SRC = path.resolve(__dirname, '../..');
const WEB_API = path.resolve(__dirname, '../../../../web/app/api');

describe('openMissionFile', () => {
  it('opens the address the media route returns', async () => {
    const getUrl = jest.fn(async () => 'https://storage.example.org/b/k.pdf?sig=1');
    const openUrl = jest.fn();
    const out = await openMissionFile(KEY, { getSignedUrl: getUrl, openUrl, isOutsider: false });
    expect(out).toBe('opened');
    expect(getUrl).toHaveBeenCalledWith(KEY);
    expect(openUrl).toHaveBeenCalledWith('https://storage.example.org/b/k.pdf?sig=1');
  });

  it('offers to join when the server refuses someone outside the mission', async () => {
    const openUrl = jest.fn();
    const out = await openMissionFile(KEY, {
      getSignedUrl: async () => null,
      openUrl,
      isOutsider: true,
    });
    expect(out).toBe('ask-to-join');
    expect(openUrl).not.toHaveBeenCalled();
  });

  it('reports a failure for a member, also when the request throws', async () => {
    const deps = { openUrl: jest.fn(), isOutsider: false };
    expect(await openMissionFile(KEY, { ...deps, getSignedUrl: async () => null })).toBe('failed');
    expect(
      await openMissionFile(KEY, {
        ...deps,
        getSignedUrl: async () => {
          throw new Error('offline');
        },
      }),
    ).toBe('failed');
    expect(deps.openUrl).not.toHaveBeenCalled();
  });
});

describe('the media route the phone asks for a file address', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('is GET /api/media/get-signed-url with the Bearer token, and the server has it', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ signedUrl: 'https://storage.example.org/x' }),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;

    expect(await getSignedUrl(KEY)).toBe('https://storage.example.org/x');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      `https://clinic.example.org/api/media/get-signed-url?filePath=${encodeURIComponent(KEY)}`,
    );
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer made-up-token');
    expect(fs.existsSync(path.join(WEB_API, 'media/get-signed-url/route.ts'))).toBe(true);
  });

  it('answers null for a refusal (404), so the sheet can offer to join', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })) as any;
    expect(await getSignedUrl(KEY)).toBeNull();
  });
});

describe('mission sheet', () => {
  it('no longer calls the removed /missions/get-media route', () => {
    const sheet = fs.readFileSync(
      path.join(SRC, 'screens/user-profile/components/MissionInfoSheet.tsx'),
      'utf8',
    );
    expect(fs.existsSync(path.join(WEB_API, 'missions/get-media'))).toBe(false);
    expect(sheet.includes('/missions/get-media')).toBe(false);
    expect(sheet.includes('openMissionFile(')).toBe(true);
  });
});
