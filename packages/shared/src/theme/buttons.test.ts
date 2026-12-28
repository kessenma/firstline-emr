// The button spec (design-system plan D8): label sizes meet the minimums (Q5), phone sizes reach
// the touch targets, and every intent reads at WCAG contrast in both web themes, computed from
// the token values the browser paints (webTheme, written into theme.generated.css).
import { describe, expect, test } from 'bun:test';
import { contrastRatio, hslToRgb, rgbToHex } from '../org/colors';
import {
  buttonFocusRing,
  buttonIntents,
  buttonIntentSpecs,
  buttonSizes,
  buttonSizeSpecs,
  radius,
  touchTarget,
} from './buttons';
import { buttonCssVariables } from './buttonsCss';
import { darkTheme, lightTheme } from './semantic';
import { webTheme } from './webTheme';
import { radii } from './spacing';
import { typeRoles, typeScale } from './typography';

const TEXT = 4.5;
const EDGE = 3;

describe('button sizes', () => {
  const labelled = buttonSizes.filter((s) => buttonSizeSpecs[s].web.label);

  test('one spec per size, sm md lg and three icon sizes', () => {
    expect(Object.keys(buttonSizeSpecs).sort()).toEqual([...buttonSizes].sort());
    expect(labelled).toEqual(['sm', 'md', 'lg']);
  });

  test.each(labelled.flatMap((s) => (['web', 'phone'] as const).map((p) => [s, p] as const)))(
    '%s (%s): label at least 13 (Q5 asks 12 for content), whole-pixel line height >= size',
    (size, platform) => {
      const label = buttonSizeSpecs[size][platform].label!;
      expect(label.fontSize).toBeGreaterThanOrEqual(13);
      expect(Number.isInteger(label.lineHeight)).toBe(true);
      expect(label.lineHeight).toBeGreaterThanOrEqual(label.fontSize);
    },
  );

  test('web labels are steps of the type scale', () => {
    const steps = Object.keys(typeScale).map(Number);
    for (const s of labelled) expect(steps).toContain(buttonSizeSpecs[s].web.label!.fontSize);
  });

  test('labels grow with the button (D8: web 13/14/16, phone 13/15/17)', () => {
    expect(labelled.map((s) => buttonSizeSpecs[s].web.label!.fontSize)).toEqual([13, 14, 16]);
    expect(labelled.map((s) => buttonSizeSpecs[s].phone.label!.fontSize)).toEqual([13, 15, 17]);
  });

  test('phone labels are the button type role (typeRoles.button.native.sizes, Phase 5d)', () => {
    for (const s of labelled) {
      expect(typeRoles.button.native.sizes[s as 'sm' | 'md' | 'lg']).toEqual(buttonSizeSpecs[s].phone.label!);
    }
    expect(typeRoles.button.native.fontSize).toBe(buttonSizeSpecs.md.phone.label!.fontSize);
  });

  test.each([...buttonSizes])('%s: phone reaches 44 pt on iOS and 48 dp on Android (with hitSlop)', (size) => {
    const p = buttonSizeSpecs[size].phone;
    const slop = p.hitSlop ?? { ios: 0, android: 0 };
    expect(p.height + 2 * slop.ios).toBeGreaterThanOrEqual(touchTarget.ios);
    expect((p.androidHeight ?? p.height) + 2 * slop.android).toBeGreaterThanOrEqual(touchTarget.android);
    // hitSlop only where the drawn button is smaller than the target
    if (p.height >= touchTarget.ios) expect(slop.ios).toBe(0);
  });

  test.each([...buttonSizes])('%s: web at least 24 px (WCAG 2.5.8), at least 40 px on touch (Q21)', (size) => {
    const w = buttonSizeSpecs[size].web;
    expect(w.height).toBeGreaterThanOrEqual(24);
    if (w.coarseHeight !== undefined) expect(w.coarseHeight).toBeGreaterThanOrEqual(40);
    if (w.height < 40) expect(w.coarseHeight ?? 0).toBeGreaterThanOrEqual(40);
  });

  test('D8 heights: web 32/36/44, phone 36/44/52, icon sizes match', () => {
    const h = (p: 'web' | 'phone') => buttonSizes.map((s) => buttonSizeSpecs[s][p].height);
    expect(h('web')).toEqual([32, 36, 44, 32, 36, 44]);
    expect(h('phone')).toEqual([36, 44, 52, 36, 44, 52]);
  });

  test('icons 16 px, 20 px on the large sizes', () => {
    expect(buttonSizes.map((s) => buttonSizeSpecs[s].web.icon)).toEqual([16, 16, 20, 16, 16, 20]);
  });

  test("control radius is 6 px, Tailwind's rounded-md (what the old buttons render)", () => {
    expect(radius.control).toBe(6);
    expect(radius.control).toBe(radii.md);
  });

  test('generated variables carry the spec numbers (rem of px)', () => {
    const vars = Object.fromEntries(buttonCssVariables());
    expect(vars['--button-radius']).toBe('0.375rem');
    expect(vars['--button-ring-width']).toBe(`${buttonFocusRing.width}px`);
    expect(vars['--button-ring-offset']).toBe(`${buttonFocusRing.offset}px`);
    expect(vars['--button-height-sm']).toBe('2rem');
    expect(vars['--button-height-sm-coarse']).toBe('2.5rem');
    expect(vars['--button-height-md-coarse']).toBe('2.5rem');
    expect(vars['--button-height-icon-coarse']).toBe('2.5rem');
    expect(vars['--button-label-sm']).toBe('0.8125rem');
    expect(vars['--button-height-lg']).toBe('2.75rem');
    for (const s of buttonSizes) expect(vars[`--button-height-${s}`]).toBeDefined();
  });
});

describe('button intents: contrast in both web themes', () => {
  type WebSet = Record<string, string>;
  const themes: [string, WebSet][] = [
    ['light', webTheme.light],
    ['dark', webTheme.dark],
  ];
  const hex = (set: WebSet, key: string) => {
    const value = set[key];
    if (!value) throw new Error(`no --${key} in this theme`);
    const m = /^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/.exec(value);
    if (!m) throw new Error(`not an HSL triplet: ${value}`);
    return rgbToHex(hslToRgb({ h: Number(m[1]), s: Number(m[2]), l: Number(m[3]) }));
  };
  const ratio = (set: WebSet, fg: string, bg: string) => contrastRatio(hex(set, fg), hex(set, bg));
  // Surfaces a transparent button sits on, and that an outline edge must show against.
  const surfaces = ['background', 'card', 'muted'];

  test('one spec per intent', () => {
    expect(Object.keys(buttonIntentSpecs).sort()).toEqual([...buttonIntents].sort());
  });

  for (const [mode, set] of themes) {
    const label = (intent: (typeof buttonIntents)[number]) => {
      const w = buttonIntentSpecs[intent].web;
      return set[w.label] ? w.label : w.labelFallback!;
    };

    test.each([...buttonIntents])(`${mode}: %s label reads at 4.5:1 on its fill or surface`, (intent) => {
      const w = buttonIntentSpecs[intent].web;
      const behind = w.fill ? [w.fill] : surfaces.filter((s) => s !== 'muted');
      for (const bg of behind) {
        // eslint-disable-next-line no-console
        if (ratio(set, label(intent), bg) < TEXT) console.error(`${mode} ${intent}: ${label(intent)} on ${bg}`);
        expect(ratio(set, label(intent), bg)).toBeGreaterThanOrEqual(TEXT);
      }
    });

    test(`${mode}: the outline edge (border-strong) shows at 3:1 on page, card and muted`, () => {
      for (const bg of surfaces) expect(ratio(set, 'border-strong', bg)).toBeGreaterThanOrEqual(EDGE);
    });

    test(`${mode}: every intent with a border draws it at 3:1 or more`, () => {
      for (const intent of buttonIntents) {
        const w = buttonIntentSpecs[intent].web;
        if (w.border) for (const bg of surfaces) expect(ratio(set, w.border, bg)).toBeGreaterThanOrEqual(EDGE);
      }
    });

    test(`${mode}: disabled labels (muted-foreground) stay readable on muted and the page (B15)`, () => {
      for (const bg of ['muted', 'background', 'card']) {
        expect(ratio(set, 'muted-foreground', bg)).toBeGreaterThanOrEqual(TEXT);
      }
    });

    test(`${mode}: the focus ring shows at 3:1 against the page (its offset colour)`, () => {
      expect(ratio(set, buttonFocusRing.color, buttonFocusRing.offsetColor)).toBeGreaterThanOrEqual(EDGE);
    });
  }
});

describe('button intents: contrast in both phone themes (lightTheme / darkTheme, Phase 5d)', () => {
  const themes = [
    ['light', lightTheme],
    ['dark', darkTheme],
  ] as const;
  // Surfaces a transparent phone button sits on (page, cards, sheets, grey rows).
  const surfaces = ['background', 'backgroundSecondary', 'surface', 'surfaceSecondary', 'surfaceTertiary'] as const;

  for (const [mode, theme] of themes) {
    test.each([...buttonIntents])(`${mode}: %s label reads at 4.5:1 on its fill or every surface`, (intent) => {
      const p = buttonIntentSpecs[intent].phone;
      const behind = p.fill ? [p.fill] : surfaces;
      for (const bg of behind) {
        const r = contrastRatio(theme[p.label].toLowerCase(), theme[bg].toLowerCase());
        // eslint-disable-next-line no-console
        if (r < TEXT) console.error(`${mode} ${intent}: ${p.label} on ${bg} ${r.toFixed(2)}`);
        expect(r).toBeGreaterThanOrEqual(TEXT);
      }
    });

    test(`${mode}: borders and filled edges show at 3:1 on the page and cards`, () => {
      for (const intent of buttonIntents) {
        const p = buttonIntentSpecs[intent].phone;
        if (p.border) {
          for (const bg of surfaces) {
            expect(contrastRatio(theme[p.border].toLowerCase(), theme[bg].toLowerCase())).toBeGreaterThanOrEqual(EDGE);
          }
        }
      }
    });

    test(`${mode}: disabled labels (textSecondary on surfaceTertiary) stay readable`, () => {
      expect(contrastRatio(theme.textSecondary.toLowerCase(), theme.surfaceTertiary.toLowerCase())).toBeGreaterThanOrEqual(TEXT);
    });
  }

  test('primary is the theme primary (one primary, B5), not a fixed navy', () => {
    expect(buttonIntentSpecs.primary.phone.fill).toBe('primary');
    expect(lightTheme.primary).not.toBe(darkTheme.primary);
  });
});
