// apps/mobile/src/services/backupExclusion.ts
//
// iOS keeps the app's Documents folder in iCloud and computer backups unless a folder is
// marked otherwise. Two folders there hold the signed-in person's details or patient files,
// and carry the "excluded from backup" mark (it covers everything inside the folder):
// - `mmkv`: the key-value store (react-native-mmkv keeps its files in Documents/mmkv);
// - `queued-photos`: patient photos waiting to upload (services/patientPhotoQueue.ts).
// The local database lives in Library and is encrypted with a key that never leaves the
// phone. Android needs nothing here: its manifest keeps every app file out of backups and
// phone-to-phone transfers (res/xml/data_extraction_rules.xml, backup_rules.xml).

import { Platform } from 'react-native';
import { DocumentDirectoryPath, mkdir } from '@dr.pogodin/react-native-fs';
import { QUEUED_PHOTOS_DIR } from '../utils/patientPhotoQueue';
import { errorForLog } from '../utils/logSafe';

/** Where react-native-mmkv keeps the key-value store on iOS, under Documents. */
export const KEY_VALUE_STORE_DIR = 'mmkv';

/** Folders under Documents that stay out of backups. */
export const NOT_BACKED_UP_DIRS: readonly string[] = [KEY_VALUE_STORE_DIR, QUEUED_PHOTOS_DIR];

/** mkdir options that create (or keep) a folder with the "excluded from backup" mark. */
export const NOT_BACKED_UP = { NSURLIsExcludedFromBackupKey: true } as const;

/**
 * Make sure a folder under Documents exists and carries the mark. On an existing folder
 * mkdir only sets the mark. Other platforms: nothing to do.
 */
export async function keepOutOfBackup(dir: string): Promise<void> {
  if (Platform.OS !== 'ios') return;
  await mkdir(`${DocumentDirectoryPath}/${dir}`, NOT_BACKED_UP);
}

/** At launch: mark every folder in NOT_BACKED_UP_DIRS. Never throws. */
export async function keepPrivateFoldersOutOfBackup(): Promise<void> {
  for (const dir of NOT_BACKED_UP_DIRS) {
    try {
      await keepOutOfBackup(dir);
    } catch (error) {
      console.warn('[backupExclusion] Could not mark a folder as not backed up:', dir, errorForLog(error));
    }
  }
}
