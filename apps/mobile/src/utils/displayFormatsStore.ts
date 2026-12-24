// apps/mobile/src/utils/displayFormatsStore.ts
// The signed-in person's display formats on the phone (docs/features/languages README D21):
// `user_settings.number_format`, `date_format`, `time_format`. Same settings as the web's
// profile page. Kept like the units (utils/unitSystemStore.ts): a change is kept on the phone
// (MMKV, per user) and shown at once, then sent with PATCH /api/user-settings/{userId}; offline
// it stays pending and is sent on the next try. The synced row wins once it shows the change,
// or once a sent change is older than PENDING_SENT_TTL_MS (changed elsewhere since).
//
// No React, no native modules: tested in __tests__/displayFormatsStore.test.ts. The app's
// instance lives in hooks/useDisplayFormats.ts.
import {
  formatsOr,
  isDateFormat,
  isNumberFormat,
  isTimeFormat,
  type DateFormat,
  type NumberFormat,
  type TimeFormat,
} from '@firstline/shared/i18n';
import { PENDING_SENT_TTL_MS, type KeyValueStorage } from './unitSystemStore';

export interface PhoneFormats {
  number: NumberFormat;
  date: DateFormat;
  time: TimeFormat;
}

type Part = keyof PhoneFormats;
const PARTS: readonly Part[] = ['number', 'date', 'time'];
const COLUMN: Record<Part, string> = { number: 'number_format', date: 'date_format', time: 'time_format' };
const FIELD: Record<Part, string> = { number: 'numberFormat', date: 'dateFormat', time: 'timeFormat' };
const VALID: Record<Part, (v: unknown) => boolean> = { number: isNumberFormat, date: isDateFormat, time: isTimeFormat };

interface Pending {
  value: string;
  sent: boolean;
  at: number;
}

function parsePending(part: Part, raw: string | undefined): Pending | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || !VALID[part](o.value) || typeof o.at !== 'number') return null;
    return { value: o.value as string, sent: o.sent === true, at: o.at };
  } catch {
    return null;
  }
}

/** The PATCH body the user-settings route takes, with only the parts given. */
export function formatsSettingsBody(change: Partial<PhoneFormats>): { settings: Record<string, string> } {
  const settings: Record<string, string> = {};
  for (const part of PARTS) {
    const v = change[part];
    if (v !== undefined) settings[FIELD[part]] = v;
  }
  return { settings };
}

export interface DisplayFormatsStoreDeps {
  storage: KeyValueStorage;
  getUserId: () => string | null;
  getToken: () => Promise<string | null>;
  settingsUrl: (userId: string) => string;
  fetchImpl: (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string },
  ) => Promise<{ ok: boolean; status: number }>;
  now?: () => number;
}

const cachedKey = (part: Part, userId: string) => `${COLUMN[part]}:${userId}`;
const pendingKey = (part: Part, userId: string) => `${COLUMN[part]}_pending:${userId}`;

export class DisplayFormatsStore {
  private listeners = new Set<() => void>();
  private synced = new Map<string, Record<string, unknown>>();
  private flushing: Promise<boolean> | null = null;
  private last: PhoneFormats = { number: 'point', date: 'month', time: '24h' };

  constructor(private deps: DisplayFormatsStoreDeps) {}

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  private readPending(part: Part, userId: string): Pending | null {
    return parsePending(part, this.deps.storage.getString(pendingKey(part, userId)));
  }

  private writePending(part: Part, userId: string, p: Pending | null): void {
    if (p) this.deps.storage.set(pendingKey(part, userId), JSON.stringify(p));
    else this.deps.storage.remove(pendingKey(part, userId));
  }

  private keepOrDrop(p: Pending | null, synced: unknown): Pending | null {
    if (!p) return null;
    if (!p.sent) return p;
    if (synced === p.value) return null;
    if (this.now() - p.at > PENDING_SENT_TTL_MS) return null;
    return p;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The current user's formats (the defaults when signed out). Stable between changes. */
  getSnapshot = (): PhoneFormats => {
    const userId = this.deps.getUserId();
    const raw: Record<Part, unknown> = { number: undefined, date: undefined, time: undefined };
    if (userId) {
      const row = this.synced.get(userId);
      for (const part of PARTS) {
        const pending = this.readPending(part, userId);
        const fromRow = row?.[COLUMN[part]];
        raw[part] = pending
          ? pending.value
          : row && VALID[part](fromRow)
            ? fromRow
            : row && fromRow != null
              ? undefined
              : this.deps.storage.getString(cachedKey(part, userId));
      }
    }
    const f = formatsOr(raw);
    const next: PhoneFormats = { number: f.number, date: f.date, time: f.time };
    if (next.number !== this.last.number || next.date !== this.last.date || next.time !== this.last.time) {
      this.last = next;
    }
    return this.last;
  };

  /** The user's synced user_settings row (its number_format, date_format, time_format). */
  observeSynced(userId: string, row: Record<string, unknown>): void {
    const before = this.getSnapshot();
    this.synced.set(userId, row);
    for (const part of PARTS) {
      const value = row[COLUMN[part]];
      const pending = this.readPending(part, userId);
      const kept = this.keepOrDrop(pending, value);
      if (kept !== pending) this.writePending(part, userId, kept);
      if (!kept && VALID[part](value)) this.deps.storage.set(cachedKey(part, userId), value as string);
    }
    if (this.getSnapshot() !== before) this.emit();
  }

  /** Choose formats: shown at once, kept on the phone, sent when the server can be reached. */
  async set(change: Partial<PhoneFormats>): Promise<boolean> {
    const userId = this.deps.getUserId();
    if (!userId) return false;
    const row = this.synced.get(userId);
    for (const part of PARTS) {
      const value = change[part];
      if (value === undefined || !VALID[part](value)) continue;
      this.deps.storage.set(cachedKey(part, userId), value);
      // Back to what the server already has: nothing to send.
      this.writePending(part, userId, row?.[COLUMN[part]] === value ? null : { value, sent: false, at: this.now() });
    }
    this.getSnapshot();
    this.emit();
    return this.flush();
  }

  /** Send unsent changes. True when nothing is left to send. A 4xx is not retried. */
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
    const unsent: Partial<Record<Part, Pending>> = {};
    for (const part of PARTS) {
      const p = this.readPending(part, userId);
      if (p && !p.sent) unsent[part] = p;
    }
    const parts = PARTS.filter((part) => unsent[part]);
    if (parts.length === 0) return true;
    const token = await this.deps.getToken().catch(() => null);
    if (!token) return false;
    const change: Partial<Record<Part, string>> = {};
    for (const part of parts) change[part] = unsent[part]!.value;
    try {
      const res = await this.deps.fetchImpl(this.deps.settingsUrl(userId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(formatsSettingsBody(change as Partial<PhoneFormats>)),
      });
      if (!res.ok && res.status >= 500) return false;
    } catch {
      return false;
    }
    let all = true;
    const row = this.synced.get(userId);
    for (const part of parts) {
      const was = unsent[part]!;
      const current = this.readPending(part, userId);
      // Changed again while the request ran: leave the newer change to its own flush.
      if (!current || current.value !== was.value || current.at !== was.at) {
        all = false;
        continue;
      }
      this.writePending(part, userId, this.keepOrDrop({ value: was.value, sent: true, at: this.now() }, row?.[COLUMN[part]]));
    }
    return all;
  }
}
