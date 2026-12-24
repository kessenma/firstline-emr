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
  const state = { addUploadedPhoto: jest.fn() };
  return {
    __state: state,
    usePatientChart: () => ({ patientInfo: { id: 'patient-1' }, addUploadedPhoto: state.addUploadedPhoto }),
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

jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/caches',
  DocumentDirectoryPath: '/docs',
  TemporaryDirectoryPath: '/app-tmp/',
  copyFile: jest.fn(async () => undefined),
  mkdir: jest.fn(async () => undefined),
  exists: jest.fn(async () => false),
  moveFile: jest.fn(async () => undefined),
  unlink: jest.fn(async () => undefined),
}));

import { Alert, Image } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { pick } from '@react-native-documents/picker';
import { uploadPatientPhoto } from '../../../../../services/PatientMediaService';
import { clearDemoMedia, demoMediaFor, demoMediaStore } from '../../../../../services/demoMedia';
import { orgProfileStore } from '../../../../../services/OrgProfileService';
import { useMediaUpload } from '../useMediaUpload';

const setDemo = (demo: boolean) => (orgProfileStore.isDemo as jest.Mock).mockReturnValue(demo);
const fsMock = jest.requireMock('@dr.pogodin/react-native-fs') as { moveFile: jest.Mock; copyFile: jest.Mock };

const powersync = jest.requireMock('../../../../../hooks/powersync').__state as {
  isConnected: boolean;
  execute: jest.Mock;
};
const chart = jest.requireMock('../../../PatientChartContext').__state as {
  addUploadedPhoto: jest.Mock;
};

const camera = launchCamera as jest.Mock;
const gallery = launchImageLibrary as jest.Mock;
const documentPicker = pick as jest.Mock;
const upload = uploadPatientPhoto as jest.Mock;

const SHOT = { uri: 'file:///tmp/camera/shot.jpg', fileName: 'shot.jpg', fileSize: 120_000 };

let alert: jest.SpyInstance;
let fetchMock: jest.Mock;

beforeEach(async () => {
  setDemo(false);
  await clearDemoMedia();
  jest.clearAllMocks();
  fetchMock = jest.fn();
  (globalThis as any).fetch = fetchMock;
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
    expect(chart.addUploadedPhoto).toHaveBeenCalledTimes(1);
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
    // A copy in the app's own folder, named after the queue row (the picker's file is temporary)
    const data = JSON.parse(params[4]);
    expect(data).toEqual({ file: expect.stringMatching(/^queue-patient-photo-.*\.jpg$/), fileName: 'shot.jpg' });
    expect(fsMock.copyFile).toHaveBeenCalledWith('/tmp/camera/shot.jpg', `/docs/queued-photos/${data.file}`);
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

  it('keeps nothing in the demo list, and offers no sample', async () => {
    camera.mockResolvedValue({ assets: [SHOT] });
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.pickFromCamera();
      await result.current.addSamplePhoto();
    });

    expect(upload).toHaveBeenCalledTimes(1);
    expect(demoMediaStore.getSnapshot()).toEqual([]);
    expect(fsMock.moveFile).not.toHaveBeenCalled();
  });
});

describe("the picker's copy of a chart photo", () => {
  // iOS picker copies are <UUID>.<ext> in the app's temporary folder (utils/pickerFiles.ts).
  const PICKED = {
    uri: `file:///app-tmp/${['00000000', '0000', '4000', '8000', '000000000003'].join('-')}.jpg`,
    fileName: 'picked.jpg',
    fileSize: 1000,
  };
  const pickedPath = PICKED.uri.slice('file://'.length);
  const fs = () => jest.requireMock('@dr.pogodin/react-native-fs') as { exists: jest.Mock; unlink: jest.Mock };

  beforeEach(() => fs().exists.mockResolvedValue(true));
  afterEach(() => fs().exists.mockResolvedValue(false));

  it('is deleted once the upload is made', async () => {
    gallery.mockResolvedValue({ assets: [PICKED] });
    const { result } = renderHook(() => useMediaUpload());
    await act(async () => {
      await result.current.pickFromGallery();
    });
    expect(upload).toHaveBeenCalledWith('patient-1', PICKED.uri, 'picked.jpg');
    expect(fs().unlink).toHaveBeenCalledWith(pickedPath);
  });

  it('is kept when the upload fails, for Retry', async () => {
    upload.mockResolvedValue(null);
    gallery.mockResolvedValue({ assets: [PICKED] });
    const { result } = renderHook(() => useMediaUpload());
    await act(async () => {
      await result.current.pickFromGallery();
    });
    expect(fs().unlink).not.toHaveBeenCalled();
    expect(result.current.uploadingItems[0]).toMatchObject({ status: 'error', localUri: PICKED.uri });
  });

  it('is deleted once the upload queue has its own copy (offline)', async () => {
    powersync.isConnected = false;
    gallery.mockResolvedValue({ assets: [PICKED] });
    const { result } = renderHook(() => useMediaUpload());
    await act(async () => {
      await result.current.pickFromGallery();
    });
    expect(fsMock.copyFile).toHaveBeenCalledWith(pickedPath, expect.stringMatching(/^\/docs\/queued-photos\//));
    expect(fs().unlink).toHaveBeenCalledWith(pickedPath);
  });

  it('a file that is not a picker copy is never deleted', async () => {
    camera.mockResolvedValue({ assets: [SHOT] });
    const { result } = renderHook(() => useMediaUpload());
    await act(async () => {
      await result.current.pickFromCamera();
    });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(fs().unlink).not.toHaveBeenCalled();
  });
});

describe('in the demo: a photo for the chart stays on the phone', () => {
  const CHART = { kind: 'chart', patientId: 'patient-1' } as const;

  /** Nothing went to the server, now or for later. */
  const expectNothingSentOrQueued = () => {
    expect(upload).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(powersync.execute).not.toHaveBeenCalled();
    expect(chart.addUploadedPhoto).not.toHaveBeenCalled();
  };

  beforeEach(() => setDemo(true));

  it('opens the camera as usual, keeps the picture locally and uploads nothing', async () => {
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
    expectNothingSentOrQueued();
    expect(alert).not.toHaveBeenCalled();

    const kept = demoMediaFor(CHART);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ type: 'image', fileName: 'shot.jpg', sample: false });
    // Moved out of the camera's folder into the demo folder.
    expect(fsMock.moveFile).toHaveBeenCalledWith('/tmp/camera/shot.jpg', `/caches/demo-media/${kept[0].id}.jpg`);
    expect(kept[0].uri).toBe(`file:///caches/demo-media/${kept[0].id}.jpg`);
    expect(result.current.uploadingItems).toEqual([]);
  });

  it('queues nothing when offline either', async () => {
    powersync.isConnected = false;
    camera.mockResolvedValue({ assets: [SHOT] });
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.pickFromCamera();
    });

    expectNothingSentOrQueued();
    expect(alert).not.toHaveBeenCalled();
    expect(demoMediaFor(CHART)).toHaveLength(1);
  });

  it('keeps every picture chosen from the gallery', async () => {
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
    expectNothingSentOrQueued();
    expect(demoMediaFor(CHART).map((item) => item.fileName)).toEqual(['a.jpg', 'b.jpg']);
  });

  it('"Use a sample" attaches the bundled photo without the camera or the picker', async () => {
    jest.spyOn(Image, 'resolveAssetSource').mockReturnValue({
      uri: 'file:///app/assets/src/assets/demo/demo-sample-photo.jpg',
      width: 1200,
      height: 900,
      scale: 1,
    });
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.addSamplePhoto();
    });

    expect(camera).not.toHaveBeenCalled();
    expect(gallery).not.toHaveBeenCalled();
    expect(documentPicker).not.toHaveBeenCalled();
    expectNothingSentOrQueued();
    expect(demoMediaFor(CHART)).toEqual([
      expect.objectContaining({
        type: 'image',
        uri: 'file:///app/assets/src/assets/demo/demo-sample-photo.jpg',
        fileName: 'demo-sample-photo.jpg',
        sample: true,
      }),
    ]);
    // The sample stays inside the app; only the visitor's own files are moved.
    expect(fsMock.moveFile).not.toHaveBeenCalled();
  });

  it('with camera access refused: the usual message, and the sample still works', async () => {
    camera.mockResolvedValue({ errorCode: 'permission' });
    jest.spyOn(Image, 'resolveAssetSource').mockReturnValue({
      uri: 'file:///app/assets/src/assets/demo/demo-sample-photo.jpg',
      width: 1200,
      height: 900,
      scale: 1,
    });
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.pickFromCamera();
    });
    expect(alert).toHaveBeenCalledWith('Error', 'Failed to take photo. Please try again.');
    expect(demoMediaFor(CHART)).toEqual([]);

    await act(async () => {
      await result.current.addSamplePhoto();
    });
    expect(camera).toHaveBeenCalledTimes(1);
    expect(demoMediaFor(CHART)).toHaveLength(1);
    expectNothingSentOrQueued();
  });

  it('says so when the sample cannot be opened', async () => {
    jest.spyOn(Image, 'resolveAssetSource').mockReturnValue(undefined as any);
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.addSamplePhoto();
    });

    expect(alert).toHaveBeenCalledWith("The sample couldn't be opened.");
    expect(demoMediaFor(CHART)).toEqual([]);
  });

  it('a document is still not available, and the picker does not open', async () => {
    const { result } = renderHook(() => useMediaUpload());

    await act(async () => {
      await result.current.pickDocument();
    });

    expect(alert).toHaveBeenCalledWith('Not available in the demo');
    expect(documentPicker).not.toHaveBeenCalled();
    expectNothingSentOrQueued();
    expect(demoMediaStore.getSnapshot()).toEqual([]);
  });
});
