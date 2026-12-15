// apps/mobile/src/services/demoSamples.ts
//
// "Use a sample" in the demo (demo plan D10, Kyle's Q12): a made-up photo and a made-up
// voice note that ship with the app, for a visitor who doesn't want to give camera or
// microphone access, or is on a simulator. Nothing here opens the camera, the photo
// library or the microphone, so no permission is asked for.
//
// The two files are bundled like the app's other images (`require` of a file under
// src/assets; Re.Pack's asset rules cover .jpg and .m4a, so the bundler and the native
// projects need no change). Where a bundled file ends up differs by platform and build:
//   - development: the dev server's address (http);
//   - iOS release: a file inside the app (file://);
//   - Android release: a resource name with no path. An <Image> shows that as it is; the
//     audio player needs a file, so the voice note is copied out of the app's resources
//     into the demo folder first.

import { Image } from 'react-native';
import { ensureDemoMediaFolder } from './demoMedia';

const SAMPLE_PHOTO = require('../assets/demo/demo-sample-photo.jpg');
const SAMPLE_VOICE_NOTE = require('../assets/demo/demo-sample-voice-note.m4a');

export const SAMPLE_PHOTO_NAME = 'demo-sample-photo.jpg';
export const SAMPLE_VOICE_NOTE_NAME = 'demo-sample-voice-note.m4a';
/** Length of the sample voice note, rounded like a recording's. The file is 8.4 s. */
export const SAMPLE_VOICE_NOTE_SECONDS = 8;
/** Said when a sample can't be opened. */
export const SAMPLE_UNAVAILABLE_MESSAGE = "The sample couldn't be opened.";

type RNFS = typeof import('@dr.pogodin/react-native-fs');

/** Addresses handed out by this module, so the keeper knows not to move or delete them. */
const handedOut = new Set<string>();

function bundledUri(asset: unknown): string | null {
  try {
    const source = Image.resolveAssetSource(asset as number);
    return typeof source?.uri === 'string' && source.uri ? source.uri : null;
  } catch {
    return null;
  }
}

/** True for an address the audio player and <Image> can both read as it is. */
function isAddress(uri: string): boolean {
  return /^(https?|file):\/\//.test(uri) || uri.startsWith('/');
}

/** The sample photo, as something an <Image> can show. Null when it can't be found. */
export function samplePhotoUri(): string | null {
  const uri = bundledUri(SAMPLE_PHOTO);
  if (uri) handedOut.add(uri);
  return uri;
}

/** The sample voice note, as something the audio player can play. Null when it can't be found. */
export async function sampleVoiceNoteUri(): Promise<string | null> {
  const uri = bundledUri(SAMPLE_VOICE_NOTE);
  if (!uri) return null;
  if (isAddress(uri)) {
    handedOut.add(uri);
    return uri;
  }

  // Android release build: `uri` is the name of a raw resource.
  try {
    const fs = require('@dr.pogodin/react-native-fs') as RNFS;
    const folder = await ensureDemoMediaFolder();
    if (!folder) return null;
    const destination = `${folder}/${SAMPLE_VOICE_NOTE_NAME}`;
    await fs.copyFileRes(`${uri}.m4a`, destination);
    const copied = `file://${destination}`;
    handedOut.add(copied);
    return copied;
  } catch (error) {
    console.warn('[DemoSamples] Could not copy the sample voice note:', error);
    return null;
  }
}

/** True when `uri` is one of the samples above rather than something the visitor made. */
export function isDemoSampleUri(uri: string): boolean {
  return handedOut.has(uri);
}
