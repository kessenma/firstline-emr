import { emptyDraft } from '@firstline/shared/my-cases';
import { CLINICIAN } from '@firstline/shared/user';
import { assignmentFromRow, caseFromRow, draftFromRow, isoTime, settingsFromRow } from '../myCases/rows';
import {
  applyFilters,
  buildItems,
  groupByRoom,
  isMine,
  itemsWithDraft,
  NO_FILTERS,
  placeOf,
  plannedStarts,
  splitDone,
  viewRange,
  inRange,
} from '../myCases/list';
import { addNewCase, addPerson, setCaseField } from '../myCases/draftEdit';
import { actorFor, editsDraft, howToGetOn } from '../myCases/actor';

const C1 = '11111111-1111-4111-8111-111111111111';
const C2 = '22222222-2222-4222-8222-222222222222';
const C3 = '33333333-3333-4333-8333-333333333333';
const ME = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TODAY = '2026-12-28';

const caseRow = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  patient_id: PAT,
  mission_id: 'm1',
  operation: 'Hip replacement',
  status: 'planned',
  planned_on: TODAY,
  room: 'OR 1',
  list_position: 1,
  standby: 0,
  confirmed_at: '2026-12-27 10:00:00.000Z',
  created_at: '2026-12-27 09:00:00.000Z',
  ...extra,
});

const patients = new Map([[PAT, { firstName: 'Rania', lastName: 'Barakat', status: 'Pre-Op / Cleared' }]]);

describe('synced rows', () => {
  it('reads PowerSync values (0/1, space times, JSON text)', () => {
    const c = caseFromRow(caseRow(C1, { standby: 1, planned_minutes: '90' }))!;
    expect(c).toMatchObject({ id: C1, standby: true, plannedMinutes: 90, confirmedAt: '2026-12-27T10:00:00.000Z' });
    expect(isoTime('nonsense')).toBeNull();
    expect(settingsFromRow({ style: 'planner_assigns', rooms: '["OR 1","OR 2"]', reminder_push: 0 })).toMatchObject({
      style: 'planner_assigns',
      rooms: ['OR 1', 'OR 2'],
      reminderPush: false,
      itinerary: 'on_ground',
    });
    expect(settingsFromRow(null).style).toBe('pick_own');
    const d = draftFromRow({ id: 'd1', day: TODAY, scope_key: 'm1', data: 'not json', edited_at: '2026-12-28 17:00:00Z' })!;
    expect(d.data).toEqual(emptyDraft('2026-12-28T17:00:00.000Z'));
  });
});

describe('the list', () => {
  const assignments = [
    assignmentFromRow({ id: 'a1', case_id: C1, user_id: ME, name: 'Me', role: 'surgeon', state: 'on', published_at: '2026-12-27 10:00:00Z' })!,
    assignmentFromRow({ id: 'a2', case_id: C2, user_id: ME, name: 'Me', role: 'assistant', state: 'on', published_at: '2026-12-27 10:00:00Z', removed_at: '2026-12-28 07:00:00Z', removed_by_name: 'Amira' })!,
    assignmentFromRow({ id: 'a3', case_id: C3, user_id: ME, name: 'Me', role: 'surgeon', state: 'asked' })!,
  ];
  const items = buildItems({
    cases: [
      caseFromRow(caseRow(C1))!,
      caseFromRow(caseRow(C2, { room: null, confirmed_at: null }))!,
      caseFromRow(caseRow(C3, { status: 'signed', room: 'OR 1', list_position: 2 }))!,
    ],
    assignments,
    calls: [],
    patients,
    today: TODAY,
  });

  it('works out initials, gaps, To confirm and my place', () => {
    const [one, two, three] = items;
    expect(one!.initials).toBe('R.B.');
    expect(one!.gaps).toEqual(['anesthesia']);
    expect(two!.toConfirm).toBe(true);
    expect(placeOf(one!, ME)).toEqual({ roles: ['surgeon'], asked: false, takenOffBy: null });
    expect(placeOf(two!, ME).takenOffBy).toBe('Amira');
    expect(placeOf(three!, ME).asked).toBe(true);
    expect(items.every((i) => isMine(i, ME))).toBe(true);
  });

  it('groups by room (no room last) and folds done cases', () => {
    expect(groupByRoom(items).map((g) => g.room)).toEqual(['OR 1', null]);
    const { open, done } = splitDone(items);
    expect(done.map((i) => i.id)).toEqual([C3]);
    expect(open).toHaveLength(2);
    expect(applyFilters(items, { ...NO_FILTERS, myRole: 'surgeon' }, ME).map((i) => i.id)).toEqual([C1]);
    expect(applyFilters(items, { ...NO_FILTERS, status: 'done' }, ME).map((i) => i.id)).toEqual([C3]);
  });

  it('views cover today, tomorrow, a week, the whole mission', () => {
    expect(viewRange('tomorrow', TODAY)).toEqual({ from: '2026-12-29', to: '2026-12-29' });
    expect(inRange('2027-01-03', viewRange('week', TODAY))).toBe(true);
    expect(inRange('2027-01-04', viewRange('week', TODAY))).toBe(false);
    expect(inRange(null, viewRange('mission', TODAY))).toBe(true);
  });

  it('lays the planner draft over the live list', () => {
    const at = '2026-12-28T17:00:00.000Z';
    const stamp = { by: ME, byName: 'Me', at };
    let d = setCaseField(emptyDraft(at), C1, 'room', 'OR 2', stamp);
    d = addNewCase(d, { caseId: '44444444-4444-4444-8444-444444444444', patientId: PAT, operation: 'Knee', day: TODAY, room: 'OR 2', listPosition: 2 }, stamp);
    d = addPerson(d, { assignmentId: '55555555-5555-4555-8555-555555555555', caseId: C1, role: 'anesthesia_provider', name: 'Omar' }, stamp);
    const shown = itemsWithDraft(items.slice(0, 1), d, { now: at, day: TODAY, today: TODAY, patients, missionId: 'm1' });
    const moved = shown.find((i) => i.id === C1)!;
    expect(moved).toMatchObject({ room: 'OR 2', inDraft: true, gaps: [] });
    expect(shown.find((i) => i.newInDraft)).toMatchObject({ operation: 'Knee', initials: 'R.B.', plannedOn: TODAY });
  });

  it('gives planned start times from 08:00 while minutes are known', () => {
    const t = plannedStarts([
      { id: 'x', plannedMinutes: 90, standby: false, cancelledAt: null },
      { id: 'y', plannedMinutes: null, standby: false, cancelledAt: null },
      { id: 'z', plannedMinutes: 30, standby: false, cancelledAt: null },
    ]);
    expect([...t.entries()]).toEqual([
      ['x', '08:00'],
      ['y', '09:30'],
    ]);
  });
});

describe('who may do what on the phone (the shared rule)', () => {
  const ctx = (style: 'pick_own' | 'planner_assigns', planner = false) => ({
    scopeKey: 'm1',
    settings: settingsFromRow({ style }),
    roles: planner ? [{ scopeKey: 'm1', userId: ME, role: 'planner' as const }] : [],
  });

  it('a planner edits the draft; a clinician on a lean mission does not', () => {
    expect(editsDraft({ id: ME, accountType: CLINICIAN }, ctx('pick_own', true))).toBe(true);
    expect(editsDraft({ id: ME, accountType: CLINICIAN }, ctx('pick_own'))).toBe(false);
    expect(actorFor({ id: ME, accountType: CLINICIAN }, ctx('pick_own', true)).isPlanner).toBe(true);
  });

  it('says how to get on a case in the mission style', () => {
    expect(howToGetOn(ctx('planner_assigns'), false)).toMatch(/planner puts people on cases/);
  });
});
