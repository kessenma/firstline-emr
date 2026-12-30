// FormLayout in a page sheet (a React Native Modal with presentationStyle="pageSheet"): there
// a view is measured from the sheet's top, the keyboard from the screen's, so the form thought
// the keyboard covered less and Save stayed under it (End early, Organization details; seen
// on the simulator, admin parity M7 lead follow-up 4). The sheet's top is the screen's height
// minus the sheet's, read from the SafeAreaProvider inside the Modal.
import React from 'react';
import { Keyboard, StyleSheet, Text, type KeyboardEvent } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { pageSheetTop } from '../../../utils/keyboard';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
// The frame the SafeAreaProvider gives (null outside any).
let mockFrame: { x: number; y: number; width: number; height: number } | null = null;
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const ctx = React.createContext(null);
  return {
    SafeAreaFrameContext: ctx,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    __ctx: ctx,
  };
});
jest.mock('../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ isTabBarVisible: false, hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
jest.mock('../../../hooks/useDeviceType', () => ({ useDeviceType: () => ({ isTablet: false }) }));
jest.mock('../../BottomSheet', () => ({ useInsideBottomSheet: () => false }));
jest.mock('@gorhom/bottom-sheet', () => {
  const { ScrollView } = require('react-native');
  return { BottomSheetScrollView: ScrollView, useBottomSheet: () => { throw new Error('not in a sheet'); } };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: { View }, useAnimatedStyle: (fn: () => object) => fn() };
});

import { FormFooter, FormLayout } from '../FormLayout';

const SCREEN = 956;

describe('pageSheetTop', () => {
  const base = { screenHeight: SCREEN, os: 'ios', isPad: false };
  it('is the gap above a sheet that reaches the bottom of the screen', () => {
    expect(pageSheetTop({ ...base, frame: { y: 0, height: 894 } })).toBe(62);
  });
  it('is 0 for the full-screen root, a provider lower on the screen (demo banner), no provider', () => {
    expect(pageSheetTop({ ...base, frame: { y: 0, height: SCREEN } })).toBe(0);
    expect(pageSheetTop({ ...base, frame: { y: 100, height: SCREEN - 100 } })).toBe(0);
    expect(pageSheetTop({ ...base, frame: null })).toBe(0);
    expect(pageSheetTop({ ...base, frame: { y: 0, height: 200 } })).toBe(0); // not a sheet's size
  });
  it('is 0 on Android and on iPad (sheets float in the middle there)', () => {
    expect(pageSheetTop({ ...base, os: 'android', frame: { y: 0, height: 894 } })).toBe(0);
    expect(pageSheetTop({ ...base, isPad: true, frame: { y: 0, height: 894 } })).toBe(0);
  });
});

describe('FormLayout in a page sheet', () => {
  const dims = jest.requireActual('react-native').Dimensions;
  let screen: jest.SpyInstance;
  beforeEach(() => {
    jest.spyOn(Keyboard, 'addListener');
    screen = jest.spyOn(dims, 'get').mockReturnValue({ width: 440, height: SCREEN, scale: 3, fontScale: 1 });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    mockFrame = null;
  });

  function draw() {
    const { __ctx: Ctx } = jest.requireMock('react-native-safe-area-context');
    return render(
      <Ctx.Provider value={mockFrame}>
        <FormLayout footer={<FormFooter onSubmit={jest.fn()} submitTestID="save" />}>
          <Text>Website</Text>
        </FormLayout>
      </Ctx.Provider>,
    );
  }
  const pad = (view: ReturnType<typeof render>) =>
    (StyleSheet.flatten(view.getByTestId('form-bottom-pad').props.style) as { height: number }).height;

  it("adds the sheet's top to what it measures, so the footer rides above the keyboard", () => {
    // The sheet starts 62 pt down; the form fills it (measured from the sheet: 0..894). The
    // keyboard's top is at 620 on the screen, so it covers 62 + 894 - 620 = 336 pt of the form.
    const measureInWindow = jest.requireActual('react-native/jest/MockNativeMethods').default
      .measureInWindow as jest.Mock;
    measureInWindow.mockImplementation((cb: (x: number, y: number, w: number, h: number) => void) =>
      cb(0, 0, 440, 894),
    );
    try {
      for (const [frame, expected] of [
        [{ x: 0, y: 0, width: 440, height: 894 }, 336], // in a page sheet
        [null, 274], // the old answer: 62 pt short, Save under the keyboard
      ] as const) {
        mockFrame = frame;
        const view = draw();
        const shown = (Keyboard.addListener as jest.Mock).mock.calls.filter(([n]) =>
          ['keyboardWillChangeFrame', 'keyboardDidShow'].includes(n),
        );
        act(() =>
          shown.forEach(([, fn]) => fn({ endCoordinates: { screenY: 620, height: 336 } } as unknown as KeyboardEvent)),
        );
        expect(pad(view)).toBe(expected);
        view.unmount();
        (Keyboard.addListener as jest.Mock).mockClear();
      }
    } finally {
      measureInWindow.mockReset();
      screen.mockRestore();
    }
  });
});
