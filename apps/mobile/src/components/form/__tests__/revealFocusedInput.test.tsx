// useRevealFocusedInput (components/form/keyboard.ts): the field that has the keyboard is
// scrolled into sight above it. FormLayout uses it for its body; the admin dashboard uses it
// for its list, where fields low in an open section (Verify Auth's 2FA code) sat behind the
// keyboard (admin parity M7, lead follow-up 4).
import fs from 'fs';
import path from 'path';
import { Keyboard, TextInput, type KeyboardEvent } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { useRevealFocusedInput } from '../keyboard';

type Cb = (x: number, y: number, w: number, h: number) => void;

/** A visible frame of 0..height in the window. */
const frame = (y: number, height: number) => ({
  current: { measureInWindow: (cb: Cb) => cb(0, y, 400, height) },
});

let focused: jest.SpyInstance;
const focus = (y: number, height = 44) =>
  focused.mockReturnValue({ measureInWindow: (cb: Cb) => cb(0, y, 300, height) } as never);

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Keyboard, 'addListener');
  focused = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(null as never);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('useRevealFocusedInput', () => {
  it('scrolls a field under the keyboard into sight once the keyboard is up', () => {
    // The list shows 100..500 (the keyboard took the rest); the field sits at 620..664.
    const scrollTo = jest.fn();
    const offset = { current: 300 };
    focus(620);
    const { rerender } = renderHook((p: { shown: boolean; overlap: number }) =>
      useRevealFocusedInput({ ...p, viewRef: frame(100, 400), offset, scrollTo }),
      { initialProps: { shown: false, overlap: 0 } },
    );
    act(() => jest.runOnlyPendingTimers());
    expect(scrollTo).not.toHaveBeenCalled();
    rerender({ shown: true, overlap: 336 });
    act(() => jest.advanceTimersByTime(60));
    // 664 - (500 - 12) = 176 further down than 300.
    expect(scrollTo).toHaveBeenCalledWith(476);
  });

  it('leaves a field that is in sight alone', () => {
    const scrollTo = jest.fn();
    focus(200);
    renderHook(() =>
      useRevealFocusedInput({ shown: true, overlap: 300, viewRef: frame(100, 400), offset: { current: 0 }, scrollTo }),
    );
    act(() => jest.runOnlyPendingTimers());
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('does nothing while no field has the keyboard', () => {
    const scrollTo = jest.fn();
    renderHook(() =>
      useRevealFocusedInput({ shown: true, overlap: 300, viewRef: frame(100, 400), offset: { current: 0 }, scrollTo }),
    );
    act(() => jest.runOnlyPendingTimers());
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('follows the typing to another field (the keyboard says it is shown again)', () => {
    const scrollTo = jest.fn();
    focus(200);
    renderHook(() =>
      useRevealFocusedInput({ shown: true, overlap: 300, viewRef: frame(100, 400), offset: { current: 0 }, scrollTo }),
    );
    act(() => jest.runOnlyPendingTimers());
    expect(scrollTo).not.toHaveBeenCalled();
    focus(700);
    const shownAgain = (Keyboard.addListener as jest.Mock).mock.calls.filter(([n]) => n === 'keyboardDidShow');
    expect(shownAgain.length).toBeGreaterThan(0);
    act(() => {
      shownAgain.forEach(([, fn]) => fn({ endCoordinates: { screenY: 500 } } as unknown as KeyboardEvent));
      jest.advanceTimersByTime(60);
    });
    // 744 - 488 = 256.
    expect(scrollTo).toHaveBeenCalledWith(256);
  });
});

describe('who uses it', () => {
  const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', '..', '..', rel), 'utf8');

  it('the admin dashboard list, measured against its own frame', () => {
    const dashboard = read('components/admin/AdminDashboardView.tsx');
    expect(dashboard).toContain('useRevealFocusedInput({');
    expect(dashboard).toContain('viewRef: listFrameRef');
    expect(dashboard).toContain('listOffset.current = e.nativeEvent.contentOffset.y');
  });

  it('FormLayout, for its body (one way to do it)', () => {
    const form = read('components/form/FormLayout.tsx');
    expect(form).toContain('useRevealFocusedInput({');
    expect(form).not.toContain('TextInput.State.currentlyFocusedInput');
  });
});
