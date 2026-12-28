// apps/mobile/src/services/pickedFiles.ts
//
// The photo picker's copies in the app's own folders (rules: utils/pickerFiles.ts). One is
// deleted as soon as its upload, or the upload queue's own copy, is made; all of them go when
// the local data is removed (services/localLeftovers.ts). Never throws.

import { Platform } from 'react-native';
import {
  CachesDirectoryPath,
  TemporaryDirectoryPath,
  exists,
  readDir,
  unlink,
} from '@dr.pogodin/react-native-fs';
import { isPickerFile, isPickerFileName, plainPath, type PickerPlatform } from '../utils/pickerFiles';
import { errorForLog } from '../utils/logSafe';

function pickerPlatform(): PickerPlatform | null {
  return Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : null;
}

/** The folder the picker writes its copies to on this platform. */
function pickerDir(platform: PickerPlatform): string {
  return platform === 'android' ? CachesDirectoryPath : TemporaryDirectoryPath;
}

/**
 * Delete one copy the photo picker made, once it is no longer needed (uploaded, or copied
 * into the upload queue). Anything that isn't a picker copy is left alone. Never throws.
 */
export async function discardPickedFile(uri: string | null | undefined): Promise<void> {
  const platform = pickerPlatform();
  if (!uri || !platform) return;
  const dir = pickerDir(platform);
  if (!isPickerFile(platform, uri, dir)) return;
  const path = plainPath(uri);
  try {
    if (await exists(path)) await unlink(path);
  } catch (error) {
    console.warn('[pickedFiles] Could not delete a picked photo copy:', errorForLog(error));
  }
}

/** Delete every copy the photo picker left. Returns how many went. */
export async function removePickerFiles(): Promise<number> {
  const platform = pickerPlatform();
  if (!platform) return 0;
  let removed = 0;
  try {
    const items = await readDir(pickerDir(platform));
    for (const item of items) {
      if (!item.isFile() || !isPickerFileName(platform, item.name)) continue;
      try {
        await unlink(item.path);
        removed += 1;
      } catch (error) {
        console.warn('[pickedFiles] Could not delete a picked photo copy:', errorForLog(error));
      }
    }
  } catch (error) {
    console.warn('[pickedFiles] Could not list the picker folder:', errorForLog(error));
  }
  return removed;
}
