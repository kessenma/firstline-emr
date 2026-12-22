// @firstline/shared/user — the profile log as people read it (web profile and phone Profile).
//
// GET /api/user-profile-logs/{userId}?limit=&cursor= answers the newest entries first, a page
// at a time: `{ logs, nextCursor }`. A person reads their own log; an admin reads anyone's.
// Both clients turn an entry into lines with profileLogLines, so they say the same thing.

import {
  describeGatedValue,
  isAdminGatedField,
  profileLogFieldLabel,
  specialtyList,
  type ProfileLogChange,
} from './profileChanges';
import { DENIAL_RESTORE_DAYS, MEMBERSHIP_LOG_FIELDS } from './accountDenial';
import { isProviderKindProfileField } from './providerKinds';

/** Entries per page on both clients. */
export const PROFILE_LOG_PAGE_SIZE = 20;
/** Most entries one page may ask for. */
export const PROFILE_LOG_MAX_LIMIT = 100;

/** One entry as GET /api/user-profile-logs/{userId} answers it. */
export interface ProfileLogEntry {
  id: string;
  userId: string;
  changedBy: string;
  /** "First Last" of whoever made the change, when known. */
  changedByName?: string | null;
  changedAt: string | Date;
  changes: ProfileLogChange[];
  isAdminAction: boolean;
}

export interface ProfileLogPage {
  logs: ProfileLogEntry[];
  /** Pass back as `cursor` for the next (older) page; null at the end. */
  nextCursor: string | null;
}

/** The route for one page, under the API base (`getApiUrl()` already ends in /api). */
export function profileLogPath(userId: string, cursor?: string | null, limit = PROFILE_LOG_PAGE_SIZE): string {
  const query = [`limit=${limit}`];
  if (cursor) query.push(`cursor=${encodeURIComponent(cursor)}`);
  return `/user-profile-logs/${encodeURIComponent(userId)}?${query.join('&')}`;
}

/** The limit a request asked for, kept between 1 and PROFILE_LOG_MAX_LIMIT. */
export function profileLogLimit(raw: string | null | undefined): number {
  const n = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n) || n < 1) return PROFILE_LOG_PAGE_SIZE;
  return Math.min(n, PROFILE_LOG_MAX_LIMIT);
}

/** Add an older page to what is shown, dropping entries already there. */
export function appendLogPage(shown: readonly ProfileLogEntry[], page: ProfileLogPage): ProfileLogEntry[] {
  const seen = new Set(shown.map((e) => e.id));
  return [...shown, ...page.logs.filter((e) => !seen.has(e.id))];
}

/** Read a page answer defensively (older servers answer `{ logs, pagination }`). */
export function parseLogPage(body: unknown): ProfileLogPage {
  const b = (body ?? {}) as { logs?: unknown; nextCursor?: unknown };
  const logs = Array.isArray(b.logs) ? (b.logs as ProfileLogEntry[]) : [];
  return {
    logs: logs.map((l) => ({ ...l, changes: Array.isArray(l.changes) ? l.changes : [] })),
    nextCursor: typeof b.nextCursor === 'string' && b.nextCursor ? b.nextCursor : null,
  };
}

// ─── Lines ──────────────────────────────────────────────────────────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T|$)/;

/** A logged value as people read it. */
export function describeLogValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'None';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string' && ISO_DATE.test(value)) return value.slice(0, 10);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.map((v) => describeLogValue(v)).join(', ') : 'None';
  if (typeof value === 'object') return 'changed';
  return String(value);
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function count(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

const MEMBERSHIP_NOUNS: Record<string, [string, string]> = {
  [MEMBERSHIP_LOG_FIELDS.careTeams]: ['care team', 'care teams'],
  [MEMBERSHIP_LOG_FIELDS.patientConversations]: ['patient conversation', 'patient conversations'],
  [MEMBERSHIP_LOG_FIELDS.staffConversations]: ['staff conversation', 'staff conversations'],
};

/** Fields whose values are lists of ids: say that they changed, not the ids. */
const ID_LIST_FIELDS = new Set(['missions']);

export interface LogLineOptions {
  /** The signed-in person: their own changes read "by you". */
  viewerId?: string | null;
}

/** Who made an entry, as a line ends: "by you", "by Amira Haddad", "by an admin". */
export function logActor(entry: Pick<ProfileLogEntry, 'changedBy' | 'changedByName' | 'isAdminAction'>, options: LogLineOptions = {}): string {
  if (options.viewerId && entry.changedBy === options.viewerId) return 'by you';
  const name = entry.changedByName?.trim();
  if (name) return `by ${name}`;
  return entry.isAdminAction ? 'by an admin' : 'by the account holder';
}

/** One change as a sentence. */
export function profileLogChangeLine(
  change: ProfileLogChange,
  entry: Pick<ProfileLogEntry, 'changedBy' | 'changedByName' | 'isAdminAction'>,
  options: LogLineOptions = {},
): string | null {
  const by = logActor(entry, options);
  const label = profileLogFieldLabel(change.field);
  // An account type reads by its word ("Clinician" for the stored `Doctor`), on the web and on
  // the phone. The log itself keeps the stored values.
  // So does a kind of care provider or a stage of training ("nurse, in training").
  const wordsFor = change.field === 'accountType' || isProviderKindProfileField(change.field) ? change.field : null;
  /** A logged value of this change as people read it. */
  const shown = (value: unknown) => (wordsFor ? describeGatedValue(value, wordsFor) : describeLogValue(value));
  const asked = () =>
    isAdminGatedField(change.field) || isProviderKindProfileField(change.field)
      ? describeGatedValue(change.requestedValue, wordsFor)
      : describeLogValue(change.requestedValue);

  switch (change.decision) {
    case 'approved':
      return `Request approved ${by}: ${label.toLowerCase()} changed from ${shown(change.oldValue)} to ${shown(change.newValue)}`;
    case 'denied': {
      const line = `Request declined ${by} (asked for: ${asked()})`;
      return change.reviewNotes ? `${line}. ${change.reviewNotes}` : line;
    }
    case 'withdrawn':
      return `Request withdrawn (asked for: ${asked()})`;
    case 'superseded':
      return `Open request closed because of this change (asked for: ${asked()})`;
    case 'restored': {
      const noun = MEMBERSHIP_NOUNS[change.field];
      const n = count(change.newValue);
      if (!noun || n === 0) return null;
      return change.field === MEMBERSHIP_LOG_FIELDS.careTeams
        ? `Put back on ${plural(n, ...noun)}`
        : `Put back in ${plural(n, ...noun)}`;
    }
    case 'notRestored':
      return `Nothing put back: approved again more than ${DENIAL_RESTORE_DAYS} days after the denial`;
    default:
      break;
  }

  if (change.field === 'authorized') {
    if (change.newValue === false) return `Account denied ${by}`;
    if (change.newValue === true) return change.oldValue === false ? `Account approved again ${by}` : `Account approved ${by}`;
  }
  const noun = MEMBERSHIP_NOUNS[change.field];
  if (noun) {
    const n = count(change.oldValue) - count(change.newValue);
    if (n <= 0) return null;
    return change.field === MEMBERSHIP_LOG_FIELDS.careTeams
      ? `Taken off ${plural(n, ...noun)}`
      : `Taken out of ${plural(n, ...noun)}`;
  }
  if (change.field === 'doctorSpecialty') {
    const before = specialtyList(change.oldValue);
    const after = specialtyList(change.newValue);
    const removed = before.filter((s) => !after.includes(s));
    const added = after.filter((s) => !before.includes(s));
    if (removed.length > 0 && added.length === 0) {
      return removed.length === 1
        ? `Specialty ${removed[0]} removed ${by}`
        : `Specialties ${removed.join(', ')} removed ${by}`;
    }
  }
  if (ID_LIST_FIELDS.has(change.field)) return `${label} changed ${by}`;
  return `${label} changed from ${shown(change.oldValue)} to ${shown(change.newValue)} ${by}`;
}

/** Every line of an entry, in order (changes that say nothing are left out). */
export function profileLogLines(entry: ProfileLogEntry, options: LogLineOptions = {}): string[] {
  const lines: string[] = [];
  for (const change of entry.changes ?? []) {
    const line = profileLogChangeLine(change, entry, options);
    if (line) lines.push(line);
  }
  return lines;
}

/** When an entry was made, as "2026-12-21 14:05" in the reader's time zone. */
export function formatLogTime(at: string | Date): string {
  const d = at instanceof Date ? at : new Date(String(at).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
