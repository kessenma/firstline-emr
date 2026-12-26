// The sign-in screen on a demo server: "Enter the demo" comes in as the server's default (no
// role is sent, as before), and "Enter as a clinician" sends the one word `doctor`, only on a
// server whose profile lists that role. Coming from the confirm card still enters as the default.
import React from 'react';
import { ActivityIndicator } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockRoles: string[] | null;
let mockEntryNote: string | undefined;
/** The server's profile as the screen holds it; `dataShape` is the server's number. */
let mockProfile: { displayName: string; dataShape?: number } | null;
/** This app's number, for the tests that stand in a newer build. */
let mockAppShape: number;
jest.mock('../../utils/dataShape', () => {
  const real = jest.requireActual('../../utils/dataShape');
  return { ...real, dataShapeStanding: (profile: unknown) => real.dataShapeStanding(profile, mockAppShape) };
});
jest.mock('../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => {
    const demo = mockRoles
      ? {
          roles: mockRoles,
          notice: 'Demo. Made-up patients.',
          ...(mockEntryNote ? { entryNote: mockEntryNote } : {}),
        }
      : null;
    return { profile: mockProfile, displayName: 'Example Clinic', isNamed: true, logoUri: null, isDemo: demo !== null, demo };
  },
}));

const mockDemoSession = jest.fn();
const mockPasswordLogin = jest.fn();
jest.mock('../../services/AuthService', () => ({
  authService: {
    setBaseUrl: jest.fn(),
    demoSession: (...args: unknown[]) => mockDemoSession(...args),
    login: (...args: unknown[]) => mockPasswordLogin(...args),
  },
}));
const mockLogin = jest.fn(async () => {});
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ login: mockLogin }) }));
jest.mock('../../config', () => ({ API_CONFIG: { current: { BASE_URL: 'https://demo.example.org' } } }));
jest.mock('../../services/TokenStorage', () => ({ TokenStorage: { getPowerSyncToken: () => 'sync-token' } }));
jest.mock('../../services/LocalDataGuard', () => ({
  prepareSignIn: jest.fn(async () => ({ outcome: 'proceed' })),
}));
jest.mock('../../services/OrgProfileService', () => ({ orgProfileStore: { refreshIfStale: jest.fn() } }));
jest.mock('../../services/PushNotificationService', () => ({
  pushNotificationService: { initialize: jest.fn(async () => {}) },
}));
jest.mock('../../utils/storage', () => ({ storageUtils: { getUser: () => null, setUser: jest.fn() } }));
jest.mock('../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../utils/colors').lightColors,
}));
jest.mock('../../hooks/useToast', () => ({ useOptionalToast: () => null }));
jest.mock('../../hooks/usePasskey', () => ({ usePasskey: () => ({ isSupported: false, authenticate: jest.fn() }) }));
jest.mock('../../hooks/useAppVersion', () => ({ useAppVersion: () => ({ displayVersion: '1.0' }) }));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (value: unknown) => ({ value }),
    useAnimatedStyle: () => ({}),
    // The exit animation: its end is what tells the app the person is in.
    withTiming: (value: unknown, _config: unknown, done?: (finished: boolean) => void) => {
      done?.(true);
      return value;
    },
    Easing: { out: (f: unknown) => f, ease: 0 },
    runOnJS: (f: (...args: unknown[]) => void) => f,
  };
});
jest.mock('lucide-react-native', () => ({ Eye: () => null, EyeOff: () => null, Fingerprint: () => null, KeyRound: () => null }));
jest.mock('../../components/ui/AnimatedGradientBackground', () => ({ AnimatedGradientBackground: () => null }));
jest.mock('../../components/ui/Input', () => {
  const { TextInput } = require('react-native');
  return { Input: TextInput };
});
jest.mock('../../components/org/OrgLogo', () => ({ OrgLogo: () => null }));
jest.mock('../../components/auth/TelegramApprovalPanel', () => ({ TelegramApprovalPanel: () => null }));
jest.mock('../forgot-password/ForgotPasswordSheet', () => ({ ForgotPasswordSheet: () => null }));
jest.mock('../signup/components/TermsDrawer', () => ({ TermsDrawer: () => null }));

import { CLINICIAN, TRIAGE } from '@firstline/shared/user';
import LoginScreen from '../LoginScreen';

const doctor = { id: 'user-doctor', email: 'doctor@demo.example.org', accountType: CLINICIAN };
const admin = { id: 'user-admin', email: 'admin@demo.example.org', accountType: TRIAGE };
const NOTE = 'A clinician, not an admin. Chart a made-up case in the anesthesia record.';

describe('the sign-in screen on a demo server', () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    mockRoles = ['admin', 'doctor'];
    mockEntryNote = undefined;
    mockProfile = null;
    mockAppShape = 1;
    mockDemoSession.mockReset();
    mockPasswordLogin.mockReset();
    mockLogin.mockClear();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    // A sign-in sets a one-second timer for push registration; it must not outlive the test.
    jest.useFakeTimers();
    (globalThis as { fetch: unknown }).fetch = jest.fn(async () => ({ ok: true }));
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    globalThis.fetch = realFetch;
  });

  /** The screen, once its check that the server answers has come back. */
  const open = async (props: Partial<React.ComponentProps<typeof LoginScreen>> = {}) => {
    const onLoginSuccess = jest.fn();
    const view = render(<LoginScreen onLoginSuccess={onLoginSuccess} {...props} />);
    await act(async () => {});
    return { ...view, onLoginSuccess };
  };

  it('a server that offers the doctor: both entries, the doctor under the first with its line', async () => {
    const view = await open();
    const texts = view.root.findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string').map((n) => n.props.children);
    expect(texts.indexOf('Enter the demo')).toBeGreaterThan(-1);
    expect(texts.indexOf('Enter as a clinician')).toBeGreaterThan(texts.indexOf('Enter the demo'));
    expect(texts.indexOf(NOTE)).toBeGreaterThan(texts.indexOf('Enter as a clinician'));
    expect(texts.indexOf('Sign in with an account instead')).toBeGreaterThan(texts.indexOf(NOTE));
    expect(mockDemoSession).not.toHaveBeenCalled();
  });

  it('"Enter as a clinician" asks for the role doctor and signs that account in', async () => {
    mockDemoSession.mockResolvedValue({ success: true, user: doctor });
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter as a clinician'));
    });
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    // The role, and the server's profile as the screen holds it (none in this test).
    expect(mockDemoSession).toHaveBeenCalledWith('doctor', null);
    await waitFor(() => expect(view.onLoginSuccess).toHaveBeenCalledWith(doctor));
    expect(mockLogin).toHaveBeenCalledWith(doctor);
  });

  it('"Enter the demo" still sends no role: the server\'s default, the admin', async () => {
    mockDemoSession.mockResolvedValue({ success: true, user: admin });
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter the demo'));
    });
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    expect(mockDemoSession.mock.calls[0]).toEqual([undefined, null]);
    await waitFor(() => expect(view.onLoginSuccess).toHaveBeenCalledWith(admin));
  });

  it('coming from the confirm card enters at once as the default, never as the doctor', async () => {
    mockDemoSession.mockResolvedValue({ success: true, user: admin });
    const view = await open({ demoStart: 'enter' });
    await waitFor(() => expect(view.onLoginSuccess).toHaveBeenCalledWith(admin));
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    expect(mockDemoSession.mock.calls[0]).toEqual([undefined, null]);
  });

  it("the notice is the panel's one line on the demo, also when an older server sends a second", async () => {
    // Servers from before 23 Dec 2026 also sent `entryNote`, saying the same as the notice.
    mockEntryNote = 'Your demo account is yours alone and is cleared after a day without use.';
    const view = await open();
    const texts = view.root
      .findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string')
      .map((n) => n.props.children);
    expect(texts).toContain('Demo. Made-up patients.');
    expect(texts).not.toContain(mockEntryNote);
    expect(view.queryByTestId('demo-entry-note')).toBeNull();
  });

  it('a demo without the doctor role shows no second button', async () => {
    mockRoles = ['admin'];
    const view = await open();
    expect(view.getByText('Enter the demo')).toBeTruthy();
    expect(view.queryByText('Enter as a clinician')).toBeNull();
    expect(view.queryByText(NOTE)).toBeNull();
  });

  it('a server that is not a demo shows neither', async () => {
    mockRoles = null;
    const view = await open();
    expect(view.queryByText('Enter the demo')).toBeNull();
    expect(view.queryByText('Enter as a clinician')).toBeNull();
  });

  it('a refused doctor entry says why and leaves both buttons to try again', async () => {
    mockDemoSession.mockResolvedValue({ success: false, reason: 'refused', error: 'That role is not offered in the demo' });
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter as a clinician'));
    });
    expect(view.getByText('That role is not offered in the demo')).toBeTruthy();
    expect(view.onLoginSuccess).not.toHaveBeenCalled();
    expect(view.getByText('Enter the demo')).toBeTruthy();
    expect(view.getByText('Enter as a clinician')).toBeTruthy();
  });

  it('one entry at a time: a second tap while the first runs sends nothing', async () => {
    let finish: (value: unknown) => void = () => undefined;
    mockDemoSession.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter as a clinician'));
    });
    // The doctor's button shows its spinner (the shared Button's `loading`, label kept) and
    // ignores taps; the first button keeps its label and is off.
    expect(view.UNSAFE_getAllByType(ActivityIndicator).length).toBeGreaterThanOrEqual(1);
    fireEvent.press(view.getByText('Enter as a clinician'));
    fireEvent.press(view.getByText('Enter the demo'));
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ success: false, error: 'The demo is unavailable right now. Try again later.' });
    });
    expect(view.getByText('Enter as a clinician')).toBeTruthy();
  });

  // ── The data shape number (utils/dataShape.ts) ────────────────────────────────────────────

  const NOT_UPDATED = 'This server has not been updated yet.';
  const typeAndSignIn = async (view: Awaited<ReturnType<typeof open>>) => {
    fireEvent.changeText(view.getByPlaceholderText('name@example.com'), 'sara@example.org');
    fireEvent.changeText(view.getByPlaceholderText('Enter your password'), 'made-up-password');
    await act(async () => {
      fireEvent.press(view.getByText('Sign In'));
    });
  };

  it('the demo entry hands the server\'s profile on, so the number goes only where it is known', async () => {
    mockProfile = { displayName: 'Example Clinic', dataShape: 1 };
    mockDemoSession.mockResolvedValue({ success: true, user: doctor });
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter as a clinician'));
    });
    expect(mockDemoSession).toHaveBeenCalledWith('doctor', mockProfile);
  });

  it('app and server at the same number: nothing is said, and a password sign-in goes out', async () => {
    mockRoles = null;
    mockProfile = { displayName: 'Example Clinic', dataShape: 1 };
    mockPasswordLogin.mockResolvedValue({ success: true, user: doctor });
    const view = await open();
    expect(view.queryByText(NOT_UPDATED)).toBeNull();
    expect(view.queryByTestId('server-not-updated')).toBeNull();
    await typeAndSignIn(view);
    expect(mockPasswordLogin).toHaveBeenCalledWith({ email: 'sara@example.org', password: 'made-up-password' });
    await waitFor(() => expect(view.onLoginSuccess).toHaveBeenCalledWith(doctor));
  });

  it('a server from before the number (no field in its profile) is at 1: nothing is said', async () => {
    mockRoles = null;
    mockProfile = { displayName: 'Example Clinic' };
    mockPasswordLogin.mockResolvedValue({ success: true, user: doctor });
    const view = await open();
    expect(view.queryByText(NOT_UPDATED)).toBeNull();
    await typeAndSignIn(view);
    expect(mockPasswordLogin).toHaveBeenCalledTimes(1);
  });

  it('a server with a lower number than the app: the sentence, and no sign-in is tried', async () => {
    mockRoles = null;
    mockAppShape = 2;
    mockProfile = { displayName: 'Example Clinic', dataShape: 1 };
    const onChangeServer = jest.fn();
    const view = await open({ onChangeServer });
    expect(view.getByTestId('server-not-updated').props.children).toBe(NOT_UPDATED);
    await typeAndSignIn(view);
    expect(mockPasswordLogin).not.toHaveBeenCalled();
    expect(view.onLoginSuccess).not.toHaveBeenCalled();
    // The way to another server stays.
    fireEvent.press(view.getByText('Change'));
    expect(onChangeServer).toHaveBeenCalledTimes(1);
  });

  it('the same on a demo: the sentence, and neither entry is tried', async () => {
    mockAppShape = 2;
    mockProfile = { displayName: 'Example Clinic' };
    const view = await open();
    expect(view.getByText(NOT_UPDATED)).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByText('Enter the demo'));
      fireEvent.press(view.getByText('Enter as a clinician'));
    });
    expect(mockDemoSession).not.toHaveBeenCalled();
    // Coming from the confirm card does not enter either.
    const fromCard = await open({ demoStart: 'enter' });
    await act(async () => {});
    expect(mockDemoSession).not.toHaveBeenCalled();
    expect(fromCard.onLoginSuccess).not.toHaveBeenCalled();
  });

  it('"too old" from a sign-in shows no error of its own: the full screen says it', async () => {
    mockRoles = null;
    mockPasswordLogin.mockResolvedValue({
      success: false,
      appTooOld: true,
      error: 'This app is too old for this server. Update the app.',
    });
    const view = await open();
    await typeAndSignIn(view);
    expect(mockPasswordLogin).toHaveBeenCalledTimes(1);
    expect(view.onLoginSuccess).not.toHaveBeenCalled();
    expect(view.queryByText('This app is too old for this server. Update the app.')).toBeNull();
  });

  it('"too old" from the demo entry shows no red line under the buttons either', async () => {
    mockDemoSession.mockResolvedValue({
      success: false,
      reason: 'app_too_old',
      appTooOld: true,
      error: 'This app is too old for this server. Update the app.',
    });
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter the demo'));
    });
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    expect(view.queryByText('This app is too old for this server. Update the app.')).toBeNull();
    expect(view.onLoginSuccess).not.toHaveBeenCalled();
  });
});
