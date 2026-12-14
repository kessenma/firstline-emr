import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import ReadOnlyField from '../ReadOnlyField';
import { ThemeProvider } from '../../../contexts/ThemeContext';

let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: mockFontScale }),
}));

const renderField = () =>
  render(
    <ThemeProvider>
      <ReadOnlyField fieldName="dob" fieldLabel="Date of Birth" value="January 22nd, 1955" />
    </ThemeProvider>,
  );

describe('ReadOnlyField', () => {
  it('puts label and value on one row at the default size, wrapping the value below if narrow', () => {
    mockFontScale = 1;
    const { getByTestId } = renderField();
    const row = StyleSheet.flatten(getByTestId('read-only-field-row').props.style);
    expect(row.flexDirection).toBe('row');
    expect(row.flexWrap).toBe('wrap');
    const valueBox = StyleSheet.flatten(getByTestId('read-only-field-value').props.style);
    expect(valueBox.minWidth).toBe(160);
  });

  it('stacks the label above the value at the largest accessibility size', () => {
    mockFontScale = 3.571;
    const { getByTestId, getByText } = renderField();
    const row = StyleSheet.flatten(getByTestId('read-only-field-row').props.style);
    expect(row.flexDirection).toBe('column');
    expect(getByText('Date of Birth:')).toBeTruthy();
    expect(getByText('January 22nd, 1955')).toBeTruthy();
  });
});
