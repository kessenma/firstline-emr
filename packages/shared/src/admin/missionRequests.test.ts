// Mission join requests: the rows as GET /api/admin/GET/mission-requests sends them
// (userFirstName and userLastName, no userName), and the list's name and search rules.
import { describe, expect, test } from 'bun:test';
import type { MissionRequestRow } from './types';
import { CLINICIAN } from '../user/accountTypes';
import { filterMissionRequests, missionRequestUserName } from './missionRequests';

/** A row with exactly the keys the route selects. */
function row(over: Partial<MissionRequestRow> = {}): MissionRequestRow {
  return {
    id: 'r1',
    userId: 'u1',
    missionId: 'm1',
    status: 'pending',
    reviewedBy: null,
    reviewedAt: null,
    reviewNotes: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    userFirstName: 'Layla',
    userLastName: 'Haddad',
    userEmail: 'layla@example.test',
    userAccountType: CLINICIAN,
    missionName: 'Amman Spring',
    missionCountry: 'Jordan',
    ...over,
  };
}

describe('missionRequestUserName', () => {
  test('joins the first and last name the route sends', () => {
    expect(missionRequestUserName(row())).toBe('Layla Haddad');
  });

  test('falls back to the email when both names are empty', () => {
    expect(missionRequestUserName(row({ userFirstName: '', userLastName: null }))).toBe(
      'layla@example.test',
    );
  });
});

describe('filterMissionRequests', () => {
  const rows = [
    row(),
    row({ id: 'r2', status: 'approved', userFirstName: 'Omar', userLastName: 'Saleh', userEmail: 'omar@example.test', missionName: 'Irbid' }),
  ];

  test('searching does not throw on route-shaped rows', () => {
    expect(() => filterMissionRequests(rows, 'all', 'lay')).not.toThrow();
  });

  test('finds a person by first name, last name or both, in any case', () => {
    expect(filterMissionRequests(rows, 'all', 'LAYLA').map((r) => r.id)).toEqual(['r1']);
    expect(filterMissionRequests(rows, 'all', 'saleh').map((r) => r.id)).toEqual(['r2']);
    expect(filterMissionRequests(rows, 'all', 'omar sal').map((r) => r.id)).toEqual(['r2']);
  });

  test('finds by email and mission name', () => {
    expect(filterMissionRequests(rows, 'all', 'omar@').map((r) => r.id)).toEqual(['r2']);
    expect(filterMissionRequests(rows, 'all', 'amman').map((r) => r.id)).toEqual(['r1']);
  });

  test('status narrows the list; an empty term keeps every row of that status', () => {
    expect(filterMissionRequests(rows, 'approved', '').map((r) => r.id)).toEqual(['r2']);
    expect(filterMissionRequests(rows, 'all', '').map((r) => r.id)).toEqual(['r1', 'r2']);
  });

  test('a row with missing names still searches without throwing', () => {
    const bare = row({ userFirstName: null, userLastName: null });
    expect(filterMissionRequests([bare], 'all', 'layla@').map((r) => r.id)).toEqual(['r1']);
  });
});
