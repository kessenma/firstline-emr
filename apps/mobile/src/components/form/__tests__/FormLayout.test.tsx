// apps/mobile/src/components/form/__tests__/FormLayout.test.tsx
// The shared edit-form layout (Kyle's rule: Save / Cancel always in reach):
// - the footer is a sibling under the scrolling body, never inside it or floating over it;
// - it rests above the bottom chrome (tab bar / safe area) while the keyboard is down, and right
//   above the keyboard while it is up, with a Hide keyboard button;
// - an error shows in the footer, next to the button that was tapped;
// - taps reach the buttons with the keyboard up.
import React from 'react';
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  type KeyboardEvent,
} from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { lightColors } from '../../../utils/colors';
import { FormFooter, FormLayout, HIDE_KEYBOARD_LABEL } from '../FormLayout';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => mockColors,
  useIsDarkMode: () => false,
}));
const mockColors: Record<string, string> = lightColors;

let mockInsets = { top: 0, bottom: 24, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));
let mockTabBarVisible = true;
jest.mock('../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({
    isTabBarVisible: mockTabBarVisible,
    hideTabBar: jest.fn(),
    showTabBar: jest.fn(),
  }),
}));
jest.mock('../../../hooks/useDeviceType', () => ({
  useDeviceType: () => ({ isTablet: false }),
}));
jest.mock('../../BottomSheet', () => ({ useInsideBottomSheet: () => false }));
jest.mock('@gorhom/bottom-sheet', () => {
  const { ScrollView: Scroll } = require('react-native');
  return {
    BottomSheetScrollView: Scroll,
    useBottomSheet: () => {
      throw new Error('not in a sheet');
    },
  };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useAnimatedStyle: (fn: () => object) => fn(),
  };
});

/** Every component and view above a node, nearest first. */
function above(node: ReactTestInstance): ReactTestInstance[] {
  const out: ReactTestInstance[] = [];
  for (let p = node.parent; p; p = p.parent) out.push(p);
  return out;
}
const inScrollingBody = (node: ReactTestInstance) =>
  above(node).some(p => p.type === ScrollView);
const floats = (node: ReactTestInstance) =>
  [node, ...above(node)].some(
    p =>
      (StyleSheet.flatten(p.props.style) as { position?: string } | undefined)
        ?.position === 'absolute',
  );

/** The empty view under the footer that keeps it clear of the chrome or the keyboard. */
function padUnderFooter(view: ReturnType<typeof render>): number {
  return (
    StyleSheet.flatten(view.getByTestId('form-bottom-pad').props.style) as {
      height: number;
    }
  ).height;
}

function keyboard(
  event: 'keyboardDidShow' | 'keyboardDidHide',
  screenY?: number,
) {
  const calls = (Keyboard.addListener as jest.Mock).mock.calls.filter(
    ([name]) => name === event,
  );
  const e = {
    endCoordinates: { screenY, height: 0, screenX: 0, width: 0 },
  } as unknown as KeyboardEvent;
  act(() => calls.forEach(([, fn]) => fn(e)));
}

const form = (
  props: Partial<React.ComponentProps<typeof FormLayout>> = {},
  onSave = jest.fn(),
  onCancel = jest.fn(),
) => (
  <FormLayout
    footer={
      <FormFooter
        onCancel={onCancel}
        onSubmit={onSave}
        submitTestID="save"
        cancelTestID="cancel"
      />
    }
    {...props}
  >
    <Text testID="field">A field</Text>
  </FormLayout>
);

beforeEach(() => {
  mockInsets = { top: 0, bottom: 24, left: 0, right: 0 };
  mockTabBarVisible = true;
  jest.spyOn(Keyboard, 'addListener');
});
afterEach(() => jest.restoreAllMocks());

describe('FormLayout', () => {
  it('keeps Save and Cancel in a footer under the body, not in the scroll and not floating', () => {
    const view = render(form());
    expect(inScrollingBody(view.getByTestId('field'))).toBe(true);
    for (const id of ['save', 'cancel']) {
      expect(inScrollingBody(view.getByTestId(id))).toBe(false);
      expect(floats(view.getByTestId(id))).toBe(false);
    }
  });

  it('rests above the tab bar (58 + inset) while it shows, above the safe area while it is hidden', () => {
    expect(padUnderFooter(render(form()))).toBe(58 + 24);
    mockTabBarVisible = false;
    expect(padUnderFooter(render(form()))).toBe(24);
    // A screen that already ends above its own bar says so.
    expect(padUnderFooter(render(form({ bottomInset: 0 })))).toBe(0);
  });

  it('lets taps reach the buttons with the keyboard up, and a drag hides it', () => {
    const view = render(form());
    const scroll = view.UNSAFE_getByType(ScrollView);
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(scroll.props.keyboardDismissMode).toBe('on-drag');
  });

  it('shows the error in the footer, next to the buttons', () => {
    const view = render(form({ error: 'Last name is required' }));
    const error = view.getByTestId('form-error');
    expect(inScrollingBody(error)).toBe(false);
    expect(above(error)).toContain(view.getByTestId('form-footer'));
  });

  it('while the keyboard is up: pads by the measured overlap and offers Hide keyboard', () => {
    const { Platform } = require('react-native');
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      const view = render(form());
      // The frame covers the whole 900 pt screen; the keyboard's top edge is at 600.
      // (Android measures with `measure`, whose pageY counts from the top of the screen.)
      const nativeMeasure = jest.requireActual('react-native/jest/MockNativeMethods').default
        .measure as jest.Mock;
      nativeMeasure.mockImplementation(
        (cb: (x: number, y: number, w: number, h: number, px: number, py: number) => void) =>
          cb(0, 0, 400, 900, 0, 0),
      );
      keyboard('keyboardDidShow', 600);
      expect(padUnderFooter(view)).toBe(300);
      const hide = view.getByLabelText(HIDE_KEYBOARD_LABEL);
      const dismiss = jest.spyOn(Keyboard, 'dismiss');
      fireEvent.press(hide);
      expect(dismiss).toHaveBeenCalled();
      keyboard('keyboardDidHide');
      expect(padUnderFooter(view)).toBe(58 + 24);
      expect(view.queryByLabelText(HIDE_KEYBOARD_LABEL)).toBeNull();
    } finally {
      Platform.OS = os;
      (jest.requireActual('react-native/jest/MockNativeMethods').default.measure as jest.Mock).mockReset();
    }
  });
});

describe('FormLayout mounted while the keyboard is already up', () => {
  it('starts on the keyboard instead of waiting for it to move (a sheet re-creates its content)', () => {
    const { Platform } = require('react-native');
    const os = Platform.OS;
    Platform.OS = 'android';
    const visible = jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    const metrics = jest
      .spyOn(Keyboard, 'metrics')
      .mockReturnValue({ screenX: 0, screenY: 600, width: 400, height: 300 });
    const nativeMeasure = jest.requireActual('react-native/jest/MockNativeMethods').default
      .measure as jest.Mock;
    nativeMeasure.mockImplementation(
      (cb: (x: number, y: number, w: number, h: number, px: number, py: number) => void) =>
        cb(0, 0, 400, 900, 0, 0),
    );
    try {
      const view = render(form());
      expect(view.getByLabelText(HIDE_KEYBOARD_LABEL)).toBeTruthy();
      act(() => {
        view.getByTestId('form-footer').parent?.props.onLayout?.({ nativeEvent: { layout: {} } });
      });
      expect(padUnderFooter(view)).toBe(300);
    } finally {
      Platform.OS = os;
      visible.mockRestore();
      metrics.mockRestore();
      nativeMeasure.mockReset();
    }
  });
});

describe('FormLayout: an error joining the footer while the keyboard is up', () => {
  it('scrolls the field being typed in back above the taller footer (vitals sheet, Weight)', () => {
    jest.useFakeTimers();
    const { TextInput } = require('react-native');
    const visible = jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    const metrics = jest
      .spyOn(Keyboard, 'metrics')
      .mockReturnValue({ screenX: 0, screenY: 600, width: 400, height: 300 });
    // The scrolling body starts at the top of the window; its height is what the footer leaves.
    let bodyHeight = 540;
    const nativeMeasureInWindow = jest.requireActual('react-native/jest/MockNativeMethods')
      .default.measureInWindow as jest.Mock;
    nativeMeasureInWindow.mockImplementation(
      (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 0, 400, bodyHeight),
    );
    // The focused field (Weight): 470..514, in sight above a 540 pt body.
    const focused = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
        cb(0, 470, 300, 44),
    });
    try {
      const scrollRef = React.createRef<any>();
      const view = render(form({ scrollRef }));
      const scrollTo = jest.fn();
      scrollRef.current.scrollTo = scrollTo;
      const footer = () => view.getByTestId('form-footer');
      act(() => {
        footer().props.onLayout?.({ nativeEvent: { layout: { height: 72 } } });
        jest.runOnlyPendingTimers();
      });
      expect(scrollTo).not.toHaveBeenCalled();

      // Save refused the value: a two-line error joins the footer, the body is 50 pt shorter
      // and the field would sit under the footer.
      view.rerender(
        form({
          scrollRef,
          error: 'Weight: type a plain number, such as 2.5 or 2500, without thousands separators.',
        }),
      );
      bodyHeight = 490;
      act(() => {
        footer().props.onLayout?.({ nativeEvent: { layout: { height: 122 } } });
        jest.runOnlyPendingTimers();
      });
      // 514 - (490 - 12): the field's bottom edge back in sight, with the error under it.
      expect(scrollTo).toHaveBeenCalledWith({ y: 36, animated: true });
    } finally {
      visible.mockRestore();
      metrics.mockRestore();
      focused.mockRestore();
      nativeMeasureInWindow.mockReset();
      jest.useRealTimers();
    }
  });
});

describe('FormFooter', () => {
  it('saves and cancels; a disabled or busy Save does nothing', () => {
    const onSave = jest.fn();
    const onCancel = jest.fn();
    const view = render(form({}, onSave, onCancel));
    fireEvent.press(view.getByTestId('save'));
    fireEvent.press(view.getByTestId('cancel'));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);

    const busy = render(
      <FormFooter onSubmit={onSave} submitting submitTestID="busy-save" />,
    );
    fireEvent.press(busy.getByTestId('busy-save'));
    const off = render(
      <FormFooter onSubmit={onSave} submitDisabled submitTestID="off-save" />,
    );
    fireEvent.press(off.getByTestId('off-save'));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('labels Save with what it does and keeps both buttons at least 48 pt tall (lg: 52)', () => {
    const view = render(
      <FormFooter
        onCancel={jest.fn()}
        onSubmit={jest.fn()}
        submitLabel="Create Patient"
        submitTestID="s"
        cancelTestID="c"
      />,
    );
    expect(view.getByLabelText('Create Patient')).toBeTruthy();
    for (const id of ['s', 'c']) {
      const box = StyleSheet.flatten(view.getByTestId(id).props.style) as { height?: number; minHeight?: number };
      expect(box.height ?? box.minHeight).toBeGreaterThanOrEqual(48);
    }
  });
});
