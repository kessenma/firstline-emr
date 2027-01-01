// apps/mobile/src/utils/admin/missionRequests.ts
//
// Mission join requests on an admin's phone (docs/features/admin-parity, M3). The rows come
// from the synced `mission_requests` table, joined with the synced users and missions, so the
// list works offline (F7). Only the decision goes to the server:
// POST /api/admin/POST/review-mission-request, as the web sends it.
//
// The rows are shaped like the web's (`MissionRequestRow` in @firstline/shared/admin), so the
// shared search and name rules apply unchanged. Pure: no React Native imports (the table
// names are written out instead of read from db/powerSyncSchema, which loads PowerSync;
// viewModels/admin/__tests__/localSql.guard.test.ts compiles the query against that schema).

import { clinicalDateOr } from '@firstline/shared/i18n';
import type { MissionRequestRow } from '@firstline/shared/admin';
import { syncTimestamp } from '@firstline/shared/clinical';

/** The three statuses the screen counts and filters by; other values still show under "All". */
export const MISSION_REQUEST_STATUSES = ['pending', 'approved', 'denied'] as const;
export type MissionRequestStatus = (typeof MISSION_REQUEST_STATUSES)[number];

/** The status filter: one status, or every request. */
export type MissionRequestFilter = 'all' | MissionRequestStatus;

export const MISSION_REQUEST_FILTERS: { value: MissionRequestFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'denied', label: 'Denied' },
];

export type ReviewAction = 'approve' | 'deny';

/**
 * Every request with its requester and mission, newest first. A request whose user or mission
 * is not on this phone still shows (LEFT JOIN): the email and mission name are then empty.
 */
export const MISSION_REQUESTS_SQL = `SELECT r.id, r.user_id, r.mission_id, r.status, r.reviewed_by,
    r.reviewed_at, r.review_notes, r.created_at,
    u.first_name AS user_first_name, u.last_name AS user_last_name, u.email AS user_email,
    u.account_type AS user_account_type, m.name AS mission_name, m.country AS mission_country
  FROM mission_requests r
  LEFT JOIN users u ON u.id = r.user_id
  LEFT JOIN missions m ON m.id = r.mission_id
  ORDER BY r.created_at DESC`;

/** One row of MISSION_REQUESTS_SQL as the local database answers it. */
export interface MissionRequestSqlRow {
  id: string;
  user_id: string | null;
  mission_id: string | null;
  status: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string | null;
  user_first_name: string | null;
  user_last_name: string | null;
  user_email: string | null;
  user_account_type: string | null;
  mission_name: string | null;
  mission_country: string | null;
}

/** Shown in place of a mission that is not on this phone. */
export const UNKNOWN_MISSION = 'Mission not on this phone';

/** A local row in the shape GET /api/admin/GET/mission-requests sends. */
export function missionRequestFromRow(row: MissionRequestSqlRow): MissionRequestRow {
  return {
    id: row.id,
    userId: row.user_id ?? '',
    missionId: row.mission_id ?? '',
    status: row.status ?? 'pending',
    reviewedBy: row.reviewed_by,
    reviewedAt: syncTimestamp(row.reviewed_at),
    reviewNotes: row.review_notes,
    // Synced timestamps come as "2026-12-13 11:46:22.995Z", which Hermes' Date can't read.
    createdAt: syncTimestamp(row.created_at) ?? '',
    userFirstName: row.user_first_name,
    userLastName: row.user_last_name,
    userEmail: row.user_email ?? '',
    userAccountType: row.user_account_type,
    missionName: row.mission_name ?? '',
    missionCountry: row.mission_country,
  };
}

/** How many requests have each status. */
export function countByStatus(rows: readonly Pick<MissionRequestRow, 'status'>[]): Record<MissionRequestStatus, number> {
  const counts: Record<MissionRequestStatus, number> = { pending: 0, approved: 0, denied: 0 };
  for (const row of rows) {
    if ((MISSION_REQUEST_STATUSES as readonly string[]).includes(row.status)) {
      counts[row.status as MissionRequestStatus] += 1;
    }
  }
  return counts;
}

/** The body the review route reads: notes only when there are some, trimmed. */
export function reviewRequestBody(
  requestId: string,
  action: ReviewAction,
  notes: string | null | undefined,
): { requestId: string; action: ReviewAction; reviewNotes?: string } {
  const reviewNotes = (notes ?? '').trim();
  return reviewNotes ? { requestId, action, reviewNotes } : { requestId, action };
}

/** The status a request has once the server took this decision. */
export function statusAfter(action: ReviewAction): MissionRequestStatus {
  return action === 'approve' ? 'approved' : 'denied';
}

/** A decision the server took that this phone's copy of the table has not received yet. */
export interface PendingReview {
  status: MissionRequestStatus;
  reviewNotes: string | null;
}

/**
 * The rows with the decisions this phone just sent laid over them, so a reviewed request
 * leaves the pending list at once. A decision stays laid over only while the synced row is
 * still pending; once sync brings the server's row, that row is shown as it is.
 */
export function withPendingReviews<T extends MissionRequestRow>(
  rows: readonly T[],
  pending: Readonly<Record<string, PendingReview>>,
): (T & { waitingForSync: boolean })[] {
  return rows.map((row) => {
    const review = pending[row.id];
    if (review && row.status === 'pending') {
      return { ...row, status: review.status, reviewNotes: review.reviewNotes, waitingForSync: true };
    }
    return { ...row, waitingForSync: false };
  });
}

/** The ids of decisions the synced rows now carry, so they can be dropped from the overlay. */
export function settledReviewIds(
  rows: readonly Pick<MissionRequestRow, 'id' | 'status'>[],
  pending: Readonly<Record<string, PendingReview>>,
): string[] {
  const byId = new Map(rows.map((r) => [r.id, r.status]));
  return Object.keys(pending).filter((id) => {
    const status = byId.get(id);
    return status !== undefined && status !== 'pending';
  });
}

/** The day a request was made, written out in English ("Dec 13, 2026"); empty when unknown. */
export function requestDay(createdAt: string | null | undefined): string {
  if (!createdAt) return '';
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return clinicalDateOr(d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }), d);
}

/** What the empty list says, by filter (the web's sentences). */
export function emptyListMessage(filter: MissionRequestFilter, searching: boolean): string {
  if (searching) return 'No request matches the search.';
  return filter === 'all'
    ? 'There are no mission join requests to display.'
    : `No ${filter} requests at this time.`;
}
