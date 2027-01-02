// The launch sheet wired into the app (W4, F8): mounted with the main screens, it opens once
// Home has been in front, never on a fresh install or a demo, waits for a call, and the DEBUG
// row raises it. What the host reads is stood in for; the rule and the timing are the real ones.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { markSeen, serializeSeen } from '@firstline/shared/whatsNew';

let mockUser: { isAdmin?: boolean } | null = { isAdmin: false };
let mockProfile: Record<string, unknown> | null = {};
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../../../hooks/useOrgProfile', () => ({ useOrgProfile: () => ({ profile: mockProfile }) }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../config', () => ({ getActiveBaseUrl: () => 'https://org.example.org' }));
jest.mock('../../../utils/dataOnboarding', () => ({ hasCompletedDataOnboarding: () => true }));
jest.mock('../../../whatsNew/seenStore', () => {
  const memory: { value: string | null } = { value: null };
  return {
    __memory: memory,
    readStoredSeen: () => memory.value,
    writeStoredSeen: (text: string) => {
      memory.value = text;
    },
  };
});
jest.mock('../../../whatsNew/launchState', () => {
  const start = { isFreshInstall: false };
  return { __start: start, captureLaunchState: () => ({ ...start, storedAtStart: null, seenAtStart: null }) };
});
jest.mock('react-native-device-info', () => ({ __esModule: true, default: { getVersion: () => '1.0.1' } }));
jest.mock('../../BottomSheet', () => {
  const { Text, View } = require('react-native');
  return {
    BottomSheet: ({ visible, title, children }: { visible: boolean; title: string; children: React.ReactNode }) =>
      visible ? (
        <View testID="sheet">
          <Text>{title}</Text>
          {children}
        </View>
      ) : null,
  };
});

import { WhatsNewLaunchHost } from '../WhatsNewLaunchHost';
import { LAUNCH_TIMING } from '../../../whatsNew/launchController';
import { whatsNewSignals, _resetWhatsNewSignals } from '../../../whatsNew/signals';
import { setCallScreenOpen } from '../../../utils/notifications/callScreen';
import { whatsNew } from '../../../whatsNew/data';
import { phoneWhatsNew } from '../../../whatsNew/rules';
import { _forgetTestBuild } from '../../../whatsNew/testBuild';

const seen = jest.requireMock('../../../whatsNew/seenStore') as { __memory: { value: string | null } };
const launch = jest.requireMock('../../../whatsNew/launchState') as { __start: { isFreshInstall: boolean } };

/** jest runs as a development build: a test build of phone 1.0.1, `[Unreleased]` and 1.1.0 open. */
const staffView = phoneWhatsNew(whatsNew, '1.0.1', true, 'staff');

jest.setTimeout(30_000);

beforeEach(() => {
  jest.useFakeTimers();
  _resetWhatsNewSignals();
  _forgetTestBuild();
  mockUser = { isAdmin: false };
  mockProfile = {};
  seen.__memory.value = null;
  launch.__start.isFreshInstall = false;
});
afterEach(() => {
  setCallScreenOpen('test-call', false);
  jest.useRealTimers();
});

function homeFor(ms: number) {
  act(() => {
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(ms);
  });
}

describe('WhatsNewLaunchHost', () => {
  it('after an update: the sheet opens once Home is in front, with no New tags, and Done closes it', () => {
    const view = render(<WhatsNewLaunchHost />);
    expect(view.queryByTestId('sheet')).toBeNull();
    homeFor(LAUNCH_TIMING.homeDelayMs);
    expect(view.getByText("What's new")).toBeTruthy();
    expect(view.getByText('In testing')).toBeTruthy();
    expect(view.getByText("A What's new sheet once after an update.")).toBeTruthy();
    expect(view.queryAllByTestId('whats-new-new')).toHaveLength(0);
    expect(seen.__memory.value).toBe(serializeSeen(markSeen(staffView.openLines)));
    expect(view.getByTestId('whats-new-web-link')).toBeTruthy();
    fireEvent.press(view.getByTestId('whats-new-done'));
    expect(view.queryByTestId('sheet')).toBeNull();
    // Home again in the same run: no second sheet.
    act(() => whatsNewSignals.homeHidden());
    homeFor(LAUNCH_TIMING.homeDelayMs * 2);
    expect(view.queryByTestId('sheet')).toBeNull();
    view.unmount();
  });

  it('the next start with the lines stored: no sheet', () => {
    seen.__memory.value = serializeSeen(markSeen(staffView.openLines));
    const view = render(<WhatsNewLaunchHost />);
    homeFor(LAUNCH_TIMING.homeDelayMs * 2);
    expect(view.queryByTestId('sheet')).toBeNull();
    view.unmount();
  });

  it('a fresh install: no sheet, the lines stored', () => {
    launch.__start.isFreshInstall = true;
    const view = render(<WhatsNewLaunchHost />);
    homeFor(LAUNCH_TIMING.homeDelayMs);
    expect(view.queryByTestId('sheet')).toBeNull();
    expect(seen.__memory.value).toBe(serializeSeen(markSeen(staffView.openLines)));
    view.unmount();
  });

  it('a demo server: no sheet, the lines stored', () => {
    mockProfile = { demo: { roles: ['admin'] } };
    const view = render(<WhatsNewLaunchHost />);
    homeFor(LAUNCH_TIMING.homeDelayMs);
    expect(view.queryByTestId('sheet')).toBeNull();
    expect(seen.__memory.value).toBe(serializeSeen(markSeen(staffView.openLines)));
    view.unmount();
  });

  it('an admin: the admin phone line is in the sheet', () => {
    mockUser = { isAdmin: true };
    const view = render(<WhatsNewLaunchHost />);
    homeFor(LAUNCH_TIMING.homeDelayMs);
    expect(view.getByText('Admins see which lines are for admins.')).toBeTruthy();
    view.unmount();
  });

  it('a call is up: it waits, and opens after the call', () => {
    setCallScreenOpen('test-call', true);
    const view = render(<WhatsNewLaunchHost />);
    homeFor(LAUNCH_TIMING.homeDelayMs + LAUNCH_TIMING.retryMs * 2);
    expect(view.queryByTestId('sheet')).toBeNull();
    expect(seen.__memory.value).toBeNull();
    setCallScreenOpen('test-call', false);
    act(() => {
      jest.advanceTimersByTime(LAUNCH_TIMING.retryMs);
    });
    expect(view.getByTestId('sheet')).toBeTruthy();
    view.unmount();
  });

  it('the DEBUG row raises it whatever is stored', () => {
    seen.__memory.value = serializeSeen(markSeen(staffView.openLines));
    const view = render(<WhatsNewLaunchHost />);
    act(() => {
      whatsNewSignals.force();
      jest.advanceTimersByTime(LAUNCH_TIMING.forcedDelayMs);
    });
    expect(view.getByTestId('sheet')).toBeTruthy();
    view.unmount();
  });

  it('not mounted (a gate is showing): the signals alone open nothing and store nothing', () => {
    homeFor(LAUNCH_TIMING.homeDelayMs * 2);
    expect(seen.__memory.value).toBeNull();
  });

  it('mounted only with the main screens, past every gate (App.tsx, MainNavigator.tsx)', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const root = path.resolve(__dirname, '../../../..');
    const nav = fs.readFileSync(path.join(root, 'src/navigation/MainNavigator.tsx'), 'utf8');
    expect(nav.match(/<WhatsNewLaunchHost \/>/g)).toHaveLength(1);
    const app = fs.readFileSync(path.join(root, 'App.tsx'), 'utf8');
    // MainNavigator is drawn once, after the waiting room and Update required have had their
    // turn, and only when signed in with the navigator ready; server choice, too old and the
    // sign-in form come after it and need a signed-out person.
    expect(app.match(/<MainNavigator \/>/g)).toHaveLength(1);
    const at = (text: string) => app.indexOf(text);
    expect(at('<WaitingRoomScreen user={user}')).toBeLessThan(at('<MainNavigator />'));
    expect(at('<UpdateRequiredScreen')).toBeLessThan(at('<MainNavigator />'));
    expect(app.slice(at('if (signedIn && isNavigatorReady) {'), at('<MainNavigator />'))).not.toContain('return (\n          <Update');
    for (const gate of ['<ServerChoiceScreen', '<AppTooOldScreen', '<LoginScreen']) {
      expect(at(gate)).toBeGreaterThan(at('<MainNavigator />'));
    }
    expect(app).toContain('if (!signedIn && (!serverChosen || serverChoice.open))');
    expect(app).toContain('if (!signedIn && tooOldForServer)');
  });
});
