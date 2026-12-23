// The demo frame's banner can be closed: the close button has a plain name, closing removes
// the banner and nothing else (the screens below stay mounted), it stays closed for the same
// visitor when the frame is drawn again, and it is back for a new visitor. Profile's "Leave the
// demo" shows only while the banner is closed.
import React, { useEffect } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';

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
const mockLeaveDemo = jest.fn(async () => {});

jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockEmail ? { id: 'u1', email: mockEmail } : null, logout: jest.fn(async () => {}) }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ demo: mockDemo, isDemo: mockDemo !== null }),
  useIsDemo: () => mockDemo !== null,
}));
jest.mock('../../../config', () => ({ getActiveBaseUrl: () => 'https://demo.example.org' }));
jest.mock('../../../services/DemoService', () => ({ leaveDemo: (...a: unknown[]) => mockLeaveDemo(...(a as [])) }));
jest.mock('lucide-react-native', () => ({ X: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 0, left: 0 }),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});

import { DemoFrame } from '../DemoFrame';
import { DemoLeaveButton } from '../DemoLeaveButton';

const NOTICE = 'Made-up patients. Yours alone, cleared after a day without use.';
const VISITOR_A = 'admin-0123456789abcdef@visitor.demo.firstline.local';
const VISITOR_A_DOCTOR = 'doctor-0123456789abcdef@visitor.demo.firstline.local';
const VISITOR_B = 'admin-fedcba9876543210@visitor.demo.firstline.local';
const memory = () => jest.requireMock('../../../utils/storage').__memory as Record<string, string>;

let mounts = 0;
const Screen: React.FC = () => {
  useEffect(() => {
    mounts += 1;
  }, []);
  return <Text>The screen</Text>;
};

const frame = () =>
  render(
    <>
      <DemoFrame>
        <Screen />
      </DemoFrame>
      <DemoLeaveButton />
    </>,
  );

beforeEach(() => {
  for (const k of Object.keys(memory())) delete memory()[k];
  mockEmail = VISITOR_A;
  mockDemo = { roles: ['admin', 'doctor'], notice: NOTICE };
  mounts = 0;
});

describe('the demo banner', () => {
  it('has a close button with a plain name, and closing removes only the banner', () => {
    const view = frame();
    expect(view.getByText(NOTICE)).toBeTruthy();
    expect(view.getByLabelText('Leave the demo')).toBeTruthy();
    expect(view.queryByTestId('demo-leave-button')).toBeNull();
    const close = view.getByLabelText('Close the demo banner');
    expect(close.props.accessibilityRole).toBe('button');

    act(() => {
      fireEvent.press(close);
    });
    expect(view.queryByText(NOTICE)).toBeNull();
    expect(view.queryByLabelText('Close the demo banner')).toBeNull();
    // The screen below is the same one, not drawn anew.
    expect(view.getByText('The screen')).toBeTruthy();
    expect(mounts).toBe(1);
    // Leaving is still on offer, in Profile.
    expect(view.getByTestId('demo-leave-button')).toBeTruthy();
  });

  it('stays closed for the same visitor when drawn again, their other account too', () => {
    const first = frame();
    act(() => {
      fireEvent.press(first.getByLabelText('Close the demo banner'));
    });
    first.unmount();
    expect(frame().queryByText(NOTICE)).toBeNull();
    mockEmail = VISITOR_A_DOCTOR;
    expect(frame().queryByText(NOTICE)).toBeNull();
  });

  it('is back for a new visitor', () => {
    const first = frame();
    act(() => {
      fireEvent.press(first.getByLabelText('Close the demo banner'));
    });
    first.unmount();
    mockEmail = VISITOR_B;
    const next = frame();
    expect(next.getByText(NOTICE)).toBeTruthy();
    expect(next.queryByTestId('demo-leave-button')).toBeNull();
  });

  it('adds nothing on a server that is not a demo', () => {
    mockDemo = null;
    const view = frame();
    expect(view.queryByText(NOTICE)).toBeNull();
    expect(view.queryByLabelText('Close the demo banner')).toBeNull();
    expect(view.queryByTestId('demo-leave-button')).toBeNull();
    expect(view.getByText('The screen')).toBeTruthy();
  });
});
