// apps/mobile/src/services/appStorage.ts
//
// Measures what the sign-out sheet shows (utils/appStorage.ts): the local database files,
// the app's cache folder (cached media, call recordings, voice notes) and the photos waiting
// to upload, plus the phone's free and total space (react-native-device-info). Never throws:
// null when the phone won't say.

import {
  CachesDirectoryPath,
  DocumentDirectoryPath,
  exists,
  readDir,
  stat,
} from '@dr.pogodin/react-native-fs';
import DeviceInfo from 'react-native-device-info';
import { DB_NAME, dbFilePaths } from './powersync/dbFiles';
import { QUEUED_PHOTOS_DIR } from '../utils/patientPhotoQueue';
import type { PhoneStorage } from '../utils/appStorage';

/** Folders are walked this deep at most (the cache folder is shallow; this bounds the work). */
const MAX_DEPTH = 6;

async function fileSize(path: string): Promise<number> {
  try {
    if (!(await exists(path))) return 0;
    return Number((await stat(path)).size) || 0;
  } catch {
    return 0;
  }
}

async function folderSize(path: string, depth = 0): Promise<number> {
  if (depth > MAX_DEPTH) return 0;
  try {
    if (!(await exists(path))) return 0;
    const items = await readDir(path);
    let sum = 0;
    for (const item of items) {
      sum += item.isDirectory() ? await folderSize(item.path, depth + 1) : Number(item.size) || 0;
    }
    return sum;
  } catch {
    return 0;
  }
}

export async function measurePhoneStorage(): Promise<PhoneStorage | null> {
  try {
    const [free, total] = await Promise.all([
      DeviceInfo.getFreeDiskStorage(),
      DeviceInfo.getTotalDiskCapacity(),
    ]);
    if (!(total > 0) || !(free >= 0)) return null;
    const dbSizes = await Promise.all(dbFilePaths(DB_NAME).map(fileSize));
    const [caches, queued] = await Promise.all([
      folderSize(CachesDirectoryPath),
      folderSize(`${DocumentDirectoryPath}/${QUEUED_PHOTOS_DIR}`),
    ]);
    return {
      databaseBytes: dbSizes.reduce((a, b) => a + b, 0),
      filesBytes: caches + queued,
      freeBytes: free,
      totalBytes: total,
    };
  } catch (error) {
    console.warn('[appStorage] Could not measure storage:', error instanceof Error ? error.message : error);
    return null;
  }
}
