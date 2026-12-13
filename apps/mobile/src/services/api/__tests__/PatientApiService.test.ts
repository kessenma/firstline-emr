// The patient API path must not repeat /api: getApiUrl's base already ends in /api.
jest.mock('../../powersync/PowerSyncService', () => ({ powerSyncService: {} }));
jest.mock('../../../utils/storage', () => ({
  storageUtils: { getToken: () => null, getItem: () => null, setItem: () => {} },
}));
jest.mock('../../../config', () => ({
  getApiUrl: (endpoint = '') => `https://clinic.example/api${endpoint}`,
}));

import { BaseApiService } from '../BaseApiService';
import { PatientApiService } from '../PatientApiService';

describe('PatientApiService.createPatient', () => {
  it('posts to /api/patient, not /api/api/patient', async () => {
    const httpRequest = jest
      .spyOn(BaseApiService.prototype as any, 'httpRequest')
      .mockResolvedValue({ data: {}, source: 'http', synced: true });
    jest.spyOn(BaseApiService.prototype as any, 'request').mockImplementation(
      function (this: any, ...args: unknown[]) {
        return this.httpRequest(...args);
      },
    );

    await PatientApiService.getInstance().createPatient({ firstName: 'Lina' } as any);

    const [endpoint, options] = httpRequest.mock.calls[0] as [string, any];
    expect(options.method).toBe('POST');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { getApiUrl } = require('../../../config');
    expect(getApiUrl(endpoint)).toBe('https://clinic.example/api/patient');
  });
});
