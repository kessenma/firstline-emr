// A case started from a patient's chart and its mission, on the phone.
//
// Held here:
// - the start form's question comes from the rows this phone holds (the chart's cases, the case
//   lists' slim rows, the missions, who is on which mission), so it is the same offline;
// - the statements that start a case carry the mission, and the request that sends the case
//   carries it to the server; with no mission both are exactly what they were;
// - a case started on a mission, before any sync, reads that mission's Anesthesia settings row
//   (the minutes between rounds on the After tab), and a case with none the organization's.
// Made-up missions, people and numbers only.
import { ANESTHESIA_TABLES, type StartCaseValue } from '@firstline/shared/anesthesia';
import { monitors } from '@firstline/shared/anesthesia/testing';
import {
  CASE_MISSIONS_SQL,
  PATIENT_LISTED_PLANS_SQL,
  PATIENT_PLANS_SQL,
  caseMissionChoice,
  caseMissionFacts,
} from '../anesthesia/caseMission';
import { CASE_MISSION_SETTINGS_SQL, caseMissionSettings, caseSettingsScope } from '../anesthesia/caseSettings';
import { caseFromRow, startCaseStatements, type Statement } from '../anesthesia/rows';
import { buildAnesthesiaRequest } from '../../services/powersync/anesthesiaUpload';

const ME = 'user-me';
const AMMAN = { id: 'mission-amman', name: 'Made-up Amman', status: 'active' };
const BEIRUT = { id: 'mission-beirut', name: 'Made-up Beirut', status: 'planned' };
const OLD = { id: 'mission-old', name: 'Made-up last year', status: 'completed' };
const member = (userId: string, missionId: string, over: Record<string, unknown> = {}) => ({
  user_id: userId,
  mission_id: missionId,
  kind: 'mission',
  left_at: null,
  ...over,
});
const plan = (missionId: string | null, over: Record<string, unknown> = {}) => ({
  mission_id: missionId,
  status: 'planned',
  cancelled_at: null,
  ...over,
});
const rows = (over: Partial<Parameters<typeof caseMissionChoice>[0]> = {}): Parameters<typeof caseMissionChoice>[0] => ({
  cases: [],
  listed: [],
  missions: [AMMAN, BEIRUT, OLD],
  members: [],
  userId: ME,
  ...over,
});

const rowOf = (s: Statement): Record<string, unknown> => {
  const names = /\(([^)]+)\) VALUES/.exec(s.sql)![1]!.split(', ');
  return Object.fromEntries(names.map((n, i) => [n, s.params[i]]));
};

const value: StartCaseValue = {
  operation: 'Test operation',
  staffingMode: 'provider',
  technique: 'Spinal',
  templateKey: 'spinal',
  monitors: monitors('pulse_oximeter'),
  noSeparateWatcher: false,
  staff: [{ role: 'surgeon', userId: null, name: 'Dr Made-up' }],
};
const author = { id: ME, name: 'Dr Test', deviceId: 'device-1' };
const now = '2001-02-03T10:00:00.000Z';
const start = (missionId?: string | null) =>
  startCaseStatements({ caseId: 'case-1', patientId: 'patient-1', value, author, nowIso: now, newId: () => 'staff-1', missionId });

describe('the mission of a case started from a chart, from the phone’s rows', () => {
  it('reads only tables the phone holds, and the patient’s rows by the patient', () => {
    expect(PATIENT_PLANS_SQL).toBe('SELECT mission_id, status, cancelled_at FROM surgical_cases WHERE patient_id = ?');
    expect(PATIENT_LISTED_PLANS_SQL).toBe('SELECT mission_id, status, cancelled_at FROM case_list WHERE patient_id = ?');
    expect(CASE_MISSIONS_SQL).toMatch(/^SELECT id, name, status FROM missions /);
  });

  it('a plan on the chart the phone holds: the case takes that mission', () => {
    expect(caseMissionChoice(rows({ cases: [plan(AMMAN.id)] }))).toEqual({ kind: 'one', mission: { id: AMMAN.id, name: AMMAN.name } });
  });

  it('a plan known only from a case list the person may read counts the same, and the same plan in both is one', () => {
    expect(caseMissionChoice(rows({ listed: [plan(AMMAN.id)] }))).toMatchObject({ kind: 'one', mission: { id: AMMAN.id } });
    expect(caseMissionChoice(rows({ cases: [plan(AMMAN.id)], listed: [plan(AMMAN.id)] }))).toMatchObject({ kind: 'one' });
  });

  it('plans on two missions: the person picks among them', () => {
    const choice = caseMissionChoice(rows({ cases: [plan(AMMAN.id)], listed: [plan(BEIRUT.id)] }));
    expect(choice).toMatchObject({ kind: 'pick', from: 'planned', noMission: false });
    expect(choice.kind === 'pick' && choice.missions.map((m) => m.id)).toEqual([AMMAN.id, BEIRUT.id]);
  });

  it('no plan: the missions this person is on now, not someone else’s, not one they left, not a completed one', () => {
    const members = [
      member(ME, BEIRUT.id),
      member(ME, OLD.id),
      member(ME, AMMAN.id, { left_at: '2001-01-01T00:00:00.000Z' }),
      member('user-other', AMMAN.id),
    ];
    expect(caseMissionFacts(rows({ members })).memberOf).toEqual([BEIRUT.id, OLD.id]);
    expect(caseMissionChoice(rows({ members }))).toEqual({
      kind: 'pick',
      from: 'mine',
      missions: [{ id: BEIRUT.id, name: BEIRUT.name }],
      noMission: true,
    });
  });

  it('no plan and no mission of their own: nothing is asked', () => {
    expect(caseMissionChoice(rows())).toEqual({ kind: 'none' });
    expect(caseMissionChoice(rows({ members: [member(ME, AMMAN.id)], userId: null }))).toEqual({ kind: 'none' });
    // Tables that have not answered, or cannot be read, count as empty.
    expect(caseMissionChoice({ cases: undefined, listed: null, missions: undefined, members: undefined, userId: ME })).toEqual({ kind: 'none' });
  });

  it('a cancelled plan, a started case and a completed mission do not count', () => {
    const cases = [plan(AMMAN.id, { cancelled_at: '2001-01-01T00:00:00.000Z' }), plan(BEIRUT.id, { status: 'running' }), plan(OLD.id)];
    expect(caseMissionChoice(rows({ cases }))).toEqual({ kind: 'none' });
  });
});

describe('starting the case', () => {
  it('the statements carry the mission, and the request that sends the case carries it to the server', () => {
    const row = rowOf(start(AMMAN.id)[0]!);
    expect(row.mission_id).toBe(AMMAN.id);
    expect(caseFromRow(row)).toMatchObject({ id: 'case-1', missionId: AMMAN.id, status: 'running' });

    const { id, ...columns } = row;
    const sent = buildAnesthesiaRequest(ANESTHESIA_TABLES.CASES, 'PUT', String(id), columns, row, 'device-1');
    expect(sent).toMatchObject({
      kind: 'request',
      request: { method: 'POST', path: '/anesthesia/cases', body: { id: 'case-1', patient_id: 'patient-1', mission_id: AMMAN.id } },
    });
  });

  it('with no mission the statements are exactly what they were: no mission column at all', () => {
    const before = startCaseStatements({ caseId: 'case-1', patientId: 'patient-1', value, author, nowIso: now, newId: () => 'staff-1' });
    expect(start(null)).toEqual(before);
    expect(start(undefined)).toEqual(before);
    expect(before[0]!.sql).not.toContain('mission_id');
    expect(caseFromRow(rowOf(before[0]!))).toMatchObject({ missionId: null });
    // The mission adds one column to the case and changes nothing else, nor the people on it.
    const withMission = start(AMMAN.id);
    const { mission_id: _mission, ...rest } = rowOf(withMission[0]!);
    expect(rest).toEqual(rowOf(before[0]!));
    expect(withMission.slice(1)).toEqual(before.slice(1));
  });

  it('a case started on a mission, before any sync, follows that mission’s Anesthesia settings row', () => {
    // What the phone holds: the mission's row (a lead set 10 minutes) and the organization's own.
    const held: Record<string, Record<string, unknown>> = {
      [AMMAN.id]: { scope_key: AMMAN.id, mission_id: AMMAN.id, recovery_round_minutes: 10 },
      org: { scope_key: 'org', mission_id: null, recovery_round_minutes: 25 },
    };
    const settingsOf = (missionId: string | null) => caseMissionSettings(held[caseSettingsScope(missionId)]);
    expect(CASE_MISSION_SETTINGS_SQL).toBe('SELECT * FROM mission_anesthesia_settings WHERE scope_key = ?');

    const onMission = caseFromRow(rowOf(start(AMMAN.id)[0]!))!;
    expect(caseSettingsScope(onMission.missionId)).toBe(AMMAN.id);
    expect(settingsOf(onMission.missionId)).toMatchObject({ recoveryRoundMinutes: 10, fromMission: true });

    // The fault this closes: with no mission the case read the organization's row.
    const onNone = caseFromRow(rowOf(start(null)[0]!))!;
    expect(caseSettingsScope(onNone.missionId)).toBe('org');
    expect(settingsOf(onNone.missionId)).toMatchObject({ recoveryRoundMinutes: 25 });
  });
});
