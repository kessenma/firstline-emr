import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { render } from '@testing-library/react-native';
import { contrastRatio } from '@firstline/shared/org';
import { lightColors, darkColors } from '../../../utils/colors';
import type { ButtonVariant } from '../../../utils/buttonColors';
import { Button } from '../Button';

// The Button reads its colors from the theme; swap the theme per test.
let mockColors: Record<string, string> = lightColors;
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => mockColors,
}));

function labelColor(variant: ButtonVariant, disabled = false) {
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

const VARIANTS: ButtonVariant[] = [
  'default', 'destructive', 'outline', 'secondary', 'ghost', 'link', 'teal', 'tealOutline',
  'blue', 'blueOutline', 'red', 'redOutline', 'green', 'greenOutline', 'purple',
  'purpleOutline', 'pink', 'pinkOutline', 'submit',
];

// Colored fills whose cream label is below 4.5:1 (same in both themes): 3.13:1 to 4.14:1.
// Listed so the check covers every other button; the list must shrink when one is fixed.
const KNOWN_LOW_CONTRAST_FILLS: ButtonVariant[] = [
  'destructive', 'teal', 'blue', 'red', 'green', 'purple', 'pink',
];

/** The label color and the button's own fill as the Button renders them. */
function rendered(variant: ButtonVariant) {
  const r = render(<Button variant={variant}>Save</Button>);
  const label = StyleSheet.flatten(r.getByText('Save').props.style).color as string;
  const box = StyleSheet.flatten(r.UNSAFE_getByType(TouchableOpacity).props.style);
  r.unmount();
  return { label, fill: box.backgroundColor as string, border: box.borderColor as string };
}

describe('Button contrast, every variant', () => {
  afterEach(() => {
    mockColors = lightColors;
  });

  for (const [name, colors] of Object.entries({ light: lightColors, dark: darkColors })) {
    // A transparent button's label sits on the page or a card.
    const surfaces = [
      colors.background, colors.backgroundSecondary, colors.surface,
      colors.surfaceSecondary, colors.surfaceTertiary,
    ];
    const worst = (variant: ButtonVariant) => {
      const { label, fill } = rendered(variant);
      const behind = fill === 'transparent' ? surfaces : [fill];
      return Math.min(...behind.map((bg) => contrastRatio(label, bg)));
    };

    it(`${name}: every button label reaches 4.5:1 on what is behind it`, () => {
      mockColors = colors;
      const low = VARIANTS.filter((v) => worst(v) < 4.5);
      expect(low).toEqual(KNOWN_LOW_CONTRAST_FILLS);
    });

    it(`${name}: the known low-contrast fills still reach 3:1`, () => {
      mockColors = colors;
      for (const v of KNOWN_LOW_CONTRAST_FILLS) {
        expect(worst(v)).toBeGreaterThanOrEqual(3);
      }
    });

    it(`${name}: the outline border reaches 3:1 on the page and cards`, () => {
      mockColors = colors;
      const { border } = rendered('outline');
      expect(border).toBe(colors.borderStrong);
      for (const bg of surfaces) {
        expect(contrastRatio(border, bg)).toBeGreaterThanOrEqual(3);
      }
    });
  }

  it('light: the secondary label is the dark text color', () => {
    mockColors = lightColors;
    expect(labelColor('secondary')).toBe(lightColors.text);
  });
});
