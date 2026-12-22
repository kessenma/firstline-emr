// apps/mobile/src/services/emergencyManualFile.ts
//
// Where the Stanford Emergency Manual is on this phone (plan D19). The PDF ships inside the
// app, bundled like the app's other files (`require` of a file under src/assets; Re.Pack's
// asset rules cover .pdf, so the bundler and the native projects need no change). It is
// never downloaded by a signed-in phone, so it opens with no connection and before any sync.
// Where a bundled file ends up differs by platform and build (see services/demoSamples.ts):
//   - development: the dev server's address (http), which the viewer fetches once;
//   - iOS release: a file inside the app (file://), opened where it is;
//   - Android release: a resource name with no path. The viewer needs a file, so the PDF is
//     copied out of the app's resources into the cache folder once, byte for byte, and
//     copied again whenever that copy is missing or not the size the file should be.

import { Image } from 'react-native';
import { EMERGENCY_MANUAL_FILE } from '../utils/anesthesia/emergencyManual';

const MANUAL = require('../assets/stanford-emergency-manual/SEM_interactive.pdf');

/** What the PDF viewer is given. `cache` only in development, where the file comes over http. */
export interface ManualSource {
  uri: string;
  cache?: boolean;
}

type RNFS = typeof import('@dr.pogodin/react-native-fs');

/** The folder in the phone's cache that holds the copy on Android. */
const COPY_FOLDER = 'stanford-emergency-manual';

function bundledUri(): string | null {
  try {
    const source = Image.resolveAssetSource(MANUAL as number);
    return typeof source?.uri === 'string' && source.uri ? source.uri : null;
  } catch {
    return null;
  }
}

/** True when a whole copy is already there: right name, right size. */
async function isWhole(fs: RNFS, path: string): Promise<boolean> {
  try {
    if (!(await fs.exists(path))) return false;
    const info = await fs.stat(path);
    return Number(info.size) === EMERGENCY_MANUAL_FILE.bytes;
  } catch {
    return false;
  }
}

/** The manual as something the PDF viewer can open. Null when it can't be found. */
export async function emergencyManualSource(): Promise<ManualSource | null> {
  const uri = bundledUri();
  if (!uri) return null;
  if (/^https?:\/\//.test(uri)) return { uri, cache: true };
  if (uri.startsWith('file://') || uri.startsWith('/')) return { uri };

  // Android release build: `uri` is the name of a raw resource.
  try {
    const fs = require('@dr.pogodin/react-native-fs') as RNFS;
    const folder = `${fs.CachesDirectoryPath}/${COPY_FOLDER}`;
    const destination = `${folder}/${EMERGENCY_MANUAL_FILE.name}`;
    if (!(await isWhole(fs, destination))) {
      await fs.mkdir(folder);
      await fs.copyFileRes(`${uri}.pdf`, destination);
      if (!(await isWhole(fs, destination))) return null;
    }
    return { uri: `file://${destination}` };
  } catch (error) {
    console.warn('[EmergencyManual] Could not copy the manual out of the app:', error);
    return null;
  }
}
