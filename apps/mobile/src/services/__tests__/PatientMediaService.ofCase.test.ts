// The chart photo upload with the two optional fields (a photo of a paper anesthesia record
// names its case and its source), and without them: an ordinary photo's request is what it
// was before the fields existed, part for part.

jest.mock('../../config', () => ({
  getApiUrl: (path: string) => `https://emr.example.org/api${path}`,
}));

jest.mock('../../utils/storage', () => ({ getStoredToken: jest.fn(async () => 'token-1') }));

jest.mock('../MediaService', () => ({ getSignedUrl: jest.fn(), fetchMedia: jest.fn() }));

jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: jest.fn(() => false) } }));

import { installRecordingFormData, partsOf } from '../../testing/recordingFormData';
import { DemoBlockedError } from '../../utils/demoBlocked';
import { orgProfileStore } from '../OrgProfileService';
import { sendPatientPhoto } from '../PatientMediaService';

let restoreFormData: () => void;
let fetchMock: jest.Mock;

beforeAll(() => {
  restoreFormData = installRecordingFormData();
});

afterAll(() => restoreFormData());

beforeEach(() => {
  jest.clearAllMocks();
  (orgProfileStore.isDemo as jest.Mock).mockReturnValue(false);
  fetchMock = jest.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ filePath: 'prod/patient-media/page.jpg', signedUrl: 'https://files.example.org/page', mediaId: 'media-1' }),
  }));
  (globalThis as any).fetch = fetchMock;
});

const FILE = { fieldName: 'file', uri: 'file:///tmp/camera/page.jpg', type: 'image/jpeg', name: 'page.jpg' };

describe('sendPatientPhoto and the two optional fields', () => {
  it('an ordinary photo sends the file and nothing else, as before', async () => {
    await sendPatientPhoto('patient-1', FILE.uri, FILE.name);
    await sendPatientPhoto('patient-1', FILE.uri, FILE.name, undefined);
    await sendPatientPhoto('patient-1', FILE.uri, FILE.name, {});
    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe('https://emr.example.org/api/patient/patient-1/upload-photo');
      expect(init.method).toBe('POST');
      expect(init.headers).toEqual({ Authorization: 'Bearer token-1' });
      expect(partsOf(init.body)).toEqual([FILE]);
    }
  });

  it('a photo that names its case and source sends both, after the file', async () => {
    const result = await sendPatientPhoto('patient-1', FILE.uri, FILE.name, { caseId: 'case-7', source: 'anesthesia_paper' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://emr.example.org/api/patient/patient-1/upload-photo');
    expect(partsOf(init.body)).toEqual([
      FILE,
      { fieldName: 'source', string: 'anesthesia_paper' },
      { fieldName: 'caseId', string: 'case-7' },
    ]);
    expect(result).toEqual({ ok: true, filePath: 'prod/patient-media/page.jpg', signedUrl: 'https://files.example.org/page', mediaId: 'media-1' });
  });

  it('hands back the sentence the server refused with', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, text: async () => JSON.stringify({ error: 'The server says no, in its own words.', code: 'not_allowed' }) });
    const result = await sendPatientPhoto('patient-1', FILE.uri, FILE.name, { caseId: 'case-7', source: 'anesthesia_paper' });
    expect(result).toEqual({ ok: false, status: 403, message: 'The server says no, in its own words.' });
  });

  it('on a demo server still refuses before a request is built', async () => {
    (orgProfileStore.isDemo as jest.Mock).mockReturnValue(true);
    await expect(sendPatientPhoto('patient-1', FILE.uri, FILE.name, { caseId: 'case-7', source: 'anesthesia_paper' })).rejects.toThrow(DemoBlockedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
