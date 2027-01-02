// The open case with the real case screen around its tabs (round 2, D7 and D12): the page view
// is handed the case's drips, and the Summary shows the case's paper pages with the button to
// add one, on a running case and on a signed one. The phone's tables are stand-ins; made-up
// people and drugs only, every rate a test value.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { PAPER_PAGE_SOURCE } from '@firstline/shared/anesthesia';

let mockCaseRow: Record<string, unknown>;
let mockDripRows: Record<string, unknown>[] = [];
let mockPageRows: Record<string, unknown>[] = [];
const mockQuery = jest.fn((sql: string) => ({
  data: /FROM surgical_cases WHERE id = \?/.test(sql)
    ? [mockCaseRow]
    : /FROM case_infusion_steps /.test(sql)
      ? mockDripRows
      : /FROM patient_media /.test(sql)
        ? mockPageRows
        : [],
  error: null,
}));
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => mockQuery(sql),
  // The Summary's paper pages (PaperPagePanel) also ask for the database and the connection.
  usePowerSync: () => ({ service: { query: async () => [], execute: async () => undefined }, isInitialized: true }),
  useSyncConnection: () => ({ isConnected: true }),
}));
jest.mock('../../../hooks/usePatientListItems', () => ({ usePatientListItems: () => ({ items: [] }) }));
let mockBetaFeatures: string[];
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBetaFeatures } }),
}));
const mockMe = { id: 'user-1', name: 'Dr Amira Haddad', deviceId: 'device-1' };
jest.mock('../../../services/anesthesiaCases', () => ({
  currentAuthor: async () => mockMe,
  takeCharting: jest.fn(async () => {}),
}));
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { accountType: require('@firstline/shared/user').CLINICIAN } }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ goBack: jest.fn() }),
  useRoute: () => ({ params: { caseId: 'case-1' } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
// The tabs as plain buttons that tell the screen which one was pressed.
jest.mock('../../../components/ui/Tabs', () => {
  const ReactLocal = require('react');
  const { Pressable, View } = require('react-native');
  const Pressed = ReactLocal.createContext((_value: string) => {});
  return {
    Tabs: ({ children, onValueChange }: { children: React.ReactNode; onValueChange: (value: string) => void }) => (
      <Pressed.Provider value={onValueChange}>
        <View testID="case-tabs">{children}</View>
      </Pressed.Provider>
    ),
    TabsList: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    TabsTrigger: ({ children, value }: { children: React.ReactNode; value: string }) => {
      const press = ReactLocal.useContext(Pressed);
      return (
        <Pressable testID={`case-tab-${value}`} onPress={() => press(value)}>
          {children}
        </Pressable>
      );
    },
  };
});
jest.mock('../../../components/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../components/ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../components/PrivacyCover', () => ({ PrivacyCover: () => null }));
// The PDF viewer: a plain view that remembers what it was given, so the test can turn a page.
const mockPdf: { props: Record<string, any> | null } = { props: null };
jest.mock('react-native-pdf', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, any>) => {
      mockPdf.props = props;
      return <View testID="manual-pdf" />;
    },
  };
});
jest.mock('../../../services/emergencyManualFile', () => ({
  emergencyManualSource: async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }),
}));

// The paper pages' addresses come from the server: a stand-in that has none to give.
jest.mock('../../../services/paperPages', () => ({
  paperPageAddresses: jest.fn(async () => null),
}));

import AnesthesiaCaseScreen from '../AnesthesiaCaseScreen';

// The first drawing of the whole case screen has run past jest's five seconds on a busy machine.
jest.setTimeout(30_000);

async function openCase() {
  const view = render(<AnesthesiaCaseScreen />);
  await waitFor(() => expect(view.getByTestId('anesthesia-case-stage')).toBeTruthy());
  // Who is signed in arrives a moment later (it is read from storage).
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

const entry = (id: string, at: string, over: Record<string, unknown>) => ({
  id,
  case_id: 'case-1',
  happened_at: at,
  entered_at: at,
  author_id: 'user-1',
  author_name: 'Dr Amira Haddad',
  device_id: 'device-1',
  status: 'final',
  ...over,
});

describe('the case screen: drips on the page, paper pages on the Summary', () => {
  beforeEach(() => {
    mockBetaFeatures = ['anesthesia_record'];
    mockDripRows = [];
    mockPageRows = [];
    mockCaseRow = {
      id: 'case-1',
      patient_id: 'patient-1',
      operation: 'Tibial nail',
      staffing_mode: 'provider',
      technique: 'Spinal',
      template_key: 'spinal',
      status: 'running',
      charting_user_id: 'user-1',
      charting_user_name: 'Dr Amira Haddad',
      charting_device_id: 'device-1',
      charting_since: '2026-03-03T14:00:00.000Z',
      received_at: '2026-03-03T14:00:01.000Z',
    };
  });

  it('a case without a drip has no drip row on its page', async () => {
    const view = await openCase();
    fireEvent.press(view.getByTestId('case-tab-page'));
    expect(view.getByTestId('anesthesia-page-view')).toBeTruthy();
    expect(view.queryByText('Drips')).toBeNull();
    expect(view.queryAllByTestId(/^anesthesia-page-drip-/)).toEqual([]);
  });

  it('hands the case\'s drips to the page: one row each, a stopped one and a running one', async () => {
    // Made-up drugs and test rates. One drip stopped with a typed total, one still running.
    mockDripRows = [
      entry('a', '2026-03-03T14:05:00.000Z', { infusion_id: 'a', step: 'start', drug: 'Madeupofol', rate: 7, rate_unit: 'ml/h' }),
      entry('a2', '2026-03-03T14:20:00.000Z', { infusion_id: 'a', step: 'stop', drug: 'Madeupofol', total: 13, total_unit: 'ml', total_source: 'typed' }),
      entry('b', '2026-03-03T14:10:00.000Z', { infusion_id: 'b', step: 'start', drug: 'Samplamine', rate: 0.0125, rate_unit: 'mcg/kg/min' }),
    ];
    const view = await openCase();
    fireEvent.press(view.getByTestId('case-tab-page'));
    expect(view.getByText('Drips')).toBeTruthy();
    expect(view.getByText('Madeupofol drip')).toBeTruthy();
    expect(view.getByText('Samplamine drip')).toBeTruthy();
    expect(view.getByText('7 ml/h')).toBeTruthy();
    expect(view.getByText('0.0125 mcg/kg/min')).toBeTruthy();
    expect(view.getByText('13 ml')).toBeTruthy();
    expect(view.getByTestId('anesthesia-page-drip-stop-a')).toBeTruthy();
    expect(view.queryByTestId('anesthesia-page-drip-stop-b')).toBeNull();
  });

  it('shows the case\'s paper pages on the Summary, above Sign record, with the button', async () => {
    mockPageRows = [
      { id: 'page-1', url: 'prod/patient-media/page-1.jpg', content_type: 'image/jpeg', source: PAPER_PAGE_SOURCE, case_id: 'case-1', uploaded_at: '2026-03-03 14:30:00.000Z' },
    ];
    const view = await openCase();
    fireEvent.press(view.getByTestId('case-tab-summary'));
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe('Paper pages: 1, kept in the chart');
    expect(view.getByText('Add a photo of the paper record')).toBeTruthy();
    const drawn = JSON.stringify(view.toJSON());
    expect(drawn.indexOf('anesthesia-paper-pages')).toBeLessThan(drawn.indexOf('anesthesia-sign-record'));
    // The panel asked this phone's own tables, for this case and this patient.
    const asked = mockQuery.mock.calls.map((c) => c[0]);
    expect(asked.some((sql) => /FROM patient_media WHERE case_id = \? AND source = \?/.test(sql))).toBe(true);
    expect(asked.some((sql) => /FROM offline_queue WHERE operation = \? AND record_id = \?/.test(sql))).toBe(true);
    await act(async () => {
      await Promise.resolve();
    });
  });

  it('a signed case still shows the pages and the button', async () => {
    mockCaseRow = { ...mockCaseRow, status: 'signed', signed_at: '2026-03-03T15:00:00.000Z', signed_by_name: 'Dr Amira Haddad' };
    mockPageRows = [
      { id: 'page-1', url: 'prod/patient-media/page-1.jpg', content_type: 'image/jpeg', source: PAPER_PAGE_SOURCE, case_id: 'case-1', uploaded_at: '2026-03-03 15:20:00.000Z' },
    ];
    const view = await openCase();
    // A signed case opens on its Summary.
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe('Paper pages: 1, kept in the chart');
    expect(view.getByText(/^Added .+, after the record was signed$/)).toBeTruthy();
    expect(view.getByTestId('anesthesia-paper-add')).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
    });
  });
});
