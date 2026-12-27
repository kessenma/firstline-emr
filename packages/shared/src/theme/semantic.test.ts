// Contrast checks on the one shared theme (WCAG 2: 4.5:1 for text, 3:1 for control edges), for
// both modes, plus the web and docs variables generated from it (webTheme.ts). Replaces the
// string parsing of apps/web/styles/globals.css that apps/web/styles/darkTheme.test.ts did.
import { describe, expect, test } from 'bun:test';
import { contrastRatio, hexToRgb, hslToRgb, rgbToHex, rgbToHsl } from '../org/colors';
import { palette } from './palette';
import { darkTheme, lightTheme, neutral, type SemanticColorKey } from './semantic';
import { docsTheme, hexToHslTriplet, webTheme } from './webTheme';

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

/** `fg` at `alpha` over `bg`: the 10% tint boxes (bg-success/10) status words sit on. */
const tintOver = (fgHex: string, alpha: number, bgHex: string) => {
  const f = hexToRgb(fgHex.toLowerCase()), b = hexToRgb(bgHex.toLowerCase());
  const mix = (x: number, y: number) => x * alpha + y * (1 - alpha);
  return rgbToHex({ r: mix(f.r, b.r), g: mix(f.g, b.g), b: mix(f.b, b.b) });
};

const themes = { light: lightTheme, dark: darkTheme } as const;
const modes = ['light', 'dark'] as const;

describe('the shared theme (lightTheme / darkTheme)', () => {
  test('both themes have exactly the same keys', () => {
    expect(Object.keys(darkTheme)).toEqual(Object.keys(lightTheme));
  });

  type Pair = [SemanticColorKey, SemanticColorKey, number];
  const surfaces: SemanticColorKey[] = [
    'background',
    'surface',
    'backgroundSecondary',
    'surfaceSecondary',
    'surfaceTertiary',
    'muted',
  ];
  const onEverySurface = (fg: SemanticColorKey, min = TEXT): Pair[] => surfaces.map((bg) => [fg, bg, min]);

  const pairs: Pair[] = [
    ...onEverySurface('text'),
    ...onEverySurface('textSecondary'),
    ...onEverySurface('textTertiary'),
    ...onEverySurface('placeholder'),
    // Links and primary words: the same near-black / near-white as text, underlined
    ...onEverySurface('primaryText'),
    // Red, amber and green words, and blue info words
    ...onEverySurface('errorText'),
    ...onEverySurface('warningText'),
    ...onEverySurface('successText'),
    ...onEverySurface('infoText'),
    // Status colours drawn as words or icons straight on the page (phone `colors.error` etc.)
    ['error', 'background', TEXT],
    ['warning', 'background', TEXT],
    ['success', 'background', TEXT],
    ['info', 'background', TEXT],
    // Labels on fills
    ['primaryForeground', 'primary', TEXT],
    ['textInverse', 'primary', TEXT],
    ['secondaryForeground', 'secondary', TEXT],
    ['accentForeground', 'accent', TEXT],
    ['destructiveForeground', 'destructive', TEXT],
    ['destructiveForeground', 'destructiveHover', TEXT],
    ['successForeground', 'success', TEXT],
    ['warningForeground', 'warning', TEXT],
    ['infoForeground', 'info', TEXT],
    ['textInverse', 'success', TEXT],
    ['textInverse', 'warning', TEXT],
    ['textInverse', 'error', TEXT],
    ['textInverse', 'info', TEXT],
    ['tabBarIconActive', 'tabBarActive', TEXT],
    ['tabBarInactive', 'tabBarBackground', TEXT],
    // Edges that must show (non-text, 3:1)
    ['borderStrong', 'background', EDGE],
    ['borderStrong', 'surface', EDGE],
    ['borderStrong', 'surfaceTertiary', EDGE],
    ['ring', 'background', EDGE],
    ['ring', 'surface', EDGE],
    ['primary', 'background', EDGE],
    ['destructive', 'background', EDGE],
  ];

  for (const mode of modes) {
    test.each(pairs.map(([fg, bg, min]) => [`${fg} on ${bg}`, fg, bg, min] as const))(
      `${mode}: %s meets its minimum`,
      (_name, fg, bg, min) => {
        expect(ratio(themes[mode][fg], themes[mode][bg])).toBeGreaterThanOrEqual(min);
      },
    );
  }

  // Status words often sit on a 10% tint of their own colour (upload and sign-up success boxes)
  const tintText: SemanticColorKey[] = ['errorText', 'warningText', 'successText', 'infoText'];
  for (const mode of modes) {
    for (const fg of tintText) {
      test.each(['background', 'surface', 'muted'] as SemanticColorKey[])(
        `${mode}: ${fg} on its own 10 percent tint over %s reads at 4.5:1 or more`,
        (bg) => {
          const t = themes[mode];
          expect(ratio(t[fg], tintOver(t[fg], 0.1, t[bg]))).toBeGreaterThanOrEqual(TEXT);
        },
      );
    }
  }

  test('the hover red is darker than the red itself', () => {
    for (const mode of modes) {
      const t = themes[mode];
      expect(rgbToHsl(hexToRgb(t.destructiveHover)).l).toBeLessThan(rgbToHsl(hexToRgb(t.destructive)).l);
    }
  });

  // Kyle's direction (Q1): a greyscale base, so an organization's colour stands out.
  const greyKeys: SemanticColorKey[] = [
    'black', 'white', 'primary', 'primaryLight', 'primaryDark', 'primaryForeground', 'primaryText',
    'secondary', 'secondaryLight', 'secondaryDark', 'secondaryForeground',
    'background', 'backgroundSecondary', 'backgroundTertiary', 'surface', 'surfaceSecondary',
    'surfaceTertiary', 'muted', 'text', 'textSecondary', 'textTertiary', 'textInverse',
    'placeholder', 'border', 'borderLight', 'borderDark', 'borderStrong', 'input', 'ring',
    'accent', 'accentLight', 'accentDark', 'accentForeground', 'tabBarBackground', 'tabBarActive',
    'tabBarInactive', 'tabBarIconActive', 'tabBarIconInactive', 'divider',
  ];
  test.each(greyKeys)('%s is a neutral grey in both modes (R = G = B)', (key) => {
    for (const mode of modes) {
      const { r, g, b } = hexToRgb(themes[mode][key].toLowerCase());
      expect([r, g].every((c) => c === b)).toBe(true);
    }
  });

  test('every key is grey, a status colour, a shadow/overlay or transparent', () => {
    const status = /^(success|warning|error|destructive|info)/;
    const other = /^(shadow|overlay|transparent)/;
    const rest = (Object.keys(lightTheme) as SemanticColorKey[]).filter(
      (k) => !greyKeys.includes(k) && !status.test(k) && !other.test(k),
    );
    expect(rest).toEqual([]);
  });

  test('no navy, teal or cream in the default theme', () => {
    const brand = new Set(
      [...Object.values(palette.navy), ...Object.values(palette.teal), ...Object.values(palette.cello),
        ...Object.values(palette.easternBlue), '#fff9f4', '#040f32'].map((h) => h.toLowerCase()),
    );
    for (const mode of modes) {
      const used = Object.entries(themes[mode]).filter(([, v]) => brand.has(v.toLowerCase()));
      expect(used).toEqual([]);
    }
  });

  test('success is green, warning amber, error red, info blue (hue ranges, both modes)', () => {
    const hue = (hex: string) => rgbToHsl(hexToRgb(hex.toLowerCase())).h;
    const ranges: [SemanticColorKey[], (h: number) => boolean][] = [
      [['success', 'successText'], (h) => h > 110 && h < 160],
      [['warning', 'warningText'], (h) => h > 20 && h < 50],
      [['error', 'errorText', 'destructive'], (h) => h < 10 || h > 350],
      [['info', 'infoText'], (h) => h > 200 && h < 230],
    ];
    for (const mode of modes) {
      for (const [keys, inRange] of ranges) {
        for (const key of keys) expect([mode, key, inRange(hue(themes[mode][key]))]).toEqual([mode, key, true]);
      }
    }
  });

  test('light primary is the web near-black, dark primary near-white', () => {
    expect(lightTheme.primary).toBe(neutral[900]);
    expect(darkTheme.primary).toBe(neutral[50]);
  });
});

// palette.green feeds the web's text-green-* / bg-green-* classes (about 300 uses). It was a
// teal; the green that replaced it must read at least as well at every step people use for
// words or under a white label, or those screens would lose contrast.
describe('palette.green (the web green-* classes)', () => {
  test('500 to 700 read on white and carry a white label (4.5:1 or more)', () => {
    for (const step of [500, 600, 700] as const) {
      expect([step, ratio(palette.green[step], '#ffffff') >= TEXT]).toEqual([step, true]);
    }
  });

  test('300 and 400 read on the dark page (dark:text-green-300/400)', () => {
    for (const step of [300, 400] as const) {
      expect([step, ratio(palette.green[step], darkTheme.background) >= TEXT]).toEqual([step, true]);
    }
  });

  test('800 and 900 read on the light tints (bg-green-50/100)', () => {
    for (const step of [800, 900] as const) {
      for (const tint of [50, 100] as const) {
        expect(ratio(palette.green[step], palette.green[tint])).toBeGreaterThanOrEqual(TEXT);
      }
    }
  });

  test('every step is green (hue 120 to 160)', () => {
    for (const hex of Object.values(palette.green)) {
      const { h } = rgbToHsl(hexToRgb(hex.toLowerCase()));
      expect([hex, h > 120 && h < 160]).toEqual([hex, true]);
    }
  });
});

describe('web variables (webTheme, generated from the shared theme)', () => {
  type WebSet = Record<string, string>;
  const sets: [string, WebSet][] = [
    ['light', webTheme.light],
    ['dark', webTheme.dark],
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
    ['destructive-foreground', 'destructive'],
    ['destructive-foreground', 'destructive-hover'],
    ['destructive-text', 'background'],
    ['destructive-text', 'card'],
    ['destructive-text', 'muted'],
    ['warning-text', 'background'],
    ['warning-text', 'card'],
    ['warning-text', 'muted'],
    ['success-text', 'background'],
    ['success-text', 'card'],
    ['success-text', 'muted'],
  ];

  for (const [mode, set] of sets) {
    test.each(textPairs)(`${mode}: %s on %s reads at 4.5:1 or more`, (fg, bg) => {
      expect(webRatio(set, fg, bg)).toBeGreaterThanOrEqual(TEXT);
    });

    test.each(['ring', 'border-strong'])(`${mode}: %s shows on the page (3:1)`, (edge) => {
      expect(webRatio(set, edge, 'background')).toBeGreaterThanOrEqual(EDGE);
    });

    for (const status of ['warning-text', 'success-text', 'destructive-text']) {
      test.each(['background', 'card', 'muted', 'popover'])(
        `${mode}: ${status} on its own 10 percent tint over %s reads at 4.5:1 or more`,
        (surface: string) => {
          const fg = hslHex(set[status]);
          expect(ratio(fg, tintOver(fg, 0.1, hslHex(set[surface])))).toBeGreaterThanOrEqual(TEXT);
        },
      );
    }
  }

  test('both modes set the same colour variables', () => {
    const light = Object.keys(webTheme.light).filter((k) => k !== 'radius');
    expect(Object.keys(webTheme.dark)).toEqual(light);
  });

  test('light primary stays the near-black the web always had (0 0% 9%)', () => {
    expect(webTheme.light.primary).toBe('0 0% 9%');
    expect(webTheme.dark.primary).toBe('0 0% 98%');
  });

  test('every value is the shared hex, converted to a triplet that converts back', () => {
    for (const hex of Object.values(neutral)) {
      expect(hslHex(hexToHslTriplet(hex))).toBe(hex);
    }
    expect(hexToHslTriplet('#0a0a0a')).toBe('0 0% 3.9%');
    expect(hexToHslTriplet('#dc2626')).toBe('0 72.2% 50.6%');
  });
});

describe('docs variables (docsTheme)', () => {
  const pairs: [string, string][] = [
    ['foreground', 'background'],
    ['foreground', 'card'],
    ['popover-foreground', 'popover'],
    ['muted-foreground', 'background'],
    ['muted-foreground', 'muted'],
    ['primary-foreground', 'primary'],
    ['secondary-foreground', 'secondary'],
    ['accent-foreground', 'accent'],
    ['primary', 'background'],
  ];
  for (const mode of modes) {
    const set = docsTheme[mode] as Record<string, string>;
    test.each(pairs)(`${mode}: %s on %s reads at 4.5:1 or more`, (fg, bg) => {
      expect(ratio(set[fg], set[bg])).toBeGreaterThanOrEqual(TEXT);
    });
  }

  test('docs primary is the shared near-black / near-white, not teal', () => {
    expect(docsTheme.light.primary).toBe(lightTheme.primary);
    expect(docsTheme.dark.primary).toBe(darkTheme.primary);
  });
});
