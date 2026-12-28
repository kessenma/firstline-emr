import { caseToStart, outcomeOfStart, NO_CASE_TO_START, START_NEEDS_CONNECTION } from '../myCases/startChoice';
import { caseNoticeTarget } from '../myCases/noticeTarget';

const P = 'p1';
const base = { patientId: P, missionId: 'm1', status: 'planned' as const, cancelledAt: null, listPosition: null, createdAt: '2026-12-01T00:00:00.000Z' };
const today = () => '2026-12-28';

describe('caseToStart (D7: In Surgery starts the nearest planned case)', () => {
  it("picks today's case first, by list position", () => {
    const cases = [
      { ...base, id: 'b', plannedOn: '2026-12-28', listPosition: 2 },
      { ...base, id: 'a', plannedOn: '2026-12-28', listPosition: 1 },
      { ...base, id: 'c', plannedOn: '2026-12-27' },
    ];
    expect(caseToStart(cases, P, today)).toBe('a');
  });

  it('else the nearest day within 7 days, earlier first on a tie', () => {
    const cases = [
      { ...base, id: 'later', plannedOn: '2026-12-30' },
      { ...base, id: 'earlier', plannedOn: '2026-12-26' },
      { ...base, id: 'next', plannedOn: '2026-12-29' },
    ];
    expect(caseToStart(cases, P, today)).toBe('next');
    expect(caseToStart(cases.slice(0, 2), P, today)).toBe('earlier');
  });

  it('ignores cases outside the window, started, cancelled, or of another patient', () => {
    const cases = [
      { ...base, id: 'far', plannedOn: '2027-01-05' },
      { ...base, id: 'old', plannedOn: '2026-12-20' },
      { ...base, id: 'run', plannedOn: '2026-12-28', status: 'running' as const },
      { ...base, id: 'off', plannedOn: '2026-12-28', cancelledAt: '2026-12-27T10:00:00.000Z' },
      { ...base, id: 'other', plannedOn: '2026-12-28', patientId: 'p2' },
      { ...base, id: 'noday', plannedOn: null },
    ];
    expect(caseToStart(cases, P, today)).toBeNull();
  });

  it('says why nothing changed', () => {
    expect(outcomeOfStart('c1', { status: 200 })).toEqual({ kind: 'started', caseId: 'c1' });
    expect(outcomeOfStart('c1', { status: 0 })).toEqual({ kind: 'not_started', message: START_NEEDS_CONNECTION });
    expect(outcomeOfStart('c1', { status: 403, error: 'Only people on this case, planners and admins can start it.' })).toEqual({
      kind: 'not_started',
      message: 'Only people on this case, planners and admins can start it.',
    });
    expect(NO_CASE_TO_START).toMatch(/no planned case/);
  });
});

describe('caseNoticeTarget', () => {
  it("opens the Theatre list for planners' notices, on the notice's day", () => {
    expect(caseNoticeTarget({ type: 'case_list', kind: 'draft_unpublished', missionId: 'm1', day: '2026-12-29' })).toEqual({
      screen: 'TheatreList',
      params: { missionId: 'm1', day: '2026-12-29' },
    });
    expect(caseNoticeTarget({ type: 'case_list', kind: 'no_list_tomorrow', missionId: 'org' })).toEqual({
      screen: 'TheatreList',
      params: { missionId: null },
    });
  });

  it('opens My cases for everyone else', () => {
    expect(caseNoticeTarget({ type: 'case_list', kind: 'put_on', missionId: 'm1', day: '2026-12-29' })).toEqual({
      screen: 'MyCases',
      params: { day: '2026-12-29' },
    });
    expect(caseNoticeTarget({ type: 'case_list', kind: 'published', day: 'not a day' })).toEqual({ screen: 'MyCases', params: undefined });
  });
});
