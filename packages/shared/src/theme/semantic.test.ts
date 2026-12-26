// Contrast checks on the semantic tokens (WCAG 2: 4.5:1 for text, 3:1 for control edges).
// Replaces the string parsing of apps/web/styles/globals.css that apps/web/styles/darkTheme.test.ts
// did: the web values now live in `legacyWeb` and are generated into theme.generated.css.
import { describe, expect, test } from 'bun:test';
import { contrastRatio, hexToRgb, hslToRgb, rgbToHex } from '../org/colors';
import { darkTheme, legacyDocs, legacyWeb, lightTheme, type SemanticColorKey } from './semantic';

const TEXT = 4.5;
const EDGE = 3;

/** "0 72.2% 50.6%" → [0, 72.2, 50.6] */
function triplet(value: string): [number, number, number] {
  const m = /^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/.exec(value);
  if (!m) throw new Error(`not an HSL triplet: ${value}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

const hslHex = (value: string) => {
  const [h, s, l] = triplet(value);
  return rgbToHex(hslToRgb({ h, s, l }));
};

const ratio = (a: string, b: string) => contrastRatio(a.toLowerCase(), b.toLowerCase());

describe('web theme (legacyWeb, what the web shows today)', () => {
  type WebSet = Record<string, string>;
  const themes: [string, WebSet][] = [
    ['light', legacyWeb.light],
    ['dark', legacyWeb.dark],
  ];
  const webRatio = (set: WebSet, fg: string, bg: string) => ratio(hslHex(set[fg]), hslHex(set[bg]));

  const textPairs: [string, string][] = [
    ['foreground', 'background'],
    ['card-foreground', 'card'],
    ['popover-foreground', 'popover'],
    ['primary-foreground', 'primary'],
    ['secondary-foreground', 'secondary'],
    ['accent-foreground', 'accent'],
    ['muted-foreground', 'background'],
    ['muted-foreground', 'muted'],
    ['muted-foreground', 'secondary'],
    ['muted-foreground', 'card'],
    // Red buttons and badges: the label on the red, and on the hover red
    ['destructive-foreground', 'destructive'],
    ['destructive-foreground', 'destructive-hover'],
    // Status words (W14): warning and success text on every surface they sit on
    ['warning-text', 'background'],
    ['warning-text', 'card'],
    ['warning-text', 'muted'],
    ['success-text', 'background'],
    ['success-text', 'card'],
    ['success-text', 'muted'],
  ];

  for (const [mode, set] of themes) {
    test.each(textPairs)(`${mode}: %s on %s reads at 4.5:1 or more`, (fg, bg) => {
      expect(webRatio(set, fg, bg)).toBeGreaterThanOrEqual(TEXT);
    });

    test(`${mode}: the hover red is darker than the red itself`, () => {
      expect(triplet(set['destructive-hover'])[2]).toBeLessThan(triplet(set.destructive)[2]);
    });
  }

  test("light red is red 600, the same red as the phone's confirm button", () => {
    expect(triplet(legacyWeb.light.destructive)).toEqual([0, 72.2, 50.6]);
  });

  test('dark: the red is a background, red text uses destructive-text', () => {
    expect(webRatio(legacyWeb.dark, 'destructive', 'background')).toBeLessThan(TEXT);
    expect(webRatio(legacyWeb.dark, 'destructive-text', 'background')).toBeGreaterThanOrEqual(TEXT);
  });

  test('both themes set the same colour variables (dark adds only its own extras)', () => {
    const light = Object.keys(legacyWeb.light).filter((k) => k !== 'radius');
    const dark = Object.keys(legacyWeb.dark);
    expect(light.filter((k) => !dark.includes(k))).toEqual([]);
  });

  // apps/web maps text-success / text-warning (and bg-success/10 ...) onto these two, and
  // their words often sit on a 10% tint of the same colour (upload and sign-up success boxes).
  const tintOver = (fgHex: string, alpha: number, bgHex: string) => {
    const f = hexToRgb(fgHex), b = hexToRgb(bgHex);
    const mix = (x: number, y: number) => x * alpha + y * (1 - alpha);
    return rgbToHex({ r: mix(f.r, b.r), g: mix(f.g, b.g), b: mix(f.b, b.b) });
  };
  for (const [mode, set] of themes) {
    for (const status of ['warning-text', 'success-text']) {
      test.each(['background', 'card', 'muted', 'popover'])(
        `${mode}: ${status} on its own 10 percent tint over %s reads at 4.5:1 or more`,
        (surface: string) => {
          const fg = hslHex(set[status]);
          expect(ratio(fg, tintOver(fg, 0.1, hslHex(set[surface])))).toBeGreaterThanOrEqual(TEXT);
        },
      );
    }
  }
});

describe('docs theme (legacyDocs)', () => {
  const themes: [string, Record<string, string>][] = [
    ['light', legacyDocs.light],
    ['dark', legacyDocs.dark],
  ];
  const pairs: [string, string][] = [
    ['foreground', 'background'],
    ['foreground', 'card'],
    ['popover-foreground', 'popover'],
    ['muted-foreground', 'background'],
    ['muted-foreground', 'muted'],
    ['primary-foreground', 'primary'],
    ['secondary-foreground', 'secondary'],
    ['primary', 'background'],
  ];
  for (const [mode, set] of themes) {
    test.each(pairs)(`${mode}: %s on %s reads at 4.5:1 or more`, (fg, bg) => {
      expect(ratio(set[fg], set[bg])).toBeGreaterThanOrEqual(TEXT);
    });
  }
});

describe('target themes (lightTheme / darkTheme, the phone today)', () => {
  test('both themes have exactly the same keys', () => {
    expect(Object.keys(darkTheme)).toEqual(Object.keys(lightTheme));
  });

  type Pair = [SemanticColorKey, SemanticColorKey, number];
  const pairs: Pair[] = [
    ['text', 'background', TEXT],
    ['text', 'surface', TEXT],
    ['text', 'backgroundSecondary', TEXT],
    ['text', 'surfaceSecondary', TEXT],
    ['text', 'surfaceTertiary', TEXT],
    ['textSecondary', 'background', TEXT],
    ['textSecondary', 'surface', TEXT],
    ['textSecondary', 'surfaceSecondary', TEXT],
    ['textSecondary', 'surfaceTertiary', TEXT],
    ['textTertiary', 'background', TEXT],
    ['textTertiary', 'surfaceTertiary', TEXT],
    ['placeholder', 'background', TEXT],
    ['placeholder', 'surface', TEXT],
    ['placeholder', 'backgroundSecondary', TEXT],
    ['placeholder', 'surfaceSecondary', TEXT],
    ['placeholder', 'surfaceTertiary', TEXT],
    ['textInverse', 'primary', TEXT],
    ['secondaryForeground', 'secondary', TEXT],
    // Button roles (D8, Phase 5d)
    ['primaryForeground', 'primary', TEXT],
    ['destructiveForeground', 'destructive', TEXT],
    ['destructive', 'background', EDGE],
    ['primaryText', 'background', TEXT],
    ['primaryText', 'surface', TEXT],
    ['primaryText', 'surfaceSecondary', TEXT],
    ['primaryText', 'surfaceTertiary', TEXT],
    ['errorText', 'background', TEXT],
    ['errorText', 'surface', TEXT],
    ['errorText', 'surfaceSecondary', TEXT],
    ['errorText', 'surfaceTertiary', TEXT],
    ['error', 'background', TEXT],
    ['warning', 'background', TEXT],
    ['borderStrong', 'background', EDGE],
    ['borderStrong', 'surfaceTertiary', EDGE],
  ];

  // Below the bar today (audit T2 / M2). The design-system colour phase fixes them and takes
  // them out of this list; the test below fails as soon as one of them passes, so the list
  // can only shrink.
  const knownLow = new Set([
    'light textTertiary on background',
    'light textTertiary on surfaceTertiary',
    'light error on background',
    'light warning on background',
    'dark textTertiary on background',
    'dark textTertiary on surfaceTertiary',
  ]);

  const cases = (['light', 'dark'] as const).flatMap((mode) =>
    pairs.map(([fg, bg, min]) => ({ mode, fg, bg, min, name: `${mode} ${fg} on ${bg}` })),
  );
  const theme = { light: lightTheme, dark: darkTheme } as const;

  test.each(cases.filter((c) => !knownLow.has(c.name)).map((c) => [c.name, c] as const))(
    '%s meets its minimum',
    (_name, c) => {
      expect(ratio(theme[c.mode][c.fg], theme[c.mode][c.bg])).toBeGreaterThanOrEqual(c.min);
    },
  );

  test.each(cases.filter((c) => knownLow.has(c.name)).map((c) => [c.name, c] as const))(
    '%s is still low (remove it from knownLow once fixed)',
    (_name, c) => {
      expect(ratio(theme[c.mode][c.fg], theme[c.mode][c.bg])).toBeLessThan(c.min);
    },
  );

  test('every known-low pair is a pair this file checks', () => {
    const names = new Set(cases.map((c) => c.name));
    expect([...knownLow].filter((n) => !names.has(n))).toEqual([]);
  });
});
