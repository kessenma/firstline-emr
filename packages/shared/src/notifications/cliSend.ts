// Docs: https://docs.firstline.care/command-line/notices/
// packages/shared/src/notifications/cliSend.ts
// `firstline notices send` (docs/features/notification-taps/plan.md, D9): its route, scope,
// request and answer, and the kinds it never sends with the reason. Shared by the route
// (apps/web/lib/notices) and the CLI (apps/cli/src/commands/notices.ts).
import { NOTICE_KIND_IDS, noticeKind, type NoticeKindId } from './catalog';
import { sampleNeeds, SAMPLE_NEED_REASONS, type NoticeAudience, type NoticeRole, type SampleNeed } from './samples';

/** The route: POST a NoticesSendRequest, get a NoticesSendResponse. */
export const NOTICES_PATH = '/api/cli/notices';

/**
 * The scope a key needs. Its own scope, never ticked by default: a key with it can make every
 * phone of a set of test accounts ring with notices.
 */
export const NOTICES_SCOPE = 'notices:send' as const;

/** Every message the command sends starts with this, so nobody takes it for a real notice. */
export const NOTICE_TEST_PREFIX = 'Test: ';

/** `--kind all` per account, and single kinds per account, within one window. */
export const NOTICES_LIMITS = {
  windowSeconds: 60,
  /** `--kind all` once per account per window. */
  allPerWindow: 1,
  /** Single kinds per account per window. */
  singlePerWindow: 20,
} as const;

export interface NoticesSendRequest {
  /** A kind id from the catalog, or "all". */
  kind: string;
  /** A test account's e-mail, or the label of a set of test accounts. */
  to: string;
}

export interface NoticesSentView {
  kind: NoticeKindId;
  email: string;
  /** The `notifications` row; null for a kind that has none (push and staff bot only). */
  notificationId: string | null;
  /** The link the notice opens; null when the kind has none. */
  redirectTo: string | null;
  /** Sent to someone whose role would not get this kind (only when asked for by its id). */
  outsideRole?: true;
}

export interface NoticesSkippedView {
  kind: NoticeKindId;
  /** Null when the kind is skipped for every account. */
  email: string | null;
  reason: string;
}

export interface NoticesSendResponse {
  server: string;
  /** What `--to` named: the set's label, or the account's e-mail. */
  to: string;
  accounts: { email: string; kind: NoticeRole['kind']; admin: boolean }[];
  sent: NoticesSentView[];
  skipped: NoticesSkippedView[];
}

/**
 * Kinds the command never sends, with the reason it gives. Everything else goes through the
 * server's real send path (row, unread count, push and staff bot), or is skipped for one
 * account when a record it needs is missing.
 */
export const NOTICES_NEVER_SENT: Readonly<Partial<Record<NoticeKindId, string>>> = {
  'call.ringing':
    'needs a live call: a ring with no call behind it would show a call on the phone that can\'t be answered. Call from the app instead.',
  'call.stopped': 'needs a live call: it only stops a ring that is going on. Call from the app instead.',
  'push.test': 'goes to one device, not a person: use Send test on the device in Notifications → iPhone Push.',
  'admin.announcement':
    'is shown to everyone of the roles an admin picks, not to one account: send one from the admin dashboard instead.',
};

/** Why the command never sends this kind, or null when it can. */
export function neverSentReason(id: NoticeKindId): string | null {
  return NOTICES_NEVER_SENT[id] ?? null;
}

/** What `notices send` says when an account lacks a record a kind's link needs. */
export const NOTICES_NEED_HINTS: Readonly<Record<SampleNeed, string>> = {
  patient: 'needs a patient of the set\'s own: make the set with --with-patients or --mission-shape',
  mission: 'needs a mission of the set\'s own: make the set with --mission-shape',
  thread: 'needs a staff chat the account is in: start one in the app first',
};

/** What `notices send --kind all` says of a kind that doesn't fit an account's role. */
export function outsideRoleReason(audience: NoticeAudience): string {
  const who = { admins: 'admins', clinicians: 'clinicians', triage: 'triage staff', everyone: 'everyone' }[audience];
  return `goes to ${who} only (send it by its id to try it anyway)`;
}

/** "all", or a kind id; null for anything else. */
export function parseNoticeKind(value: unknown): NoticeKindId | 'all' | null {
  if (value === 'all') return 'all';
  return typeof value === 'string' && (NOTICE_KIND_IDS as readonly string[]).includes(value) ? (value as NoticeKindId) : null;
}

/** One line per kind for `firstline notices kinds`: what it needs, or why it is never sent. */
export function noticeKindLine(id: NoticeKindId): { id: NoticeKindId; about: string; opens: string; sends: string } {
  const entry = noticeKind(id);
  const never = neverSentReason(id);
  const needs = sampleNeeds(id);
  const sends = never
    ? `never: ${never}`
    : needs.length
      ? `when the set has it: ${needs.map((n) => SAMPLE_NEED_REASONS[n].replace(/^needs /, '')).join(', ')}`
      : 'yes';
  return { id, about: entry.about, opens: entry.opens, sends };
}
