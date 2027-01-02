// "Before: assessment" on the phone (AssessmentPage.tsx, AssessmentCardView.tsx,
// ClearanceMarksBox.tsx). Held here:
// - the newest assessment reads as the web's card: the shared lines in order, Ready or not, who
//   and when; one saved on this phone says it is waiting to sync;
// - a correction leaves the original readable, struck, with the web's sentence;
// - the two marks are drawn from the server's answer in the web's words, or not at all;
// - the marks are words about a record: they lock and unlock nothing;
// - nothing on the page is fixed on screen.
// Made-up people only; every value is a test value.
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import {
  ASSESSMENT_WORDS,
  CLEARANCES_TITLE,
  CLEARANCE_MARK_TEXT,
  CLEARANCE_NOT_ASKED,
  NOT_READY_LABEL,
  READ_ONLY_MESSAGE,
  READY_LABEL,
  assessmentByLine,
  assessmentLines,
  clearanceMarkViews,
  clearanceRuleLine,
  clearanceStatusLine,
  showEarlierLabel,
  type AssessmentDraft,
  type PatientClearanceResponse,
} from '@firstline/shared/anesthesia';
import {
  ASSESSMENT_SEND_AGAIN,
  MARKS_NEED_CONNECTION,
  MARKS_WAIT_FOR_UPLOAD,
  assessmentRowsFrom,
  type MarksToShow,
  type PhoneAssessmentRow,
} from '../../../../../utils/anesthesia/assessment';
import { WAITING_TO_SYNC } from '../../../../../utils/anesthesia/recordView';
import { unsentMark, type UnsentChange } from '../../../../../utils/anesthesia/unsent';
import { AssessmentPage, type AssessmentPageProps } from '../AssessmentPage';
import type { AssessmentSaveResult } from '../AssessmentFormView';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

const W = ASSESSMENT_WORDS;
const iso = (h: number, min = 0) => new Date(2026, 2, 3, h, min).toISOString();

const stored = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'a-1',
  patient_id: 'p-1',
  case_id: null,
  happened_at: iso(9),
  entered_at: iso(9),
  received_at: iso(9, 1),
  author_name: 'Dr Made-up Tester',
  device_id: 'test-phone-1',
  status: 'final',
  asa_class: 2,
  asa_emergency: 0,
  airway: JSON.stringify({ mallampati: '2', expected_difficult: 'yes' }),
  last_solids_at: new Date(2026, 2, 2, 22, 0).toISOString(),
  history: JSON.stringify({ heart: 'yes' }),
  plan: 'General',
  consent_noted: 1,
  ready: 1,
  note: 'test note',
  ...over,
});

const answer = (over: Partial<PatientClearanceResponse> = {}): PatientClearanceResponse => ({
  rule: 'both',
  needed: ['triage', 'anesthesia'],
  status: 'Pre-Op / Not Cleared',
  triage: { cleared: false, fromStatus: false, markedByName: null, markedAt: null },
  anesthesia: { ready: true, assessmentId: 'a-1', byName: 'Dr Made-up Tester', at: iso(9) },
  missing: ['triage'],
  triageMarkByHand: true,
  ...over,
});

function open(over: Partial<AssessmentPageProps> = {}) {
  const onSave = jest.fn(async (_draft: AssessmentDraft, _replaces: PhoneAssessmentRow | null): Promise<AssessmentSaveResult> => ({ ok: true }));
  const onBack = jest.fn();
  const props: AssessmentPageProps = {
    loading: false,
    rows: [],
    held: new Map(),
    marks: { kind: 'shown', clearance: answer() },
    mayWrite: true,
    weightLine: 'No weight on the chart',
    allergyLine: 'Allergies: not recorded',
    onSave,
    onBack,
    ...over,
  };
  return { view: render(<AssessmentPage {...props} />), onSave, onBack };
}

const textsOf = (node: ReactTestInstance): string[] =>
  node.findAll((n) => (n.type as unknown) === 'Text').map((n) => [n.props.children].flat().join(''));

describe("the newest assessment reads as the web's card", () => {
  it('shows the shared lines in their order, Ready, and who wrote it and when', () => {
    const rows = assessmentRowsFrom([stored()]);
    const { view } = open({ rows });
    const card = view.getByTestId('assessment-card-a-1');
    const expected = [W.newest, READY_LABEL, ...assessmentLines(rows[0]).flatMap((l) => [l.label, l.value]), assessmentByLine(rows[0])];
    expect(textsOf(card)).toEqual(expected);
    expect(assessmentByLine(rows[0])).toBe('Dr Made-up Tester, 3 Mar 2026 09:00.');
    expect(within(card).queryByTestId('assessment-card-sync-mark')).toBeNull();
  });

  it("one saved on this phone and not sent yet says so, in the record's words", () => {
    const { view } = open({ rows: assessmentRowsFrom([stored({ received_at: null })]) });
    expect(view.getByTestId('assessment-card-sync-mark').props.children).toBe(WAITING_TO_SYNC);
  });

  it('one the server refused says so and why, and can be sent again only where that can work', async () => {
    const held = (code: string): UnsentChange => ({
      id: 'h-1',
      table: 'anesthesia_assessments',
      rowId: 'a-1',
      caseId: null,
      patientId: 'p-1',
      op: 'PUT',
      data: stored({ received_at: null }),
      code,
      message: 'Test reason from the server.',
      refusedAt: iso(9, 2),
    });
    const rows = assessmentRowsFrom([stored({ received_at: null })]);
    const onSendAgain = jest.fn(async () => {});
    const refused = open({ rows, held: new Map([['a-1', held('already_replaced')]]), onSendAgain });
    expect(refused.view.getByTestId('assessment-card-sync-mark').props.children).toBe(unsentMark('already_replaced'));
    expect(refused.view.getByText('Test reason from the server.')).toBeTruthy();
    expect(refused.view.queryByTestId('assessment-send-again')).toBeNull();

    const off = open({ rows, held: new Map([['a-1', held('feature_off')]]), onSendAgain });
    await act(async () => {
      fireEvent.press(off.view.getByLabelText(ASSESSMENT_SEND_AGAIN));
    });
    expect(onSendAgain).toHaveBeenCalledTimes(1);
  });

  it("no assessment: the web's sentence, and the button that writes a first one", () => {
    const { view } = open();
    expect(view.getByTestId('assessment-none').props.children).toBe(W.none);
    expect(view.getByTestId('assessment-open-form').props.accessibilityLabel).toBe(W.openNew);
  });
});

describe('a correction keeps the original readable', () => {
  const rows = () =>
    assessmentRowsFrom([
      stored({ status: 'entered_in_error', struck_at: iso(10), struck_by_name: 'Dr Made-up Second' }),
      stored({ id: 'a-2', replaces: 'a-1', happened_at: iso(10), entered_at: iso(10), asa_class: 3, ready: 0, author_name: 'Dr Made-up Second' }),
    ]);

  it('the correction is the newest; the original is kept under "earlier", struck, with who struck it', () => {
    const { view } = open({ rows: rows() });
    expect(textsOf(view.getByTestId('assessment-card-a-2')).slice(0, 2)).toEqual([W.newest, NOT_READY_LABEL]);
    expect(view.queryByTestId('assessment-card-a-1')).toBeNull();
    expect(view.getByTestId('assessment-earlier-toggle').props.accessibilityLabel).toBe(showEarlierLabel(1));
    fireEvent.press(view.getByTestId('assessment-earlier-toggle'));
    const original = view.getByTestId('assessment-card-a-1');
    const texts = textsOf(original);
    expect(texts[0]).toBe(W.earlier);
    // Every answer of the original is still there to read.
    for (const l of assessmentLines(rows()[0])) expect(texts).toContain(l.value);
    expect(texts[texts.length - 1]).toBe(
      'Dr Made-up Tester, 3 Mar 2026 09:00. Struck through by Dr Made-up Second, 3 Mar 2026 10:00: a newer assessment replaced it.',
    );
    const struckValues = original.findAll(
      (n) => (n.type as unknown) === 'Text' && StyleSheet.flatten(n.props.style)?.textDecorationLine === 'line-through',
    );
    expect(struckValues).toHaveLength(assessmentLines(rows()[0]).length);
    expect(view.getByTestId('assessment-earlier-toggle').props.accessibilityLabel).toBe(W.hideEarlier);
  });

  it('the button corrects the newest one, and the save is told which one it replaces', async () => {
    const { view, onSave } = open({ rows: rows() });
    const button = view.getByTestId('assessment-open-form');
    expect(button.props.accessibilityLabel).toBe(W.openCorrection);
    fireEvent.press(button);
    expect(view.getByTestId('assessment-form-title').props.children).toBe(W.openCorrection);
    await act(async () => {
      fireEvent.press(view.getByTestId('assessment-save'));
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    const [draft, replaces] = onSave.mock.calls[0];
    expect(replaces?.id).toBe('a-2');
    expect(draft.asaClass).toBe(3);
    // Saved: the page is back, the form is gone.
    expect(view.queryByTestId('assessment-form')).toBeNull();
  });

  it('while the assessments are still being read the button waits: a correction is never saved as a first one', () => {
    const { view } = open({ loading: true });
    expect(view.queryByTestId('assessment-open-form')).toBeNull();
    expect(view.queryByTestId('assessment-none')).toBeNull();
  });
});

describe('the two marks', () => {
  it("are drawn from the server's answer, in the web's words and order", () => {
    const clearance = answer();
    const { view } = open({ marks: { kind: 'shown', clearance } });
    const views = clearanceMarkViews(clearance);
    expect(textsOf(view.getByTestId('clearance-marks'))).toEqual([
      CLEARANCES_TITLE,
      clearanceStatusLine(clearance.status),
      views[0].text,
      views[0].detail,
      views[1].text,
      views[1].detail,
      clearanceRuleLine(clearance),
    ]);
    expect(views.map((v) => v.text)).toEqual([CLEARANCE_MARK_TEXT.triage.no, CLEARANCE_MARK_TEXT.anesthesia.yes]);
  });

  it('a mark the organization does not ask for says so', () => {
    const clearance = answer({ rule: 'triage', needed: ['triage'], missing: [], triageMarkByHand: false });
    const { view } = open({ marks: { kind: 'shown', clearance } });
    expect(within(view.getByTestId('clearance-mark-anesthesia')).getByText(CLEARANCE_NOT_ASKED)).toBeTruthy();
    expect(view.queryByTestId('clearance-rule')).toBeNull();
  });

  it.each<[string, MarksToShow, string]>([
    ['without a connection', { kind: 'left_out', why: MARKS_NEED_CONNECTION }, MARKS_NEED_CONNECTION],
    ['while an assessment waits to be sent', { kind: 'left_out', why: MARKS_WAIT_FOR_UPLOAD }, MARKS_WAIT_FOR_UPLOAD],
  ])('%s no mark is drawn, only why', (_name, marks, sentence) => {
    const { view } = open({ marks, rows: assessmentRowsFrom([stored({ received_at: null })]) });
    expect(view.getByTestId('clearance-left-out').props.children).toBe(sentence);
    expect(view.queryByTestId('clearance-mark-triage')).toBeNull();
    expect(view.queryByTestId('clearance-mark-anesthesia')).toBeNull();
    const all = textsOf(view.root).join('\n');
    for (const words of Object.values(CLEARANCE_MARK_TEXT)) {
      expect(all).not.toContain(words.yes);
      expect(all).not.toContain(words.no);
    }
  });

  it('lock and unlock nothing: the same page and the same buttons whatever the marks say', () => {
    const rows = assessmentRowsFrom([stored()]);
    const pressables = (marks: MarksToShow) => {
      const { view } = open({ rows, marks });
      return view.root
        .findAll((n) => typeof n.type === 'string' && n.props.accessibilityRole === 'button')
        .map((n) => `${n.props.accessibilityLabel}:${n.props.accessibilityState?.disabled === true ? 'off' : 'on'}`);
    };
    const ready = pressables({ kind: 'shown', clearance: answer({ missing: [] }) });
    const notReady = pressables({
      kind: 'shown',
      clearance: answer({ anesthesia: { ready: false, assessmentId: null, byName: null, at: null }, missing: ['triage', 'anesthesia'] }),
    });
    const leftOut = pressables({ kind: 'left_out', why: MARKS_NEED_CONNECTION });
    expect(ready.length).toBeGreaterThan(1);
    expect(ready.every((p) => p.endsWith(':on'))).toBe(true);
    expect(notReady).toEqual(ready);
    expect(leftOut).toEqual(ready);
  });
});

describe('the page', () => {
  it("an account that can only read is told so, in the record's words, and gets no form", () => {
    const { view } = open({ mayWrite: false, rows: assessmentRowsFrom([stored()]) });
    expect(view.getByTestId('assessment-read-only').props.children).toBe(READ_ONLY_MESSAGE);
    expect(view.queryByTestId('assessment-open-form')).toBeNull();
    expect(view.getByTestId('assessment-card-a-1')).toBeTruthy();
  });

  it('is one scroll view: the way back and the title scroll with it, nothing is fixed', () => {
    const { view, onBack } = open({ rows: assessmentRowsFrom([stored()]) });
    const scroll = view.UNSAFE_getByType(ScrollView);
    expect(scroll.props.stickyHeaderIndices).toBeUndefined();
    expect(within(scroll).getByTestId('assessment-back')).toBeTruthy();
    expect(within(scroll).getByText(W.section)).toBeTruthy();
    expect(within(scroll).getByTestId('clearance-marks')).toBeTruthy();
    const fixed = view.root.findAll(
      (n) => typeof n.type === 'string' && ['absolute', 'fixed', 'sticky'].includes(StyleSheet.flatten(n.props.style)?.position),
    );
    expect(fixed.map((n) => String(n.props.testID ?? n.type))).toEqual([]);
    fireEvent.press(view.getByTestId('assessment-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
