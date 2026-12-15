// Photos in the chart's media: what the camera and the picker hand to the upload.

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(),
  launchImageLibrary: jest.fn(),
}));

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  isErrorWithCode: () => false,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));

jest.mock('../../../PatientChartContext', () => {
  const state = { setPatientPhotos: jest.fn() };
  return {
    __state: state,
    usePatientChart: () => ({ patientInfo: { id: 'patient-1' }, setPatientPhotos: state.setPatientPhotos }),
  };
});

jest.mock('../../../../../hooks/powersync', () => {
  const state = {
    isConnected: true,
    execute: jest.fn(async () => undefined),
  };
  return {
    __state: state,
    usePowerSync: () => ({ service: { execute: state.execute, query: jest.fn(async () => []) } }),
    useSyncConnection: () => ({ isConnected: state.isConnected }),
  };
});

jest.mock('../../../../../db/powerSyncSchema', () => ({ TABLES: { OFFLINE_QUEUE: 'offline_queue' } }));

jest.mock('../../../../../services/PatientMediaService', () => ({
  uploadPatientPhoto: jest.fn(),
}));

jest.mock('../../../../../services/OrgProfileService', () => ({
  orgProfileStore: { isDemo: jest.fn(() => false) },
}));

import { Alert } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { pick } from '@react-native-documents/picker';
import { uploadPatientPhoto } from '../../../../../services/PatientMediaService';
import { useMediaUpload } from '../useMediaUpload';

const powersync = jest.requireMock('../../../../../hooks/powersync').__state as {
  isConnected: boolean;
  execute: jest.Mock;
};
const chart = jest.requireMock('../../../PatientChartContext').__state as {
  setPatientPhotos: jest.Mock;
};

const camera = launchCamera as jest.Mock;
const gallery = launchImageLibrary as jest.Mock;
const documentPicker = pick as jest.Mock;
const upload = uploadPatientPhoto as jest.Mock;

const SHOT = { uri: 'file:///tmp/camera/shot.jpg', fileName: 'shot.jpg', fileSize: 120_000 };

let alert: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  // The hook removes a finished upload row after 1.5 s; no test waits for that.
  jest.useFakeTimers();
  powersync.isConnected = true;
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  upload.mockResolvedValue({ filePath: 'prod/patient-media/shot.jpg', signedUrl: 'https://files.example.org/shot' });
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('outside the demo: a photo for the chart', () => {
  it('opens the camera with the usual options and uploads the picture', async () => {
    camera.mockResolvedValue({ assets: [SHOT] });
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.pickFromCamera();
    });

    expect(camera).toHaveBeenCalledWith({
      mediaType: 'photo',
      quality: 0.8,
      cameraType: 'back',
      saveToPhotos: false,
    });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith('patient-1', SHOT.uri, 'shot.jpg');
    expect(chart.setPatientPhotos).toHaveBeenCalledTimes(1);
    expect(powersync.execute).not.toHaveBeenCalled();
  });

  it('uploads every picture chosen from the gallery, in order', async () => {
    gallery.mockResolvedValue({
      assets: [
        { uri: 'file:///tmp/picked/a.jpg', fileName: 'a.jpg', fileSize: 1000 },
        { uri: 'file:///tmp/picked/b.jpg', fileName: 'b.jpg', fileSize: 2000 },
      ],
    });
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.pickFromGallery();
    });

    expect(gallery).toHaveBeenCalledWith({ mediaType: 'photo', quality: 0.8, selectionLimit: 5 });
    expect(upload.mock.calls).toEqual([
      ['patient-1', 'file:///tmp/picked/a.jpg', 'a.jpg'],
      ['patient-1', 'file:///tmp/picked/b.jpg', 'b.jpg'],
    ]);
  });

  it('queues the picture for later when offline, and uploads nothing now', async () => {
    powersync.isConnected = false;
    camera.mockResolvedValue({ assets: [SHOT] });
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.pickFromCamera();
    });

    expect(upload).not.toHaveBeenCalled();
    expect(powersync.execute).toHaveBeenCalledTimes(1);
    const [sql, params] = powersync.execute.mock.calls[0];
    expect(sql).toContain('INSERT INTO offline_queue');
    expect(params[0]).toMatch(/^queue-patient-photo-/);
    expect(params.slice(1, 4)).toEqual(['upload_patient_photo', 'patient_media', 'patient-1']);
    expect(JSON.parse(params[4])).toEqual({ localUri: SHOT.uri, fileName: 'shot.jpg' });
    expect(alert).toHaveBeenCalledWith('Queued', 'Photo will be uploaded when you reconnect.');
  });

  it('says so when the camera cannot be used, and uploads nothing', async () => {
    camera.mockResolvedValue({ errorCode: 'permission' });
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.pickFromCamera();
    });

    expect(alert).toHaveBeenCalledWith('Error', 'Failed to take photo. Please try again.');
    expect(upload).not.toHaveBeenCalled();
    expect(powersync.execute).not.toHaveBeenCalled();
  });

  it('uploads a picked document the same way', async () => {
    documentPicker.mockResolvedValue([{ uri: 'file:///tmp/docs/referral.pdf', name: 'referral.pdf', size: 5000 }]);
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.pickDocument();
    });

    expect(documentPicker).toHaveBeenCalledWith({ type: ['application/pdf'], allowMultiSelection: false });
    expect(upload).toHaveBeenCalledWith('patient-1', 'file:///tmp/docs/referral.pdf', 'referral.pdf');
  });
});
