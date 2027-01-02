// Giving and taking back "Triage: cleared" on the phone (the owner's answer Q88;
// ClearanceMarksBox.tsx, utils/anesthesia/assessment.ts). Held here:
// - the button is drawn where the web draws it: the server's answer says the mark is given by
//   hand, and the shared helper the web uses offers it to this kind of account. A door, not a
//   right: nothing here decides who may;
// - the words are the web's, letter for letter (read from the web's own file);
// - a tap asks for the opposite of what the server last said, and nothing else;
// - what the server says when it refuses is drawn as it came, in any language;
// - without an answer read just now there is no button.
// Made-up people only.
import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { fireEvent, render } from '@testing-library/react-native';
import { TRIAGE_MARK_NOT_ALLOWED, TRIAGE_MARK_NOT_NEEDED, canGiveTriageMark, type PatientClearanceResponse } from '@firstline/shared/anesthesia';
import { createI18n, setActiveI18n } from '@firstline/shared/i18n';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';
import {
  MARKS_NEED_CONNECTION,
  TRIAGE_MARK_GIVE,
  TRIAGE_MARK_NOT_SAVED,
  TRIAGE_MARK_NO_CONNECTION,
  TRIAGE_MARK_TAKE_BACK,
  TRIAGE_MARK_WHY_HERE,
  triageMarkOffered,
  type MarksToShow,
} from '../../../../../utils/anesthesia/assessment';
import { REQUEST_NOT_SENT_NO_CONNECTION } from '../../../../../utils/anesthesia/requests';
import { ClearanceMarksBox, type TriageMarkDoor } from '../ClearanceMarksBox';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

const answer = (over: Partial<PatientClearanceResponse> = {}): PatientClearanceResponse => ({
  rule: 'both',
  needed: ['triage', 'anesthesia'],
  status: 'Pre-Op / Not Cleared',
  triage: { cleared: false, fromStatus: false, markedByName: null, markedAt: null },
  anesthesia: { ready: true, assessmentId: 'a-1', byName: 'Dr Made-up Tester', at: new Date(2026, 2, 3, 9, 0).toISOString() },
  missing: ['triage'],
  triageMarkByHand: true,
  ...over,
});
const shownMarks = (over: Partial<PatientClearanceResponse> = {}): MarksToShow => ({ kind: 'shown', clearance: answer(over) });
const given = { cleared: true, fromStatus: false, markedByName: 'Made-up Triage', markedAt: new Date(2026, 2, 3, 9, 30).toISOString() };

function box(marks: MarksToShow, door: Partial<TriageMarkDoor> = {}) {
  const onMark = jest.fn();
  const view = render(<ClearanceMarksBox marks={marks} triage={{ offered: true, busy: false, problem: null, onMark, ...door }} />);
  return { view, onMark };
}

afterEach(() => setActiveI18n(null));

describe('where the button is drawn', () => {
  it('where the web draws it: the answer says by hand, and the shared helper offers it to the account', () => {
    expect(triageMarkOffered(shownMarks(), TRIAGE, false)).toBe(true);
    expect(triageMarkOffered(shownMarks(), 'Coordinator', false)).toBe(true);
    expect(triageMarkOffered(shownMarks(), CLINICIAN, true)).toBe(true);
    expect(triageMarkOffered(shownMarks(), CLINICIAN, false)).toBe(false);
    expect(triageMarkOffered(shownMarks(), undefined, undefined)).toBe(false);
    // The answer decides first: with any other setting the status says it, and there is no button.
    expect(triageMarkOffered(shownMarks({ triageMarkByHand: false }), TRIAGE, true)).toBe(false);
  });

  it('it is the shared helper and nothing of the phone\'s own: the two agree for every kind of account', () => {
    for (const type of [TRIAGE, 'Coordinator', CLINICIAN, 'Scribe', 'made-up kind', '', null, undefined]) {
      for (const admin of [true, false, null, undefined]) {
        expect(triageMarkOffered(shownMarks(), type, admin)).toBe(canGiveTriageMark(type, admin));
      }
    }
  });

  it('without an answer read just now there is no button, whoever asks', () => {
    expect(triageMarkOffered({ kind: 'waiting' }, TRIAGE, true)).toBe(false);
    expect(triageMarkOffered({ kind: 'left_out', why: MARKS_NEED_CONNECTION }, TRIAGE, true)).toBe(false);
    const { view } = box({ kind: 'left_out', why: MARKS_NEED_CONNECTION }, { offered: true });
    expect(view.queryByTestId('clearance-triage-button')).toBeNull();
  });

  it('not offered, or no door handed in: the box shows the marks and no button', () => {
    expect(box(shownMarks(), { offered: false }).view.queryByTestId('clearance-triage')).toBeNull();
    const plain = render(<ClearanceMarksBox marks={shownMarks()} />);
    expect(plain.queryByTestId('clearance-triage')).toBeNull();
    expect(plain.getByTestId('clearance-mark-triage')).toBeTruthy();
  });
});

describe('the button', () => {
  it('offers to give the mark while it is not given, and a tap asks for exactly that', () => {
    const { view, onMark } = box(shownMarks());
    expect(view.getByText(TRIAGE_MARK_GIVE)).toBeTruthy();
    expect(view.queryByText(TRIAGE_MARK_TAKE_BACK)).toBeNull();
    expect(view.getByText(TRIAGE_MARK_WHY_HERE)).toBeTruthy();
    fireEvent.press(view.getByTestId('clearance-triage-button'));
    expect(onMark).toHaveBeenCalledTimes(1);
    expect(onMark).toHaveBeenCalledWith(true);
  });

  it('offers to take it back once it is given, and a tap asks for exactly that', () => {
    const { view, onMark } = box(shownMarks({ triage: given, missing: [] }));
    expect(view.getByText(TRIAGE_MARK_TAKE_BACK)).toBeTruthy();
    expect(view.queryByText(TRIAGE_MARK_GIVE)).toBeNull();
    fireEvent.press(view.getByTestId('clearance-triage-button'));
    expect(onMark).toHaveBeenCalledWith(false);
  });

  it('does nothing while a tap is on its way', () => {
    const { view, onMark } = box(shownMarks(), { busy: true });
    fireEvent.press(view.getByTestId('clearance-triage-button'));
    expect(onMark).not.toHaveBeenCalled();
  });

  it('changes neither mark by itself: what is shown is still the server\'s answer', () => {
    const { view } = box(shownMarks());
    const before = JSON.stringify(view.getByTestId('clearance-mark-triage').props.accessibilityLabel);
    fireEvent.press(view.getByTestId('clearance-triage-button'));
    expect(JSON.stringify(view.getByTestId('clearance-mark-triage').props.accessibilityLabel)).toBe(before);
  });
});

describe('what is said after a tap that did not save', () => {
  it('the server\'s refusal is drawn as it came, in any language', () => {
    // A stand-in catalog: even with a row for the server's sentence, it is not looked up.
    setActiveI18n(createI18n('de', { [TRIAGE_MARK_NOT_ALLOWED]: 'ZZ FALSCH', [TRIAGE_MARK_NOT_NEEDED]: 'ZZ FALSCH', [TRIAGE_MARK_GIVE]: 'ZZ geben' }));
    for (const sentence of [TRIAGE_MARK_NOT_ALLOWED, TRIAGE_MARK_NOT_NEEDED, 'A made-up sentence from the server.']) {
      const { view } = box(shownMarks(), { problem: sentence });
      expect(view.getByTestId('clearance-triage-problem')).toBeTruthy();
      expect(view.getByText(sentence)).toBeTruthy();
      expect(view.queryByText('ZZ FALSCH')).toBeNull();
      // The phone's own words are the reader's.
      expect(view.getByText('ZZ geben')).toBeTruthy();
      view.unmount();
    }
  });

  it('stays said when the marks are gone again because the connection dropped', () => {
    const { view } = box({ kind: 'left_out', why: MARKS_NEED_CONNECTION }, { problem: TRIAGE_MARK_NO_CONNECTION });
    expect(view.getByText(TRIAGE_MARK_NO_CONNECTION)).toBeTruthy();
    expect(view.getByText(MARKS_NEED_CONNECTION)).toBeTruthy();
    expect(view.queryByTestId('clearance-triage-button')).toBeNull();
  });

  it('nothing is said when nothing went wrong', () => {
    expect(box(shownMarks()).view.queryByTestId('clearance-triage-problem')).toBeNull();
  });
});

describe('the words', () => {
  const web = readFileSync(join(__dirname, '..', '..', '..', '..', '..', '..', '..', 'web', 'components', 'patient-chart', 'anesthesia', 'ClearanceMarks.tsx'), 'utf8');

  it('are the web chart\'s, letter for letter', () => {
    expect(web).toContain(`triage.cleared ? "${TRIAGE_MARK_TAKE_BACK}" : "${TRIAGE_MARK_GIVE}"`);
    expect(web).toContain(`>${TRIAGE_MARK_WHY_HERE}</span>`);
    expect(web).toContain(`"${TRIAGE_MARK_NOT_SAVED}"`);
  });

  it('the web draws its button by the same two things the phone asks', () => {
    expect(web).toContain('clearance.triageMarkByHand && canMark');
    expect(web).toContain('canMark={canGiveTriageMark(user?.accountType, user?.isAdmin)}');
  });

  it('the sentence for no connection is the one the requests say, so it has one row for the translators', () => {
    expect(TRIAGE_MARK_NO_CONNECTION).toBe(REQUEST_NOT_SENT_NO_CONNECTION);
    expect(TRIAGE_MARK_NO_CONNECTION).toContain('nothing is kept to send later');
  });
});
