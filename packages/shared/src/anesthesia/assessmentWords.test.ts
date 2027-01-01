// The sentences the web chart and the phone both show for a stored assessment and for the two
// marks. One copy: a screen that words one of these by itself would drift from the other.
import { describe, expect, it } from 'bun:test';
import {
  ASSESSMENT_WORDS,
  HISTORY_SIGNS,
  asaChoiceLabel,
  assessmentByLine,
  assessmentOpenLabel,
  showEarlierLabel,
} from './webAssessment';
import {
  CLEARANCE_MARK_TEXT,
  CLEARED_STATUS,
  clearanceMarkViews,
  clearanceRuleLine,
  clearanceStatusLine,
  type PatientClearanceResponse,
} from './webClearance';

const madeUp = (over: Partial<PatientClearanceResponse> = {}): PatientClearanceResponse => ({
  rule: 'both',
  needed: ['triage', 'anesthesia'],
  status: 'Pre-Op / Not Cleared',
  triage: { cleared: false, fromStatus: false, markedByName: null, markedAt: null },
  anesthesia: { ready: false, assessmentId: null, byName: null, at: null },
  missing: ['triage', 'anesthesia'],
  triageMarkByHand: true,
  ...over,
});

describe('the words of a stored assessment', () => {
  it('says who wrote it and when', () => {
    const line = assessmentByLine({
      authorName: 'Dr Made-up Tester',
      happenedAt: '2026-03-03T09:00:00',
      status: 'final',
      struckByName: null,
      struckAt: null,
    });
    expect(line).toBe('Dr Made-up Tester, 3 Mar 2026 09:00.');
  });

  it('a struck one also says who struck it, when, and that a newer one replaced it', () => {
    const line = assessmentByLine({
      authorName: '',
      happenedAt: '2026-03-03T09:00:00',
      status: 'entered_in_error',
      struckByName: 'Dr Made-up Second',
      struckAt: '2026-03-03T10:00:00',
    });
    expect(line).toBe(
      'Unknown, 3 Mar 2026 09:00. Struck through by Dr Made-up Second, 3 Mar 2026 10:00: a newer assessment replaced it.',
    );
  });

  it('names the form by what it does', () => {
    expect(assessmentOpenLabel(false)).toBe(ASSESSMENT_WORDS.openNew);
    expect(assessmentOpenLabel(true)).toBe(ASSESSMENT_WORDS.openCorrection);
    expect(showEarlierLabel(2)).toBe('Show the earlier ones (2)');
    expect(asaChoiceLabel({ numeral: 'II', label: 'Test label' })).toBe('II: Test label');
    expect(HISTORY_SIGNS.map((h) => h.answer)).toEqual(['yes', 'no']);
  });
});

describe('the two marks as a screen shows them', () => {
  it('lists triage first, then anesthesia, each with where it comes from', () => {
    const views = clearanceMarkViews(madeUp());
    expect(views.map((v) => v.mark)).toEqual(['triage', 'anesthesia']);
    expect(views.map((v) => v.text)).toEqual([CLEARANCE_MARK_TEXT.triage.no, CLEARANCE_MARK_TEXT.anesthesia.no]);
    expect(views.map((v) => v.detail)).toEqual(['Not given yet.', 'No assessment yet.']);
    expect(views.every((v) => v.asked)).toBe(true);
  });

  it('a mark that is in says who and when', () => {
    const views = clearanceMarkViews(
      madeUp({
        triage: { cleared: true, fromStatus: false, markedByName: 'Made-up Triage', markedAt: '2026-03-03T08:00:00' },
        anesthesia: { ready: true, assessmentId: 'a1', byName: 'Dr Made-up Tester', at: '2026-03-03T09:00:00' },
        missing: [],
      }),
    );
    expect(views.map((v) => v.yes)).toEqual([true, true]);
    expect(views[0].detail).toBe('Given by Made-up Triage, 3 Mar 2026 08:00.');
    expect(views[1].detail).toBe('Newest assessment by Dr Made-up Tester, 3 Mar 2026 09:00.');
    expect(views.map((v) => v.text)).toEqual([CLEARANCE_MARK_TEXT.triage.yes, CLEARANCE_MARK_TEXT.anesthesia.yes]);
  });

  it('a mark the setting does not ask for is flagged, never hidden', () => {
    const views = clearanceMarkViews(madeUp({ rule: 'triage', needed: ['triage'], missing: [], triageMarkByHand: false }));
    expect(views.map((v) => v.asked)).toEqual([true, false]);
  });

  it('the rule sentence: nothing with the default setting, else what is missing', () => {
    expect(clearanceRuleLine(madeUp({ rule: 'triage', needed: ['triage'], missing: [] }))).toBeNull();
    expect(clearanceRuleLine(madeUp())).toBe(
      `This organization asks for: both. Still missing before the status can be set to ${CLEARED_STATUS}: "${CLEARANCE_MARK_TEXT.triage.yes}" and "${CLEARANCE_MARK_TEXT.anesthesia.yes}".`,
    );
    expect(clearanceRuleLine(madeUp({ missing: [] }))).toBe(
      `This organization asks for: both. Everything asked for is in. The status can now be set to ${CLEARED_STATUS}.`,
    );
    expect(
      clearanceRuleLine(
        madeUp({ status: CLEARED_STATUS, triage: { cleared: true, fromStatus: true, markedByName: null, markedAt: null }, missing: [] }),
      ),
    ).toBe('This organization asks for: both. The patient is past this step.');
  });

  it('the status line', () => {
    expect(clearanceStatusLine(null)).toBe('Status: not set');
    expect(clearanceStatusLine('Pre-Op / Not Cleared')).toBe('Status: Pre-Op / Not Cleared');
  });
});
