// ST-18: server info is asked again after five minutes, and a failed refresh keeps the
// last answer.
jest.mock('../../config', () => ({ getApiUrl: (p = '') => `https://made-up.example${p}` }));
jest.mock('../../utils/storage', () => ({ storageUtils: { getToken: () => 'token' } }));
jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: () => false } }));

import { getServerInfo, SERVER_INFO_MAX_AGE_MS } from '../StaffBotService';

const answer = (telegram: boolean) => ({
  ok: true,
  status: 200,
  json: async () => ({ push: { apns: true }, telegram: { enabled: telegram } }),
});

describe('getServerInfo (ST-18)', () => {
  const fetchMock = jest.fn();
  beforeAll(() => {
    (global as any).fetch = fetchMock;
  });

  it('answers from the cache for five minutes, then asks the server again', async () => {
    const start = Date.now();
    fetchMock.mockResolvedValueOnce(answer(false));
    expect(await getServerInfo(start)).toMatchObject({ telegram: { enabled: false } });

    expect(await getServerInfo(start + 60_000)).toMatchObject({ telegram: { enabled: false } });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // The org turned Telegram on meanwhile.
    fetchMock.mockResolvedValueOnce(answer(true));
    expect(await getServerInfo(Date.now() + SERVER_INFO_MAX_AGE_MS + 1)).toMatchObject({
      telegram: { enabled: true },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps the last answer when a refresh fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await getServerInfo(Date.now() + 2 * SERVER_INFO_MAX_AGE_MS)).toMatchObject({
      telegram: { enabled: true },
    });
  });
});
