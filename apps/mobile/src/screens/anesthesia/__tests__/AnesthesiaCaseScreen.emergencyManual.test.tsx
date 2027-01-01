// The Emergency manual on the open case, with the real case screen around the tab's view
// (round 2, D15): the button belongs to the tab's own scroll view and not to the frame above it
// (the Beta line, the case's header, the tabs), and the page last read is kept by the case, so
// it outlives a form and a change of tab. Leaving the case forgets it.
// The PDF library is a stand-in; made-up people only.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';

let mockCaseRow: Record<string, unknown>;
const mockQuery = jest.fn((sql: string) => ({
  data: /FROM surgical_cases WHERE id = \?/.test(sql) ? [mockCaseRow] : [],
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

import AnesthesiaCaseScreen from '../AnesthesiaCaseScreen';

// The first drawing of the whole case screen has run past jest's five seconds on a busy machine.
jest.setTimeout(30_000);

const ROW = 'anesthesia-now-emergency-manual';

type Json = ReactTestRendererJSON;
const isNode = (n: Json | string): n is Json => typeof n !== 'string';
function find(tree: Json | Json[] | null, testID: string): Json | null {
  if (tree === null) return null;
  for (const node of Array.isArray(tree) ? tree : [tree]) {
    if (node.props.testID === testID) return node;
    const below = find((node.children ?? []).filter(isNode), testID);
    if (below) return below;
  }
  return null;
}

async function openCase() {
  const view = render(<AnesthesiaCaseScreen />);
  await waitFor(() => expect(view.getByTestId('anesthesia-case-stage')).toBeTruthy());
  // Who is signed in arrives a moment later (it is read from storage).
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

/** Opens the manual from the row with this testID and waits until the file is found. */
async function openManual(view: ReturnType<typeof render>, row = ROW) {
  mockPdf.props = null;
  await act(async () => {
    fireEvent.press(view.getByTestId(row));
  });
  await waitFor(() => expect(mockPdf.props).not.toBeNull(), { timeout: 10_000 });
  return mockPdf.props!;
}

function closeManual(view: ReturnType<typeof render>) {
  fireEvent.press(view.getByTestId('emergency-manual-close'));
  expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
}

describe('the case screen: the Emergency manual row', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockBetaFeatures = ['anesthesia_record'];
    mockPdf.props = null;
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
  afterEach(() => {
    jest.useRealTimers();
  });

  it('is the first child of the tab’s scroll content, and no part of the frame above it', async () => {
    const view = await openCase();
    const scroll = find(view.toJSON(), 'anesthesia-now-view')!;
    const content = (scroll.children ?? []).filter(isNode)[0];
    expect((content.children ?? []).filter(isNode)[0].props.testID).toBe(ROW);
    // One button on the screen, and it is inside the scroll view: the tabs and the header hold none.
    expect(view.getAllByLabelText('Emergency manual')).toHaveLength(1);
    expect(view.getByTestId('anesthesia-now-view').findAllByProps({ testID: ROW }).length).toBeGreaterThan(0);
    expect(view.getByTestId('case-tabs').findAllByProps({ accessibilityLabel: 'Emergency manual' })).toHaveLength(0);
    // The frame's own parts are not inside the scroll view.
    expect(view.getByTestId('anesthesia-now-view').findAllByProps({ testID: 'anesthesia-case-stage' })).toHaveLength(0);
  });

  it('each tab that has the row shows its own; the page view shows none', async () => {
    const view = await openCase();
    fireEvent.press(view.getByTestId('case-tab-summary'));
    expect(view.getByTestId('anesthesia-summary-emergency-manual')).toBeTruthy();
    expect(view.queryByTestId(ROW)).toBeNull();
    fireEvent.press(view.getByTestId('case-tab-page'));
    expect(view.queryByLabelText('Emergency manual')).toBeNull();
  });

  it('opens over the tab and closes back onto the same tab', async () => {
    const view = await openCase();
    fireEvent.press(view.getByTestId('case-tab-summary'));
    await openManual(view, 'anesthesia-summary-emergency-manual');
    expect(view.getByTestId('emergency-manual-attribution')).toBeTruthy();
    closeManual(view);
    expect(view.getByTestId('anesthesia-summary-view')).toBeTruthy();
    expect(view.queryByTestId('anesthesia-now-view')).toBeNull();
  });

  it('the page last read outlives a form opened from the tab', async () => {
    const view = await openCase();
    const first = await openManual(view);
    expect(first.page).toBe(1);
    act(() => first.onPageChanged(7));
    closeManual(view);

    // A form takes the tab's place, and the button goes with the tab.
    fireEvent.press(view.getByText('Note'));
    expect(view.queryByTestId('anesthesia-now-view')).toBeNull();
    expect(view.queryByTestId(ROW)).toBeNull();
    fireEvent.press(view.getByLabelText('Cancel'));
    expect(view.getByTestId('anesthesia-now-view')).toBeTruthy();

    expect((await openManual(view)).page).toBe(7);
  });

  it('the page last read is the same from another tab of the case', async () => {
    const view = await openCase();
    const first = await openManual(view);
    act(() => first.onPageChanged(12));
    closeManual(view);
    fireEvent.press(view.getByTestId('case-tab-summary'));
    expect((await openManual(view, 'anesthesia-summary-emergency-manual')).page).toBe(12);
  });

  it('leaving the case forgets the page', async () => {
    const view = await openCase();
    const first = await openManual(view);
    act(() => first.onPageChanged(7));
    closeManual(view);
    view.unmount();
    const again = await openCase();
    expect((await openManual(again)).page).toBe(1);
  });

  it('Beta feature off: the screen says so and draws no row', async () => {
    mockBetaFeatures = [];
    const view = render(<AnesthesiaCaseScreen />);
    expect(view.getByTestId('anesthesia-feature-off')).toBeTruthy();
    expect(view.queryByLabelText('Emergency manual')).toBeNull();
    expect(view.queryByTestId('anesthesia-now-view')).toBeNull();
  });
});
