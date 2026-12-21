// apps/mobile/src/stores/useCallDirectoryStore.ts
//
// Caches the call directory so opening the sheet doesn't start from a spinner.
//
// Mirrors apps/web/stores/useCallDirectoryStore.ts — same state shape, same
// staleness window. Only the storage adapter differs (MMKV here, localStorage
// on web), which is the same split the theme/language stores already use.
//
// Recents is persisted; contacts is NOT. Contacts already has a store of
// record — PowerSync syncs the `staff_directory` bucket into local SQLite — so
// persisting it again would mean two copies that can disagree. What is held
// here is only the *API fallback* result, which exists for the window before
// that bucket has synced, and it is memory-only on purpose.
//
// Both belong to one person on one server (`owner`): another owner reads nothing from
// them, and they are emptied on sign-out and when the local data is cleared for another
// person or organization (installCallDirectoryCleanup).

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { CallRecent, DirectoryUser } from '@firstline/shared/calls';
import { storage } from '../utils/mmkv';
import { normalizeServerAddress } from '../utils/serverAddress';
import { sessionEvents } from '../services/sessionEvents';

/**
 * How long cached data is served without revalidating. Short, because a
 * colleague coming online mid-shift should show up quickly — this exists to
 * kill the spinner, not to avoid the network.
 */
export const DIRECTORY_STALE_MS = 60_000;

const NO_RECENTS: CallRecent[] = [];
const NO_CONTACTS: DirectoryUser[] = [];

/** Whose cache this is: the signed-in person on the active server. Null while signed out. */
export function callDirectoryOwner(
  server: string | null | undefined,
  userId: string | null | undefined,
): string | null {
  if (!server || !userId) return null;
  const normalized = normalizeServerAddress(server);
  const base = normalized.ok ? normalized.baseUrl : server.trim().toLowerCase();
  return `${base}|${userId}`;
}

interface CallDirectoryState {
  /** callDirectoryOwner() of the person the cached lists belong to. */
  owner: string | null;
  recents: CallRecent[];
  recentsFetchedAt: number | null;
  /** API-fallback contacts only. PowerSync is authoritative when it has rows. */
  contactsFallback: DirectoryUser[];
  contactsFetchedAt: number | null;

  setRecents: (recents: CallRecent[], owner: string | null) => void;
  setContactsFallback: (users: DirectoryUser[], owner: string | null) => void;
  isRecentsStale: (owner: string | null) => boolean;
  isContactsStale: (owner: string | null) => boolean;
  clear: () => void;
}

const EMPTY = {
  owner: null,
  recents: NO_RECENTS,
  recentsFetchedAt: null,
  contactsFallback: NO_CONTACTS,
  contactsFetchedAt: null,
};

// MMKV is synchronous, so zustand hydrates before first paint — no flash of
// empty state, which is the whole point of persisting here.
const mmkvJSONStorage = {
  getItem: (name: string) => storage.getString(name) ?? null,
  setItem: (name: string, value: string) => storage.set(name, value),
  removeItem: (name: string) => storage.remove(name),
};

export const useCallDirectoryStore = create<CallDirectoryState>()(
  persist(
    (set, get) => ({
      ...EMPTY,

      // A list for another owner replaces everything held for the previous one.
      setRecents: (recents, owner) =>
        set(state =>
          state.owner === owner
            ? { recents, recentsFetchedAt: Date.now() }
            : { ...EMPTY, owner, recents, recentsFetchedAt: Date.now() },
        ),
      setContactsFallback: (users, owner) =>
        set(state =>
          state.owner === owner
            ? { contactsFallback: users, contactsFetchedAt: Date.now() }
            : { ...EMPTY, owner, contactsFallback: users, contactsFetchedAt: Date.now() },
        ),

      isRecentsStale: owner => {
        const state = get();
        if (state.owner !== owner) return true;
        const at = state.recentsFetchedAt;
        return at === null || Date.now() - at > DIRECTORY_STALE_MS;
      },
      isContactsStale: owner => {
        const state = get();
        if (state.owner !== owner) return true;
        const at = state.contactsFetchedAt;
        return at === null || Date.now() - at > DIRECTORY_STALE_MS;
      },

      clear: () => set({ ...EMPTY }),
    }),
    {
      name: 'call-directory',
      storage: createJSONStorage(() => mmkvJSONStorage),
      // Contacts is deliberately excluded — see the header.
      partialize: state => ({
        owner: state.owner,
        recents: state.recents,
        recentsFetchedAt: state.recentsFetchedAt,
      }),
    },
  ),
);

/** The recents for this owner (none when the cache belongs to someone else). */
export const selectRecents = (owner: string | null) => (state: CallDirectoryState) =>
  state.owner === owner ? state.recents : NO_RECENTS;

export const selectRecentsFetchedAt = (owner: string | null) => (state: CallDirectoryState) =>
  state.owner === owner ? state.recentsFetchedAt : null;

/** The API-fallback contacts for this owner. */
export const selectContactsFallback = (owner: string | null) => (state: CallDirectoryState) =>
  state.owner === owner ? state.contactsFallback : NO_CONTACTS;

let cleanupInstalled = false;

/** Empty the cache on sign-out and when the local data is cleared. Once, at app start. */
export function installCallDirectoryCleanup(): void {
  if (cleanupInstalled) return;
  cleanupInstalled = true;
  const clear = () => useCallDirectoryStore.getState().clear();
  sessionEvents.onSignedOut(clear);
  sessionEvents.onLocalDataCleared(clear);
}

export default useCallDirectoryStore;
