// The chart's photo grid: stored photos as before, plus what a demo visitor tried.

jest.mock('../../../PatientChartContext', () => {
  const state = {
    photos: [{ id: 'media-1', url: 'prod/patient-media/stored.jpg' }] as Array<{ id: string; url: string }>,
  };
  return {
    __state: state,
    usePatientChart: () => ({
      patientInfo: { id: 'patient-1' },
      photos: state.photos,
      loadingMedia: false,
    }),
  };
});

jest.mock('../../../../../hooks/powersync', () => {
  // One object for every render, like the real hook: the view model resolves again
  // whenever the service changes.
  const service = { execute: jest.fn(), query: jest.fn(async () => []) };
  return {
    usePowerSync: () => ({ service }),
    useSyncConnection: () => ({ isConnected: true }),
  };
});

jest.mock('../../../../../services/PatientMediaService', () => ({
  getPatientPhotoSignedUrl: jest.fn(async (_patientId: string, filePath: string) => `https://files.example.org/${filePath}`),
  downloadAndCachePatientPhoto: jest.fn(async () => null),
}));

jest.mock('../../../../../services/TelegramMediaCacheService', () => ({
  getCachedMedia: jest.fn(async () => null),
}));

jest.mock('../../../../../services/OrgProfileService', () => ({
  orgProfileStore: { isDemo: jest.fn(() => false) },
}));

jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/caches',
  mkdir: jest.fn(async () => undefined),
  exists: jest.fn(async () => false),
  moveFile: jest.fn(async () => undefined),
  unlink: jest.fn(async () => undefined),
}));

import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  downloadAndCachePatientPhoto,
  getPatientPhotoSignedUrl,
} from '../../../../../services/PatientMediaService';
import { getCachedMedia } from '../../../../../services/TelegramMediaCacheService';
import { clearDemoMedia, keepDemoMedia } from '../../../../../services/demoMedia';
import { orgProfileStore } from '../../../../../services/OrgProfileService';
import { usePatientPhotosViewModel } from '../usePatientPhotosViewModel';

const setDemo = (demo: boolean) => (orgProfileStore.isDemo as jest.Mock).mockReturnValue(demo);
const signedUrl = getPatientPhotoSignedUrl as jest.Mock;

const STORED = {
  id: 'media-1',
  uri: 'https://files.example.org/prod/patient-media/stored.jpg',
  type: 'image',
  originalUrl: 'prod/patient-media/stored.jpg',
};

beforeEach(async () => {
  setDemo(false);
  await clearDemoMedia();
  jest.clearAllMocks();
});

async function renderPhotos() {
  const hook = renderHook(() => usePatientPhotosViewModel(true));
  await waitFor(() => expect(hook.result.current.photos.length).toBeGreaterThan(0));
  return hook;
}

describe('usePatientPhotosViewModel', () => {
  it('outside the demo, shows the stored photos and nothing else', async () => {
    const { result } = await renderPhotos();

    expect(result.current.photos).toEqual([expect.objectContaining(STORED)]);
    expect(result.current.photos[0].demoLocal).toBeUndefined();
    expect(signedUrl).toHaveBeenCalledWith('patient-1', 'prod/patient-media/stored.jpg');
  });

  it('in the demo, puts what the visitor tried first, with the label, newest first', async () => {
    setDemo(true);
    const { result } = await renderPhotos();

    await act(async () => {
      await keepDemoMedia({
        type: 'image',
        place: { kind: 'chart', patientId: 'patient-1' },
        uri: 'file:///tmp/camera/first.jpg',
        fileName: 'first.jpg',
      });
      await keepDemoMedia({
        type: 'image',
        place: { kind: 'chart', patientId: 'patient-1' },
        uri: 'file:///tmp/camera/second.jpg',
        fileName: 'second.jpg',
      });
      // Another patient's chart: not shown here.
      await keepDemoMedia({
        type: 'image',
        place: { kind: 'chart', patientId: 'patient-2' },
        uri: 'file:///tmp/camera/other.jpg',
      });
    });

    expect(result.current.photos.map((p) => p.fileName ?? p.id)).toEqual([
      'second.jpg',
      'first.jpg',
      'media-1',
    ]);
    expect(result.current.photos[0]).toMatchObject({
      type: 'image',
      caption: 'Demo: kept on this device, not uploaded',
      demoLocal: true,
      originalUrl: '',
    });
    expect(result.current.photos[0].uri).toMatch(/^file:\/\/\/caches\/demo-media\/.+\.jpg$/);
    expect(result.current.photos[2]).toEqual(expect.objectContaining(STORED));
  });

  it("never asks the server about a demo photo's path", async () => {
    setDemo(true);
    const { result } = await renderPhotos();
    jest.clearAllMocks();

    await act(async () => {
      await keepDemoMedia({
        type: 'image',
        place: { kind: 'chart', patientId: 'patient-1' },
        uri: 'file:///tmp/camera/first.jpg',
      });
    });
    await act(async () => {
      await result.current.refresh();
    });

    const asked = [
      ...signedUrl.mock.calls.map((call) => call[1]),
      ...(downloadAndCachePatientPhoto as jest.Mock).mock.calls.map((call) => call[1]),
      ...(getCachedMedia as jest.Mock).mock.calls.map((call) => call[0]),
    ];
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((path) => path === 'prod/patient-media/stored.jpg')).toBe(true);
  });

  it('shows the stored photos again once the demo items are cleared', async () => {
    setDemo(true);
    const { result } = await renderPhotos();
    await act(async () => {
      await keepDemoMedia({
        type: 'image',
        place: { kind: 'chart', patientId: 'patient-1' },
        uri: 'file:///tmp/camera/first.jpg',
      });
    });
    expect(result.current.photos).toHaveLength(2);

    await act(async () => {
      await clearDemoMedia();
    });

    expect(result.current.photos).toEqual([expect.objectContaining(STORED)]);
  });
});
