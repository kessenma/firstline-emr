// The call directory's cache belongs to one person on one server (edge audit ST-13).
import {
  callDirectoryOwner,
  installCallDirectoryCleanup,
  selectContactsFallback,
  selectRecents,
  useCallDirectoryStore,
} from '../useCallDirectoryStore';
import { sessionEvents } from '../../services/sessionEvents';

jest.mock('../../utils/mmkv', () => {
  const memory = new Map<string, string>();
  return {
    storage: {
      getString: (key: string) => memory.get(key),
      set: (key: string, value: string) => memory.set(key, value),
      remove: (key: string) => memory.delete(key),
    },
    __memory: memory,
  };
});

const doctorA = callDirectoryOwner('https://emr.example.org', 'doc-a');
const doctorB = callDirectoryOwner('https://emr.example.org', 'doc-b');
const doctorAElsewhere = callDirectoryOwner('https://other.example.org', 'doc-a');

const recent = { id: 'call-1' } as any;
const colleague = { id: 'user-9', firstName: 'Sami' } as any;

beforeEach(() => {
  useCallDirectoryStore.getState().clear();
});

describe('callDirectoryOwner', () => {
  it('is one person on one server', () => {
    expect(doctorA).not.toBe(doctorB);
    expect(doctorA).not.toBe(doctorAElsewhere);
    expect(callDirectoryOwner('https://EMR.example.org/', 'doc-a')).toBe(doctorA);
  });

  it('is nobody while signed out', () => {
    expect(callDirectoryOwner('https://emr.example.org', null)).toBeNull();
    expect(callDirectoryOwner(null, 'doc-a')).toBeNull();
  });
});

describe('useCallDirectoryStore', () => {
  it("shows another person nothing from the previous person's cache", () => {
    const store = useCallDirectoryStore.getState();
    store.setRecents([recent], doctorA);
    store.setContactsFallback([colleague], doctorA);

    const state = useCallDirectoryStore.getState();
    expect(selectRecents(doctorA)(state)).toEqual([recent]);
    expect(selectRecents(doctorB)(state)).toEqual([]);
    expect(selectContactsFallback(doctorB)(state)).toEqual([]);
    expect(selectRecents(doctorAElsewhere)(state)).toEqual([]);
  });

  it('counts a cache of someone else as stale, so the sheet fetches its own', () => {
    useCallDirectoryStore.getState().setRecents([recent], doctorA);
    const state = useCallDirectoryStore.getState();
    expect(state.isRecentsStale(doctorA)).toBe(false);
    expect(state.isRecentsStale(doctorB)).toBe(true);
    expect(state.isContactsStale(doctorB)).toBe(true);
  });

  it("replaces everything when another person's list arrives", () => {
    const store = useCallDirectoryStore.getState();
    store.setRecents([recent], doctorA);
    store.setContactsFallback([colleague], doctorA);
    store.setRecents([], doctorB);

    const state = useCallDirectoryStore.getState();
    expect(state.owner).toBe(doctorB);
    expect(state.contactsFallback).toEqual([]);
    expect(selectRecents(doctorA)(state)).toEqual([]);
  });

  it('persists the owner with the recents', () => {
    useCallDirectoryStore.getState().setRecents([recent], doctorA);
    const memory: Map<string, string> = jest.requireMock('../../utils/mmkv').__memory;
    const persisted = JSON.parse(memory.get('call-directory') ?? '{}');
    expect(persisted.state.owner).toBe(doctorA);
    expect(persisted.state.contactsFallback).toBeUndefined();
  });

  it('is emptied on sign-out and when the local data is cleared', () => {
    installCallDirectoryCleanup();
    useCallDirectoryStore.getState().setRecents([recent], doctorA);
    sessionEvents.emitSignedOut();
    expect(useCallDirectoryStore.getState().recents).toEqual([]);
    expect(useCallDirectoryStore.getState().owner).toBeNull();

    useCallDirectoryStore.getState().setContactsFallback([colleague], doctorA);
    sessionEvents.emitLocalDataCleared();
    expect(useCallDirectoryStore.getState().contactsFallback).toEqual([]);
  });
});
