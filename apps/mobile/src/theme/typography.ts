// apps/mobile/src/theme/typography.ts
// The phone's text roles as ready-made React Native styles (design-system plan, Phase 4).
//
// Sizes, line heights, weights and tracking come from `typeRoles` in @firstline/shared/theme
// (the native column of D4); this file only turns them into `TextStyle`s. Draw text with
// `ui/Text` (`<Text role="body">`) or spread `typeStyles.<role>` into a StyleSheet; don't
// write `fontSize`/`fontWeight`/`lineHeight`/`fontFamily` by hand (the design ratchets in
// packages/shared count those).
//
// - Line heights are whole points. React Native reads `lineHeight` in points, so a multiplier
//   (1.5) clips text; and a fractional height can cut a wrapped line's last row.
// - Weight goes through `fontForWeight()` only. Today the phone draws the system face (SF Pro,
//   Roboto) with `fontWeight`. When Phase 6 bundles Inter / Geist Mono as static files per
//   weight, that function returns the file's family instead (custom faces must not be given a
//   `fontWeight`, or Android picks a fallback), and every role follows.
// - `includeFontPadding: false` is Android only (iOS ignores it): Roboto otherwise adds
//   ascender/descender padding, so badges and single-line boxes sit taller than on iOS.
// - Mono today: Menlo on iOS, the system monospace on Android (fontFamilyTokens.nativeSystem).
//   Courier and Menlo do not exist on Android, a family named monospace does not exist on
//   iOS: each fell back to the plain UI face on one platform.

import { Platform, type TextStyle } from 'react-native';
import {
  fontFamilyTokens,
  nativeFontsBundled,
  typeRoles,
  type FontRole,
  type FontWeight,
  type TypeRoleName,
  type TypeSpec,
} from '@firstline/shared/theme';

type NativeFamily = Exclude<FontRole, 'display'>;

/** The monospace face the phone draws until Geist Mono is bundled (Phase 6). */
export const SYSTEM_MONO_FAMILY: string = Platform.select({
  ios: fontFamilyTokens.nativeSystem.mono.ios,
  default: fontFamilyTokens.nativeSystem.mono.android,
});

/** The nearest weight a bundled family has a file for (Geist Mono ships 400 and 600 only). */
function nearestBundledWeight(family: NativeFamily, weight: FontWeight): FontWeight {
  const available = Object.keys(fontFamilyTokens.native[family]).map(Number) as FontWeight[];
  return available.reduce((best, w) =>
    Math.abs(w - weight) < Math.abs(best - weight) ? w : best,
  );
}

/**
 * The one place a weight becomes a font. System faces: `fontWeight` (plus the mono family).
 * Bundled faces (Phase 6, `nativeFontsBundled`): the static file for that weight, no
 * `fontWeight`.
 */
export function fontForWeight(
  family: NativeFamily,
  weight: FontWeight,
  bundled: boolean = nativeFontsBundled,
): Pick<TextStyle, 'fontFamily' | 'fontWeight'> {
  if (bundled) {
    const files: Record<number, string> = fontFamilyTokens.native[family];
    return { fontFamily: files[nearestBundledWeight(family, weight)] };
  }
  const fontWeight = String(weight) as TextStyle['fontWeight'];
  return family === 'mono' ? { fontFamily: SYSTEM_MONO_FAMILY, fontWeight } : { fontWeight };
}

/** Tracking: roles give it in em, React Native wants points (rounded to 0.01). */
export function emToPoints(em: `${number}em` | undefined, fontSize: number): number | undefined {
  if (!em) return undefined;
  const value = parseFloat(em);
  return Number.isFinite(value) ? Math.round(value * fontSize * 100) / 100 : undefined;
}

/** Figures of equal width, for numbers in columns (vitals, doses, counters, timers). */
export const tabularNums: TextStyle = { fontVariant: ['tabular-nums'] };

/** A role's native numbers as a TextStyle. Pure: tests call it with any spec. */
export function textStyleFromSpec(spec: TypeSpec, bundled: boolean = nativeFontsBundled): TextStyle {
  if (typeof spec.fontSize !== 'number') {
    throw new Error('Phone roles need a size in points');
  }
  const family: NativeFamily = spec.family === 'mono' ? 'mono' : 'sans';
  const style: TextStyle = {
    fontSize: spec.fontSize,
    ...fontForWeight(family, spec.fontWeight ?? 400, bundled),
    includeFontPadding: false,
  };
  if (spec.lineHeight !== undefined) style.lineHeight = Math.round(spec.lineHeight);
  const tracking = emToPoints(spec.letterSpacing, spec.fontSize);
  if (tracking !== undefined) style.letterSpacing = tracking;
  if (spec.textTransform) style.textTransform = spec.textTransform;
  if (spec.tabularNums) style.fontVariant = ['tabular-nums'];
  return style;
}

/** Same as `textStyleFromSpec` for a named role (its native column). */
export function createTypeStyle(role: TypeRoleName, bundled: boolean = nativeFontsBundled): TextStyle {
  return textStyleFromSpec(typeRoles[role].native, bundled);
}

const buttonSizes = typeRoles.button.native.sizes;

function buttonStyle(size: keyof typeof buttonSizes): TextStyle {
  return { ...createTypeStyle('button'), ...buttonSizes[size] };
}

/**
 * Every phone text role (D4, native column):
 *
 * | role | pt (size/line) | weight | use |
 * | display | 32/36 | 700 | stat numbers |
 * | pageTitle | 28/34 | 700 | one per screen |
 * | sectionTitle | 20/25 | 600 | sections, sheets, dialogs |
 * | cardTitle | 16/21 | 600 | cards, groups |
 * | body | 14/20 | 400 | default text, clinical values |
 * | bodyStrong | 14/20 | 600 | names, drug names |
 * | reading | 16/22 | 400 | notes, long help |
 * | label | 13/18 | 500 | field labels, list subtitles |
 * | caption | 12/16 | 400 | timestamps, hints, meta |
 * | overline | 11/14 | 600 caps +0.06em | group labels, badges |
 * | value | 16/22 | 600 tabular | vitals, doses |
 * | code | 14/20 | 400 mono | record no., ICD, keys |
 * | button / buttonSm / buttonMd / buttonLg | 15/20, 13/18, 15/20, 17/22 | 600 | button labels (D8) |
 */
export const typeStyles = {
  display: createTypeStyle('display'),
  pageTitle: createTypeStyle('pageTitle'),
  sectionTitle: createTypeStyle('sectionTitle'),
  cardTitle: createTypeStyle('cardTitle'),
  body: createTypeStyle('body'),
  bodyStrong: createTypeStyle('bodyStrong'),
  reading: createTypeStyle('reading'),
  label: createTypeStyle('label'),
  caption: createTypeStyle('caption'),
  overline: createTypeStyle('overline'),
  value: createTypeStyle('value'),
  code: createTypeStyle('code'),
  button: createTypeStyle('button'),
  buttonSm: buttonStyle('sm'),
  buttonMd: buttonStyle('md'),
  buttonLg: buttonStyle('lg'),
} as const satisfies Record<string, TextStyle>;

export type TypeStyleName = keyof typeof typeStyles;

/** Roles that are headings (ui/Heading levels 1-3 and the stat number). */
export const headingRoleForLevel = {
  1: 'pageTitle',
  2: 'sectionTitle',
  3: 'cardTitle',
} as const satisfies Record<1 | 2 | 3, TypeStyleName>;
