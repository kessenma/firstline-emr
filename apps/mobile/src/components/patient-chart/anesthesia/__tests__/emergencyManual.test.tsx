// The Stanford Emergency Manual in the app (plan D19): where the button is, what the open manual
// says about whose it is, and that it is only a reader. The PDF library is a stand-in here;
// the real file and what the reader sees were looked at on a simulator.
import React from 'react';
import { Dimensions, Linking, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockBetaFeatures: string[] | undefined;
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockBetaFeatures === undefined ? { displayName: 'Clinic' } : { displayName: 'Clinic', betaFeatures: mockBetaFeatures } }),
}));
jest.mock('../../../../hooks/useAnesthesiaCase', () => ({ usePatientCaseCount: () => 0 }));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('../../../PrivacyCover', () => ({ PrivacyCover: () => null }));

// The PDF viewer: a plain view that remembers what it was given and lets the test turn a page.
const mockPdf: { props: Record<string, any> | null; setPage: jest.Mock } = { props: null, setPage: jest.fn() };
jest.mock('react-native-pdf', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  const Pdf = ReactLocal.forwardRef((props: Record<string, any>, ref: unknown) => {
    mockPdf.props = props;
    ReactLocal.useImperativeHandle(ref, () => ({ setPage: mockPdf.setPage }));
    return <View testID="manual-pdf" />;
  });
  return { __esModule: true, default: Pdf };
});
const mockSource = jest.fn(async (): Promise<{ uri: string } | null> => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }));
jest.mock('../../../../services/emergencyManualFile', () => ({ emergencyManualSource: () => mockSource() }));

import { AnesthesiaScreen } from '../../../../screens/anesthesia/anesthesiaScreen';
import { BETA_LINE } from '../../../../utils/anesthesia/feature';
import {
  EMERGENCY_MANUAL,
  EMERGENCY_MANUAL_CREDIT,
  EMERGENCY_MANUAL_LICENCE_LINE,
  EMERGENCY_MANUAL_NOT_OURS,
  EMERGENCY_MANUAL_UNAVAILABLE,
} from '../../../../utils/anesthesia/emergencyManual';
import { AnesthesiaChartEntry } from '../AnesthesiaChartEntry';
import { EmergencyManualEntry } from '../EmergencyManualEntry';

const frame = (
  <AnesthesiaScreen onBack={jest.fn()}>{() => <Text testID="a-screen-of-the-record">the screen</Text>}</AnesthesiaScreen>
);
const chartEntry = <AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onOpenCases={jest.fn()} />;
/** The button with a screen beside it, as the Info tab has it: what the manual opens over. */
const host = (
  <>
    <EmergencyManualEntry />
    <Text testID="a-screen-of-the-record">the screen</Text>
  </>
);

/** Opens the manual from the button with this testID and waits for the file to be found. */
async function open(view: ReturnType<typeof render>, button = 'anesthesia-emergency-manual') {
  fireEvent.press(view.getByTestId(button));
  await waitFor(() => expect(view.queryByTestId('emergency-manual-opening')).toBeNull());
}

beforeEach(() => {
  mockBetaFeatures = ['anesthesia_record'];
  mockPdf.props = null;
  mockPdf.setPage.mockClear();
  mockSource.mockClear();
  mockSource.mockImplementation(async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }));
});

describe('where the manual is offered', () => {
  it('feature on: the frame of the record’s screens carries the Beta line and no manual button; the button is in each view’s scrolling content (Kyle, Q38, Q64)', () => {
    const view = render(frame);
    expect(view.getByText(BETA_LINE)).toBeTruthy();
    expect(view.getByTestId('a-screen-of-the-record')).toBeTruthy();
    expect(view.queryByLabelText('Emergency manual')).toBeNull();
    expect(view.queryByTestId('anesthesia-emergency-manual')).toBeNull();
  });

  it('feature on: the chart’s Anesthesia record bar, which stays in place, has no manual button (Kyle, Q42)', () => {
    // The chart's button is the first row of the Info tab: see
    // patient-info/__tests__/PatientInfoView.emergencyManual.test.tsx.
    const view = render(chartEntry);
    expect(view.getByText('Start a case')).toBeTruthy();
    expect(view.queryByLabelText('Emergency manual')).toBeNull();
    expect(view.queryByTestId('anesthesia-emergency-manual')).toBeNull();
  });

  it('feature on: the button is a button, closed until someone taps it', () => {
    const view = render(host);
    expect(view.getByTestId('anesthesia-emergency-manual').props.accessibilityRole).toBe('button');
    expect(view.getByLabelText('Emergency manual')).toBeTruthy();
    expect(view.getByText('Emergency manual')).toBeTruthy();
    // No viewer, and the file is not even looked up.
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
    expect(mockSource).not.toHaveBeenCalled();
  });

  it('feature off: no button on a screen left open, none on the chart, none on its own', () => {
    mockBetaFeatures = [];
    const view = render(frame);
    expect(view.getByTestId('anesthesia-feature-off')).toBeTruthy();
    expect(view.queryByTestId('anesthesia-emergency-manual')).toBeNull();
    expect(render(chartEntry).toJSON()).toBeNull();
    expect(render(<EmergencyManualEntry />).toJSON()).toBeNull();
  });

  it('a server that sends no list of beta features: off', () => {
    mockBetaFeatures = undefined;
    expect(render(<EmergencyManualEntry />).toJSON()).toBeNull();
  });

  it('switched off while the manual is open: the manual goes with the button', async () => {
    const view = render(host);
    await open(view);
    expect(view.getByTestId('emergency-manual-viewer')).toBeTruthy();
    mockBetaFeatures = [];
    // The organization's profile told the screen it changed (a new element, so React draws again).
    view.rerender(
      <>
        <EmergencyManualEntry />
        <Text testID="a-screen-of-the-record">the screen</Text>
      </>,
    );
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
    expect(view.queryByTestId('anesthesia-emergency-manual')).toBeNull();
    expect(view.getByTestId('a-screen-of-the-record')).toBeTruthy();
  });
});

describe('the open manual', () => {
  it('opens Stanford’s file from inside the app, over the screen, which stays as it was', async () => {
    const view = render(host);
    await open(view);
    expect(view.getByTestId('manual-pdf')).toBeTruthy();
    expect(mockPdf.props?.source).toEqual({ uri: 'file:///app/assets/SEM_interactive.pdf' });
    expect(mockPdf.props?.page).toBe(1);
    // The screen it was opened from is still mounted underneath.
    expect(view.getByTestId('a-screen-of-the-record')).toBeTruthy();
    fireEvent.press(view.getByTestId('emergency-manual-close'));
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
    expect(view.getByTestId('a-screen-of-the-record')).toBeTruthy();
  });

  it('says whose it is above the pages: title, program, edition, licence, site, unchanged, not ours', async () => {
    const view = render(host);
    await open(view);
    const credit = view.getByTestId('emergency-manual-attribution');
    expect(credit.findByProps({ children: EMERGENCY_MANUAL_CREDIT })).toBeTruthy();
    expect(credit.findByProps({ children: EMERGENCY_MANUAL_LICENCE_LINE })).toBeTruthy();
    expect(credit.findByProps({ children: EMERGENCY_MANUAL_NOT_OURS })).toBeTruthy();
    expect(view.getByText(/Stanford Anesthesia Cognitive Aid Program/)).toBeTruthy();
    expect(view.getByText(/V4\.4/)).toBeTruthy();
    expect(view.getByText(/CC BY-NC-ND 4\.0/)).toBeTruthy();
    expect(view.getByText(/emergencymanual\.stanford\.edu/)).toBeTruthy();
  });

  it('Credits shows the citation Stanford asks for and opens the licence and the site in the browser', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    const view = render(host);
    await open(view);
    fireEvent.press(view.getByTestId('emergency-manual-open-credits'));
    expect(view.getByTestId('emergency-manual-citation').props.children).toBe(EMERGENCY_MANUAL.citation);
    expect(view.getByText(/Non-commercial use only/)).toBeTruthy();
    expect(view.getByText(/Stanford does not endorse Firstline/)).toBeTruthy();
    fireEvent.press(view.getByTestId('emergency-manual-open-licence'));
    expect(openURL).toHaveBeenLastCalledWith('https://creativecommons.org/licenses/by-nc-nd/4.0/');
    fireEvent.press(view.getByTestId('emergency-manual-open-site'));
    expect(openURL).toHaveBeenLastCalledWith('https://emergencymanual.stanford.edu/');
    fireEvent.press(view.getByTestId('emergency-manual-close-credits'));
    expect(view.queryByTestId('emergency-manual-credits')).toBeNull();
    expect(view.getByTestId('manual-pdf')).toBeTruthy();
    openURL.mockRestore();
  });

  it('Contents goes to the PDF’s own first page, and the app shows no page count of its own', async () => {
    const view = render(host);
    await open(view);
    act(() => mockPdf.props?.onLoadComplete(60, '/app/assets/SEM_interactive.pdf'));
    act(() => mockPdf.props?.onPageChanged(18, 60));
    // The manual numbers its events, not its pages: no second number above it.
    expect(view.queryByText(/of 60/)).toBeNull();
    fireEvent.press(view.getByTestId('emergency-manual-contents'));
    expect(mockPdf.setPage).toHaveBeenCalledWith(1);
  });

  it('once its window is in place and the file has loaded, it asks for the page again (iPhone: the top of the page was cut off)', async () => {
    const view = render(host);
    await open(view);
    const modal = view.UNSAFE_getByProps({ animationType: 'slide' });
    // Loaded while the window is still sliding in: nothing yet.
    act(() => mockPdf.props?.onLoadComplete(60, '/app/assets/SEM_interactive.pdf'));
    expect(mockPdf.setPage).not.toHaveBeenCalled();
    act(() => modal.props.onShow());
    expect(mockPdf.setPage).toHaveBeenCalledTimes(1);
    expect(mockPdf.setPage).toHaveBeenCalledWith(1);
  });

  it('remembers the page while the screen it was opened from stays open, and forgets it after', async () => {
    const view = render(host);
    await open(view);
    act(() => mockPdf.props?.onPageChanged(18, 60));
    fireEvent.press(view.getByTestId('emergency-manual-close'));
    await open(view);
    expect(mockPdf.props?.page).toBe(18);

    view.unmount();
    const again = render(host);
    await open(again);
    expect(mockPdf.props?.page).toBe(1);
  });

  it('Android, Display size changed while the manual is open: its window is made again, on the page the reader was on', async () => {
    const before = { window: Dimensions.get('window'), screen: Dimensions.get('screen') };
    const view = render(host);
    await open(view);
    expect(mockPdf.props?.page).toBe(1);
    act(() => mockPdf.props?.onPageChanged(18, 60));
    // The same opening does not jump by itself: the page it was opened on stays.
    expect(mockPdf.props?.page).toBe(1);
    const firstWindow = view.UNSAFE_getByProps({ animationType: 'slide' });

    act(() => Dimensions.set({ window: { ...before.window, scale: before.window.scale + 1 }, screen: before.screen }));
    await waitFor(() => expect(view.queryByTestId('emergency-manual-opening')).toBeNull());
    expect(view.getByTestId('emergency-manual-viewer')).toBeTruthy();
    expect(mockPdf.props?.page).toBe(18);
    expect(view.UNSAFE_getByProps({ animationType: 'slide' })).not.toBe(firstWindow);

    // A change that is not the display size (a rotation, the font size) leaves it alone.
    const sameWindow = view.UNSAFE_getByProps({ animationType: 'slide' });
    act(() => mockPdf.props?.onPageChanged(20, 60));
    act(() => Dimensions.set({ window: { ...Dimensions.get('window'), fontScale: 1.3 }, screen: before.screen }));
    expect(mockPdf.props?.page).toBe(18);
    expect(view.UNSAFE_getByProps({ animationType: 'slide' })).toBe(sameWindow);
    act(() => Dimensions.set(before));
  });

  it('Android’s Back closes the credits first, then the manual, and nothing under it', async () => {
    const view = render(host);
    await open(view);
    fireEvent.press(view.getByTestId('emergency-manual-open-credits'));
    const modal = () => view.UNSAFE_getByProps({ animationType: 'slide' });
    act(() => modal().props.onRequestClose());
    expect(view.queryByTestId('emergency-manual-credits')).toBeNull();
    expect(view.getByTestId('emergency-manual-viewer')).toBeTruthy();
    act(() => modal().props.onRequestClose());
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
    expect(view.getByTestId('a-screen-of-the-record')).toBeTruthy();
  });

  it('a link in the PDF that leads to the web opens in the browser; anything else is left alone', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    const view = render(host);
    await open(view);
    act(() => mockPdf.props?.onPressLink('https://emergencymanual.stanford.edu/'));
    expect(openURL).toHaveBeenCalledWith('https://emergencymanual.stanford.edu/');
    openURL.mockClear();
    act(() => mockPdf.props?.onPressLink('mailto:someone@example.org'));
    act(() => mockPdf.props?.onPressLink('file:///etc/hosts'));
    expect(openURL).not.toHaveBeenCalled();
    openURL.mockRestore();
  });

  it('a file that cannot be found or opened: it says so and points at Stanford’s site', async () => {
    mockSource.mockImplementation(async () => null);
    const view = render(host);
    await open(view);
    expect(view.getByTestId('emergency-manual-unavailable').props.children).toBe(EMERGENCY_MANUAL_UNAVAILABLE);
    expect(view.queryByTestId('manual-pdf')).toBeNull();
    // The credit is still there, and so is the way out.
    expect(view.getByTestId('emergency-manual-attribution')).toBeTruthy();
    fireEvent.press(view.getByTestId('emergency-manual-close'));

    mockSource.mockImplementation(async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }));
    await open(view);
    act(() => mockPdf.props?.onError(new Error('not a PDF')));
    expect(view.getByTestId('emergency-manual-unavailable')).toBeTruthy();
  });

  it('opened from a place that names its own button, it is the same manual', async () => {
    const view = render(<EmergencyManualEntry testID="patient-info-emergency-manual" />);
    await open(view, 'patient-info-emergency-manual');
    expect(view.getByTestId('emergency-manual-attribution')).toBeTruthy();
    expect(mockPdf.props?.source).toEqual({ uri: 'file:///app/assets/SEM_interactive.pdf' });
  });
});
