// Phone type roles (theme/typography.ts) against the shared role table.
import { Platform } from 'react-native';
import { typeRoles, fontFamilyTokens } from '@firstline/shared/theme';
import {
  createTypeStyle,
  emToPoints,
  fontForWeight,
  textStyleFromSpec,
  typeStyles,
  SYSTEM_MONO_FAMILY,
} from '../typography';

describe('typeStyles', () => {
  test('every role carries the native numbers of the shared table', () => {
    for (const [name, role] of Object.entries(typeRoles)) {
      const style = typeStyles[name as keyof typeof typeStyles];
      expect(style.fontSize).toBe(role.native.fontSize);
      expect(style.lineHeight).toBe(role.native.lineHeight);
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

  test('value has tabular figures; code is monospace', () => {
    expect(typeStyles.value.fontVariant).toEqual(['tabular-nums']);
    expect(typeStyles.code.fontFamily).toBe(SYSTEM_MONO_FAMILY);
  });

  test('sans roles use the system face today (no family set)', () => {
    expect(typeStyles.body.fontFamily).toBeUndefined();
    expect(typeStyles.pageTitle.fontFamily).toBeUndefined();
  });

  test('Android padding is off on every role', () => {
    for (const style of Object.values(typeStyles)) expect(style.includeFontPadding).toBe(false);
  });

  test('button sizes grow with the button: 13 / 15 / 17 (D8, the same as the shared button spec)', () => {
    expect([typeStyles.buttonSm.fontSize, typeStyles.buttonMd.fontSize, typeStyles.buttonLg.fontSize])
      .toEqual([13, 15, 17]);
    expect([typeStyles.buttonSm.lineHeight, typeStyles.buttonMd.lineHeight, typeStyles.buttonLg.lineHeight])
      .toEqual([18, 20, 22]);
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
