import { contrastRatio } from '@firstline/shared/org';
import { lightColors, darkColors } from '../colors';
import {
  buttonContentColor,
  disabledButtonColors,
  isBareVariant,
  outlineButtonBorderColor,
  type ButtonVariant,
} from '../buttonColors';

const VARIANTS: ButtonVariant[] = [
  'default', 'destructive', 'outline', 'secondary', 'ghost', 'link', 'teal', 'tealOutline',
  'blue', 'blueOutline', 'red', 'redOutline', 'green', 'greenOutline', 'purple',
  'purpleOutline', 'pink', 'pinkOutline', 'submit',
];

const THEMES = { light: lightColors, dark: darkColors };

describe('disabled buttons', () => {
  for (const [name, colors] of Object.entries(THEMES)) {
    it(`${name}: the label is readable on the disabled fill and on the page`, () => {
      const d = disabledButtonColors(colors);
      expect(contrastRatio(d.textColor, d.backgroundColor)).toBeGreaterThanOrEqual(4.5);
      // ghost and link buttons keep no fill, so their label sits on the page itself
      expect(contrastRatio(d.textColor, colors.background)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: the disabled button's edge shows against the page`, () => {
      const d = disabledButtonColors(colors);
      expect(contrastRatio(d.borderColor, colors.background)).toBeGreaterThanOrEqual(1.5);
    });

    it(`${name}: every variant's content turns muted when disabled`, () => {
      for (const v of VARIANTS) {
        expect(buttonContentColor(v, colors, true)).toBe(colors.textSecondary);
      }
    });
  }

  it('only ghost and link stay without a fill', () => {
    expect(VARIANTS.filter(isBareVariant)).toEqual(['ghost', 'link']);
  });

  it('enabled filled buttons keep the light label on their fill', () => {
    expect(buttonContentColor('default', darkColors, false)).toBe('#FFF9F4');
    expect(contrastRatio(buttonContentColor('default', darkColors, false), '#2A3867')).toBeGreaterThanOrEqual(4.5);
  });
});

// Variants without a fill: their label sits on whatever is behind the button.
const UNFILLED: ButtonVariant[] = [
  'outline', 'ghost', 'link', 'submit', 'tealOutline', 'blueOutline', 'redOutline',
  'greenOutline', 'purpleOutline', 'pinkOutline',
];

describe('enabled buttons without a fill', () => {
  for (const [name, colors] of Object.entries(THEMES)) {
    // The page and the card surfaces buttons sit on in this app.
    const behind = {
      background: colors.background,
      backgroundSecondary: colors.backgroundSecondary,
      surface: colors.surface,
      surfaceSecondary: colors.surfaceSecondary,
      surfaceTertiary: colors.surfaceTertiary,
    };

    it(`${name}: outline, ghost and the other unfilled labels use the theme text color`, () => {
      for (const v of UNFILLED) {
        expect(buttonContentColor(v, colors, false)).toBe(colors.text);
      }
    });

    for (const [where, bg] of Object.entries(behind)) {
      it(`${name}: the label is readable on ${where}`, () => {
        for (const v of UNFILLED) {
          expect(contrastRatio(buttonContentColor(v, colors, false), bg)).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }

  it('dark mode no longer draws the navy label that disappeared on the background', () => {
    expect(contrastRatio('#2A3867', darkColors.background)).toBeLessThan(2);
    expect(buttonContentColor('outline', darkColors, false)).not.toBe('#2A3867');
    expect(buttonContentColor('ghost', darkColors, false)).not.toBe('#2A3867');
  });
});

describe('secondary button', () => {
  it('light: the label is the dark text color, readable on the blue fill', () => {
    expect(buttonContentColor('secondary', lightColors, false)).toBe(lightColors.text);
    expect(
      contrastRatio(buttonContentColor('secondary', lightColors, false), lightColors.secondary),
    ).toBeGreaterThanOrEqual(4.5);
    // the navy label it replaced
    expect(contrastRatio('#2A3867', lightColors.secondary)).toBeLessThan(3);
  });

  it('dark: the label stays navy, readable on the grey fill', () => {
    expect(buttonContentColor('secondary', darkColors, false).toLowerCase()).toBe('#2a3867');
    expect(
      contrastRatio(buttonContentColor('secondary', darkColors, false), darkColors.secondary),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

describe('outline button border', () => {
  for (const [name, colors] of Object.entries(THEMES)) {
    const behind = {
      background: colors.background,
      backgroundSecondary: colors.backgroundSecondary,
      surface: colors.surface,
      surfaceSecondary: colors.surfaceSecondary,
      surfaceTertiary: colors.surfaceTertiary,
    };
    for (const [where, bg] of Object.entries(behind)) {
      it(`${name}: the border shows against ${where} (3:1 non-text contrast)`, () => {
        expect(contrastRatio(outlineButtonBorderColor(colors), bg)).toBeGreaterThanOrEqual(3);
      });
    }

    it(`${name}: the enabled border is stronger than the general border token`, () => {
      expect(contrastRatio(colors.border, colors.background)).toBeLessThan(1.5);
      expect(outlineButtonBorderColor(colors)).not.toBe(colors.border);
    });
  }
});
