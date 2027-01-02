// DatePickerField's clear buttons (admin parity M3): a field whose date may be empty (a
// mission's start and end) passes onClear and gets an empty date; without it the field keeps
// its old behaviour (today).
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { DatePickerField } from '../DatePickerField';

jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: () => <View testID="native-date-picker" /> };
});

const show = (ui: React.ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);

describe('DatePickerField clear', () => {
  it('calls onClear instead of setting today', () => {
    const onChange = jest.fn();
    const onClear = jest.fn();
    const screen = show(
      <DatePickerField label="Start Date" value={new Date(2026, 2, 1)} onChange={onChange} onClear={onClear} />,
    );
    expect(screen.getByDisplayValue('03/01/2026')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Clear Start Date'));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps the old behaviour without onClear', () => {
    const onChange = jest.fn();
    const screen = show(<DatePickerField label="Date of Birth" value={new Date(2000, 0, 1)} onChange={onChange} />);
    fireEvent.press(screen.getByLabelText('Clear Date of Birth'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toBeInstanceOf(Date);
  });
});
