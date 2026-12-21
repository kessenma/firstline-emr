// The first screen's confirm card for a demo server ("Try the demo"). A proposal: when the
// checked server's profile lists the role `doctor`, the card offers both entries, worded as on
// the sign-in screen's demo panel: "Enter the demo" (no role, the admin) and under it "Enter as
// a doctor" with its one line. A demo without the role, and every server that is not a demo,
// shows the card exactly as before.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';

// What the server check answered: set per test, read by the screen through the real card.
let mockState: Record<string, unknown>;
const mockCheck = jest.fn(async (_address: string) => null);
const mockReset = jest.fn();
jest.mock('../../hooks/useServerCheck', () => ({
  useServerCheck: () => ({ state: mockState, check: mockCheck, reset: mockReset }),
}));
const mockSwitch = jest.fn(async (_server: unknown) => true);
jest.mock('../../services/ServerSwitchService', () => ({
  switchToServer: (server: unknown) => mockSwitch(server),
}));
jest.mock('../../config', () => ({
  DEMO_SERVER_URL: 'https://demo.example.org',
  getRecentServers: () => [],
  isServerChosen: () => false,
}));
jest.mock('../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../utils/colors').lightColors,
}));
jest.mock('../../hooks/useAppVersion', () => ({ useAppVersion: () => ({ displayVersion: '1.0' }) }));
jest.mock('lucide-react-native', () => ({ ChevronRight: () => null, TriangleAlert: () => null }));
jest.mock('../../components/ui/AnimatedGradientBackground', () => ({ AnimatedGradientBackground: () => null }));
jest.mock('../../components/ui/Input', () => {
  const { TextInput } = require('react-native');
  return { Input: TextInput };
});
jest.mock('../../components/org/OrgLogo', () => ({ OrgLogo: () => null }));

import ServerChoiceScreen from '../ServerChoiceScreen';

const NOTICE = 'Demo. Made-up patients.';
const NOTE = 'A doctor, not an admin. Chart a made-up case in the anesthesia record.';
const profile = (demo?: { roles: string[]; notice: string }) => ({
  name: 'Example Clinic',
  displayName: 'Example Clinic',
  logoHash: null,
  logoUrls: null,
  ...(demo ? { demo } : {}),
});
const usable = (demo?: { roles: string[]; notice: string }) => ({
  status: 'usable',
  server: { kind: 'firstline', baseUrl: 'https://demo.example.org', profile: profile(demo) },
});

/** Every piece of text on screen, top to bottom. */
const texts = (root: ReactTestInstance) =>
  root.findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string').map((n) => n.props.children as string);

describe('the first screen\'s confirm card', () => {
  beforeEach(() => {
    mockSwitch.mockClear();
    mockSwitch.mockImplementation(async () => true);
    mockCheck.mockClear();
    mockReset.mockClear();
  });

  const open = () => {
    const onChosen = jest.fn();
    return { ...render(<ServerChoiceScreen onChosen={onChosen} />), onChosen };
  };

  describe('a demo that offers the doctor', () => {
    beforeEach(() => {
      mockState = usable({ roles: ['admin', 'doctor'], notice: NOTICE });
    });

    it('shows both entries in order: the notice, "Enter the demo", "Enter as a doctor" with its line, then Change', () => {
      const view = open();
      const all = texts(view.root);
      const at = (text: string) => all.indexOf(text);
      expect(at('Try the demo')).toBe(0);
      expect(at(NOTICE)).toBeGreaterThan(0);
      expect(at('Enter the demo')).toBeGreaterThan(at(NOTICE));
      expect(at('Enter as a doctor')).toBeGreaterThan(at('Enter the demo'));
      expect(at(NOTE)).toBe(at('Enter as a doctor') + 1);
      expect(at('Change')).toBeGreaterThan(at(NOTE));
      expect(at('Sign in with an account instead')).toBeGreaterThan(at('Change'));
      // The main button says which entry it is; "Continue" would not, beside a second one.
      expect(view.queryByText('Continue')).toBeNull();
      expect(mockSwitch).not.toHaveBeenCalled();
    });

    it('"Enter as a doctor" switches to the server and passes the start value doctor on', async () => {
      const view = open();
      await act(async () => {
        fireEvent.press(view.getByText('Enter as a doctor'));
      });
      expect(mockSwitch).toHaveBeenCalledTimes(1);
      expect(view.onChosen).toHaveBeenCalledTimes(1);
      expect(view.onChosen).toHaveBeenCalledWith('doctor');
    });

    it('"Enter the demo" passes on what Continue always did: enter, with no role', async () => {
      const view = open();
      await act(async () => {
        fireEvent.press(view.getByText('Enter the demo'));
      });
      expect(view.onChosen).toHaveBeenCalledWith('enter');
    });

    it('"Sign in with an account instead" is as before', async () => {
      const view = open();
      await act(async () => {
        fireEvent.press(view.getByText('Sign in with an account instead'));
      });
      expect(view.onChosen).toHaveBeenCalledWith('account');
    });

    it('one entry at a time: while the doctor entry runs, nothing else can be tapped', async () => {
      let finish: (switched: boolean) => void = () => undefined;
      mockSwitch.mockImplementation(() => new Promise<boolean>((resolve) => (finish = resolve)));
      const view = open();
      await act(async () => {
        fireEvent.press(view.getByText('Enter as a doctor'));
      });
      // Its own button shows the spinner; the main one keeps its label and is off.
      expect(view.queryByText('Enter as a doctor')).toBeNull();
      fireEvent.press(view.getByText('Enter the demo'));
      fireEvent.press(view.getByText('Change'));
      expect(mockSwitch).toHaveBeenCalledTimes(1);
      expect(mockReset).not.toHaveBeenCalled();
      await act(async () => {
        finish(true);
      });
      expect(view.onChosen).toHaveBeenCalledTimes(1);
      expect(view.onChosen).toHaveBeenCalledWith('doctor');
    });

    it('a switch the person cancelled (unsent changes) chooses nothing', async () => {
      mockSwitch.mockImplementation(async () => false);
      const view = open();
      await act(async () => {
        fireEvent.press(view.getByText('Enter as a doctor'));
      });
      expect(view.onChosen).not.toHaveBeenCalled();
      expect(view.getByText('Enter as a doctor')).toBeTruthy();
    });
  });

  it('a demo without the doctor role: the card exactly as today', async () => {
    mockState = usable({ roles: ['admin'], notice: NOTICE });
    const view = open();
    expect(texts(view.root)).toEqual([
      'Try the demo',
      'Example Clinic',
      'demo.example.org',
      NOTICE,
      'Continue',
      'Change',
      'Sign in with an account instead',
      '1.0',
    ]);
    expect(view.queryByTestId('server-confirm-second-entry')).toBeNull();
    await act(async () => {
      fireEvent.press(view.getByText('Continue'));
    });
    expect(view.onChosen).toHaveBeenCalledWith('enter');
  });

  it('a server that is not a demo: unchanged, and no start value', async () => {
    mockState = usable();
    const view = open();
    expect(texts(view.root)).toEqual([
      'Is this your organization?',
      'Example Clinic',
      'demo.example.org',
      "Check that this is your organization's address before you sign in.",
      'Continue',
      'Change',
      '1.0',
    ]);
    await act(async () => {
      fireEvent.press(view.getByText('Continue'));
    });
    expect(view.onChosen).toHaveBeenCalledWith(undefined);
  });

  it('roles the app does not know, or the doctor as the default, add no second button', () => {
    mockState = usable({ roles: ['doctor', 'admin'], notice: NOTICE });
    expect(open().queryByText('Enter as a doctor')).toBeNull();
    mockState = usable({ roles: ['admin', 'surgeon'], notice: NOTICE });
    expect(open().queryByText('Enter as a doctor')).toBeNull();
  });

  it('the start screen still offers "Try the demo", which checks the demo\'s address', () => {
    mockState = { status: 'idle' };
    const view = open();
    fireEvent.press(view.getByText('Try the demo'));
    expect(mockCheck).toHaveBeenCalledWith('https://demo.example.org');
  });
});
