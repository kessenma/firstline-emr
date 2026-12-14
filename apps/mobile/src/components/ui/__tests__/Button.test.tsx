import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { lightColors, darkColors } from '../../../utils/colors';
import { Button } from '../Button';

// The Button reads its colors from the theme; swap the theme per test.
let mockColors: Record<string, string> = lightColors;
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => mockColors,
}));

function labelColor(variant: 'outline' | 'ghost' | 'default', disabled = false) {
  const { getByText } = render(
    <Button variant={variant} disabled={disabled}>
      Save
    </Button>,
  );
  return StyleSheet.flatten(getByText('Save').props.style).color;
}

describe('Button label color', () => {
  afterEach(() => {
    mockColors = lightColors;
  });

  for (const [name, colors] of Object.entries({ light: lightColors, dark: darkColors })) {
    it(`${name}: outline and ghost labels use the theme text color`, () => {
      mockColors = colors;
      expect(labelColor('outline')).toBe(colors.text);
      expect(labelColor('ghost')).toBe(colors.text);
    });

    it(`${name}: disabled outline and ghost labels stay muted`, () => {
      mockColors = colors;
      expect(labelColor('outline', true)).toBe(colors.textSecondary);
      expect(labelColor('ghost', true)).toBe(colors.textSecondary);
    });

    it(`${name}: the default button keeps its light label`, () => {
      mockColors = colors;
      expect(labelColor('default')).toBe('#FFF9F4');
    });
  }
});
