// "Start here" drawn and as a sheet: the steps in order with the Beta mark, the links into the
// app, the Emergency manual opened with the app's own viewer and closed back to the page, and
// the sheet staying shut for accounts and organizations that have no Start here. The PDF
// library and the file are stand-ins; the real ones were looked at on a simulator.
import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockUser: { accountType?: string; isAdmin?: boolean } | null;
let mockBetaFeatures: string[] | undefined;
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockBetaFeatures === undefined ? { displayName: 'Clinic' } : { displayName: 'Clinic', betaFeatures: mockBetaFeatures } }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
// The app's sheet: here it only needs to show its title and children while visible.
jest.mock('../../BottomSheet', () => {
  const { Text, View } = require('react-native');
  return {
    BottomSheet: ({ visible, title, children }: { visible: boolean; title: string; children: React.ReactNode }) =>
      visible ? (
        <View testID="sheet">
          <Text testID="sheet-title">{title}</Text>
          {children}
        </View>
      ) : null,
  };
});
const mockNavigate = jest.fn();
jest.mock('../../../services/PushNotificationService', () => ({
  navigateFromService: (...args: unknown[]) => mockNavigate(...args),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('../../PrivacyCover', () => ({ PrivacyCover: () => null }));
jest.mock('react-native-pdf', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  const Pdf = ReactLocal.forwardRef((_props: unknown, ref: unknown) => {
    ReactLocal.useImperativeHandle(ref, () => ({ setPage: jest.fn() }));
    return <View testID="manual-pdf" />;
  });
  return { __esModule: true, default: Pdf };
});
jest.mock('../../../services/emergencyManualFile', () => ({
  emergencyManualSource: async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }),
}));

import { ANESTHESIA_BETA_NOTE } from '@firstline/shared/beta-features';
import {
  EMERGENCY_MANUAL_CREDIT,
  EMERGENCY_MANUAL_LICENCE_LINE,
  EMERGENCY_MANUAL_NOT_OURS,
} from '../../../utils/anesthesia/emergencyManual';
import { startHereContent } from '../startHereContent';
import { StartHereSheet } from '../StartHereSheet';
import { StartHereView } from '../StartHereView';

const content = startHereContent('anesthesia');

beforeEach(() => {
  mockUser = { accountType: 'Doctor', isAdmin: false };
  mockBetaFeatures = ['anesthesia_record'];
  mockNavigate.mockClear();
});

describe('the page', () => {
  it('shows what it is about with the Beta mark and the Beta sentence, then the steps in order', () => {
    const view = render(<StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} />);
    expect(view.getByText('Anesthesia record')).toBeTruthy();
    expect(view.getByTestId('start-here-beta').props.children).toBe('Beta');
    expect(view.getByTestId('start-here-beta-line').props.children).toBe(ANESTHESIA_BETA_NOTE);
    expect(view.getByText('Where things are in this app. Reading this page charts nothing.')).toBeTruthy();
    content.steps.forEach((step, index) => {
      expect(view.getByLabelText(`Step ${index + 1}. ${step.text}`)).toBeTruthy();
      expect(view.getByText(step.where!)).toBeTruthy();
    });
    expect(view.getByText('Guide: Anesthesia record')).toBeTruthy();
  });

  it('a step’s link hands its tab to whoever shows the page', () => {
    const onOpenTab = jest.fn();
    const view = render(<StartHereView content={content} isAdmin={false} onOpenTab={onOpenTab} />);
    fireEvent.press(view.getByLabelText('Open the Patient Dashboard'));
    expect(onOpenTab).toHaveBeenCalledWith('Dashboard');
  });

  it('Open Admin shows to an admin only', () => {
    const plain = render(<StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} />);
    expect(plain.queryByLabelText('Open Admin')).toBeNull();
    const onOpenTab = jest.fn();
    const admin = render(<StartHereView content={content} isAdmin onOpenTab={onOpenTab} />);
    fireEvent.press(admin.getByLabelText('Open Admin'));
    expect(onOpenTab).toHaveBeenCalledWith('Admin');
  });

  it('the guide opens in the browser', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    const view = render(<StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} />);
    fireEvent.press(view.getByTestId('start-here-guide'));
    expect(openURL).toHaveBeenCalledWith('https://docs.firstline.care/clinicians/anesthesia/');
    expect(view.getByText(/needs a connection/)).toBeTruthy();
    openURL.mockRestore();
  });

  it('the Emergency manual is the chart’s button, with whose manual it is under it', () => {
    const view = render(<StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} />);
    const button = view.getByTestId('start-here-emergency-manual');
    expect(button.props.accessibilityLabel).toBe('Emergency manual');
    const credit = view.getByTestId('start-here-manual-credit');
    expect(credit.findByProps({ children: EMERGENCY_MANUAL_NOT_OURS })).toBeTruthy();
    expect(credit.findByProps({ children: EMERGENCY_MANUAL_CREDIT })).toBeTruthy();
    expect(credit.findByProps({ children: EMERGENCY_MANUAL_LICENCE_LINE })).toBeTruthy();
    // Closed until tapped.
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
  });

  it('the manual opens over the page with its attribution, and closes back to the page', async () => {
    const view = render(<StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} />);
    fireEvent.press(view.getByTestId('start-here-emergency-manual'));
    await waitFor(() => expect(view.getByTestId('manual-pdf')).toBeTruthy());
    expect(view.getByTestId('emergency-manual-attribution')).toBeTruthy();
    // The page is still there underneath.
    expect(view.getByTestId('start-here-anesthesia')).toBeTruthy();
    fireEvent.press(view.getByTestId('emergency-manual-close'));
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
    expect(view.getByTestId('start-here-step-emergency-manual')).toBeTruthy();
  });

  it('with the organization’s switch off the manual’s button is not drawn (it is part of the Beta feature)', () => {
    mockBetaFeatures = [];
    const view = render(<StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} />);
    expect(view.queryByTestId('start-here-emergency-manual')).toBeNull();
  });
});

describe('the sheet', () => {
  const sheet = (visible: boolean, onClose = jest.fn(), onLeave = jest.fn()) => (
    <StartHereSheet visible={visible} onClose={onClose} onLeave={onLeave} />
  );

  it('a doctor, switch on: it opens titled Start here with the anesthesia steps', () => {
    const view = render(sheet(true));
    expect(view.getByTestId('sheet-title').props.children).toBe('Start here');
    expect(view.getByTestId('start-here-anesthesia')).toBeTruthy();
  });

  it('closed until asked for', () => {
    expect(render(sheet(false)).queryByTestId('sheet')).toBeNull();
  });

  it('switch off: it never shows, and says it is closed', () => {
    mockBetaFeatures = [];
    const onClose = jest.fn();
    const view = render(sheet(true, onClose));
    expect(view.queryByTestId('sheet')).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });

  it('a server that sends no list of beta features: off', () => {
    mockBetaFeatures = undefined;
    expect(render(sheet(true)).queryByTestId('sheet')).toBeNull();
  });

  it('a triage account, or nobody signed in: nothing', () => {
    mockUser = { accountType: 'Triage', isAdmin: true };
    expect(render(sheet(true)).queryByTestId('sheet')).toBeNull();
    mockUser = null;
    expect(render(sheet(true)).queryByTestId('sheet')).toBeNull();
  });

  it('switched off while it is open: it closes', () => {
    const onClose = jest.fn();
    const view = render(sheet(true, onClose));
    expect(view.getByTestId('sheet')).toBeTruthy();
    mockBetaFeatures = [];
    view.rerender(<StartHereSheet visible onClose={onClose} />);
    expect(view.queryByTestId('sheet')).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });

  it('a step’s link closes the sheet, tells who opened it, and switches tab', () => {
    const onClose = jest.fn();
    const onLeave = jest.fn();
    const view = render(sheet(true, onClose, onLeave));
    fireEvent.press(view.getByLabelText('Open the Patient Dashboard'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('Dashboard');
  });

  it('an admin doctor also gets Open Admin', () => {
    mockUser = { accountType: 'Doctor', isAdmin: true };
    const view = render(sheet(true));
    fireEvent.press(view.getByLabelText('Open Admin'));
    expect(mockNavigate).toHaveBeenCalledWith('Admin');
  });

  it('opening the manual from the sheet leaves the sheet where it was', async () => {
    const onClose = jest.fn();
    const view = render(sheet(true, onClose));
    fireEvent.press(view.getByTestId('start-here-emergency-manual'));
    await waitFor(() => expect(view.getByTestId('manual-pdf')).toBeTruthy());
    act(() => {
      fireEvent.press(view.getByTestId('emergency-manual-close'));
    });
    expect(view.getByTestId('sheet')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
