// apps/mobile/src/utils/admin/userSections.ts
//
// Words and small rules of the phone admin's user sections (admin parity M1b): the place line
// of a person card, the Telegram line of a waiting account, the date of birth as the server
// stores it, the pending admin-created accounts, what approving or denying a profile request
// does, the people search on the phone's own rows, and the rows of the all-users edit and
// call logs. Pure (no React Native imports), so the wording can be tested.

import { formatDuration, type CallStatus } from '@firstline/shared/calls';
import { accountTypeWord } from '@firstline/shared/patient';
import { formatLogTime, profileLogLines } from '@firstline/shared/user';
import type {
  AdminCallLog,
  AllUsersLogEntry,
  PendingAdminCreatedUser,
  SignupTelegram,
} from '../../types/admin';

// ── Person cards ──

/**
 * Where a person is: "City, Country" or the countries alone (a person card showed the
 * country only when a city was set, and no sign-up sets a city).
 */
export function personPlaceLine(
  city: string | null | undefined,
  countries: readonly string[] | null | undefined,
): string | null {
  const place = (city ?? '').trim();
  const lands = (countries ?? []).map(c => (c ?? '').trim()).filter(Boolean);
  if (place && lands.length > 0) return `${place}, ${lands.join(', ')}`;
  if (place) return place;
  if (lands.length > 0) return lands.join(', ');
  return null;
}

/** The web's line on a waiting account's staff bot link; null while unknown (offline). */
export function telegramStatusLine(link: SignupTelegram | null | undefined): string | null {
  if (!link) return null;
  if (!link.telegramLinked) return 'Telegram: not connected';
  const who = link.telegramUsername
    ? `@${link.telegramUsername}`
    : link.telegramFirstName || '(no username)';
  return `Telegram: connected as ${who}`;
}

/** A mission's line in the approve picker: "Name (Country)". */
export function missionChoiceLabel(m: { name: string; country?: string | null }): string {
  return m.country ? `${m.name} (${m.country})` : m.name;
}

export const NO_MISSION_LABEL = 'No mission assignment';

/**
 * The approve confirmation. The bulk words match the web's (confirmRequests.ts
 * approveSignupsRequest); a chosen mission adds one sentence.
 */
export function approveConfirmText(count: number, name: string | null, missionLabel: string | null): string {
  const base = name
    ? `Approve ${name}?`
    : `Are you sure you want to approve ${count} user${count > 1 ? 's' : ''}?`;
  return missionLabel ? `${base} They also join the mission ${missionLabel}.` : base;
}

// ── Create user ──

/** A picked date as the create-user route stores it: YYYY-MM-DD in the phone's own day. */
export function isoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** YYYY-MM-DD back to a local date for the picker; null for anything else. */
export function dateFromIsoDay(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) || d.getDate() !== Number(m[3]) ? null : d;
}

/** The lines under a pending admin-created account, as the web's list says them. */
export function pendingAccountLines(
  user: PendingAdminCreatedUser,
  formatTime: (iso: string) => string,
): string[] {
  const lines: string[] = [];
  const specialties = (user.doctorSpecialty ?? []).filter(Boolean);
  lines.push(
    specialties.length > 0
      ? `${accountTypeWord(user.accountType)} · ${specialties.join(', ')}`
      : accountTypeWord(user.accountType),
  );
  lines.push(`Email sent: ${user.emailSentDate ? formatTime(user.emailSentDate) : 'Not sent'}`);
  const by = user.adminCreatedBy?.adminName || user.adminCreatedBy?.adminEmail;
  if (by) lines.push(`Created by: ${by}`);
  if (user.adminCreatedDate) lines.push(`Created: ${formatTime(user.adminCreatedDate)}`);
  const followUps = user.followUpEmails?.length ?? 0;
  if (followUps > 0) lines.push(`Follow-ups sent: ${followUps}`);
  return lines;
}

/** After a follow-up: whether it went out, in the person's name. */
export function followUpResultText(name: string, email: string, ok: boolean, why?: string): string {
  return ok
    ? `A new setup email was sent to ${name} (${email}). The link works for 24 hours.`
    : `The email to ${email} was not sent.${why ? ` ${why}` : ''}`;
}

// ── Profile requests ──

/** What approving and denying a request does: the web's review dialog says the same. */
export const PROFILE_REQUEST_APPROVE_NOTE =
  "Approving this request will update the user's profile immediately with the requested value.";
export const PROFILE_REQUEST_DENY_NOTE =
  'Denying this request will reject the change and keep the current value. The user will be able to see the denial.';

// ── Admin management ──

/**
 * The phone's own search for Admin Management when the server can't be reached: approved
 * people whose email, first name, last name or full name holds the text (as GET search-users
 * matches), at most 10.
 */
export function localPeopleSearch(query: string): { sql: string; params: string[] } {
  const like = `%${query.trim().toLowerCase()}%`;
  return {
    sql: `SELECT id, email, first_name, last_name FROM users WHERE authorized = 1 AND (LOWER(email) LIKE ? OR LOWER(first_name) LIKE ? OR LOWER(last_name) LIKE ? OR LOWER(first_name || ' ' || last_name) LIKE ?) LIMIT 10`,
    params: [like, like, like, like],
  };
}

// ── User logs ──

export interface EditLogRow {
  id: string;
  who: string;
  when: string;
  lines: string[];
}

/** The all-users edit log as rows: whose profile, when, and each change as a sentence. */
export function editLogRows(entries: readonly AllUsersLogEntry[], viewerId: string | null | undefined): EditLogRow[] {
  return entries
    .map(e => ({
      id: e.id,
      who: [e.userName?.trim(), e.userEmail?.trim()].filter(Boolean).join(' · ') || 'Unknown person',
      when: formatLogTime(e.changedAt),
      lines: profileLogLines(
        { ...e, changes: Array.isArray(e.changes) ? e.changes : [], changedByName: null },
        { viewerId },
      ),
    }))
    .filter(r => r.lines.length > 0);
}

const CALL_STATUS_WORDS: Record<CallStatus, string> = {
  ringing: 'Ringing',
  active: 'In progress',
  completed: 'Completed',
  missed: 'Missed',
  declined: 'Declined',
  canceled: 'Canceled',
  failed: 'Failed',
};

export function callStatusWord(status: string): string {
  return CALL_STATUS_WORDS[status as CallStatus] ?? status;
}

/** Missed and failed calls stand out, as on the web. */
export function callNeedsAttention(status: string): boolean {
  return status === 'missed' || status === 'failed';
}

export interface CallLogRow {
  id: string;
  /** "Caller → Callee, Callee". */
  people: string;
  /** "Video call · 3:05 · group" */
  detail: string;
  status: string;
  attention: boolean;
  startedAt: string;
}

export function callLogRow(call: AdminCallLog): CallLogRow {
  const caller = call.caller?.name || call.caller?.email || 'Unknown';
  const callees =
    call.callees.length === 0
      ? 'no one'
      : call.callees.map(c => c.name || c.email).join(', ');
  const parts = [call.kind === 'video' ? 'Video call' : 'Audio call'];
  if (call.durationSeconds != null && call.durationSeconds > 0) parts.push(formatDuration(call.durationSeconds));
  if (call.isGroupCall) parts.push('group');
  if (call.endReason) parts.push(call.endReason);
  return {
    id: call.callId,
    people: `${caller} → ${callees}`,
    detail: parts.join(' · '),
    status: callStatusWord(call.status),
    attention: callNeedsAttention(call.status),
    startedAt: call.startedAt,
  };
}

/** Client-side filter of a loaded call page by a name or email (the web filters the same way). */
export function filterCalls(calls: readonly AdminCallLog[], search: string): AdminCallLog[] {
  const needle = search.trim().toLowerCase();
  if (!needle) return [...calls];
  return calls.filter(call =>
    [call.caller?.name, call.caller?.email, ...call.callees.flatMap(c => [c.name, c.email])].some(n =>
      n?.toLowerCase().includes(needle),
    ),
  );
}

/** "Page 2 of 5 · 112 entries" for the pager. */
export function pageLine(
  page: number,
  totalPages: number,
  total: number,
  noun: string,
  plural = `${noun}s`,
): string {
  const pages = Math.max(totalPages, 1);
  return `Page ${Math.min(page, pages)} of ${pages} · ${total} ${total === 1 ? noun : plural}`;
}
