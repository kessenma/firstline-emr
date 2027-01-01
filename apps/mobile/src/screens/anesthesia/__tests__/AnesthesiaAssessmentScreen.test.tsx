// The phone's assessment screen at the level where reads and writes run
// (AnesthesiaAssessmentScreen.tsx, useAnesthesiaAssessments.ts, AnesthesiaChartEntry.tsx):
// - with the anesthesia record off nothing of it draws, no query runs and no request is made;
// - with it on, the screen reads the phone's own assessments and the chart's facts, and a save
//   goes to the one writer with the patient and the assessment it corrects;
// - the two marks are asked of the server only with a connection and only when nothing waits to
//   be sent; an answer in hand is dropped the moment it could be old;
// - the chart's bar offers the screen only when the chart screen hands it the way in.
// Made-up people only; every value is a test value.
import React from 'react';
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
import {
  ASSESSMENT_WORDS,
  CLEARANCE_MARK_TEXT,
  type PatientClearanceResponse,
} from '@firstline/shared/anesthesia';

let mockFeatures: string[] | undefined;
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockFeatures ? { betaFeatures: mockFeatures } : {} }),
}));

let mockAssessmentRows: Record<string, unknown>[] | undefined = [];
let mockHeldRows: Record<string, unknown>[] = [];
const mockQuery = jest.fn((sql: string, _params?: unknown[], options?: { enabled?: boolean }) => ({
  data:
    options?.enabled === false
      ? undefined
      : /FROM anesthesia_assessments WHERE patient_id = \?/.test(sql)
        ? mockAssessmentRows
        : /FROM anesthesia_unsent/.test(sql)
          ? mockHeldRows
          : [],
  error: null,
}));
let mockConnected = true;
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
  useSyncConnection: () => ({ isConnected: mockConnected, isConnecting: false, connectionQuality: 'good' }),
}));
const mockGetClearance = jest.fn<Promise<PatientClearanceResponse | null>, [string]>();
jest.mock('../../../services/anesthesiaClearance', () => ({
  getClearance: (patientId: string) => mockGetClearance(patientId),
}));
const mockSaveAssessment = jest.fn(async (..._args: unknown[]) => ({ ok: true, id: 'new-id' }));
jest.mock('../../../services/anesthesiaCases', () => ({
  currentAuthor: async () => ({ id: 'user-1', name: 'Dr Made-up Tester', deviceId: 'test-phone-1' }),
  saveAssessment: (...args: unknown[]) => mockSaveAssessment(...args),
  sendUnsentAgain: jest.fn(async () => 0),
}));
jest.mock('../../../hooks/usePatientListItems', () => ({ usePatientListItems: () => ({ items: [] }) }));
jest.mock('../../../hooks/useSecureScreen', () => ({ useSecureScreen: jest.fn() }));
let mockAccountType: string = require('@firstline/shared/user').CLINICIAN;
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { accountType: mockAccountType } }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ goBack: mockGoBack }),
  useRoute: () => ({ params: { patientId: 'patient-1' } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View };
});

import AnesthesiaAssessmentScreen from '../AnesthesiaAssessmentScreen';
import { AnesthesiaChartEntry } from '../../../components/patient-chart/anesthesia/AnesthesiaChartEntry';
import { useClearanceMarks, usePatientAssessments } from '../../../hooks/useAnesthesiaAssessments';
import { MARKS_NEED_CONNECTION, MARKS_WAIT_FOR_UPLOAD, PATIENT_UNSENT_ASSESSMENTS_SQL } from '../../../utils/anesthesia/assessment';
import { FEATURE_OFF_SCREEN } from '../../../utils/anesthesia/feature';
import { PATIENT_ASSESSMENTS_SQL } from '../../../utils/anesthesia/readOnly';

const ON = ['anesthesia_record'];
const iso = (h: number, min = 0) => new Date(2026, 2, 3, h, min).toISOString();
const stored = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'a-1',
  patient_id: 'patient-1',
  case_id: 'case-9',
  happened_at: iso(9),
  entered_at: iso(9),
  received_at: iso(9, 1),
  author_name: 'Dr Made-up Tester',
  status: 'final',
  asa_class: 2,
  plan: 'General',
  ready: 1,
  ...over,
});
const answer: PatientClearanceResponse = {
  rule: 'anesthesia',
  needed: ['anesthesia'],
  status: 'Pre-Op / Not Cleared',
  triage: { cleared: false, fromStatus: false, markedByName: null, markedAt: null },
  anesthesia: { ready: true, assessmentId: 'a-1', byName: 'Dr Made-up Tester', at: iso(9) },
  missing: [],
  triageMarkByHand: false,
};

beforeEach(() => {
  mockFeatures = ON;
  mockAssessmentRows = [stored()];
  mockHeldRows = [];
  mockConnected = true;
  mockAccountType = require('@firstline/shared/user').CLINICIAN;
  mockQuery.mockClear();
  mockGetClearance.mockReset();
  mockGetClearance.mockResolvedValue(answer);
  mockSaveAssessment.mockClear();
  mockGoBack.mockClear();
});

describe('with the anesthesia record off', () => {
  it.each<[string, string[] | undefined]>([
    ['never switched on', undefined],
    ['another feature on', ['something_else']],
  ])('%s: the screen draws its one sentence, runs no query and asks the server nothing', async (_name, features) => {
    mockFeatures = features;
    const view = render(<AnesthesiaAssessmentScreen />);
    expect(view.getByText(FEATURE_OFF_SCREEN)).toBeTruthy();
    expect(view.queryByTestId('assessment-page')).toBeNull();
    expect(view.queryByTestId('clearance-marks')).toBeNull();
    await act(async () => {});
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockGetClearance).not.toHaveBeenCalled();
  });

  it('the chart draws no bar, so no way in', () => {
    mockFeatures = undefined;
    const view = render(<AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onOpenCases={jest.fn()} onOpenAssessment={jest.fn()} />);
    expect(view.toJSON()).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('the hooks themselves run nothing when told it is off', async () => {
    const { result } = renderHook(() => {
      const read = usePatientAssessments('patient-1', false);
      return { read, marks: useClearanceMarks('patient-1', read, { enabled: false }) };
    });
    await act(async () => {});
    expect(mockQuery.mock.calls.every(([, , options]) => options?.enabled === false)).toBe(true);
    expect(result.current.read.rows).toEqual([]);
    expect(mockGetClearance).not.toHaveBeenCalled();
    expect(result.current.marks.kind).not.toBe('shown');
  });
});

describe('with it on', () => {
  it('reads the phone\'s own assessments, shows the newest and the marks the server answered', async () => {
    const view = render(<AnesthesiaAssessmentScreen />);
    expect(view.getByTestId('assessment-card-a-1')).toBeTruthy();
    await waitFor(() => expect(view.getByTestId('clearance-mark-anesthesia')).toBeTruthy());
    expect(view.getByText(CLEARANCE_MARK_TEXT.anesthesia.yes)).toBeTruthy();
    expect(mockGetClearance).toHaveBeenCalledWith('patient-1');
    const asked = new Set(mockQuery.mock.calls.map(([sql]) => sql).filter((sql) => /anesthesia_/.test(sql)));
    expect(asked).toEqual(new Set([PATIENT_ASSESSMENTS_SQL, PATIENT_UNSENT_ASSESSMENTS_SQL]));
  });

  it('a correction is saved through the one writer, with the patient and the assessment it replaces', async () => {
    const view = render(<AnesthesiaAssessmentScreen />);
    fireEvent.press(view.getByLabelText(ASSESSMENT_WORDS.openCorrection));
    await act(async () => {
      fireEvent.press(view.getByTestId('assessment-save'));
    });
    expect(mockSaveAssessment).toHaveBeenCalledTimes(1);
    const [patientId, draft, replaced] = mockSaveAssessment.mock.calls[0] as [string, { asaClass: number }, unknown];
    expect(patientId).toBe('patient-1');
    expect(draft.asaClass).toBe(2);
    expect(replaced).toEqual({ id: 'a-1', caseId: 'case-9', held: null });
  });

  it('a first assessment is saved with nothing to replace', async () => {
    mockAssessmentRows = [];
    const view = render(<AnesthesiaAssessmentScreen />);
    fireEvent.press(view.getByLabelText(ASSESSMENT_WORDS.openNew));
    await act(async () => {
      fireEvent.press(view.getByTestId('assessment-save'));
    });
    expect(mockSaveAssessment.mock.calls[0][2]).toBeNull();
  });

  it('an account that can only read gets no form; the server still decides every write', () => {
    mockAccountType = 'Triage';
    const view = render(<AnesthesiaAssessmentScreen />);
    expect(view.queryByTestId('assessment-open-form')).toBeNull();
    expect(view.getByTestId('assessment-read-only')).toBeTruthy();
  });

  it('the chart\'s bar offers the screen only when the chart hands it the way in', () => {
    const onOpenAssessment = jest.fn();
    const withIt = render(<AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onOpenCases={jest.fn()} onOpenAssessment={onOpenAssessment} />);
    fireEvent.press(withIt.getByLabelText(ASSESSMENT_WORDS.heading));
    expect(onOpenAssessment).toHaveBeenCalledTimes(1);
    const without = render(<AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onOpenCases={jest.fn()} />);
    expect(without.queryByTestId('anesthesia-open-assessment')).toBeNull();
  });
});

describe('the two marks are read from the server, never kept', () => {
  const marks = () =>
    renderHook(() => {
      const read = usePatientAssessments('patient-1');
      return useClearanceMarks('patient-1', read);
    });

  it('with a connection and nothing waiting: asked once, shown', async () => {
    const { result } = marks();
    await waitFor(() => expect(result.current.kind).toBe('shown'));
    expect(mockGetClearance).toHaveBeenCalledTimes(1);
  });

  it('without a connection: not asked, no mark', async () => {
    mockConnected = false;
    const { result } = marks();
    await act(async () => {});
    expect(mockGetClearance).not.toHaveBeenCalled();
    expect(result.current).toEqual({ kind: 'left_out', why: MARKS_NEED_CONNECTION });
  });

  it('a request that gets no answer: no mark', async () => {
    mockGetClearance.mockResolvedValue(null);
    const { result } = marks();
    await waitFor(() => expect(result.current).toEqual({ kind: 'left_out', why: MARKS_NEED_CONNECTION }));
  });

  it('while an assessment waits to be sent: not asked, no mark; asked afresh once the server has it', async () => {
    mockAssessmentRows = [stored({ received_at: null })];
    const { result, rerender } = marks();
    await act(async () => {});
    expect(mockGetClearance).not.toHaveBeenCalled();
    expect(result.current).toEqual({ kind: 'left_out', why: MARKS_WAIT_FOR_UPLOAD });
    mockAssessmentRows = [stored()];
    rerender({});
    await waitFor(() => expect(result.current.kind).toBe('shown'));
    expect(mockGetClearance).toHaveBeenCalledTimes(1);
  });

  it('an answer in hand is dropped when the connection goes, and is not shown again as current when it returns', async () => {
    const { result, rerender } = marks();
    await waitFor(() => expect(result.current.kind).toBe('shown'));
    mockConnected = false;
    rerender({});
    expect(result.current).toEqual({ kind: 'left_out', why: MARKS_NEED_CONNECTION });
    // Back online: the old answer is gone; nothing shows until the server answers again.
    let answerNow: (value: PatientClearanceResponse | null) => void = () => {};
    mockGetClearance.mockReturnValue(new Promise((resolve) => (answerNow = resolve)));
    mockConnected = true;
    rerender({});
    await act(async () => {});
    expect(result.current).toEqual({ kind: 'waiting' });
    await act(async () => answerNow({ ...answer, anesthesia: { ...answer.anesthesia, ready: false } }));
    expect(result.current).toMatchObject({ kind: 'shown', clearance: { anesthesia: { ready: false } } });
  });

  it('a new assessment on the phone drops the answer at once', async () => {
    const { result, rerender } = marks();
    await waitFor(() => expect(result.current.kind).toBe('shown'));
    mockAssessmentRows = [stored({ status: 'entered_in_error' }), stored({ id: 'a-2', replaces: 'a-1', happened_at: iso(10), received_at: null })];
    rerender({});
    expect(result.current).toEqual({ kind: 'left_out', why: MARKS_WAIT_FOR_UPLOAD });
  });

  it('one the server refused is not on its way: it does not hold the marks back', async () => {
    mockAssessmentRows = [stored()];
    mockHeldRows = [
      {
        id: 'h-1',
        table_name: 'anesthesia_assessments',
        row_id: 'a-2',
        patient_id: 'patient-1',
        op: 'PUT',
        data: JSON.stringify(stored({ id: 'a-2', received_at: null, happened_at: iso(10) })),
        code: 'already_replaced',
        message: '',
        refused_at: iso(10, 1),
      },
    ];
    const { result } = marks();
    await waitFor(() => expect(result.current.kind).toBe('shown'));
  });
});
