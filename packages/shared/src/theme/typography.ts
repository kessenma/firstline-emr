// Type tokens: the size scale, the text roles each app uses, weights and font families.
//
// The web reads the roles as `text-<role>` utilities generated into
// apps/web/styles/theme.generated.css (typeRolesCss.ts, Phase 3) and draws them through
// components/ui/text.tsx; the phone through apps/mobile/src/theme/typography.ts (Phase 4).
//
// Units: web and docs numbers are CSS pixels, native numbers are points. Line heights are
// whole pixels/points on purpose: React Native reads `lineHeight` in points, so a multiplier
// such as 1.5 would clip text there.

import { nativeFontNames } from './fonts.generated';

export type FontWeight = 400 | 500 | 600 | 700;

export const fontWeights = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const satisfies Record<string, FontWeight>;

/**
 * Which face a role draws in: Inter (`sans`) or Geist Mono (`mono`). One family plus mono on
 * every app (Kyle, Q4): there is no display or serif face, docs and site headings are Inter too.
 */
export type FontRole = 'sans' | 'mono';

/** A size with the line height it pairs with. */
export interface TypeStep {
  fontSize: number;
  lineHeight: number;
}

/**
 * The scale steps (D4): fine steps at the small end, few large sizes. Keyed by size so the
 * names can't collide with Tailwind's (`text-base` is 16 px on web) or the phone's old names
 * (`typographyScale.base` is 14 pt). The line height is the default pairing; roles below set
 * their own per platform.
 */
export const typeScale = {
  11: { fontSize: 11, lineHeight: 16 },
  12: { fontSize: 12, lineHeight: 16 },
  13: { fontSize: 13, lineHeight: 18 },
  14: { fontSize: 14, lineHeight: 20 },
  16: { fontSize: 16, lineHeight: 24 },
  18: { fontSize: 18, lineHeight: 24 },
  20: { fontSize: 20, lineHeight: 26 },
  24: { fontSize: 24, lineHeight: 30 },
  28: { fontSize: 28, lineHeight: 34 },
  32: { fontSize: 32, lineHeight: 38 },
} as const satisfies Record<number, TypeStep>;

export type TypeScaleStep = keyof typeof typeScale;

/**
 * Tailwind's text sizes with the values the web renders today (Tailwind 4 defaults), so a
 * name means the same size everywhere (D5). Not generated: Tailwind already defines them.
 */
export const tailwindTextScale = {
  xs: { fontSize: 12, lineHeight: 16 },
  sm: { fontSize: 14, lineHeight: 20 },
  base: { fontSize: 16, lineHeight: 24 },
  lg: { fontSize: 18, lineHeight: 28 },
  xl: { fontSize: 20, lineHeight: 28 },
  '2xl': { fontSize: 24, lineHeight: 32 },
  '3xl': { fontSize: 30, lineHeight: 36 },
  '4xl': { fontSize: 36, lineHeight: 40 },
} as const satisfies Record<string, TypeStep>;

/** One role's look on one platform. */
export interface TypeSpec {
  /** px on web/docs, pt on the phone; a string only for sizes relative to the parent (`0.875em`). */
  fontSize: number | `${number}em`;
  lineHeight?: number;
  fontWeight?: FontWeight;
  /** Always in em, also for the phone (converted there with the size). */
  letterSpacing?: `${number}em`;
  family?: FontRole;
  textTransform?: 'uppercase';
  /** Figures that line up in columns (vitals, doses, times). */
  tabularNums?: boolean;
}

export interface TypeRole {
  web: TypeSpec;
  native: TypeSpec & {
    /** Button labels grow with the button (sm/md/lg). */
    sizes?: Record<'sm' | 'md' | 'lg', TypeStep>;
  };
  /** Missing where docs have no such role (or use another one, noted per role). */
  docs?: TypeSpec;
  use: string;
}

/**
 * The text roles (D4). One list for every app; numbers differ per platform only where the
 * platform needs it. Minimum sizes (Q5): content >= 12, clinical values >= 14, 11 only for
 * uppercase labels and badges.
 */
export const typeRoles = {
  display: {
    web: { fontSize: 32, lineHeight: 38, fontWeight: 700, letterSpacing: '-0.02em' },
    native: { fontSize: 32, lineHeight: 36, fontWeight: 700 },
    // Docs page title (h1): Inter like the rest of the page (Q4); 28/34 under 640 px
    // (docsReading.displayNarrow).
    docs: { fontSize: 32, lineHeight: 38, fontWeight: 600, letterSpacing: '-0.02em' },
    use: 'stats, hero, docs page title',
  },
  pageTitle: {
    web: { fontSize: 24, lineHeight: 30, fontWeight: 600, letterSpacing: '-0.015em' },
    native: { fontSize: 28, lineHeight: 34, fontWeight: 700 },
    // Docs: the page h1 uses `display`.
    use: 'one per screen',
  },
  sectionTitle: {
    web: { fontSize: 20, lineHeight: 26, fontWeight: 600 },
    native: { fontSize: 20, lineHeight: 25, fontWeight: 600 },
    docs: { fontSize: 24, lineHeight: 30, fontWeight: 600 },
    use: 'sections, dialogs, sheets (docs h2)',
  },
  cardTitle: {
    web: { fontSize: 16, lineHeight: 22, fontWeight: 600 },
    native: { fontSize: 16, lineHeight: 21, fontWeight: 600 },
    docs: { fontSize: 18, lineHeight: 24, fontWeight: 600 },
    use: 'cards, groups (docs h3)',
  },
  body: {
    web: { fontSize: 14, lineHeight: 20, fontWeight: 400 },
    native: { fontSize: 14, lineHeight: 20, fontWeight: 400 },
    docs: { fontSize: 16, lineHeight: 27, fontWeight: 400 },
    use: 'default text and clinical values',
  },
  bodyStrong: {
    web: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
    native: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
    use: 'names, drug names, emphasis',
  },
  reading: {
    web: { fontSize: 16, lineHeight: 24, fontWeight: 400 },
    native: { fontSize: 16, lineHeight: 22, fontWeight: 400 },
    // Docs: body text is already reading size.
    use: 'notes, legal, anesthesia record, long help',
  },
  label: {
    web: { fontSize: 14, lineHeight: 20, fontWeight: 500 },
    native: { fontSize: 13, lineHeight: 18, fontWeight: 500 },
    use: 'form labels, list subtitles',
  },
  caption: {
    web: { fontSize: 12, lineHeight: 16, fontWeight: 400 },
    native: { fontSize: 12, lineHeight: 16, fontWeight: 400 },
    docs: { fontSize: 14, lineHeight: 21, fontWeight: 400 },
    use: 'timestamps, hints, meta',
  },
  overline: {
    web: {
      fontSize: 11,
      lineHeight: 16,
      fontWeight: 600,
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
    },
    native: {
      fontSize: 11,
      lineHeight: 14,
      fontWeight: 600,
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
    },
    docs: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: 600,
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
    },
    use: 'group labels, badges',
  },
  value: {
    web: { fontSize: 16, lineHeight: 22, fontWeight: 600, tabularNums: true },
    native: { fontSize: 16, lineHeight: 22, fontWeight: 600, tabularNums: true },
    use: 'vitals, labs, doses',
  },
  code: {
    web: { fontSize: 13, lineHeight: 20, fontWeight: 400, family: 'mono' },
    native: { fontSize: 14, lineHeight: 20, fontWeight: 400, family: 'mono' },
    docs: { fontSize: '0.875em', family: 'mono' },
    use: 'record no., ICD, keys',
  },
  button: {
    web: { fontSize: 14, lineHeight: 20, fontWeight: 500 },
    // Phone labels per button size (D8): 13 / 15 / 17, the same numbers as buttons.ts.
    native: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: 600,
      sizes: {
        sm: { fontSize: 13, lineHeight: 18 },
        md: { fontSize: 15, lineHeight: 20 },
        lg: { fontSize: 17, lineHeight: 22 },
      },
    },
    use: 'button labels',
  },
} as const satisfies Record<string, TypeRole>;

export type TypeRoleName = keyof typeof typeRoles;

/**
 * Font families per role.
 *
 * Web: full CSS stacks for an app that loads every face. The `var(--font-*)` entries are the
 * next/font/local variables each app sets on <html> (`cssVariable` in
 * packages/shared/assets/fonts/font-roles.json); the generator drops the ones an app doesn't
 * load, since an undefined var() would void the whole stack.
 *
 * The Arabic face comes first on purpose. Its @font-face carries a `unicode-range` (Arabic
 * blocks only), so Latin text never reaches it and it downloads only when Arabic shows. After
 * Inter it would never be used: next/font puts a size-adjusted `local("Arial")` face right
 * behind Inter, and Arial has Arabic glyphs (235 in the Arabic block on macOS; Windows' Arial
 * covers Arabic too). Space (U+0020) is outside the range, so line metrics still come from
 * Inter.
 *
 * Native: PostScript names of the static Inter / Geist Mono files the phone bundles (Phase 6),
 * from fonts.generated.ts (sync-fonts.ts reads them from the files). One file per weight:
 * the phone asks for the file of a weight and never sets `fontWeight` on these faces.
 *
 * `nativeFontsBundled` is the one switch between the bundled faces and the system faces (SF Pro
 * / Roboto with `fontWeight`, Menlo / monospace); every phone role follows it.
 *
 * Off for now (Kyle, Q33): the app build ships the Inter and Geist Mono files (iOS
 * `UIAppFonts`, Android assets/fonts) but draws the system faces until the Phase 11 sweeps have
 * moved the main screens to roles; with it on, role text is Inter and raw `<Text>` stays SF Pro,
 * so screens mix the two. To switch it on: set it to true here (JS only, no app build, as long
 * as the installed build carries the files) and run the mobile jest suite; tests that need a
 * given face pass the flag explicitly (`createTypeStyles(true)`, `fontForWeight(f, w, true)`).
 */
export const nativeFontsBundled: boolean = false;

export const fontFamilyTokens = {
  web: {
    sans: [
      'var(--font-noto-sans-arabic)',
      'var(--font-inter)',
      'Inter',
      'ui-sans-serif',
      'system-ui',
      '-apple-system',
      '"Segoe UI"',
      'Roboto',
      '"Noto Sans Arabic"',
      '"Geeza Pro"',
      'sans-serif',
    ],
    mono: [
      'var(--font-noto-sans-arabic)',
      'var(--font-geist-mono)',
      '"Geist Mono"',
      'ui-monospace',
      'SFMono-Regular',
      'Menlo',
      'Consolas',
      '"Noto Sans Arabic"',
      '"Geeza Pro"',
      'monospace',
    ],
  },
  native: nativeFontNames,
  /**
   * The system faces the phone draws when `nativeFontsBundled` is false. One mono spelling
   * per platform: iOS has no family called monospace, Android has no Menlo or Courier.
   */
  nativeSystem: {
    mono: {
      ios: 'Menlo',
      android: 'monospace',
    },
  },
} as const;

/** A web font stack as one CSS value. */
export function webFontStack(role: FontRole): string {
  return fontFamilyTokens.web[role].join(', ');
}

/**
 * OpenType features on by default per web role (plan D3, Q2): Inter's `cv05` (l with a tail)
 * and `cv08` (I with serifs) for all UI text, so I, l and 1 differ in drug names and codes.
 * Numbers in columns add `tabular-nums` (font-variant-numeric), which combines with these.
 */
export const fontFeatureTokens: Partial<Record<FontRole, string>> = {
  sans: '"cv05", "cv08"',
};
