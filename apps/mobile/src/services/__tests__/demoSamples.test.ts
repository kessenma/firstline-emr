// "Use a sample": the two files that ship with the app, on each kind of build.

jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/caches',
  mkdir: jest.fn(async () => undefined),
  copyFileRes: jest.fn(async () => undefined),
}));

jest.mock('../OrgProfileService', () => ({
  orgProfileStore: { isDemo: jest.fn(() => true), subscribe: () => () => {} },
}));

import fs from 'fs';
import path from 'path';
import { Image } from 'react-native';
import {
  SAMPLE_PHOTO_NAME,
  SAMPLE_VOICE_NOTE_NAME,
  SAMPLE_VOICE_NOTE_SECONDS,
  isDemoSampleUri,
  samplePhotoUri,
  sampleVoiceNoteUri,
} from '../demoSamples';

const fsMock = jest.requireMock('@dr.pogodin/react-native-fs') as {
  mkdir: jest.Mock;
  copyFileRes: jest.Mock;
};

const ASSETS = path.join(__dirname, '..', '..', 'assets', 'demo');

let resolve: jest.SpyInstance;
const builtAs = (uri: string | undefined) =>
  resolve.mockImplementation(() => (uri === undefined ? undefined : { uri, width: 1, height: 1, scale: 1 }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  resolve = jest.spyOn(Image, 'resolveAssetSource');
});

afterEach(() => jest.restoreAllMocks());

describe('the bundled files', () => {
  it('are the two samples, each small', () => {
    const photo = fs.statSync(path.join(ASSETS, SAMPLE_PHOTO_NAME));
    const voice = fs.statSync(path.join(ASSETS, SAMPLE_VOICE_NOTE_NAME));
    expect(photo.size).toBeGreaterThan(1000);
    expect(photo.size).toBeLessThan(80 * 1024);
    expect(voice.size).toBeGreaterThan(1000);
    expect(voice.size).toBeLessThan(80 * 1024);
    expect(SAMPLE_VOICE_NOTE_SECONDS).toBe(8);
  });
});

describe('samplePhotoUri', () => {
  it.each([
    ['a development build', 'http://localhost:8081/assets/src/assets/demo/demo-sample-photo.jpg?platform=ios'],
    ['an iOS release build', 'file:///var/containers/App.app/assets/src/assets/demo/demo-sample-photo.jpg'],
    ['an Android release build', 'src_assets_demo_demosamplephoto'],
  ])('gives what an image can show on %s', (_build, uri) => {
    builtAs(uri);
    expect(samplePhotoUri()).toBe(uri);
    expect(isDemoSampleUri(uri)).toBe(true);
  });

  it('gives null when the file cannot be found', () => {
    builtAs(undefined);
    expect(samplePhotoUri()).toBeNull();
  });
});

describe('sampleVoiceNoteUri', () => {
  it.each([
    ['a development build', 'http://localhost:8081/assets/src/assets/demo/demo-sample-voice-note.m4a?platform=ios'],
    ['an iOS release build', 'file:///var/containers/App.app/assets/src/assets/demo/demo-sample-voice-note.m4a'],
  ])('plays straight from where the app keeps it on %s', async (_build, uri) => {
    builtAs(uri);
    expect(await sampleVoiceNoteUri()).toBe(uri);
    expect(isDemoSampleUri(uri)).toBe(true);
    expect(fsMock.copyFileRes).not.toHaveBeenCalled();
  });

  it('copies it out of the app resources on an Android release build', async () => {
    builtAs('src_assets_demo_demosamplevoicenote');

    const uri = await sampleVoiceNoteUri();

    expect(fsMock.copyFileRes).toHaveBeenCalledWith(
      'src_assets_demo_demosamplevoicenote.m4a',
      '/caches/demo-media/demo-sample-voice-note.m4a',
    );
    expect(uri).toBe('file:///caches/demo-media/demo-sample-voice-note.m4a');
    expect(isDemoSampleUri(uri!)).toBe(true);
  });

  it('gives null when the copy fails or the file cannot be found', async () => {
    builtAs('src_assets_demo_demosamplevoicenote');
    fsMock.copyFileRes.mockRejectedValueOnce(new Error('no such resource'));
    expect(await sampleVoiceNoteUri()).toBeNull();

    builtAs(undefined);
    expect(await sampleVoiceNoteUri()).toBeNull();
  });
});

describe('isDemoSampleUri', () => {
  it('is false for a file the visitor made', () => {
    expect(isDemoSampleUri('file:///tmp/camera/shot.jpg')).toBe(false);
  });
});
