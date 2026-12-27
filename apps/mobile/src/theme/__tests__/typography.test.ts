// Phone type roles (theme/typography.ts) against the shared role table.
import { Platform } from 'react-native';
import { typeRoles, fontFamilyTokens, nativeFontsBundled, type TypeSpec } from '@firstline/shared/theme';
import {
  createTypeStyle,
  createTypeStyles,
  emToPoints,
  fontForWeight,
  textStyleFromSpec,
  typeStyles,
  withBundledWeight,
  SYSTEM_MONO_FAMILY,
} from '../typography';

// Bundled faces, asked for explicitly: the app's default is the system faces (Q33).
const bundledStyles = createTypeStyles(true);

describe('typeStyles', () => {
  test('the app draws the system faces while nativeFontsBundled is off (Q33)', () => {
    expect(nativeFontsBundled).toBe(false);
    expect(typeStyles).toEqual(createTypeStyles(false));
    expect(typeStyles.body.fontFamily).toBeUndefined();
    expect(typeStyles.bodyStrong.fontWeight).toBe('600');
    expect(typeStyles.code.fontFamily).toBe(SYSTEM_MONO_FAMILY);
  });

  test('every role carries the native numbers of the shared table', () => {
    for (const [name, role] of Object.entries(typeRoles)) {
      const style = bundledStyles[name as keyof typeof bundledStyles];
      expect(style.fontSize).toBe(role.native.fontSize);
      expect(style.lineHeight).toBe(role.native.lineHeight);
      expect(style.fontWeight).toBeUndefined();
      const spec: TypeSpec = role.native;
      const family = spec.family === 'mono' ? 'mono' : 'sans';
      expect(style.fontFamily).toBe(fontForWeight(family, spec.fontWeight ?? 400, true).fontFamily);
    }
  });

  test('with the system faces a role carries its weight instead', () => {
    for (const [name, role] of Object.entries(typeRoles)) {
      const style = createTypeStyle(name as keyof typeof typeRoles, false);
      expect(style.fontWeight).toBe(String(role.native.fontWeight ?? 400));
    }
  });

  test('line heights are whole points and never below the size', () => {
    for (const style of Object.values(typeStyles)) {
      expect(Number.isInteger(style.lineHeight)).toBe(true);
      expect(style.lineHeight!).toBeGreaterThanOrEqual(style.fontSize!);
    }
  });

  test('minimum sizes: 11 only for the uppercase role, content >= 12, values >= 14', () => {
    for (const [name, style] of Object.entries(typeStyles)) {
      if (style.textTransform === 'uppercase') expect(style.fontSize!).toBeGreaterThanOrEqual(11);
      else expect(style.fontSize!).toBeGreaterThanOrEqual(12);
      if (['body', 'bodyStrong', 'value', 'code'].includes(name)) {
        expect(style.fontSize!).toBeGreaterThanOrEqual(14);
      }
    }
  });

  test('overline: uppercase with tracking in points (0.06em of 11 pt)', () => {
    expect(typeStyles.overline.textTransform).toBe('uppercase');
    expect(typeStyles.overline.letterSpacing).toBe(0.66);
  });

  test('value has tabular figures; code is Geist Mono', () => {
    expect(typeStyles.value.fontVariant).toEqual(['tabular-nums']);
    expect(bundledStyles.code.fontFamily).toBe('GeistMono-Regular');
    expect(createTypeStyle('code', false).fontFamily).toBe(SYSTEM_MONO_FAMILY);
  });

  test('sans roles draw the bundled Inter file of their weight (Phase 6)', () => {
    expect(bundledStyles.body.fontFamily).toBe('Inter-Regular');
    expect(bundledStyles.label.fontFamily).toBe('Inter-Medium');
    expect(bundledStyles.bodyStrong.fontFamily).toBe('Inter-SemiBold');
    expect(bundledStyles.pageTitle.fontFamily).toBe('Inter-Bold');
    expect(createTypeStyle('body', false).fontFamily).toBeUndefined();
  });

  test('Android padding is off on every role', () => {
    for (const style of Object.values(typeStyles)) expect(style.includeFontPadding).toBe(false);
  });

  test('button sizes grow with the button: 13 / 15 / 17 (D8, the same as the shared button spec)', () => {
    expect([typeStyles.buttonSm.fontSize, typeStyles.buttonMd.fontSize, typeStyles.buttonLg.fontSize])
      .toEqual([13, 15, 17]);
    expect([typeStyles.buttonSm.lineHeight, typeStyles.buttonMd.lineHeight, typeStyles.buttonLg.lineHeight])
      .toEqual([18, 20, 22]);
    expect(bundledStyles.buttonSm.fontFamily).toBe('Inter-SemiBold');
    expect(typeStyles.buttonSm.fontWeight).toBe('600');
  });

  test('mono on iOS is Menlo (the jest preset runs as iOS)', () => {
    expect(Platform.OS).toBe('ios');
    expect(SYSTEM_MONO_FAMILY).toBe('Menlo');
  });
});

describe('fontForWeight (the one place Phase 6 swaps families)', () => {
  test('system faces: a weight, no family for sans', () => {
    expect(fontForWeight('sans', 600, false)).toEqual({ fontWeight: '600' });
    expect(fontForWeight('mono', 400, false)).toEqual({ fontFamily: SYSTEM_MONO_FAMILY, fontWeight: '400' });
  });

  test('bundled faces: the static file per weight and no fontWeight', () => {
    expect(fontForWeight('sans', 700, true)).toEqual({ fontFamily: fontFamilyTokens.native.sans[700] });
    expect(fontForWeight('sans', 500, true)).toEqual({ fontFamily: 'Inter-Medium' });
  });

  test('bundled mono picks the nearest file it has (400 / 600)', () => {
    expect(fontForWeight('mono', 500, true).fontFamily).toBe('GeistMono-Regular');
    expect(fontForWeight('mono', 700, true).fontFamily).toBe('GeistMono-SemiBold');
  });

  test('a bundled role has no fontWeight at all', () => {
    const style = createTypeStyle('bodyStrong', true);
    expect(style.fontWeight).toBeUndefined();
    expect(style.fontFamily).toBe('Inter-SemiBold');
  });

  test('system faces are the default (Q33); fontForWeight without the flag gives a weight', () => {
    expect(fontForWeight('sans', 600)).toEqual({ fontWeight: '600' });
    expect(fontForWeight('mono', 400)).toEqual({ fontFamily: SYSTEM_MONO_FAMILY, fontWeight: '400' });
  });
});

describe('withBundledWeight (a caller weight over a role)', () => {
  test("a weight over an Inter face becomes that weight's file, without fontWeight", () => {
    expect(withBundledWeight({ fontFamily: 'Inter-Regular', fontWeight: '600', fontSize: 14 }, true)).toEqual({
      fontFamily: 'Inter-SemiBold',
      fontSize: 14,
    });
    expect(withBundledWeight({ fontFamily: 'Inter-SemiBold', fontWeight: 'bold' }, true)).toEqual({ fontFamily: 'Inter-Bold' });
    expect(withBundledWeight({ fontFamily: 'Inter-Bold', fontWeight: 'normal' }, true)).toEqual({ fontFamily: 'Inter-Regular' });
    expect(withBundledWeight({ fontFamily: 'Inter-Regular', fontWeight: '800' }, true)).toEqual({ fontFamily: 'Inter-Bold' });
  });

  test('mono stays mono (nearest of 400 / 600)', () => {
    expect(withBundledWeight({ fontFamily: 'GeistMono-Regular', fontWeight: '700' }, true)).toEqual({
      fontFamily: 'GeistMono-SemiBold',
    });
  });

  test('left alone: no weight, a face we do not bundle, or the system faces', () => {
    const plain = { fontFamily: 'Inter-Medium', fontSize: 13 };
    expect(withBundledWeight(plain, true)).toBe(plain);
    const other = { fontFamily: 'Menlo', fontWeight: '600' as const };
    expect(withBundledWeight(other, true)).toBe(other);
    const system = { fontFamily: 'Inter-Regular', fontWeight: '600' as const };
    expect(withBundledWeight(system, false)).toBe(system);
    // The default follows nativeFontsBundled (off, Q33): a system-face weight stays a weight.
    const roleWeight = { fontWeight: '600' as const, fontSize: 14 };
    expect(withBundledWeight(roleWeight)).toBe(roleWeight);
  });
});

describe('helpers', () => {
  test('emToPoints', () => {
    expect(emToPoints('0.06em', 11)).toBe(0.66);
    expect(emToPoints('-0.02em', 32)).toBe(-0.64);
    expect(emToPoints(undefined, 14)).toBeUndefined();
  });

  test('textStyleFromSpec rounds a fractional line height', () => {
    expect(textStyleFromSpec({ fontSize: 14, lineHeight: 19.6 }).lineHeight).toBe(20);
  });

  test('textStyleFromSpec refuses em sizes (docs only)', () => {
    expect(() => textStyleFromSpec({ fontSize: '0.875em' })).toThrow();
  });
});
