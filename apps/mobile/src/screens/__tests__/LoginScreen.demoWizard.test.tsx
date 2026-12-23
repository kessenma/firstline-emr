// The sign-in screen on a demo whose profile lists what its entry may ask (`demo.entry`): the
// demo panel is the entry wizard, and an entry from it goes the same way in as the two buttons
// (the same request, the same question about this phone's data, the same finish). A demo
// without `entry` keeps its two buttons, and a server that is no demo shows neither: those are
// held by LoginScreen.demoEntry.test.tsx, which this package left as it was.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockRoles: string[] | null;
/** `demo.entry` of the server's profile; null for a demo from before the entry asked questions. */
let mockEntry: unknown;
let mockProfile: { displayName: string; dataShape?: number } | null;
let mockAppShape: number;
jest.mock('../../utils/dataShape', () => {
  const real = jest.requireActual('../../utils/dataShape');
  return { ...real, dataShapeStanding: (profile: unknown) => real.dataShapeStanding(profile, mockAppShape) };
});
jest.mock('../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => {
    const demo = mockRoles
      ? { roles: mockRoles, notice: 'Demo. Made-up patients.', ...(mockEntry ? { entry: mockEntry } : {}) }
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
jest.mock('../../services/TokenStorage', () => ({ TokenStorage: { getPowerSyncToken: () => 'sync-token', clearAll: jest.fn() } }));
jest.mock('../../services/LocalDataGuard', () => ({
  prepareSignIn: jest.fn(async () => ({ outcome: 'proceed' })),
}));
jest.mock('../../services/OrgProfileService', () => ({ orgProfileStore: { refreshIfStale: jest.fn() } }));
jest.mock('../../services/PushNotificationService', () => ({
  pushNotificationService: { initialize: jest.fn(async () => {}) },
}));
jest.mock('../../utils/storage', () => ({ storageUtils: { getUser: () => null, setUser: jest.fn(), clearAuth: jest.fn() } }));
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
jest.mock('lucide-react-native', () => ({
  Eye: () => null,
  EyeOff: () => null,
  Fingerprint: () => null,
  KeyRound: () => null,
  ChevronRight: () => null,
  Info: () => null,
  X: () => null,
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});
const mockAskVisitor = jest.fn();
const mockChoices: Record<string, string> = {};
jest.mock('../../services/demoWizardCalls', () => ({
  askDemoVisitor: (...args: unknown[]) => mockAskVisitor(...args),
  demoChoiceStore: () => ({
    getItem: (key: string) => mockChoices[key] ?? null,
    setItem: (key: string, value: string) => {
      mockChoices[key] = value;
    },
  }),
}));
const mockStartFresh = jest.fn(async () => {});
jest.mock('../../services/DemoService', () => ({ startDemoFresh: (...args: unknown[]) => mockStartFresh(...(args as [])) }));
jest.mock('../../components/ui/AnimatedGradientBackground', () => ({ AnimatedGradientBackground: () => null }));
jest.mock('../../components/ui/Input', () => {
  const { TextInput } = require('react-native');
  return { Input: TextInput };
});
jest.mock('../../components/org/OrgLogo', () => ({ OrgLogo: () => null }));
jest.mock('../../components/auth/TelegramApprovalPanel', () => ({ TelegramApprovalPanel: () => null }));
jest.mock('../forgot-password/ForgotPasswordSheet', () => ({ ForgotPasswordSheet: () => null }));
jest.mock('../signup/components/TermsDrawer', () => ({ TermsDrawer: () => null }));

import { CLINICIAN } from '@firstline/shared/user';
import LoginScreen from '../LoginScreen';
import { prepareSignIn } from '../../services/LocalDataGuard';

const ENTRY = {
  kinds: [
    { role: 'triage', label: 'Triage' },
    { role: 'doctor', label: 'Clinician', field: 'Orthopedics', specialties: ['Foot & Ankle', 'Spine'] },
  ],
  guides: {},
};
const visitor = { id: 'user-visitor', email: 'doctor-0123456789abcdef@visitor.demo.firstline.local', accountType: CLINICIAN };
const NOT_UPDATED = 'This server has not been updated yet.';

describe('the sign-in screen on a demo that asks its questions', () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    mockRoles = ['admin', 'doctor'];
    mockEntry = ENTRY;
    mockProfile = { displayName: 'Example Clinic', dataShape: 1 };
    mockAppShape = 1;
    for (const key of Object.keys(mockChoices)) delete mockChoices[key];
    mockDemoSession.mockReset();
    mockPasswordLogin.mockReset();
    mockLogin.mockClear();
    mockAskVisitor.mockReset();
    mockAskVisitor.mockResolvedValue({ known: false, reached: true });
    mockStartFresh.mockClear();
    (prepareSignIn as jest.Mock).mockClear();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.useFakeTimers();
    (globalThis as { fetch: unknown }).fetch = jest.fn(async () => ({ ok: true }));
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    globalThis.fetch = realFetch;
  });

  const open = async (props: Partial<React.ComponentProps<typeof LoginScreen>> = {}) => {
    const onLoginSuccess = jest.fn();
    const view = render(<LoginScreen onLoginSuccess={onLoginSuccess} {...props} />);
    await act(async () => {});
    return { ...view, onLoginSuccess };
  };
  const press = async (view: Awaited<ReturnType<typeof open>>, testID: string) => {
    await act(async () => {
      fireEvent.press(view.getByTestId(testID));
    });
  };
  /** Through both questions as a clinician (Spine) without admin rights, up to the button. */
  const answerAll = async (view: Awaited<ReturnType<typeof open>>) => {
    await press(view, 'demo-start');
    await press(view, 'demo-rights-without');
    await press(view, 'demo-next');
    await press(view, 'demo-kind-Clinician');
    await press(view, 'demo-field-row');
    await press(view, 'demo-name-Spine');
  };

  it('the panel is the wizard: no "Enter the demo" button to go straight in, and the way to an account stays', async () => {
    const view = await open({ demoStart: 'panel' });
    view.getByTestId('demo-wizard-start');
    expect(view.queryByText('Enter the demo')).toBeNull();
    expect(view.queryByText('Enter as a clinician')).toBeNull();
    view.getByText('Sign in with an account instead');
    view.getByText('Privacy Policy & Terms of Service');
    expect(mockDemoSession).not.toHaveBeenCalled();
    expect(mockAskVisitor).toHaveBeenCalledWith('https://demo.example.org');
  });

  it('opening the screen enters nothing, whichever way it was reached', async () => {
    for (const demoStart of ['panel', 'enter', undefined] as const) {
      const view = await open({ demoStart });
      await act(async () => {});
      view.getByTestId('demo-wizard-start');
      view.unmount();
    }
    expect(mockDemoSession).not.toHaveBeenCalled();
  });

  it("an entry sends the choices with the server's profile, asks about this phone's data and signs in", async () => {
    mockDemoSession.mockResolvedValue({ success: true, user: visitor });
    const view = await open({ demoStart: 'panel' });
    await answerAll(view);
    await press(view, 'demo-enter');
    expect(mockDemoSession).toHaveBeenCalledTimes(1);
    expect(mockDemoSession).toHaveBeenCalledWith({ role: 'doctor', adminRights: false, specialty: 'Spine' }, mockProfile);
    // The same step every sign-in takes before it finishes (another account's data is cleared there).
    expect(prepareSignIn).toHaveBeenCalledWith('user-visitor');
    await waitFor(() => expect(view.onLoginSuccess).toHaveBeenCalledWith(visitor));
    expect(mockLogin).toHaveBeenCalledWith(visitor);
    expect(JSON.parse(mockChoices.fl_demo_last_choice)).toEqual({ adminRights: false, role: 'doctor', specialty: 'Spine' });
  });

  it("a refused entry shows the server's sentence, signs nobody in and can be tried again", async () => {
    mockDemoSession.mockResolvedValue({
      success: false,
      reason: 'refused',
      error: 'The demo is unavailable right now. Try again later.',
      serverError: 'The demo is busy. Try again in a few minutes.',
    });
    const view = await open({ demoStart: 'panel' });
    await answerAll(view);
    await press(view, 'demo-enter');
    expect(view.getByTestId('demo-problem').props.children).toBe('The demo is busy. Try again in a few minutes.');
    expect(mockLogin).not.toHaveBeenCalled();
    await press(view, 'demo-enter');
    expect(mockDemoSession).toHaveBeenCalledTimes(2);
  });

  it('with no answer from the server it says so in the phone\'s own sentence', async () => {
    mockDemoSession.mockResolvedValue({ success: false, reason: 'network', error: 'Unable to connect to the server. Check your connection and try again.' });
    const view = await open({ demoStart: 'panel' });
    await answerAll(view);
    await press(view, 'demo-enter');
    expect(view.getByTestId('demo-problem').props.children).toBe('Unable to connect to the server. Check your connection and try again.');
  });

  it('a failure without a sentence of the server shows the last of the five', async () => {
    mockDemoSession.mockResolvedValue({ success: false, reason: 'refused', error: 'The demo is unavailable right now. Try again later.' });
    const view = await open({ demoStart: 'panel' });
    await answerAll(view);
    await press(view, 'demo-enter');
    expect(view.getByTestId('demo-problem').props.children).toBe('The demo could not be opened. Try again in a minute.');
  });

  it('cancelled at the question about this phone\'s data: not signed in, and no line of the wizard', async () => {
    mockDemoSession.mockResolvedValue({ success: true, user: visitor });
    (prepareSignIn as jest.Mock).mockResolvedValueOnce(false);
    const view = await open({ demoStart: 'panel' });
    await answerAll(view);
    await press(view, 'demo-enter');
    expect(mockLogin).not.toHaveBeenCalled();
    expect(view.onLoginSuccess).not.toHaveBeenCalled();
    expect(view.queryByTestId('demo-problem')).toBeNull();
    expect(mockChoices.fl_demo_last_choice).toBeUndefined();
  });

  it('"too old" shows no line here: the full screen says it', async () => {
    mockDemoSession.mockResolvedValue({ success: false, reason: 'app_too_old', appTooOld: true, error: 'This app is too old for this server. Update the app.' });
    const view = await open({ demoStart: 'panel' });
    await answerAll(view);
    await press(view, 'demo-enter');
    expect(view.queryByTestId('demo-problem')).toBeNull();
    expect(view.queryByText('This app is too old for this server. Update the app.')).toBeNull();
  });

  it('a phone the server knows picks up with resume; an account that is gone falls back with the one sentence', async () => {
    mockAskVisitor.mockResolvedValue({
      known: true,
      visitor: { known: true, label: 'Clinician', field: 'Orthopedics', specialty: 'Spine', adminRights: true, lastUsed: '2026-12-22T09:00:00Z' },
    });
    mockDemoSession.mockResolvedValue({
      success: false,
      reason: 'gone',
      error: 'That demo account is gone. Choose again.',
      serverError: 'That demo account is gone. Choose again.',
    });
    const view = await open({ demoStart: 'panel' });
    view.getByTestId('demo-wizard-welcome');
    await press(view, 'demo-resume');
    expect(mockDemoSession).toHaveBeenCalledWith({ resume: true }, mockProfile);
    view.getByTestId('demo-wizard-start');
    expect(view.getByTestId('demo-note').props.children).toBe('That demo account is gone. Choose again.');
  });

  it('"Start fresh" uses the leave call for this server and enters nothing', async () => {
    mockAskVisitor.mockResolvedValue({
      known: true,
      visitor: { known: true, label: 'Triage', field: null, specialty: null, adminRights: false, lastUsed: '2026-12-22T09:00:00Z' },
    });
    const view = await open({ demoStart: 'panel' });
    await press(view, 'demo-fresh');
    expect(mockStartFresh).toHaveBeenCalledTimes(1);
    expect(mockStartFresh).toHaveBeenCalledWith('https://demo.example.org');
    expect(mockDemoSession).not.toHaveBeenCalled();
    view.getByTestId('demo-wizard-rights');
  });

  it('"Sign in with an account instead" shows the form, and "Back to the demo" the wizard again', async () => {
    const view = await open({ demoStart: 'panel' });
    await act(async () => {
      fireEvent.press(view.getByText('Sign in with an account instead'));
    });
    expect(view.queryByTestId('demo-wizard-start')).toBeNull();
    view.getByPlaceholderText('name@example.com');
    await act(async () => {
      fireEvent.press(view.getByText('Back to the demo'));
    });
    view.getByTestId('demo-wizard-start');
  });

  it('a server this app is ahead of: the sentence above, every way in disabled, nothing asked or entered', async () => {
    mockAppShape = 2;
    const view = await open({ demoStart: 'panel' });
    expect(view.getByText(NOT_UPDATED)).toBeTruthy();
    expect(view.getByTestId('demo-start').props.accessibilityState.disabled).toBe(true);
    expect(view.getByTestId('demo-fast').props.accessibilityState.disabled).toBe(true);
    await press(view, 'demo-start');
    view.getByTestId('demo-wizard-start');
    expect(mockAskVisitor).not.toHaveBeenCalled();
    expect(mockDemoSession).not.toHaveBeenCalled();
  });

  it('a demo from before the entry asked questions keeps its two buttons', async () => {
    mockEntry = null;
    const view = await open();
    expect(view.queryByTestId('demo-wizard-start')).toBeNull();
    view.getByText('Enter the demo');
    view.getByText('Enter as a clinician');
    expect(mockAskVisitor).not.toHaveBeenCalled();
  });

  it('a server that is not a demo shows no wizard', async () => {
    mockRoles = null;
    const view = await open();
    expect(view.root.findAll((n) => /^demo-/.test(n.props.testID ?? ''))).toEqual([]);
    view.getByPlaceholderText('name@example.com');
    expect(mockAskVisitor).not.toHaveBeenCalled();
  });
});
