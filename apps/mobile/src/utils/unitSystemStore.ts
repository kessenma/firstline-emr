// apps/mobile/src/utils/unitSystemStore.ts
// The signed-in person's units for heights, weights and temperatures on the phone (Q74):
// `user_settings.unit_system`, metric until they pick otherwise. Same setting as the web's
// profile page, so a change on one shows on the other.
//
// Offline-friendly: a change is kept on the phone (MMKV, per user) and shown at once, then sent
// with PATCH /api/user-settings/{userId}. Without a connection it stays pending and is sent again
// on the next try (hook mount, app foreground, next change). The synced user_settings row is the
// source of truth once the server has the change; until then the pending value wins, so the
// setting doesn't flip back while the row catches up.
//
// No React, no native modules: storage, fetch and the session come in as deps, so it is tested
// in __tests__/unitSystemStore.test.ts. The app's instance lives in hooks/useUnitSystem.ts.
import { isUnitSystem, unitSystemOr, type UnitSystem } from '@firstline/shared/visits';

/** A change made on this phone that the synced row doesn't show yet. */
export interface PendingUnitChange {
  value: UnitSystem;
  /** True once the server accepted (or refused) it: nothing left to send. */
  sent: boolean;
  /** When it was made or sent (ms). */
  at: number;
}

/**
 * How long a sent change wins over a synced row that still shows something else. Normally the
 * row catches up within seconds; a row that still differs after this was changed elsewhere
 * since (the web), and that later change wins.
 */
export const PENDING_SENT_TTL_MS = 10 * 60 * 1000;

export function parsePendingUnitChange(raw: string | null | undefined): PendingUnitChange | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || !isUnitSystem(o.value) || typeof o.at !== 'number') return null;
    return { value: o.value, sent: o.sent === true, at: o.at };
  } catch {
    return null;
  }
}

/** What this phone shows: a pending change, else the synced row, else the last value seen. */
export function effectiveUnitSystem(state: {
  pending: PendingUnitChange | null;
  synced: unknown;
  cached: unknown;
}): UnitSystem {
  if (state.pending) return state.pending.value;
  if (isUnitSystem(state.synced)) return state.synced;
  return unitSystemOr(state.cached);
}

/**
 * The pending change to keep once the synced row reads `synced`: an unsent one stays (it still
 * has to reach the server); a sent one goes when the row shows it, or when it is older than
 * PENDING_SENT_TTL_MS (the row was changed elsewhere since, or the server has no such column:
 * the choice then lives on as the cached value).
 */
export function reconcilePendingUnitChange(
  pending: PendingUnitChange | null,
  synced: unknown,
  now: number,
): PendingUnitChange | null {
  if (!pending) return null;
  if (!pending.sent) return pending;
  if (synced === pending.value) return null;
  if (now - pending.at > PENDING_SENT_TTL_MS) return null;
  return pending;
}

/** The PATCH body the user-settings route takes. */
export function unitSettingsBody(value: UnitSystem): { settings: { unitSystem: UnitSystem } } {
  return { settings: { unitSystem: value } };
}

export interface KeyValueStorage {
  getString: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
  remove: (key: string) => void;
}

export interface UnitSystemStoreDeps {
  storage: KeyValueStorage;
  getUserId: () => string | null;
  getToken: () => Promise<string | null>;
  /** `<getApiUrl()>/user-settings/<id>`. */
  settingsUrl: (userId: string) => string;
  fetchImpl: (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string },
  ) => Promise<{ ok: boolean; status: number }>;
  now?: () => number;
}

const cachedKey = (userId: string) => `unit_system:${userId}`;
const pendingKey = (userId: string) => `unit_system_pending:${userId}`;

export class UnitSystemStore {
  private listeners = new Set<() => void>();
  private synced = new Map<string, unknown>();
  private flushing: Promise<boolean> | null = null;

  constructor(private deps: UnitSystemStoreDeps) {}

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  private readPending(userId: string): PendingUnitChange | null {
    return parsePendingUnitChange(this.deps.storage.getString(pendingKey(userId)));
  }

  private writePending(userId: string, pending: PendingUnitChange | null): void {
    if (pending) this.deps.storage.set(pendingKey(userId), JSON.stringify(pending));
    else this.deps.storage.remove(pendingKey(userId));
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The current user's units (metric when signed out). Stable between changes. */
  getSnapshot = (): UnitSystem => {
    const userId = this.deps.getUserId();
    if (!userId) return 'metric';
    return effectiveUnitSystem({
      pending: this.readPending(userId),
      synced: this.synced.get(userId),
      cached: this.deps.storage.getString(cachedKey(userId)),
    });
  };

  /** The user's synced user_settings.unit_system (undefined while there's no row). */
  observeSynced(userId: string, value: unknown): void {
    const before = this.getSnapshot();
    this.synced.set(userId, value);
    const pending = this.readPending(userId);
    const kept = reconcilePendingUnitChange(pending, value, this.now());
    if (kept !== pending) this.writePending(userId, kept);
    if (!kept && isUnitSystem(value)) this.deps.storage.set(cachedKey(userId), value);
    if (this.getSnapshot() !== before) this.emit();
  }

  /** Pick units: shown at once, kept on the phone, sent when the server can be reached. */
  async set(value: UnitSystem): Promise<boolean> {
    const userId = this.deps.getUserId();
    if (!userId) return false;
    this.deps.storage.set(cachedKey(userId), value);
    const synced = this.synced.get(userId);
    // Back to what the server already has: nothing to send.
    this.writePending(userId, synced === value ? null : { value, sent: false, at: this.now() });
    this.emit();
    return this.flush();
  }

  /**
   * Send an unsent change. True when nothing is left to send. A 4xx (an older server, or a
   * refused value) isn't retried: the choice then stays on this phone only.
   */
  flush(): Promise<boolean> {
    if (this.flushing) return this.flushing;
    this.flushing = this.doFlush().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async doFlush(): Promise<boolean> {
    const userId = this.deps.getUserId();
    if (!userId) return true;
    const pending = this.readPending(userId);
    if (!pending || pending.sent) return true;
    const token = await this.deps.getToken().catch(() => null);
    if (!token) return false;
    try {
      const res = await this.deps.fetchImpl(this.deps.settingsUrl(userId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(unitSettingsBody(pending.value)),
      });
      if (!res.ok && res.status >= 500) return false;
    } catch {
      return false;
    }
    // Changed again while the request ran: leave the newer change to its own flush.
    const current = this.readPending(userId);
    if (!current || current.value !== pending.value || current.at !== pending.at) return false;
    const sent: PendingUnitChange = { value: pending.value, sent: true, at: this.now() };
    const kept = reconcilePendingUnitChange(sent, this.synced.get(userId), this.now());
    this.writePending(userId, kept);
    return true;
  }
}
