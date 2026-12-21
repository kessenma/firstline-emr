// apps/web/stores/useCallDirectoryStore.ts
//
// Caches the call directory so reopening the dialog doesn't start from a
// spinner.
//
// Mirrors apps/mobile/src/stores/useCallDirectoryStore.ts — same state shape,
// same staleness window. Only the storage adapter differs (localStorage here,
// MMKV on mobile), matching how useLanguageStore/useThemeStore already split.
//
// Both recents and contacts are persisted here. Unlike mobile there is no
// PowerSync store of record on web, so the directory list has no other home.
//
// The cache belongs to one person (`owner`, the signed-in user's id; localStorage
// is already per server address). Another person on the same browser reads
// nothing from it and fetches their own, and it is emptied on sign-out
// (clearCallDirectoryCache, called before signOut). Edge audit ST-13.

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { CallRecent, DirectoryUser } from "@firstline/shared/calls";

/**
 * How long cached data is served without revalidating. Short, because a
 * colleague coming online mid-shift should show up quickly — this exists to
 * kill the spinner, not to avoid the network.
 */
export const DIRECTORY_STALE_MS = 60_000;

const NO_RECENTS: CallRecent[] = [];
const NO_CONTACTS: DirectoryUser[] = [];

interface CallDirectoryState {
  /** Whose cache this is: the signed-in user's id. */
  owner: string | null;
  recents: CallRecent[];
  recentsFetchedAt: number | null;
  contacts: DirectoryUser[];
  contactsFetchedAt: number | null;

  setRecents: (recents: CallRecent[], owner: string | null) => void;
  setContacts: (users: DirectoryUser[], owner: string | null) => void;
  isRecentsStale: (owner: string | null) => boolean;
  isContactsStale: (owner: string | null) => boolean;
  clear: () => void;
}

const EMPTY = {
  owner: null,
  recents: NO_RECENTS,
  recentsFetchedAt: null,
  contacts: NO_CONTACTS,
  contactsFetchedAt: null,
};

const isStale = (at: number | null) => at === null || Date.now() - at > DIRECTORY_STALE_MS;

export const useCallDirectoryStore = create<CallDirectoryState>()(
  persist(
    (set, get) => ({
      ...EMPTY,

      // A list for another owner replaces everything held for the previous one.
      setRecents: (recents, owner) =>
        set((state) =>
          state.owner === owner
            ? { recents, recentsFetchedAt: Date.now() }
            : { ...EMPTY, owner, recents, recentsFetchedAt: Date.now() },
        ),
      setContacts: (contacts, owner) =>
        set((state) =>
          state.owner === owner
            ? { contacts, contactsFetchedAt: Date.now() }
            : { ...EMPTY, owner, contacts, contactsFetchedAt: Date.now() },
        ),

      isRecentsStale: (owner) => {
        const state = get();
        return state.owner !== owner || isStale(state.recentsFetchedAt);
      },
      isContactsStale: (owner) => {
        const state = get();
        return state.owner !== owner || isStale(state.contactsFetchedAt);
      },

      clear: () => set({ ...EMPTY }),
    }),
    {
      name: "call-directory",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

/** The recents for this owner (none when the cache belongs to someone else). */
export const selectRecents = (owner: string | null) => (state: CallDirectoryState) =>
  state.owner === owner ? state.recents : NO_RECENTS;

export const selectRecentsFetchedAt = (owner: string | null) => (state: CallDirectoryState) =>
  state.owner === owner ? state.recentsFetchedAt : null;

/** The cached first contacts page for this owner. */
export const selectContacts = (owner: string | null) => (state: CallDirectoryState) =>
  state.owner === owner ? state.contacts : NO_CONTACTS;

/** Empty the cache, in memory and in localStorage. Call before signing out. */
export function clearCallDirectoryCache(): void {
  useCallDirectoryStore.getState().clear();
  try {
    useCallDirectoryStore.persist.clearStorage();
  } catch {
    // No localStorage (server render, private mode): nothing persisted to remove.
  }
}

export default useCallDirectoryStore;
