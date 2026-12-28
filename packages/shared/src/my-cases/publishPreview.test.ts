// `firstline cases publish` (round 2, Q30): whom a publish tells, worked out as the server's
// publish does. Every name and id here is made up.
import { describe, expect, test } from 'bun:test';
import { publishPreview, type AssignmentRow, type CaseListItem, type CaseListResponse, type DayRoomTeam, type DraftRow } from './index';

const DAY = '2027-01-04';
const at = '2027-01-03T11:00:00.000Z';
const stamp = { by: 'u-0', byName: 'Test Admin 1', at };

const person = (id: string, caseId: string, userId: string | null, name: string, role: AssignmentRow['role'], over: Partial<AssignmentRow> = {}): AssignmentRow =>
  ({
    id,
    caseId,
    patientId: `p-${caseId}`,
    missionId: 'm',
    userId,
    name,
    localStaffId: null,
    role,
    state: 'on',
    via: 'planner',
    addedById: 'u-0',
    addedByName: 'Test Admin 1',
    publishedAt: '2027-01-01T10:00:00.000Z',
    removedAt: null,
    removedByName: null,
    createdAt: '2027-01-01T10:00:00.000Z',
    updatedAt: '2027-01-01T10:00:00.000Z',
    ...over,
  }) as AssignmentRow;

const item = (id: string, room: string, position: number, assignments: AssignmentRow[]): CaseListItem =>
  ({
    id,
    patientId: `p-${id}`,
    missionId: 'm',
    operation: `Operation ${id}`,
    hospital: null,
    status: 'planned',
    plannedOn: DAY,
    room,
    listPosition: position,
    plannedMinutes: 60,
    standby: false,
    confirmedAt: null,
    confirmedByName: null,
    cancelledAt: null,
    cancelledByName: null,
    cancelReason: null,
    createdAt: '2027-01-01T10:00:00.000Z',
    updatedAt: '2027-01-01T10:00:00.000Z',
    patient: { id: `p-${id}`, firstName: 'Amal', lastName: `Testpatient ${id}`, initials: 'A.T.', mrn: '1', status: null },
    assignments,
    openCalls: [],
    gaps: [],
    toConfirm: false,
  }) as CaseListItem;

const list: CaseListResponse = {
  missionId: 'm',
  today: DAY,
  timeZone: 'UTC',
  cases: [
    item('c1', 'Room 1', 1, [person('a1', 'c1', 'u-1', 'Test Clinician 1', 'surgeon')]),
    item('c2', 'Room 1', 2, [person('a2', 'c2', 'u-2', 'Test Clinician 2', 'surgeon'), person('a3', 'c2', 'u-3', 'Test Clinician 3', 'assistant', { state: 'asked', publishedAt: null })]),
    item('c3', 'Room 2', 1, [person('a4', 'c3', 'u-4', 'Test Clinician 4', 'surgeon')]),
  ],
  waiting: [],
  reminder: null,
  warnings: [],
};

const draftOf = (data: Partial<DraftRow['data']>): DraftRow => ({
  id: 'd',
  missionId: 'm',
  day: DAY,
  data: { version: 1, baseAt: '2027-01-03T10:00:00.000Z', cases: {}, assignments: {}, ...data },
  editedById: 'u-0',
  editedByName: 'Test Admin 1',
  editedAt: at,
  editedOn: 'web',
});

describe('whom a publish tells', () => {
  test('cancelled, taken off and an accepted ask; nobody on an untouched case; never the admin', () => {
    const draft = draftOf({
      cases: { c1: { fields: {}, stamps: {}, cancel: { reason: 'Unwell', stamp } } },
      assignments: {
        a2: { op: 'remove', caseId: 'c2', stamp },
        a3: { op: 'accept', caseId: 'c2', stamp },
        me: { op: 'add', caseId: 'c3', userId: 'u-0', name: 'Test Admin 1', role: 'assistant', stamp },
      },
    });
    const p = publishPreview(list, [draft], [], [DAY], at, 'u-0');
    expect(p.told.map((t) => `${t.name}: ${t.lines.join('; ')}`)).toEqual([
      'Test Clinician 1: cancelled Operation c1 (A.T.)',
      'Test Clinician 2: taken off Operation c2 (A.T.)',
      'Test Clinician 3: put on Operation c2 (A.T.), Mon 4 Jan, Room 1',
    ]);
    expect(p.changes).toBe(4);
    expect(p.days.map((d) => d.day)).toEqual([DAY]);
  });

  test("a room's team fills empty roles of the day's cases: drafted or published, typed names never told", () => {
    const team: DayRoomTeam = {
      missionId: 'm',
      day: DAY,
      room: 'Room 2',
      surgeon: null,
      anesthesia: { userId: null, localStaffId: null, name: 'Test Anesthetist' },
      assistant: null,
      publishedAt: at,
      publishedByName: 'Test Admin 1',
    };
    const draft = draftOf({
      roomTeams: { 'Room 1': { slots: { assistant: { userId: 'u-5', name: 'Test Clinician 5' } }, stamps: { assistant: stamp } } },
    });
    const p = publishPreview(list, [draft], [team], [DAY], at, 'u-0');
    // c1 has no assistant, c2 has an asked one (not live): both take the drafted assistant.
    expect(p.told).toEqual([{ userId: 'u-5', name: 'Test Clinician 5', lines: ['put on the Room 1 team for Mon 4 Jan: 2 cases'] }]);
  });

  test('days without changes and days not asked for are left out', () => {
    const moved = draftOf({ cases: { c3: { fields: { room: 'Room 1', listPosition: 3 }, stamps: { room: stamp, listPosition: stamp } } } });
    expect(publishPreview(list, [moved], [], ['2027-01-05'], at, null)).toEqual({ days: [], changes: 0, told: [] });
    expect(publishPreview(list, [draftOf({})], [], [DAY], at, null).days).toEqual([]);
    const p = publishPreview(list, [moved], [], [DAY], at, null);
    expect(p.told.map((t) => t.lines[0])).toEqual(['Operation c3 (A.T.) moved to Mon 4 Jan, Room 1']);
  });
});
