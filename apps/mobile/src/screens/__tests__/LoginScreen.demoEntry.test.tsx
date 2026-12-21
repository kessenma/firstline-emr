// The sign-in screen on a demo server: "Enter the demo" comes in as the server's default (no
// role is sent, as before), and "Enter as a doctor" sends the one word `doctor`, only on a
// server whose profile lists that role. Coming from the confirm card: its main button still
// enters with no role, and its "Enter as a doctor" (the start value 'doctor') enters as the doctor.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockRoles: string[] | null;
jest.mock('../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => {
    const demo = mockRoles ? { roles: mockRoles, notice: 'Demo. Made-up patients.' } : null;
    return { profile: null, displayName: 'Example Clinic', isNamed: true, logoUri: null, isDemo: demo !== null, demo };
  },
}));

const mockDemoSession = jest.fn();
jest.mock('../../services/AuthService', () => ({
  authService: {
    setBaseUrl: jest.fn(),
    demoSession: (...args: unknown[]) => mockDemoSession(...args),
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

import LoginScreen from '../LoginScreen';

const doctor = { id: 'user-doctor', email: 'doctor@demo.example.org', accountType: 'Doctor' };
const admin = { id: 'user-admin', email: 'admin@demo.example.org', accountType: 'Triage' };
const NOTE = 'A doctor, not an admin. Chart a made-up case in the anesthesia record.';

describe('the sign-in screen on a demo server', () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    mockRoles = ['admin', 'doctor'];
    mockDemoSession.mockReset();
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
    expect(texts.indexOf('Enter as a doctor')).toBeGreaterThan(texts.indexOf('Enter the demo'));
    expect(texts.indexOf(NOTE)).toBeGreaterThan(texts.indexOf('Enter as a doctor'));
    expect(texts.indexOf('Sign in with an account instead')).toBeGreaterThan(texts.indexOf(NOTE));
    expect(mockDemoSession).not.toHaveBeenCalled();
  });

  it('"Enter as a doctor" asks for the role doctor and signs that account in', async () => {
    mockDemoSession.mockResolvedValue({ success: true, user: doctor });
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter as a doctor'));
    });
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    expect(mockDemoSession).toHaveBeenCalledWith('doctor');
    await waitFor(() => expect(view.onLoginSuccess).toHaveBeenCalledWith(doctor));
    // The session takes the account the server answered with.
    expect(mockLogin).toHaveBeenCalledWith(doctor);
  });

  it('"Enter the demo" still sends no role: the server\'s default, the admin', async () => {
    mockDemoSession.mockResolvedValue({ success: true, user: admin });
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter the demo'));
    });
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    expect(mockDemoSession.mock.calls[0]).toEqual([]);
    await waitFor(() => expect(view.onLoginSuccess).toHaveBeenCalledWith(admin));
  });

  it('coming from the confirm card enters at once as the default, never as the doctor', async () => {
    mockDemoSession.mockResolvedValue({ success: true, user: admin });
    const view = await open({ demoStart: 'enter' });
    await waitFor(() => expect(view.onLoginSuccess).toHaveBeenCalledWith(admin));
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    expect(mockDemoSession.mock.calls[0]).toEqual([]);
  });

  it('from the confirm card\'s "Enter as a doctor": enters at once, asking for the role doctor', async () => {
    mockDemoSession.mockResolvedValue({ success: true, user: doctor });
    const view = await open({ demoStart: 'doctor' });
    await waitFor(() => expect(view.onLoginSuccess).toHaveBeenCalledWith(doctor));
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    // The one word, and nothing else, says who.
    expect(mockDemoSession.mock.calls[0]).toEqual(['doctor']);
    expect(mockLogin).toHaveBeenCalledWith(doctor);
  });

  it('asked for the doctor on a server that does not offer one: nobody is let in as the admin instead', async () => {
    mockRoles = ['admin'];
    const view = await open({ demoStart: 'doctor' });
    expect(mockDemoSession).not.toHaveBeenCalled();
    expect(view.onLoginSuccess).not.toHaveBeenCalled();
    // The panel is there to choose from.
    expect(view.getByText('Enter the demo')).toBeTruthy();
    expect(view.queryByText('Enter as a doctor')).toBeNull();
  });

  it('a refused entry from the card leaves the panel with both buttons, and does not try again', async () => {
    mockDemoSession.mockResolvedValue({ success: false, reason: 'refused', error: 'That role is not offered in the demo' });
    const view = await open({ demoStart: 'doctor' });
    await waitFor(() => expect(view.getByText('That role is not offered in the demo')).toBeTruthy());
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    expect(view.getByText('Enter the demo')).toBeTruthy();
    expect(view.getByText('Enter as a doctor')).toBeTruthy();
    view.rerender(<LoginScreen onLoginSuccess={view.onLoginSuccess} demoStart="doctor" />);
    await act(async () => {});
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
  });

  it('"Sign in with an account instead" on the card opens the form and enters nothing', async () => {
    const view = await open({ demoStart: 'account' });
    expect(mockDemoSession).not.toHaveBeenCalled();
    expect(view.queryByText('Enter the demo')).toBeNull();
    expect(view.getByText('Back to the demo')).toBeTruthy();
  });

  it('a server that is not a demo ignores the start value', async () => {
    mockRoles = null;
    await open({ demoStart: 'doctor' });
    expect(mockDemoSession).not.toHaveBeenCalled();
  });

  it('a demo without the doctor role shows no second button', async () => {
    mockRoles = ['admin'];
    const view = await open();
    expect(view.getByText('Enter the demo')).toBeTruthy();
    expect(view.queryByText('Enter as a doctor')).toBeNull();
    expect(view.queryByText(NOTE)).toBeNull();
  });

  it('a server that is not a demo shows neither', async () => {
    mockRoles = null;
    const view = await open();
    expect(view.queryByText('Enter the demo')).toBeNull();
    expect(view.queryByText('Enter as a doctor')).toBeNull();
  });

  it('a refused doctor entry says why and leaves both buttons to try again', async () => {
    mockDemoSession.mockResolvedValue({ success: false, reason: 'refused', error: 'That role is not offered in the demo' });
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter as a doctor'));
    });
    expect(view.getByText('That role is not offered in the demo')).toBeTruthy();
    expect(view.onLoginSuccess).not.toHaveBeenCalled();
    expect(view.getByText('Enter the demo')).toBeTruthy();
    expect(view.getByText('Enter as a doctor')).toBeTruthy();
  });

  it('one entry at a time: a second tap while the first runs sends nothing', async () => {
    let finish: (value: unknown) => void = () => undefined;
    mockDemoSession.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const view = await open();
    await act(async () => {
      fireEvent.press(view.getByText('Enter as a doctor'));
    });
    // The doctor's button shows its spinner; the first button keeps its label and is off.
    expect(view.queryByText('Enter as a doctor')).toBeNull();
    fireEvent.press(view.getByText('Enter the demo'));
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ success: false, error: 'The demo is unavailable right now. Try again later.' });
    });
    expect(view.getByText('Enter as a doctor')).toBeTruthy();
  });
});
