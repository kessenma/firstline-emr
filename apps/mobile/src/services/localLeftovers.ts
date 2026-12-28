// apps/mobile/src/services/localLeftovers.ts
//
// What removing this phone's data clears besides the local database. LocalDataGuard's
// clearLocalData runs it ("Sign out and remove data", and before another person's or
// organization's data comes in), after the listeners of sessionEvents.onLocalDataCleared:
// 1. the photo picker's copies (services/pickedFiles.ts), in the cache or temporary folder;
// 2. the network cache: React Native's HTTP cache and the image cache on Android, and the
//    cookies React Native's networking kept;
// 3. removed entries of the key-value store. MMKV writes by appending, so the bytes of an
//    entry stay in its file after the entry is removed, until MMKV rewrites the file.
//    scrubKeyValueStore rewrites it with only the entries that are still there.
// Never throws: each part is tried on its own and a failure is only logged.

import { Platform, TurboModuleRegistry, type TurboModule } from 'react-native';
import { CachesDirectoryPath, exists, unlink } from '@dr.pogodin/react-native-fs';
import { createMMKV, deleteMMKV, type MMKV } from 'react-native-mmkv';
import { storage } from '../utils/mmkv';
import { errorForLog } from '../utils/logSafe';
import { removePickerFiles } from './pickedFiles';

/**
 * Folders under the Android cache folder that hold network answers: OkHttp's cache (React
 * Native's networking) and Fresco's image cache. Both libraries create them again when needed.
 */
export const ANDROID_NETWORK_CACHE_DIRS: readonly string[] = ['http-cache', 'image_cache'];

/** Longest wait for the cookie store to answer; sign-out goes on after it. */
const COOKIE_CLEAR_WAIT_MS = 3000;

/** React Native's own networking module (both platforms register it as 'Networking'). */
interface NetworkingModule extends TurboModule {
  clearCookies(callback: (result: boolean) => void): void;
}

/** Clear the network cache and React Native's cookies. */
export async function removeNetworkCache(): Promise<void> {
  if (Platform.OS === 'android') {
    for (const dir of ANDROID_NETWORK_CACHE_DIRS) {
      const path = `${CachesDirectoryPath}/${dir}`;
      try {
        if (await exists(path)) await unlink(path);
      } catch (error) {
        console.warn('[localLeftovers] Could not clear a network cache folder:', dir, errorForLog(error));
      }
    }
  }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, COOKIE_CLEAR_WAIT_MS);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    try {
      const networking = TurboModuleRegistry.get<NetworkingModule>('Networking');
      if (!networking) return done();
      networking.clearCookies(() => done());
    } catch (error) {
      console.warn('[localLeftovers] Could not clear the cookies:', errorForLog(error));
      done();
    }
  });
}

/** Id of the spare store that holds the kept entries while the main file is rewritten. */
export const SCRUB_STORE_ID = 'firstline-scrub';
/** Larger than one memory page (4 or 16 KB), the size MMKV shrinks an emptied file to. */
export const SCRUB_FILLER_BYTES = 64 * 1024;
const SCRUB_FILLER_KEY = '__scrub_filler';

/**
 * Rewrite the key-value store's file so it holds only the entries that are still there:
 * copy them to a spare store, empty the file, write a filler over its whole first page,
 * empty it again and copy the entries back. The spare store is deleted afterwards.
 * Returns false when it could not run (the entries are put back whatever happens).
 */
export function scrubKeyValueStore(main: MMKV = storage): boolean {
  let spare: MMKV | null = null;
  let emptied = false;
  try {
    spare = createMMKV({ id: SCRUB_STORE_ID });
    spare.clearAll();
    spare.importAllFrom(main);
    main.clearAll();
    emptied = true;
    main.set(SCRUB_FILLER_KEY, '0'.repeat(SCRUB_FILLER_BYTES));
    main.clearAll();
    main.importAllFrom(spare);
    emptied = false;
    return true;
  } catch (error) {
    console.warn('[localLeftovers] Could not rewrite the key-value store:', errorForLog(error));
    if (emptied && spare) {
      try {
        main.remove(SCRUB_FILLER_KEY);
        main.importAllFrom(spare);
        emptied = false;
      } catch (restoreError) {
        console.error('[localLeftovers] Could not put the key-value entries back:', errorForLog(restoreError));
      }
    }
    return false;
  } finally {
    if (spare && !emptied) {
      try {
        spare.clearAll();
        deleteMMKV(SCRUB_STORE_ID);
      } catch {
        // A spare store left behind holds only entries the main store still has.
      }
    }
  }
}

/** All of the above, in order. Never throws. */
export async function removeLeftovers(): Promise<void> {
  try {
    const pickerCopies = await removePickerFiles();
    console.log('[localLeftovers] Picked photo copies removed:', pickerCopies);
  } catch (error) {
    console.warn('[localLeftovers] Removing picked photo copies failed:', errorForLog(error));
  }
  try {
    await removeNetworkCache();
  } catch (error) {
    console.warn('[localLeftovers] Clearing the network cache failed:', errorForLog(error));
  }
  scrubKeyValueStore();
}
