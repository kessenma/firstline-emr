// The full-screen "Update Firstline" notice (screens/UpdateRequiredScreen.tsx), PRG10.
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../components/ui/AnimatedGradientBackground', () => ({ AnimatedGradientBackground: () => null }));
jest.mock('../../components/org/OrgLogo', () => ({ OrgLogo: () => null }));
jest.mock('../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: null, displayName: 'Example Clinic', isNamed: true, logoUri: null, isDemo: false, demo: null }),
}));
jest.mock('../../hooks/useAppVersion', () => ({ useAppVersion: () => ({ displayVersion: '1.0.142 (143)' }) }));
jest.mock('../../config', () => ({ getActiveBaseUrl: () => 'https://clinic.example.org' }));
jest.mock('../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../utils/colors').lightColors,
}));

import UpdateRequiredScreen, {
  UPDATE_DATA_SENTENCE,
  UPDATE_SENTENCE,
  UPDATE_TITLE,
  buildNeededLine,
} from '../UpdateRequiredScreen';

const URL = 'https://firstline.care/download/';

describe('the "Update Firstline" notice', () => {
  it('says what is wrong and that the data stays, as an alert', () => {
    const view = render(<UpdateRequiredScreen updateUrl={URL} minimumBuild={150} />);
    expect(view.getByText(UPDATE_TITLE)).toBeTruthy();
    expect(view.getByText(UPDATE_SENTENCE)).toBeTruthy();
    expect(view.getByText(UPDATE_DATA_SENTENCE)).toBeTruthy();
    expect(view.getByLabelText(`${UPDATE_TITLE}. ${UPDATE_SENTENCE}`).props.accessibilityRole).toBe('alert');
  });

  it('names this build, the build needed and the server', () => {
    const view = render(<UpdateRequiredScreen updateUrl={URL} minimumBuild={150} />);
    expect(view.getByText('This phone: 1.0.142 (143) · needs build 150 or later')).toBeTruthy();
    expect(view.getByText(/Example Clinic/)).toBeTruthy();
    expect(view.getByText('clinic.example.org')).toBeTruthy();
    expect(buildNeededLine('7', 9)).toBe('This phone: 7 · needs build 9 or later');
  });

  it('"Get the update" opens the store link the server named', () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const view = render(<UpdateRequiredScreen updateUrl={URL} minimumBuild={150} />);
    expect(view.getByText(URL)).toBeTruthy();
    fireEvent.press(view.getByTestId('update-required-open-store'));
    expect(open).toHaveBeenCalledWith(URL);
    open.mockRestore();
  });

  it('offers nothing that signs out or deletes local data', () => {
    const view = render(<UpdateRequiredScreen updateUrl={URL} minimumBuild={150} />);
    expect(view.queryByText(/sign out/i)).toBeNull();
    expect(view.queryByText(/delete/i)).toBeNull();
  });
});
