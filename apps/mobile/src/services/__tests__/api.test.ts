// apiClient (Rx/med order forms, offline account switching) must call the configured server,
// not a fixed http://localhost:3000.
let mockServer = 'https://clinic.example';
jest.mock('../../config', () => ({ getBaseUrl: () => mockServer }));
jest.mock('../TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'test-token' } }));
jest.mock('../sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import { apiClient } from '../api';
import { webRouteExists } from '../../testing/webRoutes';

describe('apiClient base URL', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({
      ok: true,
      status: 201,
      statusText: 'Created',
      json: async () => ({ ok: true }),
    });
    (global as any).fetch = fetchMock;
    apiClient.setBaseUrl(null);
    mockServer = 'https://clinic.example';
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  const patientId = 'b0b5c1d2-0000-4000-8000-000000000001';
  const calls: Array<[string, () => Promise<unknown>, string]> = [
    ['Rx order', () => apiClient.post(`/api/patient/${patientId}/medications/rx-order`, {}), 'POST'],
    ['med order', () => apiClient.post(`/api/patient/${patientId}/medications/med-order`, {}), 'POST'],
    ['account type change', () => apiClient.patch(`/api/user/${patientId}`, {}), 'PATCH'],
    ['profile log', () => apiClient.post('/api/user-profile-logs', {}), 'POST'],
  ];

  it.each(calls)('%s goes to the configured server', async (_name, call, method) => {
    await call();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url.startsWith('https://clinic.example/api/')).toBe(true);
    expect(init.method).toBe(method);
    expect(init.headers.Authorization).toBe('Bearer test-token');
    expect(webRouteExists(new URL(url).pathname)).toBe(true);
  });

  it('follows a server change without being told', async () => {
    mockServer = 'http://192.168.1.20:3000';
    await apiClient.get('/api/user/profile');
    expect(fetchMock.mock.calls[0][0]).toBe('http://192.168.1.20:3000/api/user/profile');
  });

  it('a pinned base URL still wins', async () => {
    apiClient.setBaseUrl('http://pinned.example');
    await apiClient.get('/api/user/profile');
    expect(fetchMock.mock.calls[0][0]).toBe('http://pinned.example/api/user/profile');
  });
});
