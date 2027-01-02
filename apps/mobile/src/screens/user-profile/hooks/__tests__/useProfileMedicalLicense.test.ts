// The profile's own licence sheet reads through the phone's one licence reader: the route's
// { licenses, userId, userName } answer becomes one item per licence (it used to become a
// single malformed item), a 404 an empty list, and no request address or user id is logged.
jest.mock('../../../../config', () => ({
  getApiUrl: (endpoint = '') => `https://clinic.example.test/api${endpoint}`,
}));
jest.mock('../../../../utils/storage', () => ({
  storageUtils: { getToken: () => 'own-token' },
}));
jest.mock('../../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'own-token', getUser: () => ({ id: 'user-123' }) },
}));
jest.mock('../../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
jest.mock('../../../../services/demoUploads', () => ({ assertUploadAllowed: jest.fn() }));

import { act, renderHook } from '@testing-library/react-native';
import { useProfileMedicalLicense } from '../useProfileMedicalLicense';

const fetchMock = jest.fn();
const answer = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
  json: async () => body,
});

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('useProfileMedicalLicense', () => {
  it("reads the route's licence list, one item per licence with its real file", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, {
        licenses: [
          { specialty: 'Orthopedics', signedUrl: 'https://files.example.test/l1.pdf?sig=a', uploadedAt: '2026-11-02T10:00:00Z', mimeType: 'application/pdf' },
          { specialty: 'Spine', signedUrl: 'https://files.example.test/l2.jpg?sig=b', mimeType: 'image/jpeg' },
        ],
        userId: 'user-123',
        userName: 'Own Person',
        accountType: 'x',
      }),
    );
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const { result } = renderHook(() => useProfileMedicalLicense());
    let answered: unknown;
    await act(async () => {
      answered = await result.current.fetchMedicalLicenses('user-123');
    });
    expect(fetchMock.mock.calls[0][0]).toBe('https://clinic.example.test/api/admin/get-medical-license?userId=user-123');
    expect(result.current.licenses).toEqual([
      { specialty: 'Orthopedics', signedUrl: 'https://files.example.test/l1.pdf?sig=a', uploadedAt: '2026-11-02T10:00:00.000Z', mimeType: 'application/pdf' },
      { specialty: 'Spine', signedUrl: 'https://files.example.test/l2.jpg?sig=b', uploadedAt: null, mimeType: 'image/jpeg' },
    ]);
    expect(answered).toBe(result.current.licenses);
    expect(result.current.error).toBeNull();
    // Nothing logged names the address or the person.
    const logged = log.mock.calls.map(c => c.join(' ')).join('\n');
    expect(logged).not.toContain('user-123');
    expect(logged).not.toContain('get-medical-license');
    log.mockRestore();
  });

  it('reads no licence uploaded (404) as an empty list, not an error', async () => {
    fetchMock.mockResolvedValueOnce(answer(404, { error: 'User has no medical licenses' }));
    const { result } = renderHook(() => useProfileMedicalLicense());
    await act(async () => {
      await result.current.fetchMedicalLicenses('user-123');
    });
    expect(result.current.licenses).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it("says the server's words when it refuses", async () => {
    fetchMock.mockResolvedValueOnce(answer(500, { error: 'Failed to generate signed URL' }));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(() => useProfileMedicalLicense());
    let answered: unknown = 'unset';
    await act(async () => {
      answered = await result.current.fetchMedicalLicenses('user-123');
    });
    expect(answered).toBeNull();
    expect(result.current.error).toBe('Failed to generate signed URL');
  });
});
