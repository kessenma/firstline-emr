import { outcomeOfStart, startedWords, START_NEEDS_CONNECTION } from '../myCases/startChoice';
import { caseNoticeTarget } from '../myCases/noticeTarget';

describe('outcomeOfStart (Q26: In Surgery starts today\'s case, or makes one)', () => {
  it("started today's case: 200, made false", () => {
    const out = outcomeOfStart({ status: 200, data: { made: false, case: { id: 'c1' } } });
    expect(out).toEqual({ kind: 'started', caseId: 'c1', made: false });
    if (out.kind === 'started') expect(startedWords(out)[0]).toBe('Case started');
  });

  it('made one and started it: 201, made true', () => {
    const out = outcomeOfStart({ status: 201, data: { made: true, case: { id: 'new' } } });
    expect(out).toEqual({ kind: 'started', caseId: 'new', made: true });
    if (out.kind === 'started') expect(startedWords(out)[1]).toMatch(/no case today, so one was made/);
  });

  it('says why nothing changed', () => {
    expect(outcomeOfStart({ status: 0 })).toEqual({ kind: 'not_started', message: START_NEEDS_CONNECTION });
    expect(outcomeOfStart({ status: 403, error: 'Only people on this case, planners and admins can start it.' })).toEqual({
      kind: 'not_started',
      message: 'Only people on this case, planners and admins can start it.',
    });
    expect(outcomeOfStart({ status: 500 })).toEqual({ kind: 'not_started', message: "The case couldn't be started." });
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
