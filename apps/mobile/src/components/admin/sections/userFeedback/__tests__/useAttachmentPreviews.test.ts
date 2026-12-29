// User Feedback attachment previews use the local media cache: the database handed to
// MediaService must answer `query(sql, params)` with rows (PowerSyncService). The screen passed
// the raw PowerSyncDatabase, whose `query` returns a watched-query builder, so the cache lookup
// always missed and every preview downloaded again.
import { renderHook, waitFor } from '@testing-library/react-native';

const mockService = {
  query: jest.fn(async (_sql: string, _params?: unknown[]) => [{ data_uri: 'data:image/png;base64,AAAA' }]),
  execute: jest.fn(async () => undefined),
};
jest.mock('../../../../../hooks/powersync', () => ({
  usePowerSync: () => ({ isInitialized: true, service: mockService }),
}));

// The real MediaService, with its network side stubbed: a cache hit must not download.
jest.mock('../../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 't' } }));
jest.mock('../../../../../utils/storage', () => ({ getStoredToken: jest.fn(async () => 't') }));
jest.mock('../../../../../config', () => ({ getApiUrl: () => 'https://clinic.example.test/api' }));
jest.mock('../../../../../db', () => ({ TABLES: { MEDIA_CACHE: 'media_cache' } }));

import { useAttachmentPreviews } from '../useAttachmentPreviews';

const ATTACHMENTS = [
  { filePath: 'feedback/u1/shot.png', fileName: 'shot.png', fileSize: 10, contentType: 'image/png' },
  { filePath: 'feedback/u1/log.txt', fileName: 'log.txt', fileSize: 10, contentType: 'text/plain' },
];

describe('useAttachmentPreviews', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (globalThis as any).fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
  });

  it('reads image previews from the local media cache through PowerSyncService', async () => {
    const { result } = renderHook(() => useAttachmentPreviews('f1', ATTACHMENTS, true));
    await waitFor(() =>
      expect(result.current.previews).toEqual({ 'feedback/u1/shot.png': 'data:image/png;base64,AAAA' }),
    );
    expect(mockService.query).toHaveBeenCalledWith(expect.stringMatching(/FROM media_cache/), [
      'feedback/u1/shot.png',
    ]);
    expect((globalThis as any).fetch).not.toHaveBeenCalled();
  });

  it('looks nothing up while the item is closed', async () => {
    const { result } = renderHook(() => useAttachmentPreviews('f2', ATTACHMENTS, false));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockService.query).not.toHaveBeenCalled();
  });

  it('(why) the raw database shape the screen passed always misses the cache', async () => {
    const { getCachedMedia } = require('../../../../../services/MediaService');
    // PowerSyncDatabase.query(...) returns a watched-query builder, not rows.
    const rawDatabase = { query: () => ({ watch: () => undefined }), execute: async () => undefined };
    await expect(getCachedMedia('feedback/u1/other.png', rawDatabase)).resolves.toBeNull();
    await expect(getCachedMedia('feedback/u1/other.png', mockService)).resolves.toBe(
      'data:image/png;base64,AAAA',
    );
  });
});
