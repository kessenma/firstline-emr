// The chart photo upload itself: what it sends, and that it refuses on a demo server
// whatever the screens above it do (demo plan D10, second line).

jest.mock('../../config', () => ({
  getApiUrl: (path: string) => `https://emr.example.org/api${path}`,
}));

jest.mock('../../utils/storage', () => ({ getStoredToken: jest.fn(async () => 'token-1') }));

jest.mock('../MediaService', () => ({ getSignedUrl: jest.fn(), fetchMedia: jest.fn() }));

jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: jest.fn(() => false) } }));

import { installRecordingFormData, partsOf } from '../../testing/recordingFormData';
import { DemoBlockedError } from '../../utils/demoBlocked';
import { orgProfileStore } from '../OrgProfileService';
import { uploadPatientPhoto } from '../PatientMediaService';

const setDemo = (demo: boolean) => (orgProfileStore.isDemo as jest.Mock).mockReturnValue(demo);

let restoreFormData: () => void;
let fetchMock: jest.Mock;

beforeAll(() => {
  restoreFormData = installRecordingFormData();
});

afterAll(() => restoreFormData());

beforeEach(() => {
  jest.clearAllMocks();
  setDemo(false);
  fetchMock = jest.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ filePath: 'prod/patient-media/shot.jpg', signedUrl: 'https://files.example.org/shot' }),
  }));
  (globalThis as any).fetch = fetchMock;
});

describe('uploadPatientPhoto', () => {
  it('outside the demo, posts the file to the patient and returns where it was stored', async () => {
    const result = await uploadPatientPhoto('patient-1', 'file:///tmp/camera/shot.jpg', 'shot.jpg');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://emr.example.org/api/patient/patient-1/upload-photo');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Authorization: 'Bearer token-1' });
    expect(partsOf(init.body)).toEqual([
      { fieldName: 'file', uri: 'file:///tmp/camera/shot.jpg', type: 'image/jpeg', name: 'shot.jpg' },
    ]);
    expect(result).toEqual({
      filePath: 'prod/patient-media/shot.jpg',
      signedUrl: 'https://files.example.org/shot',
    });
  });

  it('on a demo server, refuses before a request is built', async () => {
    setDemo(true);

    await expect(
      uploadPatientPhoto('patient-1', 'file:///tmp/camera/shot.jpg', 'shot.jpg'),
    ).rejects.toThrow(DemoBlockedError);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
