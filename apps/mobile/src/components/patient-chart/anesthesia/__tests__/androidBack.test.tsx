// What a real Android phone showed that the iPhone could not (package A1): a form is measured
// in the coordinates the keyboard reports, so Save is not left under it; and Android's Back
// button or gesture closes a form instead of the case, asking first once something was entered.
// Made-up text only.
import React from 'react';
import { Alert, BackHandler, Text, type AlertButton } from 'react-native';
import { fireEvent, render, renderHook } from '@testing-library/react-native';
import { lightColors } from '../../../../utils/colors';
import { keyboardOverlap } from '../../../../utils/anesthesia/keyboard';
import { measureOnScreen } from '../KeyboardForm';
import {
  LEAVE_FORM_LEAVE,
  LEAVE_FORM_MESSAGE,
  LEAVE_FORM_STAY,
  LEAVE_FORM_TITLE,
  LEAVE_NOTE_TITLE,
  Panel,
  useUnsavedBack,
} from '../parts';

jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => mockColors,
  useIsDarkMode: () => false,
}));
const mockColors: Record<string, string> = lightColors;

describe('where a form is, against the keyboard', () => {
  // A Pixel 9a: status bar 58 pt, a form from 144 pt to 899 pt, the keyboard's top at 556 pt.
  // Android's measureInWindow counts from under the status bar; measure counts from the screen top.
  const view = {
    measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 144 - 58, 411, 755),
    measure: (cb: (x: number, y: number, w: number, h: number, pageX: number, pageY: number) => void) =>
      cb(0, 0, 411, 755, 0, 144),
  };

  it('on Android takes the place from the top of the screen, as the keyboard reports its own', () => {
    let frame = { y: 0, height: 0 };
    expect(measureOnScreen(view, (f) => (frame = f), 'android')).toBe(true);
    expect(frame).toEqual({ y: 144, height: 755 });
    // The whole of the keyboard's cover is made room for: Save ends where the keyboard starts.
    expect(keyboardOverlap(frame, 556)).toBe(899 - 556);
  });

  it('the window answer would leave Save a status bar under the keyboard there', () => {
    let frame = { y: 0, height: 0 };
    view.measureInWindow((_x, y, _w, height) => (frame = { y, height }));
    expect(keyboardOverlap(frame, 556)).toBe(899 - 556 - 58);
  });

  it('on iPhone keeps the window answer, which is the screen there', () => {
    let frame = { y: 0, height: 0 };
    expect(measureOnScreen(view, (f) => (frame = f), 'ios')).toBe(true);
    expect(frame).toEqual({ y: 86, height: 755 });
  });

  it('says so when the view cannot be measured', () => {
    expect(measureOnScreen(null, () => undefined, 'android')).toBe(false);
    expect(measureOnScreen({}, () => undefined, 'android')).toBe(false);
  });
});

describe('Android’s Back', () => {
  type Handler = () => boolean | null | undefined;
  let handlers: Handler[];
  let addListener: jest.SpyInstance;
  let alert: jest.SpyInstance;

  beforeEach(() => {
    handlers = [];
    addListener = jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_name: string, handler: Handler) => {
      handlers.push(handler);
      return { remove: () => (handlers = handlers.filter((h) => h !== handler)) };
    }) as unknown as typeof BackHandler.addEventListener);
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    addListener.mockRestore();
    alert.mockRestore();
  });

  /** The system calls the newest listener first; one that answers true ends it there. */
  const pressBack = () => handlers[handlers.length - 1]?.() ?? false;
  const buttons = () => (alert.mock.calls[alert.mock.calls.length - 1]?.[2] ?? []) as AlertButton[];
  const choose = (text: string) => buttons().find((b) => b.text === text)?.onPress?.();

  const form = (onClose: () => void) =>
    render(
      <Panel title="Note" onClose={onClose} testID="form">
        <Text>What happened</Text>
      </Panel>,
    );

  it('on a form nobody touched: closes the form, and the screen under it stays', () => {
    const onClose = jest.fn();
    form(onClose);
    expect(pressBack()).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
  });

  it('on a form with something entered: asks first, and "Keep editing" keeps it', () => {
    const onClose = jest.fn();
    const { getByTestId } = form(onClose);
    fireEvent(getByTestId('form'), 'touchStart');

    expect(pressBack()).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toBe(LEAVE_FORM_TITLE);
    expect(alert.mock.calls[0][1]).toBe(LEAVE_FORM_MESSAGE);
    expect(buttons().map((b) => b.text)).toEqual([LEAVE_FORM_STAY, LEAVE_FORM_LEAVE]);

    choose(LEAVE_FORM_STAY);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('"Close without saving" closes the form', () => {
    const onClose = jest.fn();
    const { getByTestId } = form(onClose);
    fireEvent(getByTestId('form'), 'touchStart');
    pressBack();
    choose(LEAVE_FORM_LEAVE);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stops listening when the form closes', () => {
    const view = form(jest.fn());
    expect(handlers).toHaveLength(1);
    view.unmount();
    expect(handlers).toHaveLength(0);
  });

  it('with a note typed but not saved (the After tab): asks before leaving the case', () => {
    const onLeave = jest.fn();
    renderHook(() => useUnsavedBack(true, onLeave));
    expect(pressBack()).toBe(true);
    expect(onLeave).not.toHaveBeenCalled();
    expect(alert.mock.calls[0][0]).toBe(LEAVE_NOTE_TITLE);
    choose(LEAVE_FORM_LEAVE);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('with nothing unsaved it stays out of the way: Back leaves as it always did', () => {
    renderHook(() => useUnsavedBack(false, jest.fn()));
    expect(handlers).toHaveLength(0);
  });
});
