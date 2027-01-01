// apps/mobile/src/testing/anesthesiaRequestRows.ts
// Made-up requests for anesthesia for the phone's tests: a row as sync delivers it (column
// names, a space in the times), the same row as a route sends it, and what the server says
// beside one (`about`). Made-up people only; nothing here is a real patient or a real regimen.
import type { AnesthesiaRequestRow, AnesthesiaRequestsResponse, RequestAbout, RequestAction } from '@firstline/shared/anesthesia';

export const MISSION = '11111111-1111-4111-8111-111111111111';
export const PATIENT_A = '22222222-2222-4222-8222-222222222222';
export const PATIENT_B = '33333333-3333-4333-8333-333333333333';
export const REQUEST_NOW = '44444444-4444-4444-8444-444444444444';
export const REQUEST_LATER = '55555555-5555-4555-8555-555555555555';
export const REQUEST_CLOSED = '66666666-6666-4666-8666-666666666666';
export const ASKER = '77777777-7777-4777-8777-777777777777';
export const TAKER = '88888888-8888-4888-8888-888888888888';

/** The moment the tests read the ages at. */
export const NOW = new Date('2026-06-02T10:30:00.000Z');
export const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString();
/** The same moment as sync writes it: a space where ISO has a `T`. */
export const asSynced = (iso: string) => iso.replace('T', ' ');

/** A request as a route sends it. */
export const sentRow = (over: Partial<AnesthesiaRequestRow> = {}): AnesthesiaRequestRow => ({
  id: REQUEST_NOW,
  patientId: PATIENT_A,
  missionId: MISSION,
  scopeKey: MISSION,
  reason: 'nerve_block',
  reasonOther: null,
  urgency: 'now',
  wantedOn: null,
  askedById: ASKER,
  askedByName: 'Made-up Surgeon',
  askedAt: minutesAgo(4),
  heldById: null,
  heldByName: null,
  heldSince: null,
  toldAgainAt: null,
  closedAt: null,
  closedById: null,
  closedByName: null,
  closeReason: null,
  caseId: null,
  recipientCount: 2,
  createdAt: minutesAgo(4),
  updatedAt: minutesAgo(4),
  ...over,
});

/** The same request as the phone's table holds it. */
export function syncedRow(over: Partial<AnesthesiaRequestRow> = {}): Record<string, unknown> {
  const r = sentRow(over);
  const time = (iso: string | null) => (iso ? asSynced(iso) : null);
  return {
    id: r.id,
    patient_id: r.patientId,
    mission_id: r.missionId,
    scope_key: r.scopeKey,
    reason: r.reason,
    reason_other: r.reasonOther,
    urgency: r.urgency,
    wanted_on: r.wantedOn,
    asked_by_id: r.askedById,
    asked_by_name: r.askedByName,
    asked_at: time(r.askedAt),
    held_by_id: r.heldById,
    held_by_name: r.heldByName,
    held_since: time(r.heldSince),
    told_again_at: time(r.toldAgainAt),
    closed_at: time(r.closedAt),
    closed_by_id: r.closedById,
    closed_by_name: r.closedByName,
    close_reason: r.closeReason,
    case_id: r.caseId,
    recipient_count: r.recipientCount,
    created_at: time(r.createdAt),
    updated_at: time(r.updatedAt),
  };
}

/** What the server says beside a request, for this person. */
export const aboutOf = (moves: RequestAction[], over: Partial<RequestAbout> = {}): RequestAbout => ({
  moves,
  patientInitials: 'Z.M.',
  recordNumber: '10023',
  askedByLeads: [],
  heldByLeads: [],
  canOpenChart: false,
  casePlannedOn: null,
  localStaff: false,
  ...over,
});

/** A route's answer for some requests, each with the moves it lists. */
export function answerOf(
  entries: ReadonlyArray<{ row: AnesthesiaRequestRow; about: RequestAbout }>,
  more: Pick<AnesthesiaRequestsResponse, 'mayAsk' | 'localStaff'> = {},
): AnesthesiaRequestsResponse {
  return {
    requests: entries.map((e) => e.row),
    about: Object.fromEntries(entries.map((e) => [e.row.id, e.about])),
    ...more,
  };
}
