// The draft (merge, count, apply, reading a client's draft), mission days, the day list and
// import matching (contract: The draft, Import, day list).
import { describe, expect, test } from 'bun:test';
import {
  applyDraft,
  draftChangeCount,
  draftTouchedCases,
  emptyDraft,
  mergeDrafts,
  readDraftData,
  type DraftData,
  type PlanAssignment,
  type PlanCase,
} from './draft';
import { addDays, dayInZone, dayLabel, daysBetween, isValidDay, isValidTimeZone, minutesOfDayIn, tomorrowIn } from './days';
import { dayListRows, dayListText, initialsOf, type DayListCase } from './dayList';
import { matchImportRow } from './importRows';
import { importRowProblems, validatePlanCaseInput, validatePublishInput, validateSettingsInput } from './api';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C1 = 'c0000000-0000-4000-8000-000000000001';
const C2 = 'c0000000-0000-4000-8000-000000000002';
const P1 = 'a0000000-0000-4000-8000-000000000001';
const S1 = 'e0000000-0000-4000-8000-000000000001';
const S2 = 'e0000000-0000-4000-8000-000000000002';

const stamp = (by: string, at: string) => ({ by, byName: by === A ? 'Amira' : 'Bassam', at });

describe('mergeDrafts', () => {
  const base = '2026-12-28T10:00:00.000Z';
  const stored: DraftData = {
    ...emptyDraft(base),
    cases: { [C1]: { fields: { room: 'Room 1' }, stamps: { room: stamp(A, '2026-12-28T10:05:00Z') } } },
    assignments: { [S1]: { op: 'add', caseId: C1, userId: A, name: 'Amira', role: 'surgeon', stamp: stamp(A, '2026-12-28T10:06:00Z') } },
  };

  test('the later save of a field wins, field by field', () => {
    const incoming: DraftData = {
      ...emptyDraft(base),
      cases: {
        [C1]: {
          fields: { room: 'Room 2', listPosition: 3 },
          stamps: { room: stamp(B, '2026-12-28T10:04:00Z'), listPosition: stamp(B, '2026-12-28T10:07:00Z') },
        },
      },
      assignments: { ...stored.assignments },
    };
    const m = mergeDrafts(stored, incoming, '2026-12-28T10:06:00Z');
    expect(m.cases[C1]!.fields).toEqual({ room: 'Room 1', listPosition: 3 });
    expect(m.cases[C1]!.stamps.room!.by).toBe(A);
  });

  test('a key the saver removed goes; one someone added after the saver last looked stays', () => {
    const incoming: DraftData = { ...emptyDraft(base), cases: {}, assignments: {} };
    // The saver saw the draft at 10:06: both stored keys are older, so they were removed.
    expect(Object.keys(mergeDrafts(stored, incoming, '2026-12-28T10:06:00Z').assignments)).toEqual([]);
    // The saver saw it at 10:00: both were added later by someone else, so they stay.
    const m = mergeDrafts(stored, incoming, '2026-12-28T10:00:00Z');
    expect(Object.keys(m.assignments)).toEqual([S1]);
    expect(m.cases[C1]!.fields.room).toBe('Room 1');
  });

  test('no stored draft: the saved one as it is; never seen: nothing stored is lost', () => {
    expect(mergeDrafts(null, stored, null)).toBe(stored);
    const m = mergeDrafts(stored, emptyDraft(base), null);
    expect(Object.keys(m.assignments)).toEqual([S1]);
  });

  test('the later base wins (a rebase)', () => {
    const later = '2026-12-28T11:00:00.000Z';
    expect(mergeDrafts(stored, emptyDraft(later), null).baseAt).toBe(later);
  });
});

describe('counting and touching', () => {
  test('one per new case (its fields included), field of a live case, cancel and person', () => {
    const d: DraftData = {
      ...emptyDraft('2026-12-28T10:00:00Z'),
      cases: {
        [C1]: { new: { patientId: P1, operation: 'ORIF', stamp: stamp(A, '2026-12-28T10:01:00Z') }, fields: { plannedOn: '2026-12-29', operation: 'ORIF' }, stamps: {} },
        [C2]: { fields: {}, stamps: {}, cancel: { reason: 'did not come', stamp: stamp(A, '2026-12-28T10:02:00Z') } },
      },
      assignments: { [S1]: { op: 'remove', caseId: C2, stamp: stamp(A, '2026-12-28T10:03:00Z') } },
    };
    expect(draftChangeCount(d)).toBe(3);
    expect(draftTouchedCases(d).sort()).toEqual([C1, C2].sort());
    expect(draftChangeCount(null)).toBe(0);
  });

  test('a new case with every field and a cancel is still one change; a live case counts fields', () => {
    const s = stamp(A, '2026-12-28T10:01:00Z');
    const d: DraftData = {
      ...emptyDraft('2026-12-28T10:00:00Z'),
      cases: {
        [C1]: {
          new: { patientId: P1, operation: 'ORIF', stamp: s },
          fields: { plannedOn: '2026-12-29', room: 'OR 1', listPosition: 2, plannedMinutes: 90, standby: false },
          stamps: {},
          cancel: { reason: 'changed mind', stamp: s },
        },
        [C2]: { fields: { room: 'OR 2', listPosition: 1 }, stamps: {} },
      },
      assignments: {},
    };
    expect(draftChangeCount(d)).toBe(1 + 2);
  });
});

describe('applyDraft', () => {
  const now = '2026-12-28T18:00:00.000Z';
  const live: PlanCase[] = [
    { id: C1, patientId: P1, operation: 'ORIF', hospital: null, plannedOn: '2026-12-29', room: 'Room 1', listPosition: 1, plannedMinutes: 90, standby: false, cancelledAt: null, cancelReason: null, status: 'planned' },
    { id: C2, patientId: P1, operation: 'Wash-out', hospital: null, plannedOn: '2026-12-29', room: 'Room 1', listPosition: 2, plannedMinutes: 30, standby: false, cancelledAt: null, cancelReason: null, status: 'running' },
  ];
  const people: PlanAssignment[] = [
    { id: S1, caseId: C1, userId: B, name: 'Bassam', localStaffId: null, role: 'surgeon', state: 'asked', publishedAt: null, removedAt: null },
  ];

  test('fields, cancel, accept, add and remove; started cases keep their plan', () => {
    const NEW = 'c0000000-0000-4000-8000-000000000003';
    const d: DraftData = {
      ...emptyDraft('2026-12-28T10:00:00Z'),
      cases: {
        [C1]: { fields: { room: 'Room 2' }, stamps: { room: stamp(A, now) } },
        [C2]: { fields: { room: 'Room 3' }, stamps: { room: stamp(A, now) } },
        [NEW]: { new: { patientId: P1, operation: 'Release', stamp: stamp(A, now) }, fields: { plannedOn: '2026-12-30', listPosition: 1 }, stamps: {} },
      },
      assignments: {
        [S1]: { op: 'accept', caseId: C1, stamp: stamp(A, now) },
        [S2]: { op: 'add', caseId: NEW, userId: A, name: 'Amira', role: 'anesthesia_provider', stamp: stamp(A, now) },
      },
    };
    const out = applyDraft(live, people, d, now);
    expect(out.cases.find((c) => c.id === C1)!.room).toBe('Room 2');
    expect(out.cases.find((c) => c.id === C2)!.room).toBe('Room 1');
    expect(out.skipped).toEqual([{ key: `case:${C2}`, why: 'The case has started.' }]);
    expect(out.cases.find((c) => c.id === NEW)).toMatchObject({ plannedOn: '2026-12-30', status: 'planned', operation: 'Release' });
    expect(out.assignments.find((a) => a.id === S1)).toMatchObject({ state: 'on', publishedAt: now });
    expect(out.assignments.find((a) => a.id === S2)).toMatchObject({ state: 'on', userId: A });
    // The inputs are untouched.
    expect(live[0]!.room).toBe('Room 1');
    expect(people[0]!.state).toBe('asked');
  });

  test('accepting a withdrawn ask is skipped; adding a person twice is skipped', () => {
    const withdrawn = [{ ...people[0]!, removedAt: now }];
    const d: DraftData = {
      ...emptyDraft('2026-12-28T10:00:00Z'),
      assignments: {
        [S1]: { op: 'accept', caseId: C1, stamp: stamp(A, now) },
        [S2]: { op: 'add', caseId: C1, userId: B, name: 'Bassam', role: 'surgeon', stamp: stamp(A, now) },
      },
    };
    const out = applyDraft(live, [{ ...people[0]!, state: 'on', publishedAt: now }], d, now);
    expect(out.skipped.map((s) => s.why)).toEqual(['Already on this case.']);
    expect(applyDraft(live, withdrawn, { ...d, assignments: { [S1]: d.assignments[S1]! } }, now).skipped[0]!.why).toBe('The ask was withdrawn.');
  });
});

describe('readDraftData', () => {
  test('a good draft is copied; unknown keys are dropped', () => {
    const r = readDraftData({
      version: 1,
      baseAt: '2026-12-28T10:00:00Z',
      extra: 1,
      cases: { [C1]: { fields: { room: 'Room 1' }, stamps: { room: stamp(A, '2026-12-28T10:01:00Z') }, junk: true } },
      assignments: {},
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(Object.keys(r.draft.cases[C1]!).sort()).toEqual(['fields', 'stamps']);
  });

  test('wrong values, missing stamps and bad ids are refused with details', () => {
    const r = readDraftData({
      baseAt: 'soon',
      cases: { 'not-a-uuid': {}, [C1]: { fields: { room: 7, colour: 'red' }, stamps: {} } },
      assignments: { [S1]: { op: 'add', caseId: C1, stamp: stamp(A, '2026-12-28T10:00:00Z') } },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.details.join('\n')).toContain('baseAt');
      expect(r.details.join('\n')).toContain("colour can't be drafted");
      expect(r.details.join('\n')).toContain('needs a person and a role');
    }
  });
});

describe('days', () => {
  test('a day in the mission time zone, wherever the device is', () => {
    const t = new Date('2026-12-28T22:30:00Z');
    expect(dayInZone(t, 'Africa/Nairobi')).toBe('2026-12-29');
    expect(dayInZone(t, 'America/Guatemala')).toBe('2026-12-28');
    expect(dayInZone(t, null)).toBe('2026-12-28');
    expect(tomorrowIn('Africa/Nairobi', t)).toBe('2026-12-30');
    expect(minutesOfDayIn(t, 'Africa/Nairobi')).toBe(90);
  });

  test('days, zones, ranges, labels', () => {
    expect(isValidDay('2026-02-29')).toBe(false);
    expect(isValidDay('2028-02-29')).toBe(true);
    expect(isValidTimeZone('Africa/Nairobi')).toBe(true);
    expect(isValidTimeZone('Mars/Base')).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(dayLabel('2026-12-29')).toBe('Tue 29 Dec');
  });
});

describe('the day list', () => {
  const kase = (over: Partial<DayListCase>): DayListCase => ({
    id: 'x',
    room: 'Room 1',
    listPosition: 1,
    plannedMinutes: 60,
    standby: false,
    cancelledAt: null,
    operation: 'ORIF',
    createdAt: '2026-12-28T10:00:00Z',
    patient: { firstName: 'Rania', lastName: 'Barakat', mrn: '1042' },
    assignments: [
      { name: 'Dr Omar', role: 'surgeon', state: 'on', publishedAt: 'x', removedAt: null },
      { name: 'Asked One', role: 'assistant', state: 'asked', publishedAt: null, removedAt: null },
      { name: 'Nurse K', role: 'anesthesia_provider', state: 'on', publishedAt: 'x', removedAt: null },
    ],
    ...over,
  });

  test('rooms in the mission order, then position; times follow planned minutes; standby last; cancelled out', () => {
    const rows = dayListRows(
      [
        kase({ id: '1', room: 'Room 2', listPosition: 1 }),
        kase({ id: '2', room: 'Room 1', listPosition: 2, plannedMinutes: 30 }),
        kase({ id: '3', room: 'Room 1', listPosition: 1, plannedMinutes: 45 }),
        kase({ id: '4', standby: true }),
        kase({ id: '5', cancelledAt: 'x' }),
      ],
      { roomOrder: ['Room 1', 'Room 2'], startTime: '08:00' },
    );
    expect(rows.map((r) => `${r.room}#${r.position}@${r.time}`)).toEqual([
      'Room 1#1@08:00',
      'Room 1#2@08:45',
      'Room 2#1@08:00',
      'Room 1#1@null',
    ]);
    expect(rows[0]).toMatchObject({ initials: 'R.B.', mrn: '1042', surgeons: ['Dr Omar'], anesthesia: ['Nurse K'] });
    const text = dayListText('2026-12-29', 'Riverside Outreach', rows);
    expect(text.split('\n')[0]).toBe('Riverside Outreach: Tue 29 Dec');
    expect(text).toContain('Standby');
    expect(text).not.toContain('Rania');
    expect(text).not.toContain('Asked One');
  });

  test('a room team fills the empty roles of planned cases, marked as the board marks them', () => {
    const teams = [
      { room: 'Room 1', role: 'surgeon' as const, userId: S1, localStaffId: null, name: 'Dr Team' },
      { room: 'Room 1', role: 'anesthesia' as const, userId: S2, localStaffId: null, name: 'Nurse Team' },
    ];
    const rows = dayListRows(
      [
        kase({ id: '1', room: 'Room 1', listPosition: 1, assignments: [] }),
        kase({ id: '2', room: 'Room 1', listPosition: 2 }),
        kase({ id: '3', room: 'Room 1', listPosition: 3, assignments: [], status: 'running' }),
        kase({ id: '4', room: 'Room 2', listPosition: 1, assignments: [] }),
        kase({ id: '5', standby: true, assignments: [] }),
      ],
      { roomOrder: ['Room 1', 'Room 2'], teams },
    );
    expect(rows.map((r) => [r.surgeons, r.anesthesia])).toEqual([
      [['Dr Team (room team)'], ['Nurse Team (room team)']],
      [['Dr Omar'], ['Nurse K']],
      [[], []],
      [[], []],
      [[], []],
    ]);
    expect(dayListText('2026-12-29', 'T', rows)).toContain('Surgeon: Dr Team (room team) · Anesthesia: Nurse Team (room team)');
  });

  test('assistants have their own label, never under Surgeon', () => {
    const rows = dayListRows([
      kase({
        assignments: [
          { name: 'Dr Omar', role: 'surgeon', state: 'on', publishedAt: 'x', removedAt: null },
          { name: 'Dr Lina', role: 'assistant', state: 'on', publishedAt: 'x', removedAt: null },
        ],
      }),
      kase({ id: '2', listPosition: 2, assignments: [{ name: 'Dr Lina', role: 'assistant', state: 'on', publishedAt: 'x', removedAt: null }] }),
    ]);
    expect(rows[0]).toMatchObject({ surgeons: ['Dr Omar'], assistants: ['Dr Lina'] });
    const lines = dayListText('2026-12-29', 'Amman', rows).split('\n');
    expect(lines).toContain('1. R.B. #1042 · ORIF · Surgeon: Dr Omar · Assistant: Dr Lina');
    expect(lines).toContain('2. R.B. #1042 · ORIF · Surgeon: needed · Assistant: Dr Lina');
  });

  test('initials', () => {
    expect(initialsOf('élodie', 'ngozi')).toBe('É.N.');
    expect(initialsOf('', '')).toBe('?');
  });
});

describe('import matching', () => {
  const people = [
    { id: 'p1', mrn: '1042', firstName: 'Rania', lastName: 'Barakat', dob: '1990-04-02' },
    { id: 'p2', mrn: '1043', firstName: 'Samir', lastName: 'Awad', dob: '1985-01-01T00:00:00Z' },
    { id: 'p3', mrn: null, firstName: 'Samir', lastName: 'Awad', dob: '1985-01-01' },
  ];
  const row = (over: Record<string, unknown>) => ({ plannedOn: '2026-12-29', operation: 'ORIF', ...over });

  test('by record number first, then name and date of birth; never two', () => {
    expect(matchImportRow(row({ mrn: ' 1042 ' }), people)).toEqual({ ok: true, patientId: 'p1', matchedBy: 'mrn' });
    expect(matchImportRow(row({ firstName: ' rania', lastName: 'BARAKAT ', dob: '1990-04-02' }), people)).toEqual({
      ok: true,
      patientId: 'p1',
      matchedBy: 'name_dob',
    });
    expect(matchImportRow(row({ firstName: 'Samir', lastName: 'Awad', dob: '1985-01-01' }), people)).toMatchObject({
      ok: false,
      reason: 'several_matches',
    });
    expect(matchImportRow(row({ mrn: '9999' }), people)).toMatchObject({ ok: false, reason: 'no_match' });
  });

  test("a row's own problems", () => {
    expect(importRowProblems(row({ mrn: '1' }))).toEqual([]);
    expect(importRowProblems({ plannedOn: 'tomorrow', operation: '' })).toHaveLength(3);
  });
});

describe('validators', () => {
  test('settings: values from the lists, a real time zone, rooms de-duplicated', () => {
    const ok = validateSettingsInput({ missionId: null, style: 'planner_assigns', timeZone: 'Africa/Nairobi', rooms: [' Room 1', 'Room 1', 'Room 2'], reminderTime: '17:30' });
    expect(ok).toEqual({ ok: true, value: { missionId: null, style: 'planner_assigns', timeZone: 'Africa/Nairobi', rooms: ['Room 1', 'Room 2'], reminderTime: '17:30' } });
    const bad = validateSettingsInput({ missionId: 'x', style: 'chaos', timeZone: 'Mars/Base', reminderTime: '25:00' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.details).toHaveLength(4);
  });

  test('plan a case and publish', () => {
    expect(validatePlanCaseInput({ patientId: P1, missionId: 'org', plannedOn: '2026-12-29', operation: ' ORIF ' })).toMatchObject({
      ok: true,
      value: { missionId: null, operation: 'ORIF', standby: false },
    });
    expect(validatePlanCaseInput({ patientId: 'x', plannedOn: '29/12', operation: '' }).ok).toBe(false);
    expect(validatePublishInput({ missionId: null, days: ['2026-12-30', '2026-12-29', '2026-12-30'] })).toMatchObject({
      ok: true,
      value: { days: ['2026-12-29', '2026-12-30'], override: [], sendToChat: false },
    });
    expect(validatePublishInput({ missionId: null, days: [] }).ok).toBe(false);
  });
});
