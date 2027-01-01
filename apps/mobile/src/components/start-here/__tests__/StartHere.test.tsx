// "Start here" drawn: the steps in order with the Beta mark, the links into the app, the
// Emergency manual opened with the app's own viewer and closed back to the page, and the way
// back to whoever shows it. Who gets a Start here at all is startHereContent.test.ts; where it
// shows is SettingsSheet.startHere.test.tsx. The PDF library and the file are stand-ins; the
// real ones were looked at on a simulator.
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

let mockBetaFeatures: string[] | undefined;
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockBetaFeatures === undefined ? { displayName: 'Clinic' } : { displayName: 'Clinic', betaFeatures: mockBetaFeatures } }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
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
import { StartHereView } from '../StartHereView';

const content = startHereContent('anesthesia');

beforeEach(() => {
  mockBetaFeatures = ['anesthesia_record'];
});

describe('the page', () => {
  it('shows what it is about with the Beta mark and the Beta sentence, then the steps in order', () => {
    const view = render(<StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} />);
    expect(view.getByText('Anesthesia record')).toBeTruthy();
    expect(view.getByTestId('start-here-beta').props.children).toBe('In review');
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

describe('the way back', () => {
  it('shown inside another screen it offers the way back there, by name', () => {
    const onPress = jest.fn();
    const view = render(
      <StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} back={{ label: 'Settings', onPress }} />,
    );
    fireEvent.press(view.getByLabelText('Back to Settings'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shown on its own it has none', () => {
    const view = render(<StartHereView content={content} isAdmin={false} onOpenTab={jest.fn()} />);
    expect(view.queryByTestId('start-here-back')).toBeNull();
  });
});
