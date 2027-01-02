// A patient with no date of birth in the phone's chart.
//
// The chart's patient object held TODAY as the date of birth when the patient's row had none
// (or one the phone could not read), and Patient Info showed it: a patient of unknown age read
// as born today. No date must stay no date, and the screen says what the web chart says for
// the same patient: "N/A".
//
// The real chart provider and the real Patient Info view are used here; only the local
// database query and the parts of the screen that are not about this are stand-ins.
import React from 'react';
import { fireEvent, render, renderHook, waitFor, within } from '@testing-library/react-native';
import { format } from 'date-fns';

const mockPatientRow: { current: Record<string, unknown> | null } = { current: null };
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => ({
    data: / FROM patients /.test(sql) && mockPatientRow.current ? [mockPatientRow.current] : [],
    isLoading: false,
    error: null,
    refetch: jest.fn(async () => undefined),
  }),
}));
jest.mock('@/db', () => ({ TABLES: { PATIENTS: 'patients' } }));
// The table names the chart reads from (the real schema file loads the sync library).
jest.mock('../../../db/powerSyncSchema', () => ({
  TABLES: {
    MISSIONS: 'missions',
    NOTES: 'notes',
    PATIENT_MEDIA: 'patient_media',
    VIDEO_CALL_SESSIONS: 'video_call_sessions',
    RX_ORDERS: 'rx_orders',
    MED_ORDERS: 'med_orders',
  },
}));
jest.mock('../../../hooks/usePatientListItems', () => ({
  usePatientListItems: () => ({ items: [], loading: false, error: null, refresh: jest.fn() }),
}));
jest.mock('../../../hooks/useCareTeamActions', () => ({
  useCareTeam: () => ({ careTeam: [], isCurrentUserOnTeam: false, isCurrentUserLead: false }),
}));
jest.mock('../../../hooks/useCareTeamConflicts', () => ({
  useCareTeamConflicts: () => ({ conflicts: [], hasConflict: false }),
}));

// Around the Patient Info view: stand-ins for what is not about the date of birth.
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: View,
    SafeAreaProvider: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('../../../hooks/useMissions', () => ({ useMissions: () => ({ missions: [] }) }));
jest.mock('../../../hooks/useUnitSystem', () => ({ useUnitSystem: () => ({ unitSystem: 'metric' }) }));
jest.mock('../../../hooks/useBottomChrome', () => ({ useSheetMinimized: () => false }));
jest.mock('../../BottomSheet', () => ({ useInsideBottomSheet: () => false }));
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'token-1' } }));
jest.mock('../../../config', () => ({ getApiUrl: (path: string) => `https://emr.example.org/api${path}` }));
jest.mock('../clinical-lists', () => ({
  ClinicalListsProvider: ({ children }: { children: React.ReactNode }) => children,
  ClinicalListsView: () => null,
  ListItemFormSheet: () => null,
}));
jest.mock('../visits', () => ({
  VisitsProvider: ({ children }: { children: React.ReactNode }) => children,
  VisitsView: () => null,
  VitalsFormSheet: () => null,
}));
jest.mock('../anesthesia/EmergencyManualEntry', () => ({ EmergencyManualEntry: () => null }));
jest.mock('../cases/PatientCasesBlock', () => ({ PatientCasesBlock: () => null }));
// The modules seam (hooks/useModule) reads the organization profile: none here, the defaults.
jest.mock('../../../hooks/useOrgProfile', () => ({ useOrgProfile: () => ({ profile: null }) }));
jest.mock('../../units/MeasureEntryField', () => ({ MeasureEntryField: () => null }));
jest.mock('../../units/MeasureValue', () => ({ MeasureValue: () => null }));
jest.mock('../../form/SelectField', () => ({ SingleSelectField: () => null }));
// The edit form's text fields and its Save button, as plain inputs a test can type into.
jest.mock('../../form/TextInputField', () => {
  const { TextInput } = require('react-native');
  return {
    TextInputField: ({ label, value, onChangeText }: { label: string; value: string; onChangeText: (v: string) => void }) => (
      <TextInput testID={`field-${label}`} value={value} onChangeText={onChangeText} />
    ),
  };
});
jest.mock('../../form/FormLayout', () => {
  const { View, Pressable } = require('react-native');
  return {
    FormLayout: ({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) => (
      <View>
        {children}
        {footer}
      </View>
    ),
    FormFooter: ({ onSubmit, submitTestID }: { onSubmit: () => void; submitTestID: string }) => (
      <Pressable testID={submitTestID} onPress={onSubmit} />
    ),
  };
});

import { Alert, Text } from 'react-native';
import { PatientChartProvider, usePatientChart } from '../PatientChartContext';
import { PatientInfoView } from '../patient-info/PatientInfoView';

const row = (dob: unknown) => ({
  id: 'patient-1',
  first_name: 'Made',
  last_name: 'Up',
  gender: 'Female',
  city: 'Amman',
  country: 'Jordan',
  language: 'Arabic',
  phone: JSON.stringify({ countryCode: '+962', phoneNumber: '700000000' }),
  dob,
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <PatientChartProvider patientId="patient-1">{children}</PatientChartProvider>
);

/** The words in the value box next to a Patient Info label. */
function shownFor(view: ReturnType<typeof render>, label: string): string {
  const rows = view.getAllByTestId('read-only-field-row');
  const found = rows.find((r) => within(r).queryByText(`${label}:`));
  if (!found) throw new Error(`no row labelled ${label}`);
  return within(within(found).getByTestId('read-only-field-value'))
    .UNSAFE_getAllByType(Text)
    .map((t) => String(t.props.children))
    .join(' ');
}

const NO_DATE: Array<[string, unknown]> = [
  ['none (null)', null],
  ['an empty text', ''],
  ['only spaces', '   '],
  ['a text that is not a date', 'not a date'],
  ['no such column in the row', undefined],
];

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('a patient with no date of birth, in the phone chart', () => {
  it.each(NO_DATE)('stored date of birth is %s: the chart holds no date, not today', (_name, dob) => {
    mockPatientRow.current = row(dob);
    const { result } = renderHook(() => usePatientChart(), { wrapper });

    expect(result.current.patientInfo?.patientID).toBe('patient-1');
    expect(result.current.patientInfo?.dob).toBeNull();
  });

  it.each(NO_DATE)('stored date of birth is %s: Patient Info says N/A, as the web chart does', (_name, dob) => {
    mockPatientRow.current = row(dob);
    const view = render(<PatientInfoView />, { wrapper });

    expect(shownFor(view, 'Date of Birth')).toBe('N/A');
    // Nowhere on the screen is today's date given as anything of this patient.
    expect(view.queryByText(format(new Date(), 'PPP'))).toBeNull();
  });

  it('a stored date of birth is shown as that calendar day, as before', () => {
    mockPatientRow.current = row('1992-01-10 00:00:00Z');
    const { result } = renderHook(() => usePatientChart(), { wrapper });
    const dob = result.current.patientInfo?.dob as Date;
    expect([dob.getFullYear(), dob.getMonth(), dob.getDate(), dob.getHours()]).toEqual([1992, 0, 10, 0]);

    const view = render(<PatientInfoView />, { wrapper });
    // Q12: the month by name in English too (was "January 10th, 1992")
    expect(shownFor(view, 'Date of Birth')).toBe('10 Jan 1992');
  });

  it('saving another field of such a patient sends that field only: no date of birth', async () => {
    mockPatientRow.current = row(null);
    const fetchMock = jest.fn(async (_url: string, _init: { method: string; body: string }) => ({
      ok: true,
      status: 200,
      text: async () => '',
      json: async () => ({}),
    }));
    (globalThis as unknown as { fetch: unknown }).fetch = fetchMock;
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(<PatientInfoView />, { wrapper });

    fireEvent.press(view.getByTestId('patient-info-edit'));
    fireEvent.changeText(view.getByTestId('field-City'), 'Irbid');
    fireEvent.press(view.getByTestId('patient-info-save'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://emr.example.org/api/patient/patient-1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ city: 'Irbid' });
    expect(init.body).not.toMatch(/dob|birth/i);
  });
});
