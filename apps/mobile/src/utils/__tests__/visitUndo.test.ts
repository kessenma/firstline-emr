// Undo for a visit removed on the phone (Q95): waits for the upload, offers the undo online until
// restoreDeadline, calls the restore route, and says 403 and 409 in plain words.
import { RESTORE_WINDOW_MINUTES } from '@firstline/shared/visits';
import {
  VisitUndoStore,
  removedAtFromResponse,
  restoreFailureMessage,
  undoOffer,
  type RestoreDeps,
} from '../visitUndo';

const ENC = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PATIENT = '11111111-1111-4111-8111-111111111111';
const REMOVED_AT = '2026-12-13T15:00:00.000Z';
const at = (minutes: number) => new Date(Date.parse(REMOVED_AT) + minutes * 60000);

function deps(status: number | 'network') {
  const calls: { url: string; method: string; auth: string }[] = [];
  const d: RestoreDeps = {
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method, auth: init.headers.Authorization });
      if (status === 'network') throw new TypeError('Network request failed');
      return { status };
    },
    apiBase: 'http://server.test/api',
    token: 'token-1',
  };
  return { d, calls };
}

function removedStore() {
  const store = new VisitUndoStore();
  store.removedLocally(ENC, PATIENT, 'the visit of Dec 13, 2026');
  return store;
}

describe('the undo offer', () => {
  it('waits while the removal is still queued for upload', () => {
    const store = removedStore();
    const offer = undoOffer(store.get(ENC)!, at(1), true);
    expect(offer.kind).toBe('waiting');
  });

  it('offers undo online until restoreDeadline, with minutes left', () => {
    const store = removedStore();
    store.removalUploaded(ENC, REMOVED_AT);
    const entry = store.get(ENC)!;
    expect(entry.state).toBe('ready');
    expect(entry.deadline).toBe('2026-12-13T15:20:00.000Z');
    expect(undoOffer(entry, at(0), true)).toMatchObject({ kind: 'undo', minutesLeft: RESTORE_WINDOW_MINUTES });
    expect(undoOffer(entry, at(19.5), true)).toMatchObject({
      kind: 'undo',
      minutesLeft: 1,
      text: 'Removed the visit of Dec 13, 2026. You can undo this for 1 more minute.',
    });
    expect(undoOffer(entry, at(20), true)).toEqual({ kind: 'gone' });
  });

  it('never says more than the window, even when the phone clock is behind removedAt', () => {
    const store = removedStore();
    store.removalUploaded(ENC, REMOVED_AT);
    expect(undoOffer(store.get(ENC)!, at(-0.5), true)).toMatchObject({
      kind: 'undo',
      minutesLeft: RESTORE_WINDOW_MINUTES,
      text: `Removed the visit of Dec 13, 2026. You can undo this for ${RESTORE_WINDOW_MINUTES} more minutes.`,
    });
  });

  it('needs a connection to offer the button', () => {
    const store = removedStore();
    store.removalUploaded(ENC, REMOVED_AT);
    expect(undoOffer(store.get(ENC)!, at(5), false).kind).toBe('offline');
  });

  it('has no undo when the server gave no removedAt, or refused the removal', () => {
    const a = removedStore();
    a.removalUploaded(ENC, null);
    expect(a.get(ENC)).toBeUndefined();
    const b = removedStore();
    b.removalRefused(ENC);
    expect(b.getSnapshot()).toEqual([]);
  });

  it('tells subscribers about each change', () => {
    const store = removedStore();
    const listener = jest.fn();
    const off = store.subscribe(listener);
    store.removalUploaded(ENC, REMOVED_AT);
    store.dismiss(ENC);
    off();
    store.removedLocally(ENC, PATIENT, 'x');
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('restore', () => {
  it('POSTs the restore route and clears the offer when it works', async () => {
    const store = removedStore();
    store.removalUploaded(ENC, REMOVED_AT);
    const { d, calls } = deps(200);
    await expect(store.restore(ENC, d, at(3))).resolves.toBeNull();
    expect(calls).toEqual([
      {
        url: `http://server.test/api/patient/${PATIENT}/encounters/${ENC}/restore`,
        method: 'POST',
        auth: 'Bearer token-1',
      },
    ]);
    expect(store.get(ENC)).toBeUndefined();
  });

  it('does nothing while the removal is still queued', async () => {
    const store = removedStore();
    const { d, calls } = deps(200);
    await expect(store.restore(ENC, d, at(1))).resolves.toBeNull();
    expect(calls).toEqual([]);
    expect(store.get(ENC)?.state).toBe('queued');
  });

  it('maps 403 and 409 to plain words and stops offering', async () => {
    for (const status of [403, 409]) {
      const store = removedStore();
      store.removalUploaded(ENC, REMOVED_AT);
      const msg = await store.restore(ENC, deps(status).d, at(3));
      expect(msg).toBe(restoreFailureMessage(status));
      expect(undoOffer(store.get(ENC)!, at(3), true)).toEqual({ kind: 'gone' });
    }
    expect(restoreFailureMessage(403)).toBe('Only the person who removed this visit, or an admin, can bring it back.');
    expect(restoreFailureMessage(409)).toBe(
      "This visit was removed more than 20 minutes ago, so it can't be brought back. Add it again instead.",
    );
  });

  it('keeps the offer after a network error, and says why', async () => {
    const store = removedStore();
    store.removalUploaded(ENC, REMOVED_AT);
    const msg = await store.restore(ENC, deps('network').d, at(3));
    expect(msg).toMatch(/Couldn't reach the server/);
    expect(undoOffer(store.get(ENC)!, at(3), true).kind).toBe('undo');
  });

  it("doesn't call the server after the deadline", async () => {
    const store = removedStore();
    store.removalUploaded(ENC, REMOVED_AT);
    const { d, calls } = deps(200);
    await expect(store.restore(ENC, d, at(21))).resolves.toBe(restoreFailureMessage(409));
    expect(calls).toEqual([]);
  });
});

describe('removedAtFromResponse', () => {
  it("reads the remove PATCH's answer", () => {
    expect(removedAtFromResponse({ encounter: { removedAt: REMOVED_AT } })).toBe(REMOVED_AT);
    expect(removedAtFromResponse({ encounter: { removedAt: null } })).toBeNull();
    expect(removedAtFromResponse({ encounter: { removedAt: 'soon' } })).toBeNull();
    expect(removedAtFromResponse(null)).toBeNull();
    expect(removedAtFromResponse({})).toBeNull();
  });
});
