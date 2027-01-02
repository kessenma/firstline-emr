// The phone's assessment in another language (docs/features/languages): the words are drawn in
// the language the app is set to, and nothing a person picked or typed is changed by it.
// - every fixed sentence the phone adds has a row for the translators, and only those;
// - the form draws the reader's words, keeps a picked choice as the list's own value and a
//   typed text as typed;
// - the card and the two marks are drawn in the reader's words, typed text as typed;
// - English comes out exactly as before.
// Made-up words stand in for a translation, so a test never looks like a real one.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import {
  AIRWAY_ITEMS,
  ASSESSMENT_WORDS,
  CLEARANCES_TITLE,
  CLEARANCE_MARK_TEXT,
  HISTORY_ITEMS,
  NOT_READY_LABEL,
  READY_LABEL,
  RECORD_WORD_CONTEXT,
  TECHNIQUES,
  type AssessmentDraft,
  type PatientClearanceResponse,
} from '@firstline/shared/anesthesia';
import { createI18n, messageKey, setActiveI18n } from '@firstline/shared/i18n';
import * as phone from '../../../../../utils/anesthesia/assessment';
import { WAITING_TO_SYNC } from '../../../../../utils/anesthesia/recordView';
import { AssessmentFormView } from '../AssessmentFormView';
import { AssessmentPage, type AssessmentPageProps } from '../AssessmentPage';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

const W = ASSESSMENT_WORDS;
const word = (text: string) => messageKey(text, RECORD_WORD_CONTEXT);

const CATALOG: Record<string, string> = {
  [W.section]: 'W-section',
  [W.openNew]: 'W-new',
  [W.technique]: 'W-technique',
  [W.note]: 'W-note',
  [W.newest]: 'W-newest',
  [W.lastSolids]: 'W-solids',
  [word(TECHNIQUES[0])]: 'W-first-technique',
  [word(AIRWAY_ITEMS[0].label)]: 'W-first-airway',
  [word(HISTORY_ITEMS[0].label)]: 'W-first-history',
  [word(READY_LABEL)]: 'W-ready',
  [word(NOT_READY_LABEL)]: 'W-not-ready',
  [word(CLEARANCE_MARK_TEXT.triage.no)]: 'W-triage-no',
  'Nothing picked is kept as "{choice}".': 'W-kept {choice}',
  '{item}: yes': 'W-yes {item}',
  [CLEARANCES_TITLE]: 'W-marks',
  'Status: {status}': 'W-status {status}',
  'Pre-Op / Not Cleared': 'W-stored-status',
  [phone.FASTING_PICK]: 'W-pick',
  [phone.FASTING_CHANGE]: 'W-change',
  [phone.FASTING_CLEAR]: 'W-clear',
  [phone.MARKS_NEED_CONNECTION]: 'W-no-connection',
  [phone.ASSESSMENT_BACK]: 'W-back',
  [WAITING_TO_SYNC]: 'W-waiting',
};

afterEach(() => setActiveI18n(null));

const row = (over: Partial<phone.PhoneAssessmentRow> = {}): phone.PhoneAssessmentRow => ({
  id: 'a-1',
  patientId: 'p-1',
  caseId: null,
  happenedAt: new Date(2026, 2, 3, 9, 0).toISOString(),
  enteredAt: new Date(2026, 2, 3, 9, 0).toISOString(),
  receivedAt: '',
  updatedAt: '',
  authorId: null,
  authorName: 'Dr Made-up Tester',
  deviceId: 'test-phone-1',
  uploadedById: null,
  status: 'final',
  struckAt: null,
  struckById: null,
  struckByName: null,
  replaces: null,
  asaClass: null,
  asaEmergency: false,
  airway: {},
  lastSolidsAt: null,
  lastClearFluidsAt: null,
  history: {},
  plan: null,
  consentNoted: false,
  ready: false,
  note: 'test note as typed',
  onServer: false,
  ...over,
});

const page = (over: Partial<AssessmentPageProps> = {}) =>
  render(
    <AssessmentPage
      loading={false}
      rows={[]}
      held={new Map()}
      marks={{ kind: 'left_out', why: phone.MARKS_NEED_CONNECTION }}
      mayWrite
      weightLine="1 test kg"
      allergyLine="Allergy: test-allergen"
      onSave={async () => ({ ok: true })}
      onBack={() => {}}
      {...over}
    />,
  );

describe('the fixed sentences the phone adds', () => {
  it('each has a row for the translators, and the list holds nothing else', () => {
    const constants = [
      phone.FASTING_PICK,
      phone.FASTING_CHANGE,
      phone.FASTING_CLEAR,
      phone.FASTING_CANCEL,
      phone.FASTING_DONE,
      phone.FASTING_WHEELS_NOTE,
      phone.ASSESSMENT_BACK,
      phone.ASSESSMENT_LOADING,
      phone.ASSESSMENT_SEND_AGAIN,
      phone.ASSESSMENT_SENDING,
      phone.MARKS_NEED_CONNECTION,
      phone.MARKS_WAIT_FOR_UPLOAD,
      phone.TRIAGE_MARK_GIVE,
      phone.TRIAGE_MARK_TAKE_BACK,
      phone.TRIAGE_MARK_WHY_HERE,
      phone.TRIAGE_MARK_NOT_SAVED,
      phone.TRIAGE_MARK_NO_CONNECTION,
    ];
    expect(phone.ASSESSMENT_SENTENCES.map((m) => m.message).sort()).toEqual([...constants].sort());
  });

  it('every sentence constant the file exports is on that list or is named here as never translated', () => {
    // The Ready note is drawn by readyUnpickedNote().
    const notListed = new Set(['READY_UNPICKED_NOTE', 'PATIENT_UNSENT_ASSESSMENTS_SQL']);
    const listed = new Set(phone.ASSESSMENT_SENTENCES.map((m) => m.message));
    const texts = Object.entries(phone).filter(([name, value]) => typeof value === 'string' && !notListed.has(name));
    expect(texts.length).toBe(17);
    expect(texts.filter(([, value]) => !listed.has(value as string))).toEqual([]);
  });

  it('English is what the constants say', () => {
    expect(phone.readyUnpickedNote()).toBe(phone.READY_UNPICKED_NOTE);
    expect(phone.assessmentSyncMark({ id: 'a-1', onServer: false }, new Map())).toBe(WAITING_TO_SYNC);
  });
});

describe('in another language', () => {
  beforeEach(() => setActiveI18n(createI18n('de', CATALOG)));

  it('the form draws the words of that language', () => {
    const view = render(<AssessmentFormView replaces={null} weightLine="1 test kg" allergyLine="Allergy: test-allergen" onSave={async () => ({ ok: true })} onCancel={() => {}} />);
    expect(view.getByTestId('assessment-form-title').props.children).toBe('W-new');
    expect(view.getByText('W-first-airway')).toBeTruthy();
    expect(view.getByText('W-first-history')).toBeTruthy();
    expect(view.getByLabelText('W-yes W-first-history')).toBeTruthy();
    expect(view.getByText('W-solids')).toBeTruthy();
    // The two fasting fields: the button to the wheels, in the language.
    expect(view.getAllByText('W-pick').length).toBe(2);
    expect(view.getByLabelText('W-solids: W-pick')).toBeTruthy();
    expect(view.getByTestId('assessment-ready-unpicked').props.children).toBe('W-kept W-not-ready');
  });

  it('a kept fasting time is read back as a day and a time, with the buttons in the language', () => {
    const kept = row({ lastSolidsAt: new Date(2026, 2, 2, 22, 7).toISOString() });
    const view = render(<AssessmentFormView replaces={kept} weightLine="1 test kg" allergyLine="Allergy: test-allergen" onSave={async () => ({ ok: true })} onCancel={() => {}} />);
    expect(view.getByLabelText('W-solids: W-change')).toBeTruthy();
    expect(view.getByLabelText('W-solids: W-clear')).toBeTruthy();
    // Digits stay digits: the day and the clock as picked.
    expect(String(view.getByTestId('assessment-last-solids-read-back').props.children)).toMatch(/22:07/);
  });

  it('a picked choice is kept as the list\'s own value, and typed text as typed', async () => {
    const saved: AssessmentDraft[] = [];
    const view = render(
      <AssessmentFormView
        replaces={null}
        weightLine="1 test kg"
        allergyLine="Allergy: test-allergen"
        onSave={async (draft) => {
          saved.push(draft);
          return { ok: true };
        }}
        onCancel={() => {}}
      />,
    );
    fireEvent.press(view.getByLabelText('W-technique: W-first-technique'));
    fireEvent.press(view.getByLabelText(`${W.readyQuestion}: W-ready`));
    fireEvent.press(view.getByLabelText('W-yes W-first-history'));
    fireEvent.changeText(view.getByTestId('assessment-note'), 'Ready test note, typed');
    await act(async () => {
      fireEvent.press(view.getByTestId('assessment-save'));
    });
    expect(saved).toHaveLength(1);
    expect(saved[0].technique).toBe(TECHNIQUES[0]);
    expect(saved[0].ready).toBe(true);
    expect(saved[0].history).toEqual({ [HISTORY_ITEMS[0].key]: 'yes' });
    expect(saved[0].note).toBe('Ready test note, typed');
  });

  it('the page, the card and its marks are drawn in that language; the typed note is shown as typed', () => {
    const view = page({ rows: [row()] });
    expect(view.getByText('W-section')).toBeTruthy();
    expect(view.getByLabelText('W-back')).toBeTruthy();
    expect(view.getByText('W-newest')).toBeTruthy();
    expect(view.getByTestId('assessment-card-ready').props.children).toBe('W-not-ready');
    expect(view.getByTestId('assessment-card-sync-mark').props.children).toBe('W-waiting');
    // A line of the card: its label in that language, what was typed as typed.
    expect(view.getByText('W-note')).toBeTruthy();
    expect(view.getByText('test note as typed')).toBeTruthy();
    expect(view.getByText('W-marks')).toBeTruthy();
    expect(view.getByTestId('clearance-left-out').props.children).toBe('W-no-connection');
  });

  it('a mark from the server is drawn in that language, the stored status by its own word', () => {
    const clearance: PatientClearanceResponse = {
      rule: 'both',
      needed: ['triage', 'anesthesia'],
      status: 'Pre-Op / Not Cleared',
      triage: { cleared: false, fromStatus: false, markedByName: null, markedAt: null },
      anesthesia: { ready: false, assessmentId: null, byName: null, at: null },
      missing: ['triage', 'anesthesia'],
      triageMarkByHand: true,
    };
    const view = page({ marks: { kind: 'shown', clearance } });
    expect(view.getByTestId('clearance-status').props.children).toBe('W-status W-stored-status');
    expect(view.getByText('W-triage-no')).toBeTruthy();
    // The answer itself is not touched.
    expect(clearance.status).toBe('Pre-Op / Not Cleared');
  });
});
