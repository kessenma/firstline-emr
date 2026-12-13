// Paths given to getApiUrl() must not repeat /api (its base already ends in /api) and must name
// a route the web server has.
jest.mock('../../powersync/PowerSyncService', () => ({ powerSyncService: {} }));
jest.mock('../../../utils/storage', () => ({
  storageUtils: { getToken: () => null, getItem: () => null, setItem: () => {} },
}));
jest.mock('../../../config', () => ({
  getApiUrl: (endpoint = '') => `https://clinic.example/api${endpoint}`,
}));

import { BaseApiService } from '../BaseApiService';
import { PatientApiService } from '../PatientApiService';
import { webRouteExists } from '../../../testing/webRoutes';

describe('PatientApiService HTTP paths', () => {
  let httpRequest: jest.SpyInstance;

  beforeEach(() => {
    jest.restoreAllMocks();
    httpRequest = jest
      .spyOn(BaseApiService.prototype as any, 'httpRequest')
      .mockResolvedValue({ data: {}, source: 'http', synced: true });
    jest.spyOn(BaseApiService.prototype as any, 'request').mockImplementation(
      function (this: any, ...args: unknown[]) {
        return this.httpRequest(...args);
      },
    );
  });

  const id = 'b0b5c1d2-0000-4000-8000-000000000001';
  const api = () => PatientApiService.getInstance();
  const cases: Array<[string, () => Promise<unknown>, string, string]> = [
    ['getPatients', () => api().getPatients(), 'GET', '/api/patient'],
    ['getPatient', () => api().getPatient(id), 'GET', `/api/patient/${id}`],
    ['createPatient', () => api().createPatient({ firstName: 'Lina' } as any), 'POST', '/api/patient'],
    ['updatePatient', () => api().updatePatient(id, { city: 'Irbid' } as any), 'PATCH', `/api/patient/${id}`],
    ['deletePatient', () => api().deletePatient(id), 'DELETE', `/api/patient/${id}`],
  ];

  it.each(cases)('%s sends %s to %s', async (_name, call, method, expectedPath) => {
    await call();
    const [endpoint, options] = httpRequest.mock.calls[0] as [string, any];
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { getApiUrl } = require('../../../config');
    expect(options.method).toBe(method);
    expect(getApiUrl(endpoint)).toBe(`https://clinic.example${expectedPath}`);
    expect(webRouteExists(expectedPath)).toBe(true);
  });

  it('webRouteExists matches [param] folders and rejects missing routes', () => {
    expect(webRouteExists(`/api/patient/${id}`)).toBe(true);
    expect(webRouteExists('/api/patients')).toBe(false);
    expect(webRouteExists(`/api/patients/${id}`)).toBe(false);
    expect(webRouteExists('/api/api/patient')).toBe(false);
  });
});
