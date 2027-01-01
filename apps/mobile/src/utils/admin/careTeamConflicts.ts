// apps/mobile/src/utils/admin/careTeamConflicts.ts
//
// Care team conflicts on the phone (admin parity M6a): two or more clinicians took the lead of
// one patient (often while offline), and an admin picks who keeps it. The open conflicts come
// from the phone's own synced table (hooks/useCareTeamConflicts.ts; admins get every one), with
// names from the synced patients and users tables, in the shape the web's list uses
// (@firstline/shared/admin CareTeamConflictItem), so it works offline. Settling one needs a
// connection:
//
//   POST /api/patient/care-team/resolve-conflict  { conflictId, winnerUserId, resolutionNotes? }
//
// The server keeps the winner as lead, drops the others' lead and marks the conflict resolved;
// the row then leaves the phone's open list with the next sync (and the web's list).
// Pure apart from the request (adminRequest).

import { clinicalDateOr } from '@firstline/shared/i18n';
import type { CareTeamConflict } from '@firstline/shared/patient';
import type { CareTeamConflictItem, ConflictUser } from '@firstline/shared/admin';
import { syncTimestamp } from '@firstline/shared/clinical';
import { adminRequest, type AdminResult } from './userSectionsApi';

export const RESOLVE_CONFLICT_ENDPOINT = '/patient/care-team/resolve-conflict';

/** A patients row as the conflict list reads it. */
export interface ConflictPatientRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
}

/** A users row as the conflict list reads it. */
export interface ConflictUserRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  account_type: string | null;
}

/**
 * The rows for a list of ids, passed as one JSON array (`json_each`), so each statement is one
 * fixed text whatever the number of ids.
 */
export const CONFLICT_PATIENTS_SQL =
  'SELECT id, first_name, last_name FROM patients WHERE id IN (SELECT value FROM json_each(?))';

export const CONFLICT_USERS_SQL =
  'SELECT id, first_name, last_name, email, account_type FROM users WHERE id IN (SELECT value FROM json_each(?))';

/** Every id a list of conflicts names: its patients and its clinicians, each once. */
export function conflictIds(conflicts: readonly CareTeamConflict[]): { patientIds: string[]; userIds: string[] } {
  const patientIds = new Set<string>();
  const userIds = new Set<string>();
  for (const c of conflicts) {
    if (c.patientId) patientIds.add(c.patientId);
    for (const id of c.conflictingUserIds) if (id) userIds.add(id);
  }
  return { patientIds: [...patientIds], userIds: [...userIds] };
}

/**
 * The conflicts as list items, newest first, with the names the phone has. A clinician or
 * patient this phone doesn't hold keeps an empty name (the screen says so) rather than
 * dropping out: the admin still needs to see that the conflict is there.
 */
export function conflictItems(
  conflicts: readonly CareTeamConflict[],
  patients: readonly ConflictPatientRow[],
  users: readonly ConflictUserRow[],
): CareTeamConflictItem[] {
  const patientById = new Map(patients.map(p => [p.id, p]));
  const userById = new Map(users.map(u => [u.id, u]));
  const items = conflicts
    .filter(c => c.status === 'unresolved')
    .map((c): CareTeamConflictItem => {
      const patient = patientById.get(c.patientId);
      const ids = c.conflictingUserIds.filter((id): id is string => !!id);
      const people: ConflictUser[] = [...new Set(ids)].map(id => {
        const u = userById.get(id);
        return {
          id,
          firstName: u?.first_name ?? null,
          lastName: u?.last_name ?? null,
          email: u?.email ?? '',
          accountType: u?.account_type ?? null,
        };
      });
      return {
        id: c.id,
        patientId: c.patientId,
        conflictingUserIds: ids,
        status: 'unresolved',
        resolvedBy: null,
        resolvedAt: null,
        resolutionNotes: null,
        createdAt: syncTimestamp(c.createdAt) ?? c.createdAt ?? '',
        patientFirstName: patient?.first_name ?? null,
        patientLastName: patient?.last_name ?? null,
        conflictingUsers: people,
      };
    });
  return items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

/** "First Last", or what to say when the phone doesn't hold the person. */
export function conflictPersonName(user: Pick<ConflictUser, 'firstName' | 'lastName'>): string {
  const name = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
  return name || 'A clinician not on this phone';
}

export function conflictPatientName(item: Pick<CareTeamConflictItem, 'patientFirstName' | 'patientLastName'>): string {
  const name = `${item.patientFirstName ?? ''} ${item.patientLastName ?? ''}`.trim();
  return name || 'A patient not on this phone';
}

/** The day a conflict was found, as the web shows it ("Detected"). */
export function conflictDetectedDay(createdAt: string): string {
  const d = new Date(createdAt);
  return Number.isNaN(d.getTime())
    ? ''
    : clinicalDateOr(d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), d);
}

export interface ResolveConflictRequest {
  conflictId: string;
  winnerUserId: string;
  resolutionNotes?: string;
}

/** The body the route reads; a blank note is left out, as the web does. */
export function resolveConflictBody(conflictId: string, winnerUserId: string, notes: string): ResolveConflictRequest {
  const resolutionNotes = notes.trim();
  return resolutionNotes ? { conflictId, winnerUserId, resolutionNotes } : { conflictId, winnerUserId };
}

export function resolveCareTeamConflict(
  request: ResolveConflictRequest,
): Promise<AdminResult<{ success: boolean; conflictId: string; winnerUserId: string }>> {
  return adminRequest(
    RESOLVE_CONFLICT_ENDPOINT,
    { method: 'POST', body: request },
    "Couldn't resolve the conflict",
  );
}
