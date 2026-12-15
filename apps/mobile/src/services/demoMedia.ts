// apps/mobile/src/services/demoMedia.ts
//
// Photos and voice notes a visitor tries on a demo server (demo plan D10, Phase 3B). They
// are shown in the chart or the chat on this phone only and are never uploaded: nothing
// here builds a request, writes to the local database or adds to an upload queue.
//
// Where they live:
//   - the list is in memory, so it is gone when the app restarts;
//   - a file the visitor took or recorded is moved into one folder in the app's cache
//     directory, which is emptied at app start and whenever the list is cleared;
//   - a sample that ships with the app stays where the app keeps it.
//
// When the list is cleared: Leave the demo, sign-out, the local database being cleared for
// another organization or person, the app pointing at a server that isn't a demo, and app
// start (installDemoMediaCleanup, called once from App.tsx).

import { uploadsBlockedInDemo } from './demoUploads';
import { orgProfileStore } from './OrgProfileService';
import { sessionEvents } from './sessionEvents';

/** The exact words shown on every item kept this way (Kyle, D10). */
export const DEMO_MEDIA_LABEL = 'Demo: kept on this device, not uploaded';

export type DemoMediaType = 'image' | 'audio';

/** Where a real item would have appeared. */
export type DemoMediaPlace =
  | { kind: 'chart'; patientId: string }
  | { kind: 'chat'; telegramChatId: string };

export interface DemoMediaItem {
  id: string;
  type: DemoMediaType;
  place: DemoMediaPlace;
  /** Where the file is on this phone. Never a server path. */
  uri: string;
  fileName: string;
  /** Voice notes only. */
  durationSeconds?: number;
  createdAt: Date;
  /** True for the made-up photo or voice note that ships with the app. */
  sample: boolean;
}

export interface KeepDemoMediaInput {
  type: DemoMediaType;
  place: DemoMediaPlace;
  uri: string;
  fileName?: string;
  durationSeconds?: number;
  sample?: boolean;
}

type Listener = () => void;
type RNFS = typeof import('@dr.pogodin/react-native-fs');

const DEMO_MEDIA_FOLDER = 'demo-media';
const EMPTY: DemoMediaItem[] = [];

let items: DemoMediaItem[] = EMPTY;
let nextNumber = 1;
/** Goes up at every clear, so a file still being moved when the visitor leaves is dropped. */
let clearCount = 0;
/** True once this run may have put a file on disk; until then a clear touches no files. */
let mayHaveFiles = false;
let cleanupInstalled = false;
const listeners = new Set<Listener>();

function emit(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.warn('[DemoMedia] listener failed:', error);
    }
  });
}

// Loaded on first use: the list itself needs no native module.
let rnfs: RNFS | null | undefined;
function fileSystem(): RNFS | null {
  if (rnfs === undefined) {
    try {
      rnfs = require('@dr.pogodin/react-native-fs') as RNFS;
    } catch {
      rnfs = null;
    }
  }
  return rnfs;
}

/** The folder demo files are moved into, or null when the file system can't be reached. */
export function demoMediaFolder(): string | null {
  const cache = fileSystem()?.CachesDirectoryPath;
  return cache ? `${cache}/${DEMO_MEDIA_FOLDER}` : null;
}

/** Make sure the folder exists. Returns its path, or null when it can't be made. */
export async function ensureDemoMediaFolder(): Promise<string | null> {
  const fs = fileSystem();
  const folder = demoMediaFolder();
  if (!fs || !folder) return null;
  try {
    await fs.mkdir(folder);
    return folder;
  } catch (error) {
    console.warn('[DemoMedia] Could not make the folder:', error);
    return null;
  }
}

function isFileUri(uri: string): boolean {
  return uri.startsWith('file://') || uri.startsWith('/');
}

function pathOf(uri: string): string {
  const path = uri.replace(/^file:\/\//, '');
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function extensionOf(uri: string, fallback: string): string {
  const match = /\.([a-zA-Z0-9]{1,5})$/.exec(uri.split(/[?#]/)[0]);
  return match ? match[1].toLowerCase() : fallback;
}

async function removeFile(uri: string): Promise<void> {
  const fs = fileSystem();
  if (!fs || !isFileUri(uri)) return;
  try {
    await fs.unlink(pathOf(uri));
  } catch {
    // Already gone, or never there.
  }
}

/**
 * Move a file the visitor took or recorded into the demo folder, so one sweep removes it.
 * When that isn't possible the file stays where the camera or recorder left it (still on
 * this phone only) and is removed by its own path when the list is cleared.
 */
async function moveIntoFolder(uri: string, id: string, extension: string): Promise<string> {
  const fs = fileSystem();
  if (!fs || !isFileUri(uri)) return uri;
  const folder = await ensureDemoMediaFolder();
  if (!folder) return uri;
  const destination = `${folder}/${id}.${extension}`;
  try {
    await fs.moveFile(pathOf(uri), destination);
    return `file://${destination}`;
  } catch (error) {
    console.warn('[DemoMedia] Could not move the file into the demo folder:', error);
    return uri;
  }
}

/**
 * Keep a photo or voice note on this phone and show it where a real one would appear.
 * Only on a demo server: anywhere else it keeps nothing and returns null.
 */
export async function keepDemoMedia(input: KeepDemoMediaInput): Promise<DemoMediaItem | null> {
  if (!uploadsBlockedInDemo() || !input.uri) return null;

  const startedAt = clearCount;
  mayHaveFiles = true;
  const id = `demo-media-${Date.now()}-${nextNumber++}`;
  const sample = input.sample === true;
  const extension = extensionOf(input.fileName || input.uri, input.type === 'image' ? 'jpg' : 'wav');
  const uri = sample ? input.uri : await moveIntoFolder(input.uri, id, extension);

  // The visitor left the demo while the file was being moved: keep nothing.
  if (startedAt !== clearCount || !uploadsBlockedInDemo()) {
    if (!sample) await removeFile(uri);
    return null;
  }

  const item: DemoMediaItem = {
    id,
    type: input.type,
    place: input.place,
    uri,
    fileName: input.fileName || `${id}.${extension}`,
    durationSeconds: input.durationSeconds,
    createdAt: new Date(),
    sample,
  };
  items = [...items, item];
  emit();
  return item;
}

/**
 * Forget every item and delete the files. The list is empty as soon as this is called;
 * the returned promise settles when the files are gone. Never throws. When nothing was
 * kept in this run there are no files to look for, unless `sweepFolder` asks (app start,
 * for what an earlier run left behind).
 */
export async function clearDemoMedia(options: { sweepFolder?: boolean } = {}): Promise<void> {
  clearCount += 1;
  const previous = items;
  if (previous.length > 0) {
    items = EMPTY;
    emit();
  }
  if (!mayHaveFiles && !options.sweepFolder) return;
  mayHaveFiles = false;

  const fs = fileSystem();
  const folder = demoMediaFolder();
  const prefix = folder ? `file://${folder}/` : null;
  // Files that could not be moved into the folder.
  await Promise.all(
    previous
      .filter((item) => !item.sample && !(prefix && item.uri.startsWith(prefix)))
      .map((item) => removeFile(item.uri)),
  );
  if (fs && folder) {
    try {
      if (await fs.exists(folder)) await fs.unlink(folder);
    } catch (error) {
      console.warn('[DemoMedia] Could not empty the demo folder:', error);
    }
  }
}

function samePlace(a: DemoMediaPlace, b: DemoMediaPlace): boolean {
  if (a.kind === 'chart' && b.kind === 'chart') return a.patientId === b.patientId;
  if (a.kind === 'chat' && b.kind === 'chat') return a.telegramChatId === b.telegramChatId;
  return false;
}

/** The items kept for one chart or one chat, oldest first. Empty outside the demo. */
export function demoMediaFor(place: DemoMediaPlace, from: DemoMediaItem[] = items): DemoMediaItem[] {
  if (from.length === 0 || !uploadsBlockedInDemo()) return EMPTY;
  const found = from.filter((item) => samePlace(item.place, place));
  return found.length > 0 ? found : EMPTY;
}

export const demoMediaStore = {
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot(): DemoMediaItem[] {
    return items;
  },
};

/**
 * Called once when the app starts (App.tsx). Empties the demo folder left by an earlier
 * run, and clears the list whenever the visitor stops being in the demo. Safe to call
 * more than once.
 */
export function installDemoMediaCleanup(): void {
  if (cleanupInstalled) return;
  cleanupInstalled = true;

  // clearDemoMedia never rejects; the catch only says so to the reader and the linter.
  const clear = (options?: { sweepFolder?: boolean }) => {
    clearDemoMedia(options).catch(() => undefined);
  };
  clear({ sweepFolder: true });

  sessionEvents.onSignedOut(() => clear());
  sessionEvents.onServerForgotten(() => clear());
  sessionEvents.onLocalDataCleared(() => clear());
  // The app now points at a server that isn't a demo.
  orgProfileStore.subscribe(() => {
    if (items.length > 0 && !uploadsBlockedInDemo()) clear();
  });
}
