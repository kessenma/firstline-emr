// apps/mobile/src/services/facePhotos.ts
// The phone's copy of staff photo URLs (utils/facePhotos.ts says why and how). Kept in MMKV so
// faces shown once still show offline (the image library keeps the picture on disk under the
// same URL); removed with the phone's data (sessionEvents.onLocalDataCleared, and the image
// cache folder goes with services/localLeftovers.ts).
//
// Filled from two answers: the case list (`rememberCaseListPhotos`, called where the phone
// already reads it) and /api/users/directory per mission (`refreshFacePhotos`, at most every few
// minutes, when online). Offline nothing is asked; the kept URLs are shown.
import { apiClient } from './api';
import { sessionEvents } from './sessionEvents';
import { storage } from '../utils/mmkv';
import { errorForLog } from '../utils/logSafe';
import {
  mergePhotos,
  parsePhotoMap,
  photosDue,
  photosInCaseList,
  photosInDirectory,
  type PhotoMap,
} from '../utils/facePhotos';

const KEY = 'myCases.facePhotos.v1';

interface DirectoryPage {
  users?: unknown;
  nextOffset?: number | null;
}
const DIRECTORY_PAGE = 100;
const DIRECTORY_PAGES_MAX = 5;

let map: PhotoMap = parsePhotoMap(storage.getString(KEY));
let lastAskedAt: number | null = null;
const askedMissions = new Set<string>();
let asking: Promise<void> | null = null;
const listeners = new Set<() => void>();

function save(next: PhotoMap): void {
  if (next === map) return;
  map = next;
  try {
    storage.set(KEY, JSON.stringify(map));
  } catch (error) {
    console.warn('[facePhotos] not kept:', errorForLog(error));
  }
  listeners.forEach((l) => l());
}

sessionEvents.onLocalDataCleared(() => {
  map = {};
  lastAskedAt = null;
  askedMissions.clear();
  storage.remove(KEY);
  listeners.forEach((l) => l());
});

export const facePhotos = {
  current: (): PhotoMap => map,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Keep the photos a case list answer carried. */
export function rememberCaseListPhotos(body: unknown): void {
  save(mergePhotos(map, photosInCaseList(body, apiClient.getBaseUrl()), Date.now()));
}

/** One mission's directory, page by page. True when the server answered. */
async function askDirectory(missionId: string, base: string): Promise<boolean> {
  let answered = false;
  let offset: number | null = 0;
  for (let page = 0; offset !== null && page < DIRECTORY_PAGES_MAX; page++) {
    const res: { status: number; data?: DirectoryPage } = await apiClient.get<DirectoryPage>(
      `/api/users/directory?missionId=${encodeURIComponent(missionId)}&limit=${DIRECTORY_PAGE}&offset=${offset}`,
    );
    if (res.status < 200 || res.status >= 300) break;
    answered = true;
    save(mergePhotos(map, photosInDirectory(res.data, base), Date.now()));
    offset = typeof res.data?.nextOffset === 'number' ? res.data.nextOffset : null;
  }
  return answered;
}

/**
 * Ask the server for the photos of the people on these missions (and of the person's own cases,
 * which include their own photo: the directory leaves the asker out). Skipped when asked a
 * moment ago or the links are still fresh, unless `force`; a mission not asked about yet (the
 * list of missions fills in after sync) is asked about at once. Never throws.
 */
export function refreshFacePhotos(missionIds: readonly string[], force = false): Promise<void> {
  if (asking) return asking.then(() => refreshFacePhotos(missionIds, force));
  const due = photosDue(lastAskedAt, Date.now(), force);
  const toAsk = due ? [...missionIds] : missionIds.filter((m) => !askedMissions.has(m));
  if (!due && toAsk.length === 0) return Promise.resolve();
  asking = (async () => {
    const base = apiClient.getBaseUrl();
    let answered = false;
    try {
      if (due) {
        const mine = await apiClient.get<unknown>('/api/my-cases/cases?mine=1');
        if (mine.status >= 200 && mine.status < 300) {
          answered = true;
          save(mergePhotos(map, photosInCaseList(mine.data, base), Date.now()));
        }
      }
      for (const m of toAsk) {
        if (await askDirectory(m, base)) {
          answered = true;
          askedMissions.add(m);
        }
      }
    } catch (error) {
      console.warn('[facePhotos] not refreshed:', errorForLog(error));
    } finally {
      // Offline (no answer at all) doesn't count as asked: the next screen tries again.
      if (answered && due) lastAskedAt = Date.now();
      asking = null;
    }
  })();
  return asking;
}
