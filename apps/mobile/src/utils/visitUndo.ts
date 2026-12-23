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
//
// A single vital or lab result removed on the phone gets the same undo (Q108): its removal is
// the DELETE /api/patient/{id}/observations/{obsId} upload, whose `{ observation }` answer
// carries `removedAt`, and POST .../observations/{obsId}/restore brings it back. One store per
// kind: visitUndoStore and readingUndoStore.
import { RESTORE_WINDOW_MINUTES, observationRestoreDeadline, restoreDeadline } from '@firstline/shared/visits';
import { plural } from '@firstline/shared/i18n';

/** What was removed: a whole visit (Q95) or one reading (Q108). */
export type UndoKind = 'visit' | 'reading';

export type VisitUndoState =
  /** Removed on this phone; the removal hasn't reached the server yet. */
  | 'queued'
  /** The server has it: undo can be offered until `deadline`. */
  | 'ready'
  /** The restore request is on its way. */
  | 'restoring';

export interface VisitUndoEntry {
  /** The visit's or the reading's id. */
  id: string;
  kind: UndoKind;
  patientId: string;
  /** "the visit of Dec 13, 2026" / "the temperature reading of Dec 13, 2026" for the message. */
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
    text: plural(
      minutesLeft,
      {
        one: 'Removed {label}. You can undo this for # more minute.',
        other: 'Removed {label}. You can undo this for # more minutes.',
      },
      { label: entry.label },
    ),
    minutesLeft,
  };
}

const NOUN: Record<UndoKind, string> = { visit: 'visit', reading: 'reading' };

/**
 * The restore route's answer in plain words (null = it worked). `code` is the server's error
 * code, when it sent one: a reading whose visit was removed gets its own 409 message.
 */
export function restoreFailureMessage(
  status: number | 'network',
  kind: UndoKind = 'visit',
  code: string | null = null,
): string | null {
  const noun = NOUN[kind];
  if (status === 'network') return "Couldn't reach the server. Try again when the phone is online.";
  if (status >= 200 && status < 300) return null;
  if (status === 403) return `Only the person who removed this ${noun}, or an admin, can bring it back.`;
  // Same words as the web (apps/web/lib/visits/service.ts RESTORE_MESSAGES and
  // OBSERVATION_RESTORE_MESSAGES).
  if (status === 409) {
    if (kind === 'reading' && code === 'encounter_removed') {
      return "This reading's visit was removed, so the reading can't come back on its own.";
    }
    return `This ${noun} was removed more than ${RESTORE_WINDOW_MINUTES} minutes ago, so it can't be brought back. Add it again instead.`;
  }
  if (status === 404) return `This ${noun} is no longer on the server.`;
  if (status === 401) return 'Sign in again, then try once more.';
  return `Couldn't bring the ${noun} back (${status}). Try again.`;
}

/**
 * `removedAt` from the remove upload's answer, or null: `{ encounter }` for a visit (PATCH),
 * `{ observation }` for a reading (DELETE).
 */
export function removedAtFromResponse(body: unknown, kind: UndoKind = 'visit'): string | null {
  if (!body || typeof body !== 'object') return null;
  const row = (body as Record<string, unknown>)[kind === 'visit' ? 'encounter' : 'observation'];
  if (!row || typeof row !== 'object') return null;
  const v = (row as { removedAt?: unknown }).removedAt;
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null;
}

/** The restore route of a removed visit or reading, under the server's `/api`. */
export function restorePath(kind: UndoKind, patientId: string, id: string): string {
  return kind === 'visit'
    ? `/patient/${patientId}/encounters/${id}/restore`
    : `/patient/${patientId}/observations/${id}/restore`;
}

export interface RestoreDeps {
  fetchImpl: (
    url: string,
    init: { method: string; headers: Record<string, string> },
  ) => Promise<{ status: number; json?: () => Promise<unknown> }>;
  /** getApiUrl(): already ends in /api. */
  apiBase: string;
  token: string | null;
}

async function errorCode(res: { json?: () => Promise<unknown> }): Promise<string | null> {
  if (!res.json) return null;
  try {
    const body = (await res.json()) as { code?: unknown } | null;
    return body && typeof body.code === 'string' ? body.code : null;
  } catch {
    return null;
  }
}

export class VisitUndoStore {
  constructor(readonly kind: UndoKind = 'visit') {}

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

  get(id: string): VisitUndoEntry | undefined {
    return this.entries.get(id);
  }

  /** The phone wrote the removal (queued for upload). */
  removedLocally(id: string, patientId: string, label: string): void {
    this.set(
      { id, kind: this.kind, patientId, label, state: 'queued', removedAt: null, deadline: null, error: null },
      id,
    );
  }

  /** The connector sent the removal and the server took it. Without `removedAt`, no undo. */
  removalUploaded(id: string, removedAt: string | null): void {
    const cur = this.entries.get(id);
    if (!cur) return;
    const removed = removedAt ? { status: 'entered_in_error' as const, removedAt } : null;
    const deadline = !removed
      ? null
      : this.kind === 'visit'
        ? restoreDeadline(removed)
        : observationRestoreDeadline(removed);
    if (!deadline) {
      this.set(null, id);
      return;
    }
    this.set({ ...cur, state: 'ready', removedAt, deadline }, id);
  }

  /** The server refused the removal: the visit (or reading) comes back with the next sync. */
  removalRefused(id: string): void {
    if (this.entries.has(id)) this.set(null, id);
  }

  dismiss(id: string): void {
    if (this.entries.has(id)) this.set(null, id);
  }

  /** Bring the visit (or reading) back. Resolves null when it worked, else the message to show. */
  async restore(id: string, deps: RestoreDeps, now: Date = new Date()): Promise<string | null> {
    const cur = this.entries.get(id);
    if (!cur || cur.state !== 'ready') return null;
    if (!cur.deadline || Date.parse(cur.deadline) <= now.getTime()) {
      const msg = restoreFailureMessage(409, this.kind);
      this.set({ ...cur, error: msg }, id);
      return msg;
    }
    this.set({ ...cur, state: 'restoring', error: null }, id);
    let status: number | 'network';
    let code: string | null = null;
    try {
      const res = await deps.fetchImpl(
        `${deps.apiBase.replace(/\/+$/, '')}${restorePath(this.kind, cur.patientId, id)}`,
        { method: 'POST', headers: { Authorization: `Bearer ${deps.token ?? ''}`, Accept: 'application/json' } },
      );
      status = res.status;
      if (status === 409) code = await errorCode(res);
    } catch {
      status = 'network';
    }
    const msg = restoreFailureMessage(status, this.kind, code);
    if (msg === null) {
      // Back on the server; the visit and its readings (or the reading) return with the next sync.
      this.set(null, id);
      return null;
    }
    // A 403, 404 or 409 won't change on a retry: the offer goes (the caller shows the message).
    const final = status === 409 || status === 403 || status === 404;
    this.set({ ...cur, state: 'ready', deadline: final ? null : cur.deadline, error: msg }, id);
    return msg;
  }
}

/** The app's stores: the upload connector reports to them, the chart reads them. */
export const visitUndoStore = new VisitUndoStore('visit');
export const readingUndoStore = new VisitUndoStore('reading');
