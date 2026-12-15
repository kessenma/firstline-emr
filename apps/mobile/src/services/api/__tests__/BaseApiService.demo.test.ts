// BaseApiService and the demo's "not allowed" answer (demo contract, section 3).

jest.mock('../../../config', () => ({
  getApiUrl: (endpoint: string) => `https://demo.example.org/api${endpoint}`,
}));

jest.mock('../../../utils/storage', () => ({
  storageUtils: {
    getToken: jest.fn(() => 'auth-token-1'),
    getUser: jest.fn(() => null),
    clearAuth: jest.fn(),
  },
}));

import { demoBlockedBody } from '@firstline/shared/demo';
import { ApiError, BaseApiService, type ApiRequestOptions, type ApiResponse } from '../BaseApiService';
import { storageUtils } from '../../../utils/storage';

class TestService extends BaseApiService {
  cached: ApiResponse<unknown> | null = null;

  send<T>(endpoint: string, options: ApiRequestOptions = {}) {
    return this.request<T>(endpoint, options);
  }

  protected async powerSyncRequest<T>(): Promise<ApiResponse<T>> {
    throw new Error('not used: every request goes over HTTP in this test');
  }

  protected shouldUsePowerSync(): boolean {
    return false;
  }

  protected async getCachedResponse<T>(): Promise<ApiResponse<T> | null> {
    return this.cached as ApiResponse<T> | null;
  }
}

function answer(status: number, body: unknown, statusText = 'Forbidden') {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  });
  (globalThis as any).fetch = fetchMock;
  return fetchMock;
}

describe('BaseApiService on a demo server', () => {
  let service: TestService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    service = new TestService();
  });

  afterEach(() => jest.restoreAllMocks());

  it("throws the demo's text, once, and keeps the person signed in", async () => {
    const fetchMock = answer(403, demoBlockedBody());

    const error = await service
      .send('/patient/p-1/upload-photo', { method: 'POST', body: {} })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe('Not available in the demo');
    expect((error as ApiError).statusCode).toBe(403);
    expect((error as ApiError).demoBlocked).toBe(true);
    expect((error as ApiError).retryable).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(storageUtils.clearAuth).not.toHaveBeenCalled();
  });

  it('does not answer a refused action from the offline cache', async () => {
    answer(403, demoBlockedBody());
    service.cached = { data: { ok: true }, source: 'cache', synced: false, timestamp: new Date() };

    await expect(
      service.send('/admin/POST/backups', { method: 'POST', cacheOffline: true, endpoint: '/x' }),
    ).rejects.toMatchObject({ demoBlocked: true });
  });

  it('treats an ordinary 403 as before', async () => {
    answer(403, { error: 'Admins only' });

    const error = await service.send('/admin/GET/existing-admins').catch((e: unknown) => e);

    expect((error as ApiError).message).toBe('HTTP 403: Forbidden');
    expect((error as ApiError).demoBlocked).toBe(false);
    expect(storageUtils.clearAuth).not.toHaveBeenCalled();
  });
});
