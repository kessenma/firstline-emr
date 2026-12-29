// The open case's frame at big text (the header with the title and Hand over, and the tab
// names). At the largest accessibility size on a small phone the header took the whole screen:
// Hand over grew to two thirds of the width and the title beside it wrapped one letter to a
// line, so the tabs and the record under them could not be reached. With the header mended, the
// bar a second device shows under the tabs ("charting on another device") did the same to the
// tab's content and to its own Take over button. Held here as jest can see
// it: which texts stop growing and where, where Hand over sits, that nothing is cut, and that
// the lines under the tabs give way to the tab. How it
// looks was seen on a simulator. Made-up people only.
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: mockFontScale }),
}));

let mockCaseRow: Record<string, unknown>;
const mockQuery = jest.fn((sql: string) => ({
  data: /FROM surgical_cases WHERE id = \?/.test(sql) ? [mockCaseRow] : [],
  error: null,
}));
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => mockQuery(sql),
}));
jest.mock('../../../hooks/usePatientListItems', () => ({ usePatientListItems: () => ({ items: [] }) }));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: ['anesthesia_record'] } }),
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
jest.mock('../../../components/ui/Tabs', () => {
  const { View } = require('react-native');
  const Pass = ({ children }: { children: React.ReactNode }) => <View>{children}</View>;
  return { Tabs: Pass, TabsList: Pass, TabsTrigger: Pass };
});
jest.mock('../../../components/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../components/ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));

import AnesthesiaCaseScreen from '../AnesthesiaCaseScreen';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';

// A busy machine draws the whole case screen slowly: more room than jest's five seconds per test.
jest.setTimeout(30_000);

/** iOS's text scale at its largest accessibility size, and at its first one. */
const LARGEST = 3.12;
const FIRST_ACCESSIBILITY = 1.79;

async function openCase() {
  const view = render(<AnesthesiaCaseScreen />);
  await waitFor(() => expect(view.getByTestId('anesthesia-case-stage')).toBeTruthy(), { timeout: 10_000 });
  // Who is signed in arrives a moment later (it is read from storage), and Hand over with it.
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

/** True when the element with this testID has the Hand over button somewhere inside it. */
const holdsHandOver = (view: ReturnType<typeof render>, testID: string) =>
  view.getByTestId(testID).findAllByProps({ testID: 'anesthesia-open-handover' }).length > 0;

/** The header's title column came out this wide. */
const titleIs = (view: ReturnType<typeof render>, width: number) =>
  fireEvent(view.getByTestId('anesthesia-case-title'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: 40 } } });

describe('the open case’s header and tabs at big text', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockFontScale = 1;
    mockCaseRow = {
      id: 'case-1',
      patient_id: 'patient-1',
      operation: 'Closed reduction, left wrist',
      staffing_mode: 'surgeon_led',
      technique: 'Sedation',
      template_key: 'ketamine',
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

  it('default text size: Hand over is beside the title, as before', async () => {
    const view = await openCase();
    expect(holdsHandOver(view, 'anesthesia-case-header-row')).toBe(true);
    expect(view.queryByTestId('anesthesia-case-header-below')).toBeNull();
  });

  for (const scale of [FIRST_ACCESSIBILITY, LARGEST]) {
    it(`text scale ${scale}: Hand over is on a row of its own under the title, still one button`, async () => {
      mockFontScale = scale;
      const view = await openCase();
      expect(holdsHandOver(view, 'anesthesia-case-header-row')).toBe(false);
      expect(holdsHandOver(view, 'anesthesia-case-header-below')).toBe(true);
      expect(view.getAllByLabelText('Hand over charting')).toHaveLength(1);
      // The row under the title is inside the header, above the tabs.
      expect(holdsHandOver(view, 'anesthesia-case-frame-header')).toBe(true);
    });
  }

  it('the largest text size: the header’s texts and the tab names stop growing at the limit for fixed parts', async () => {
    mockFontScale = LARGEST;
    const view = await openCase();
    const capOf = (props: { maxFontSizeMultiplier?: number }) => props.maxFontSizeMultiplier;
    expect(capOf(view.getByTestId('anesthesia-case-title').props)).toBe(CHROME_MAX_FONT_SCALE);
    expect(capOf(view.getByTestId('anesthesia-case-stage').props)).toBe(CHROME_MAX_FONT_SCALE);
    expect(capOf(view.getByText('Hand over').props)).toBe(CHROME_MAX_FONT_SCALE);
    for (const tab of ['Watcher', 'Now', 'Page', 'Summary']) {
      expect(capOf(view.getByLabelText(`${tab} tab`).props)).toBe(CHROME_MAX_FONT_SCALE);
    }
    // Every tab is still drawn, and the tab's own content keeps the person's text size.
    expect(capOf(view.getByText('Planned drugs').props)).toBeUndefined();
    expect(capOf(view.getByText('Ketamine').props)).toBeUndefined();
  });

  it('nothing of the header is cut: no line limit, no fixed height on the header or its texts', async () => {
    mockFontScale = LARGEST;
    const view = await openCase();
    for (const id of ['anesthesia-case-title', 'anesthesia-case-stage']) {
      const text = view.getByTestId(id);
      expect(text.props.numberOfLines).toBeUndefined();
      expect(StyleSheet.flatten(text.props.style).height).toBeUndefined();
    }
    // The whole operation is in the title (the patient is not in this test's database).
    expect(String(view.getByTestId('anesthesia-case-title').props.children)).toMatch(/ · Closed reduction, left wrist$/);
    for (const id of ['anesthesia-case-frame-header', 'anesthesia-case-header-row', 'anesthesia-case-header-below']) {
      const box = StyleSheet.flatten(view.getByTestId(id).props.style);
      expect(box.height).toBeUndefined();
      expect(box.maxHeight).toBeUndefined();
      expect(box.overflow).toBeUndefined();
    }
  });

  it('the lines under the tab names share one area that gives way to the tab and scrolls; the tab keeps a share of the screen', async () => {
    // Another device charts this case: the frame shows the bar with Take over charting.
    mockCaseRow = { ...mockCaseRow, charting_device_id: 'device-2' };
    mockFontScale = LARGEST;
    const view = await openCase();
    const strips = view.getByTestId('anesthesia-case-strips');
    const inStrips = (testID: string) => strips.findAllByProps({ testID }).length > 0;
    const inBody = (testID: string) => view.getByTestId('anesthesia-case-body').findAllByProps({ testID }).length > 0;
    expect(inStrips('anesthesia-charting-bar')).toBe(true);
    expect(inStrips('anesthesia-take-over')).toBe(true);
    expect(inBody('anesthesia-charting-bar')).toBe(false);
    // As tall as its lines, first to shrink, no height of its own: it scrolls when it is short.
    const stripsStyle = StyleSheet.flatten(strips.props.style);
    expect(stripsStyle).toMatchObject({ flexGrow: 0, flexShrink: 1 });
    expect(stripsStyle.height).toBeUndefined();
    expect(stripsStyle.maxHeight).toBeUndefined();
    // The tab's content keeps three tenths of the window (667 pt here) whatever the lines need.
    const body = StyleSheet.flatten(view.getByTestId('anesthesia-case-body').props.style);
    expect(body).toMatchObject({ flex: 1, minHeight: 200 });
    // The bar's own text keeps the person's text size.
    const barTexts = view.getByTestId('anesthesia-charting-bar').findAllByType(Text);
    expect(barTexts.length).toBeGreaterThan(1);
    for (const text of barTexts) {
      expect(text.props.maxFontSizeMultiplier).toBeUndefined();
    }
  });

  it('the title’s size stops where its longest word still fits its width, and never goes under the app’s own size', async () => {
    mockCaseRow = { ...mockCaseRow, operation: 'Hemiarthroplasty' };
    mockFontScale = LARGEST;
    const view = await openCase();
    const cap = () => view.getByTestId('anesthesia-case-title').props.maxFontSizeMultiplier as number;
    // Room to spare: the limit for fixed parts.
    titleIs(view, 300);
    expect(cap()).toBe(CHROME_MAX_FONT_SCALE);
    // Narrower: under that limit, so the 16 letters stay on one line.
    titleIs(view, 230);
    expect(cap()).toBeGreaterThan(1);
    expect(cap()).toBeLessThan(CHROME_MAX_FONT_SCALE);
    // Too narrow even at the app's own size: it stays at that size and wraps.
    titleIs(view, 120);
    expect(cap()).toBe(1);
  });
});
