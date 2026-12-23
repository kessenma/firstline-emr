// The web call directory's cache belongs to one person (edge audit ST-13). No browser here:
// zustand's persist runs without localStorage and the store works in memory.
import { beforeEach, describe, expect, test } from "bun:test";
import {
  clearCallDirectoryCache,
  selectContacts,
  selectRecents,
  selectRecentsFetchedAt,
  useCallDirectoryStore,
} from "./useCallDirectoryStore";

const recent = { id: "call-1" } as never;
const colleague = { id: "user-9", firstName: "Sami" } as never;

beforeEach(() => {
  useCallDirectoryStore.getState().clear();
});

describe("useCallDirectoryStore", () => {
  test("shows another person nothing from the previous person's cache", () => {
    const store = useCallDirectoryStore.getState();
    store.setRecents([recent], "doc-a");
    store.setContacts([colleague], "doc-a");

    const state = useCallDirectoryStore.getState();
    expect(selectRecents("doc-a")(state)).toEqual([recent]);
    expect(selectRecents("doc-b")(state)).toEqual([]);
    expect(selectRecentsFetchedAt("doc-b")(state)).toBeNull();
    expect(selectContacts("doc-b")(state)).toEqual([]);
    expect(selectRecents(null)(state)).toEqual([]);
  });

  test("counts someone else's cache as stale, so the dialog fetches its own", () => {
    useCallDirectoryStore.getState().setRecents([recent], "doc-a");
    const state = useCallDirectoryStore.getState();
    expect(state.isRecentsStale("doc-a")).toBe(false);
    expect(state.isRecentsStale("doc-b")).toBe(true);
    expect(state.isContactsStale("doc-b")).toBe(true);
  });

  test("replaces everything when another person's list arrives", () => {
    const store = useCallDirectoryStore.getState();
    store.setRecents([recent], "doc-a");
    store.setContacts([colleague], "doc-a");
    store.setRecents([], "doc-b");

    const state = useCallDirectoryStore.getState();
    expect(state.owner).toBe("doc-b");
    expect(state.contacts).toEqual([]);
    expect(selectRecents("doc-a")(state)).toEqual([]);
  });

  test("is emptied on sign-out", () => {
    useCallDirectoryStore.getState().setRecents([recent], "doc-a");
    clearCallDirectoryCache();
    const state = useCallDirectoryStore.getState();
    expect(state.owner).toBeNull();
    expect(state.recents).toEqual([]);
    expect(state.recentsFetchedAt).toBeNull();
  });
});
