// Profile → What's new (W5): the row above the app's version opens the list, and the list tags
// the lines that are new since the seen set this run started with (W11, Q4).
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { markSeen } from '@firstline/shared/whatsNew';

jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { isAdmin: false } }) }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../hooks/useBottomChrome', () => ({ useBottomChromeInset: () => 0 }));
jest.mock('../../../config', () => ({ getActiveBaseUrl: () => 'https://org.example.org' }));
jest.mock('react-native-device-info', () => ({ __esModule: true, default: { getVersion: () => '1.0.1' } }));
jest.mock('../../../whatsNew/launchState', () => {
  const start: { seenAtStart: string[] | null } = { seenAtStart: null };
  return { __start: start, captureLaunchState: () => ({ isFreshInstall: false, storedAtStart: null, seenAtStart: start.seenAtStart }) };
});

import WhatsNewScreen from '../WhatsNewScreen';
import { WhatsNewRow } from '../components/WhatsNewRow';
import { whatsNew } from '../../../whatsNew/data';
import { phoneWhatsNew } from '../../../whatsNew/rules';

const launch = jest.requireMock('../../../whatsNew/launchState') as { __start: { seenAtStart: string[] | null } };
/** jest is a development build: a test build of phone 1.0.1 for a staff reader. */
const staffView = phoneWhatsNew(whatsNew, '1.0.1', true, 'staff');

jest.setTimeout(30_000);

describe('Profile → What\'s new', () => {
  it('the row says what it opens and opens it', () => {
    const onPress = jest.fn();
    const view = render(<WhatsNewRow onPress={onPress} />);
    expect(view.getByText("What's new")).toBeTruthy();
    fireEvent.press(view.getByTestId('profile-whats-new'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('the list tags the lines that came with this update', () => {
    // Read 1.1.0 before this run; `[Unreleased]` arrived with this build.
    launch.__start.seenAtStart = markSeen(staffView.open[1].lines);
    const view = render(<WhatsNewScreen />);
    expect(view.getByText('In testing')).toBeTruthy();
    expect(view.getAllByTestId('whats-new-new')).toHaveLength(staffView.open[0].lines.length);
    expect(view.getByTestId('whats-new-web-link')).toBeTruthy();
  });

  it('everything read: no tags', () => {
    launch.__start.seenAtStart = markSeen(staffView.openLines);
    const view = render(<WhatsNewScreen />);
    expect(view.queryAllByTestId('whats-new-new')).toHaveLength(0);
  });

  it('Profile draws the row just above the version, and the Profile stack has the screen', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const root = path.resolve(__dirname, '../../..');
    const profile = fs.readFileSync(path.join(root, 'screens/user-profile/ProfileScreenView.tsx'), 'utf8');
    expect(profile).toMatch(/<WhatsNewRow onPress=\{\(\) => profileNavigation\?\.navigate\('WhatsNew' as never\)\} \/>\s*<AppVersionFooter \/>/);
    const stack = fs.readFileSync(path.join(root, 'navigation/ProfileStackNavigator.tsx'), 'utf8');
    expect(stack).toContain('<Stack.Screen name="WhatsNew" component={WhatsNewScreen}');
  });
});
