// The header's demo mark: shown on a demo only while the visitor has closed the demo banner,
// with a plain name ("Demo account"), readable in light and dark; tapping it shows the banner
// again. Nothing at all on a server that is not a demo, closed banner or not, and the six
// headers that carry it are pinned below.
import React from 'react';
import fs from 'fs';
import path from 'path';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { contrastRatio } from '@firstline/shared/org';

jest.mock('../../../utils/storage', () => {
  const memory: Record<string, string> = {};
  return {
    __memory: memory,
    storage: {
      getString: (key: string) => memory[key],
      set: (key: string, value: string) => {
        memory[key] = value;
      },
      remove: (key: string) => {
        delete memory[key];
      },
    },
  };
});

let mockEmail: string | null;
let mockDemo: { roles: string[]; notice: string } | null;
let mockDark = false;

jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockEmail ? { id: 'u1', email: mockEmail } : null, logout: jest.fn(async () => {}) }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () =>
    mockDark ? require('../../../utils/colors').darkColors : require('../../../utils/colors').lightColors,
}));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ demo: mockDemo, isDemo: mockDemo !== null }),
  useIsDemo: () => mockDemo !== null,
}));
jest.mock('../../../config', () => ({ getActiveBaseUrl: () => 'https://demo.example.org' }));
jest.mock('../../../services/DemoService', () => ({ leaveDemo: jest.fn(async () => {}) }));
jest.mock('lucide-react-native', () => ({ X: () => null, FlaskConical: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 0, left: 0 }),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});

import { DemoFrame } from '../DemoFrame';
import { DemoHeaderMark, demoMarkColors } from '../DemoHeaderMark';
import { closeDemoBanner } from '../../../services/demoBannerClosed';
import { darkColors, lightColors } from '../../../utils/colors';

const NOTICE = 'Made-up patients. Yours alone, cleared after a day without use.';
const VISITOR = 'admin-0123456789abcdef@visitor.demo.firstline.local';
const memory = () => jest.requireMock('../../../utils/storage').__memory as Record<string, string>;

/** The signed-in screens as the app draws them: a header with the mark, inside the frame. */
const app = () =>
  render(
    <DemoFrame>
      <Text>Patient Dashboard</Text>
      <DemoHeaderMark />
    </DemoFrame>,
  );

beforeEach(() => {
  for (const k of Object.keys(memory())) delete memory()[k];
  mockEmail = VISITOR;
  mockDemo = { roles: ['admin', 'doctor'], notice: NOTICE };
  mockDark = false;
});

describe("the header's demo mark", () => {
  it('is not there while the demo banner is open', () => {
    const view = app();
    expect(view.getByText(NOTICE)).toBeTruthy();
    expect(view.queryByTestId('demo-header-mark')).toBeNull();
  });

  it('appears once the banner is closed, with a plain name, and brings the banner back', () => {
    const view = app();
    act(() => {
      fireEvent.press(view.getByLabelText('Close the demo banner'));
    });
    expect(view.queryByText(NOTICE)).toBeNull();

    const mark = view.getByLabelText('Demo account');
    expect(mark.props.accessibilityRole).toBe('button');
    expect(mark.props.accessibilityHint).toBe('Shows the demo banner again');
    expect(view.getByText('Demo')).toBeTruthy();

    act(() => {
      fireEvent.press(mark);
    });
    expect(view.getByText(NOTICE)).toBeTruthy();
    expect(view.queryByTestId('demo-header-mark')).toBeNull();
    expect(memory()).toEqual({});
  });

  it('shows for a visitor who closed the banner before (after a relaunch)', () => {
    closeDemoBanner('https://demo.example.org', VISITOR);
    const view = app();
    expect(view.queryByText(NOTICE)).toBeNull();
    expect(view.getByTestId('demo-header-mark')).toBeTruthy();
  });

  it('is never there on a server that is not a demo, even with a closed banner kept', () => {
    closeDemoBanner('https://demo.example.org', VISITOR);
    mockDemo = null;
    const view = app();
    expect(view.queryByTestId('demo-header-mark')).toBeNull();
    expect(view.queryByLabelText('Demo account')).toBeNull();
    expect(view.queryByText('Demo')).toBeNull();
    expect(view.getByText('Patient Dashboard')).toBeTruthy();
  });

  it('is readable in light and dark mode', () => {
    for (const colors of [lightColors, darkColors]) {
      const look = demoMarkColors(colors);
      expect(contrastRatio(look.text, look.background)).toBeGreaterThanOrEqual(4.5);
    }
    // And it draws with the dark colours in dark mode.
    mockDark = true;
    closeDemoBanner('https://demo.example.org', VISITOR);
    const view = app();
    const word = view.getByText('Demo');
    expect(word.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: darkColors.textSecondary })]),
    );
  });
});

describe('the headers that carry the mark', () => {
  const SRC = path.resolve(__dirname, '../../..');
  it.each([
    'screens/HomeScreen.tsx',
    'screens/patient-dashboard/PatientDashboardScreenView.tsx',
    'components/patient-chart/PatientChartView.tsx',
    'screens/messages/MessagesScreenView.tsx',
    'screens/NotificationsScreen.tsx',
    'screens/user-profile/ProfileScreenView.tsx',
  ])('%s', (file) => {
    expect(fs.readFileSync(path.join(SRC, file), 'utf8')).toContain('<DemoHeaderMark />');
  });
});
