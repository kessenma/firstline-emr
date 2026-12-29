// packages/shared/src/admin/missionRequests.ts
// Mission join requests as GET /api/admin/GET/mission-requests sends them: the
// requester's name comes as userFirstName and userLastName (there is no userName).

import type { MissionRequestRow } from './types';
import { formatFullName } from './utils';

type NamedRow = Pick<MissionRequestRow, 'userFirstName' | 'userLastName' | 'userEmail'>;

/** The requester's name as the list shows it: "First Last", or the email when both are empty. */
export function missionRequestUserName(row: NamedRow): string {
  return formatFullName(row.userFirstName, row.userLastName) || row.userEmail || '';
}

/**
 * The rows of one status ("all" for every status) whose name, email or mission name holds
 * the search term, in any case. Missing fields count as empty text.
 */
export function filterMissionRequests<T extends MissionRequestRow>(
  rows: T[],
  status: string,
  searchTerm: string,
): T[] {
  const term = searchTerm.trim().toLowerCase();
  return rows.filter((row) => {
    if (status !== 'all' && row.status !== status) return false;
    if (!term) return true;
    const haystack = [missionRequestUserName(row), row.userEmail, row.missionName];
    return haystack.some((text) => (text ?? '').toLowerCase().includes(term));
  });
}
