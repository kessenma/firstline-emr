import { contrastRatio } from '@firstline/shared/org';
import { buttonIntentSpecs } from '@firstline/shared/theme';
import { lightColors, darkColors } from '../colors';
import {
  buttonColors,
  buttonContentColor,
  buttonIntents,
  disabledButtonColors,
  intentOf,
  isBareVariant,
  type ButtonColorTokens,
  type ButtonVariant,
} from '../buttonColors';

const VARIANTS: ButtonVariant[] = [...buttonIntents, 'default'];

const THEMES = { light: lightColors, dark: darkColors };

/** The page and the card surfaces buttons sit on in this app. */
const surfaces = (colors: ButtonColorTokens) => ({
  background: colors.background,
  backgroundSecondary: colors.backgroundSecondary,
  surface: colors.surface,
  surfaceSecondary: colors.surfaceSecondary,
  surfaceTertiary: colors.surfaceTertiary,
});

describe('intents and old names', () => {
  it('has the seven D8 intents', () => {
    expect([...buttonIntents]).toEqual([
      'primary', 'secondary', 'outline', 'ghost', 'destructive', 'destructive-quiet', 'link',
    ]);
  });

  it('the old `default` draws primary; the colour variants are gone', () => {
    expect(intentOf('default')).toBe('primary');
    expect(intentOf('outline')).toBe('outline');
    for (const gone of ['teal', 'tealOutline', 'blue', 'red', 'green', 'purple', 'pink', 'submit']) {
      expect(VARIANTS).not.toContain(gone);
    }
  });
});

describe('colours come from theme roles only', () => {
  for (const [name, colors] of Object.entries(THEMES)) {
    it(`${name}: every enabled colour is a value of the theme, keyed by the shared spec`, () => {
      for (const intent of buttonIntents) {
        const spec = buttonIntentSpecs[intent].phone;
        const c = buttonColors(intent, colors, false);
        expect(c.labelColor).toBe(colors[spec.label]);
        expect(c.backgroundColor).toBe(spec.fill ? colors[spec.fill] : 'transparent');
        expect(c.borderColor).toBe(spec.border ? colors[spec.border] : undefined);
      }
    });

    it(`${name}: primary is the theme's primary (one primary, audit B5)`, () => {
      expect(buttonColors('primary', colors, false).backgroundColor).toBe(colors.primary);
      expect(buttonColors('default', colors, false).backgroundColor).toBe(colors.primary);
      expect(buttonColors('primary', colors, false).backgroundColor.toLowerCase()).not.toBe('#2a3867');
    });
  }

  it('the primary fill follows the theme: near-black light, near-white dark (Phase 7)', () => {
    expect(buttonColors('primary', lightColors, false).backgroundColor).toBe('#171717');
    expect(buttonColors('primary', darkColors, false).backgroundColor).toBe('#fafafa');
  });
});

describe('contrast, every intent in both themes', () => {
  for (const [name, colors] of Object.entries(THEMES)) {
    for (const v of VARIANTS) {
      it(`${name}: ${v} label reaches 4.5:1 on its fill or on every surface`, () => {
        const c = buttonColors(v, colors, false);
        const behind = c.backgroundColor === 'transparent' ? Object.values(surfaces(colors)) : [c.backgroundColor];
        for (const bg of behind) expect(contrastRatio(c.labelColor, bg)).toBeGreaterThanOrEqual(4.5);
      });

      it(`${name}: ${v} disabled label reaches 4.5:1 too`, () => {
        const c = buttonColors(v, colors, true);
        const behind = c.backgroundColor === 'transparent' ? [colors.background, colors.surface] : [c.backgroundColor];
        for (const bg of behind) expect(contrastRatio(c.labelColor, bg)).toBeGreaterThanOrEqual(4.5);
      });
    }

    it(`${name}: the outline edge shows at 3:1 on every surface (WCAG non-text)`, () => {
      const { borderColor } = buttonColors('outline', colors, false);
      expect(borderColor).toBe(colors.borderStrong);
      for (const bg of Object.values(surfaces(colors))) {
        expect(contrastRatio(borderColor!, bg)).toBeGreaterThanOrEqual(3);
      }
    });

    it(`${name}: the destructive fill's edge shows on the page (3:1)`, () => {
      expect(contrastRatio(buttonColors('destructive', colors, false).backgroundColor, colors.background))
        .toBeGreaterThanOrEqual(3);
    });
  }
});

describe('disabled buttons', () => {
  for (const [name, colors] of Object.entries(THEMES)) {
    it(`${name}: the label is readable on the disabled fill and on the page`, () => {
      const d = disabledButtonColors(colors);
      expect(contrastRatio(d.textColor, d.backgroundColor)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(d.textColor, colors.background)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: every variant's content turns muted when disabled (no opacity)`, () => {
      for (const v of VARIANTS) {
        expect(buttonContentColor(v, colors, true)).toBe(colors.textSecondary);
      }
    });

    it(`${name}: filled and outlined intents take the grey fill and a border`, () => {
      for (const v of VARIANTS.filter((x) => !isBareVariant(x))) {
        const c = buttonColors(v, colors, true);
        expect(c.backgroundColor).toBe(colors.surfaceTertiary);
        expect(c.borderColor).toBe(colors.borderDark);
      }
    });
  }

  it('only ghost, destructive-quiet and link stay without a fill', () => {
    expect(VARIANTS.filter(isBareVariant)).toEqual(['ghost', 'destructive-quiet', 'link']);
  });
});

describe('text intents', () => {
  it('link is underlined in primaryText; destructive-quiet is errorText', () => {
    for (const colors of Object.values(THEMES)) {
      expect(buttonColors('link', colors, false)).toMatchObject({ labelColor: colors.primaryText, underline: true });
      expect(buttonColors('destructive-quiet', colors, false).labelColor).toBe(colors.errorText);
    }
  });

  it('dark mode never draws the navy label that disappeared on the background', () => {
    expect(contrastRatio('#2A3867', darkColors.background)).toBeLessThan(2);
    for (const v of ['outline', 'ghost', 'link'] as const) {
      expect(buttonContentColor(v, darkColors, false).toLowerCase()).not.toBe('#2a3867');
    }
  });
});
