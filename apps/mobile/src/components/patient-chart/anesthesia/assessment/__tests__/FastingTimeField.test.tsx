// A fasting time on the phone's own date and time wheels (FastingTimeField.tsx; the owner's
// answer Q87). Held here, on iOS (wheels in a sheet) and on Android (two dialogs):
// - the field is empty until a person picks a time and confirms it;
// - opening and closing the wheels without confirming keeps nothing;
// - nothing is filled in from the clock: Done keeps nothing until a wheel was turned;
// - a picked time can be cleared again;
// - what will be kept is read back in words under the field;
// - a time later than now is not stopped by the wheels (the save says so, as on the web).
// Every time is a test value.
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { currentI18n } from '@firstline/shared/i18n';
import { FASTING_CHANGE, FASTING_PICK, FASTING_WHEELS_NOTE } from '../../../../../utils/anesthesia/assessment';
import { lightColors } from '../../../../../utils/colors';
import { FastingTimeField } from '../FastingTimeField';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

// The phone's own picker, stood in for: the wheels are a view whose onChange a test calls as
// the picker would, and Android's dialogs are calls a test answers.
const mockAndroidOpen = jest.fn();
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => <View {...props} />,
    DateTimePickerAndroid: { open: (params: unknown) => mockAndroidOpen(params) },
  };
});

const LABEL = 'Last made-up meal';
const ID = 'fasting';
/** The phone's clock in these tests: 3 Mar 2026, 09:14 and some seconds. */
const CLOCK = new Date(2026, 2, 3, 9, 14, 37).getTime();

function shown(value = '') {
  const onChange = jest.fn();
  const view = render(<FastingTimeField label={LABEL} value={value} onChange={onChange} colors={lightColors} reader={currentI18n()} testID={ID} />);
  return { view, onChange };
}

const startedOn = Platform.OS;
beforeEach(() => {
  mockAndroidOpen.mockReset();
  jest.spyOn(Date, 'now').mockReturnValue(CLOCK);
});
afterEach(() => {
  Platform.OS = startedOn;
  jest.restoreAllMocks();
});

describe('the field', () => {
  it('is empty until a time is picked: no time is shown, nothing is read back, nothing can be cleared', () => {
    const { view, onChange } = shown();
    expect(view.getByLabelText(`${LABEL}: ${FASTING_PICK}`)).toBeTruthy();
    expect(view.queryByTestId(`${ID}-read-back`)).toBeNull();
    expect(view.queryByTestId(`${ID}-clear`)).toBeNull();
    expect(view.queryByTestId(`${ID}-wheels-picker`)).toBeNull();
    // No digit of the clock is on the screen.
    expect(JSON.stringify(view.toJSON())).not.toMatch(/\d{2}:\d{2}|2026/);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reads a kept time back in words, and offers to change or clear it', () => {
    const { view, onChange } = shown('2026-03-02T22:07');
    expect(view.getByTestId(`${ID}-read-back`).props.children).toBe('2 Mar 2026 22:07');
    expect(view.getByLabelText(`${LABEL}: ${FASTING_CHANGE}`)).toBeTruthy();
    fireEvent.press(view.getByTestId(`${ID}-clear`));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('');
  });
});

describe('on iOS: wheels in a sheet', () => {
  beforeEach(() => {
    Platform.OS = 'ios';
  });

  it('opening the wheels and leaving by Cancel keeps nothing', () => {
    const { view, onChange } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    expect(view.getByTestId(`${ID}-wheels-picker`)).toBeTruthy();
    expect(view.getByText(FASTING_WHEELS_NOTE)).toBeTruthy();
    fireEvent.press(view.getByTestId(`${ID}-wheels-cancel`));
    expect(view.queryByTestId(`${ID}-wheels-picker`)).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(mockAndroidOpen).not.toHaveBeenCalled();
  });

  it('a tap outside the sheet, or the system closing it, keeps nothing either, also after a wheel was turned', () => {
    const { view, onChange } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    fireEvent(view.getByTestId(`${ID}-wheels-picker`), 'change', { type: 'set' }, new Date(2026, 2, 2, 22, 7));
    fireEvent.press(view.getByTestId(`${ID}-wheels-outside`));
    expect(view.queryByTestId(`${ID}-wheels-picker`)).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('nothing is filled in from the clock: the wheels stand at the phone\'s minute, and Done keeps nothing until one is turned', () => {
    const { view, onChange } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    // A place to turn from, to the minute.
    expect(view.getByTestId(`${ID}-wheels-picker`).props.value).toEqual(new Date(2026, 2, 3, 9, 14, 0, 0));
    const done = view.getByTestId(`${ID}-wheels-done`);
    expect(done).toBeDisabled();
    fireEvent.press(done);
    expect(onChange).not.toHaveBeenCalled();
    // The sheet is still open, and the field still holds nothing.
    expect(view.getByTestId(`${ID}-wheels-picker`)).toBeTruthy();
    expect(view.queryByTestId(`${ID}-read-back`)).toBeNull();
  });

  it('a turned wheel and Done keep the picked minute, as picked', () => {
    const { view, onChange } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    fireEvent(view.getByTestId(`${ID}-wheels-picker`), 'change', { type: 'set' }, new Date(2026, 2, 2, 21, 0));
    fireEvent(view.getByTestId(`${ID}-wheels-picker`), 'change', { type: 'set' }, new Date(2026, 2, 2, 22, 7));
    expect(onChange).not.toHaveBeenCalled();
    expect(view.getByTestId(`${ID}-wheels-done`)).toBeEnabled();
    fireEvent.press(view.getByTestId(`${ID}-wheels-done`));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('2026-03-02T22:07');
    expect(view.queryByTestId(`${ID}-wheels-picker`)).toBeNull();
  });

  it('the wheels ask for a day and a clock at once, on wheels, and stop no time', () => {
    const { view } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    const picker = view.getByTestId(`${ID}-wheels-picker`).props;
    expect(picker.mode).toBe('datetime');
    expect(picker.display).toBe('spinner');
    expect(picker.maximumDate).toBeUndefined();
    expect(picker.minimumDate).toBeUndefined();
    expect(picker.minuteInterval).toBeUndefined();
  });

  it('the wheels stand in the middle of the sheet, also where the phone is wider than they are', () => {
    const { view } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    const around = view.getByTestId(`${ID}-wheels-middle`);
    expect(StyleSheet.flatten(around.props.style)).toMatchObject({ alignItems: 'center' });
    expect(within(around).getByTestId(`${ID}-wheels-picker`)).toBeTruthy();
  });

  it('a kept time opens the wheels where it stands; Done without a turn changes nothing', () => {
    const { view, onChange } = shown('2026-03-02T22:07');
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    expect(view.getByTestId(`${ID}-wheels-picker`).props.value).toEqual(new Date(2026, 2, 2, 22, 7, 0, 0));
    fireEvent.press(view.getByTestId(`${ID}-wheels-done`));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('on Android: a date dialog, then a time dialog', () => {
  beforeEach(() => {
    Platform.OS = 'android';
  });

  type Asked = { value: Date; mode: string; onChange: (event: { type: string }, picked?: Date) => void; maximumDate?: Date; minimumDate?: Date };
  const asked = (n: number) => mockAndroidOpen.mock.calls[n][0] as Asked;

  it('asks for the day first, from the phone\'s minute, and draws no sheet of its own', () => {
    const { view, onChange } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    expect(mockAndroidOpen).toHaveBeenCalledTimes(1);
    expect(asked(0).mode).toBe('date');
    expect(asked(0).value).toEqual(new Date(2026, 2, 3, 9, 14, 0, 0));
    expect(asked(0).maximumDate).toBeUndefined();
    expect(view.queryByTestId(`${ID}-wheels-picker`)).toBeNull();
    expect(view.queryByTestId(`${ID}-wheels`)).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('leaving the date dialog keeps nothing and asks for no time', () => {
    const { view, onChange } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    asked(0).onChange({ type: 'dismissed' }, new Date(2026, 2, 2));
    expect(mockAndroidOpen).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('OK on the day and then leaving the time dialog keeps nothing: not the day alone either', () => {
    const { view, onChange } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    asked(0).onChange({ type: 'set' }, new Date(2026, 2, 2, 9, 14));
    expect(mockAndroidOpen).toHaveBeenCalledTimes(2);
    expect(asked(1).mode).toBe('time');
    asked(1).onChange({ type: 'dismissed' }, new Date(2026, 2, 3, 22, 7));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('OK on both keeps the picked day with the picked clock', () => {
    const { view, onChange } = shown();
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    asked(0).onChange({ type: 'set' }, new Date(2026, 2, 2, 9, 14));
    asked(1).onChange({ type: 'set' }, new Date(2026, 2, 3, 22, 7));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('2026-03-02T22:07');
  });

  it('a kept time can be cleared, and the dialogs start from it', () => {
    const { view, onChange } = shown('2026-03-02T22:07');
    fireEvent.press(view.getByTestId(`${ID}-pick`));
    expect(asked(0).value).toEqual(new Date(2026, 2, 2, 22, 7, 0, 0));
    fireEvent.press(view.getByTestId(`${ID}-clear`));
    expect(onChange).toHaveBeenCalledWith('');
  });
});
