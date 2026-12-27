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
// - Weight goes through `fontForWeight()` only. The phone app bundles Inter (400/500/600/700)
//   and Geist Mono (400/600) as static files, one per weight (Phase 6; files and names in
//   packages/shared/assets/fonts, PostScript names in fonts.generated.ts). With
//   `nativeFontsBundled` (shared) on, that function returns the file's family for a weight and
//   NO `fontWeight`: on iOS a font name plus a weight picks the heaviest face of the family,
//   and Android looks the family up by file name and synthesises the weight. The flag is off
//   for now (Q33): every role draws the system faces (SF Pro / Roboto with `fontWeight`,
//   Menlo / monospace) until the sweeps; how to turn it on is next to the flag.
// - `includeFontPadding: false` is Android only (iOS ignores it): Roboto otherwise adds
//   ascender/descender padding, so badges and single-line boxes sit taller than on iOS.
// - Mono: Geist Mono through `fontForWeight('mono', w)`. With the system faces, Menlo on iOS
//   and the system monospace on Android (fontFamilyTokens.nativeSystem): Courier and Menlo do
//   not exist on Android, a family named monospace does not exist on iOS.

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

type NativeFamily = FontRole;

/** The system monospace face (used when `nativeFontsBundled` is false). */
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
 * The one place a weight becomes a font. Bundled faces (`nativeFontsBundled` on): the static
 * file for that weight (Geist Mono: the nearest of 400 / 600), no `fontWeight`. System faces
 * (the default while the flag is off, Q33): `fontWeight` (plus the mono family).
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

const WEIGHT_WORDS: Record<string, number> = { normal: 400, bold: 700 };

/** Which bundled family a font name belongs to (undefined for system or unknown faces). */
function bundledFamilyOf(fontFamily: string | undefined): NativeFamily | undefined {
  if (!fontFamily) return undefined;
  return (Object.keys(fontFamilyTokens.native) as NativeFamily[]).find((family) =>
    (Object.values(fontFamilyTokens.native[family]) as string[]).includes(fontFamily),
  );
}

/**
 * A flattened text style with a `fontWeight` laid over a bundled face (a caller's `style`
 * on top of a role, e.g. a semibold weight over `role="body"`): the weight
 * becomes the file of that weight and `fontWeight` goes. Left as it was otherwise.
 *
 * Why: iOS, given a font name plus any weight, picks the heaviest face of the family
 * (RCTFontUtils turns the weight into 1.0), and Android synthesises the weight from the
 * one file. Used by ui/Text and the ui/Button label.
 */
export function withBundledWeight(style: TextStyle, bundled: boolean = nativeFontsBundled): TextStyle {
  if (!bundled || style.fontWeight === undefined) return style;
  const family = bundledFamilyOf(style.fontFamily);
  if (!family) return style;
  const raw = style.fontWeight;
  const weight = typeof raw === 'number' ? raw : (WEIGHT_WORDS[raw] ?? Number(raw));
  if (!Number.isFinite(weight)) return style;
  const rest: TextStyle = { ...style };
  delete rest.fontWeight;
  return { ...rest, ...fontForWeight(family, weight as FontWeight, true) };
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

/**
 * Every phone text role (D4, native column), for the bundled faces (`true`) or the system
 * faces (`false`). `typeStyles` below is this with the app's `nativeFontsBundled`; tests that
 * need a given face call it with the flag.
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
export function createTypeStyles(bundled: boolean = nativeFontsBundled) {
  const role = (name: TypeRoleName) => createTypeStyle(name, bundled);
  const button = (size: keyof typeof buttonSizes): TextStyle => ({ ...role('button'), ...buttonSizes[size] });
  return {
    display: role('display'),
    pageTitle: role('pageTitle'),
    sectionTitle: role('sectionTitle'),
    cardTitle: role('cardTitle'),
    body: role('body'),
    bodyStrong: role('bodyStrong'),
    reading: role('reading'),
    label: role('label'),
    caption: role('caption'),
    overline: role('overline'),
    value: role('value'),
    code: role('code'),
    button: role('button'),
    buttonSm: button('sm'),
    buttonMd: button('md'),
    buttonLg: button('lg'),
  } as const satisfies Record<string, TextStyle>;
}

/** The phone's text roles with the app's `nativeFontsBundled` (table above). */
export const typeStyles = createTypeStyles();

export type TypeStyleName = keyof typeof typeStyles;

/** Roles that are headings (ui/Heading levels 1-3 and the stat number). */
export const headingRoleForLevel = {
  1: 'pageTitle',
  2: 'sectionTitle',
  3: 'cardTitle',
} as const satisfies Record<1 | 2 | 3, TypeStyleName>;
