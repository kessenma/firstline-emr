// A row per language a person speaks: the level in the name ("Arabic · native"), the name in its
// own language right to left where written so, levels to pick while editing, and no levels for
// an old free-text value (board voice-tinyasr Q12).
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { LanguageLevelRows } from '../LanguageLevelRows';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => jest.requireActual('../../../utils/colors').lightColors,
}));

describe('LanguageLevelRows', () => {
  it('reads the level in the name and writes Arabic and Dari right to left', () => {
    const { getByText } = render(
      <LanguageLevelRows languages={['Arabic', 'Dari', 'English']} levels={{ Arabic: 'native' }} />,
    );
    expect(getByText('Arabic · native')).toBeTruthy();
    expect(StyleSheet.flatten(getByText('العربية').props.style).writingDirection).toBe('rtl');
    expect(StyleSheet.flatten(getByText('دری').props.style).writingDirection).toBe('rtl');
    // English has no second name.
    expect(getByText('English')).toBeTruthy();
  });

  it('picks a level, and "None" clears it', () => {
    const onChangeLevel = jest.fn();
    const { getByTestId } = render(
      <LanguageLevelRows languages={['German']} levels={{ German: 'basic' }} onChangeLevel={onChangeLevel} />,
    );
    fireEvent.press(getByTestId('language-level-German-fluent'));
    expect(onChangeLevel).toHaveBeenLastCalledWith('German', 'fluent');
    fireEvent.press(getByTestId('language-level-German-none'));
    expect(onChangeLevel).toHaveBeenLastCalledWith('German', null);
  });

  it('an old free-text value shows as it is, with no levels', () => {
    const { getByText, queryByTestId } = render(
      <LanguageLevelRows languages={['Kurdish (Sorani)']} levels={null} onChangeLevel={jest.fn()} />,
    );
    expect(getByText('Kurdish (Sorani)')).toBeTruthy();
    expect(queryByTestId('language-level-Kurdish (Sorani)-native')).toBeNull();
  });
});
