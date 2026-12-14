// apps/mobile/src/utils/visitUndo.ts
// Undo for a visit removed on the phone (Q95, Kyle: "an undo with a short timer, about 20
// minutes"). Removing is a local write (status entered_in_error) that the connector uploads as
// PATCH /api/patient/{id}/encounters/{encId}; the server's answer carries `removedAt`, and the
// undo is offered until restoreDeadline(row) (@firstline/shared/visits), while online, with
// POST /api/patient/{id}/encounters/{encId}/restore. While the removal is still queued for
// upload there is nothing on the server to restore yet, so the undo waits for it.
//
// A small external store (subscribe/getSnapshot) shared by the upload connector and the chart.
// Kept in memory: the window is short, and a restart while it runs only loses the button (the
// web's chart offers the same undo). No React and no native modules; tested in
// __tests__/visitUndo.test.ts.
import { RESTORE_WINDOW_MINUTES, restoreDeadline } from '@firstline/shared/visits';

export type VisitUndoState =
  /** Removed on this phone; the removal hasn't reached the server yet. */
  | 'queued'
  /** The server has it: undo can be offered until `deadline`. */
  | 'ready'
  /** The restore request is on its way. */
  | 'restoring';

export interface VisitUndoEntry {
  encounterId: string;
  patientId: string;
  /** "the visit of Dec 13, 2026" for the message. */
  label: string;
  state: VisitUndoState;
  /** ISO, from the server's answer; null while queued (or from a server that doesn't say). */
  removedAt: string | null;
  deadline: string | null;
  /** The last restore failure, in plain words. */
  error: string | null;
}

/** What the chart shows for one removed visit. */
export type UndoOffer =
  | { kind: 'waiting'; text: string }
  | { kind: 'offline'; text: string }
  | { kind: 'undo'; text: string; minutesLeft: number }
  | { kind: 'restoring'; text: string }
  | { kind: 'gone' };

export function undoOffer(entry: VisitUndoEntry, now: Date, online: boolean): UndoOffer {
  if (entry.state === 'queued') {
    return { kind: 'waiting', text: `Removed ${entry.label}. Undo is offered once the removal reaches the server.` };
  }
  if (!entry.deadline) return { kind: 'gone' };
  const left = Date.parse(entry.deadline) - now.getTime();
  if (!Number.isFinite(left) || left <= 0) return { kind: 'gone' };
  if (entry.state === 'restoring') return { kind: 'restoring', text: `Bringing back ${entry.label}…` };
  if (!online) return { kind: 'offline', text: `Removed ${entry.label}. Undo needs a connection.` };
  // Capped at the window: a clock read a few seconds before the server's removedAt (or a phone
  // clock behind the server's) would otherwise say one minute more than the window.
  const minutesLeft = Math.min(RESTORE_WINDOW_MINUTES, Math.max(1, Math.ceil(left / 60000)));
  return {
    kind: 'undo',
    text: `Removed ${entry.label}. You can undo this for ${minutesLeft} more minute${minutesLeft === 1 ? '' : 's'}.`,
    minutesLeft,
  };
}

/** The restore route's answer in plain words (null = it worked). */
export function restoreFailureMessage(status: number | 'network'): string | null {
  if (status === 'network') return "Couldn't reach the server. Try again when the phone is online.";
  if (status >= 200 && status < 300) return null;
  if (status === 403) return 'Only the person who removed this visit, or an admin, can bring it back.';
  // Same words as the web (apps/web/lib/visits/service.ts RESTORE_MESSAGES).
  if (status === 409) {
    return `This visit was removed more than ${RESTORE_WINDOW_MINUTES} minutes ago, so it can't be brought back. Add it again instead.`;
  }
  if (status === 404) return 'This visit is no longer on the server.';
  if (status === 401) return 'Sign in again, then try once more.';
  return `Couldn't bring the visit back (${status}). Try again.`;
}

/** `removedAt` from the remove PATCH's `{ encounter }` answer, or null. */
export function removedAtFromResponse(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const enc = (body as { encounter?: unknown }).encounter;
  if (!enc || typeof enc !== 'object') return null;
  const v = (enc as { removedAt?: unknown }).removedAt;
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null;
}

export interface RestoreDeps {
  fetchImpl: (url: string, init: { method: string; headers: Record<string, string> }) => Promise<{ status: number }>;
  /** getApiUrl(): already ends in /api. */
  apiBase: string;
  token: string | null;
}

export class VisitUndoStore {
  private entries = new Map<string, VisitUndoEntry>();
  private snapshot: VisitUndoEntry[] = [];
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): VisitUndoEntry[] => this.snapshot;

  private set(entry: VisitUndoEntry | null, id: string): void {
    if (entry) this.entries.set(id, entry);
    else this.entries.delete(id);
    this.snapshot = [...this.entries.values()];
    for (const l of this.listeners) l();
  }

  get(encounterId: string): VisitUndoEntry | undefined {
    return this.entries.get(encounterId);
  }

  /** The phone wrote the removal (queued for upload). */
  removedLocally(encounterId: string, patientId: string, label: string): void {
    this.set(
      { encounterId, patientId, label, state: 'queued', removedAt: null, deadline: null, error: null },
      encounterId,
    );
  }

  /** The connector sent the removal and the server took it. Without `removedAt`, no undo. */
  removalUploaded(encounterId: string, removedAt: string | null): void {
    const cur = this.entries.get(encounterId);
    if (!cur) return;
    const deadline = removedAt ? restoreDeadline({ status: 'entered_in_error', removedAt }) : null;
    if (!deadline) {
      this.set(null, encounterId);
      return;
    }
    this.set({ ...cur, state: 'ready', removedAt, deadline }, encounterId);
  }

  /** The server refused the removal: the visit comes back with the next sync. */
  removalRefused(encounterId: string): void {
    if (this.entries.has(encounterId)) this.set(null, encounterId);
  }

  dismiss(encounterId: string): void {
    if (this.entries.has(encounterId)) this.set(null, encounterId);
  }

  /** Bring the visit back. Resolves null when it worked, else the message to show. */
  async restore(encounterId: string, deps: RestoreDeps, now: Date = new Date()): Promise<string | null> {
    const cur = this.entries.get(encounterId);
    if (!cur || cur.state !== 'ready') return null;
    if (!cur.deadline || Date.parse(cur.deadline) <= now.getTime()) {
      const msg = restoreFailureMessage(409);
      this.set({ ...cur, error: msg }, encounterId);
      return msg;
    }
    this.set({ ...cur, state: 'restoring', error: null }, encounterId);
    let status: number | 'network';
    try {
      const res = await deps.fetchImpl(
        `${deps.apiBase.replace(/\/+$/, '')}/patient/${cur.patientId}/encounters/${encounterId}/restore`,
        { method: 'POST', headers: { Authorization: `Bearer ${deps.token ?? ''}`, Accept: 'application/json' } },
      );
      status = res.status;
    } catch {
      status = 'network';
    }
    const msg = restoreFailureMessage(status);
    if (msg === null) {
      // Back on the server; the visit and its readings return with the next sync.
      this.set(null, encounterId);
      return null;
    }
    // A 403, 404 or 409 won't change on a retry: the offer goes (the caller shows the message).
    const final = status === 409 || status === 403 || status === 404;
    this.set({ ...cur, state: 'ready', deadline: final ? null : cur.deadline, error: msg }, encounterId);
    return msg;
  }
}

/** The app's one store: the upload connector reports to it, the chart reads it. */
export const visitUndoStore = new VisitUndoStore();
