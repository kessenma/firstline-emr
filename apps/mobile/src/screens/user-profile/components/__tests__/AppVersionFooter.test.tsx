// The last line of Profile shows the app's version and build.
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: { getVersion: () => '1.0.141', getBuildNumber: () => '142' },
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
}));

import { AppVersionFooter } from '../AppVersionFooter';

describe('AppVersionFooter', () => {
  it('reads "Firstline <version> (<build>)"', () => {
    const { getByTestId } = render(<AppVersionFooter />);
    expect(getByTestId('profile-app-version').props.children).toEqual(['Firstline ', '1.0.141 (142)']);
  });
});
