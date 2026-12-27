// One button set for web and phone (design-system plan D8, docs/features/design-system/README.md).
//
// Data only: intents (what a button is for and which colour roles draw it), sizes (heights,
// label sizes, icon sizes per platform), the control radius and the focus ring. The web reads
// it through generated CSS variables (themeCss.ts → apps/web/styles/theme.generated.css) and
// `cva` in apps/web/components/ui/button.tsx; the phone reads it in
// apps/mobile/src/components/ui/Button.tsx (colours: `phone` theme keys, sizes: `phone`).
//
// Change numbers here, then run `pnpm --filter @firstline/shared generate:css`.

import type { SemanticColorKey } from './semantic';

/** What a button is for. Never a colour name or a role name (B2). */
export const buttonIntents = [
  'primary',
  'secondary',
  'outline',
  'ghost',
  'destructive',
  'destructive-quiet',
  'link',
] as const;

export type ButtonIntent = (typeof buttonIntents)[number];

/**
 * Colour roles per intent, by meaning (D8 table). `null` = nothing drawn (transparent fill, no
 * border). `web` names the web theme variables (`webTheme` keys, `--<key>`) that draw it,
 * so the contrast test checks exactly what the browser paints.
 */
export interface ButtonIntentSpec {
  use: string;
  fill: string | null;
  border: string | null;
  label: string;
  /** Under the pointer. */
  hover: string;
  web: {
    /** `null` = transparent: the label sits on whatever surface holds the button. */
    fill: string | null;
    border: string | null;
    label: string;
    /** Used when the theme doesn't set `label` (CSS `var(--label, var(--fallback))`). */
    labelFallback?: string;
  };
  /**
   * The phone's theme keys (`lightTheme` / `darkTheme` in semantic.ts, read through
   * `useThemeColors()`) that draw it. `null` = transparent. Phase 5d.
   */
  phone: {
    fill: SemanticColorKey | null;
    border: SemanticColorKey | null;
    label: SemanticColorKey;
    underline?: boolean;
  };
}

export const buttonIntentSpecs: Record<ButtonIntent, ButtonIntentSpec> = {
  primary: {
    use: 'the one main action in a region',
    fill: 'primary',
    border: null,
    label: 'primaryForeground',
    hover: 'primary at 90 %',
    web: { fill: 'primary', border: null, label: 'primary-foreground' },
    phone: { fill: 'primary', border: null, label: 'primaryForeground' },
  },
  secondary: {
    use: 'second action, quiet fill',
    fill: 'secondary',
    border: null,
    label: 'secondaryForeground',
    hover: 'secondary at 80 %',
    web: { fill: 'secondary', border: null, label: 'secondary-foreground' },
    // The phone's `secondary` role is a strong blue (cello 600), not a quiet fill; the quiet
    // grey surface matches the web's secondary (grey 96 % light, 14.9 % dark).
    phone: { fill: 'surfaceTertiary', border: null, label: 'text' },
  },
  outline: {
    use: 'neutral and toolbar actions',
    fill: 'background',
    border: 'borderStrong',
    label: 'foreground',
    hover: 'neutral accent fill',
    web: { fill: 'background', border: 'border-strong', label: 'foreground' },
    // Phone: no fill, so the button takes the card or sheet colour it sits on (as before 5d).
    phone: { fill: null, border: 'borderStrong', label: 'text' },
  },
  ghost: {
    use: 'row and inline actions, icon buttons',
    fill: null,
    border: null,
    label: 'foreground',
    hover: 'neutral accent fill',
    web: { fill: null, border: null, label: 'foreground' },
    phone: { fill: null, border: null, label: 'text' },
  },
  destructive: {
    use: 'delete after a confirm',
    fill: 'destructive',
    border: null,
    label: 'destructiveForeground',
    hover: 'destructiveHover (darker red)',
    web: { fill: 'destructive', border: null, label: 'destructive-foreground' },
    phone: { fill: 'destructive', border: null, label: 'destructiveForeground' },
  },
  'destructive-quiet': {
    use: 'row "Remove" actions',
    fill: null,
    border: null,
    label: 'errorText',
    hover: 'underline, no fill (red-600 on the grey accent would be 4.4:1)',
    // `text-destructive` paints --destructive-text where the theme sets it (dark), else
    // --destructive (apps/web/styles/globals.css).
    web: { fill: null, border: null, label: 'destructive-text', labelFallback: 'destructive' },
    phone: { fill: null, border: null, label: 'errorText' },
  },
  link: {
    use: 'inline text action',
    fill: null,
    border: null,
    label: 'primaryText',
    hover: 'underline',
    web: { fill: null, border: null, label: 'primary' },
    phone: { fill: null, border: null, label: 'primaryText', underline: true },
  },
};

export const buttonSizes = ['sm', 'md', 'lg', 'icon-sm', 'icon', 'icon-lg'] as const;

export type ButtonSize = (typeof buttonSizes)[number];

export interface ButtonSizeSpec {
  web: {
    /** px */
    height: number;
    /** Height under `pointer: coarse` (touch screens), px. */
    coarseHeight?: number;
    /** Horizontal padding, px. Icon sizes are square (width = height) instead. */
    paddingX?: number;
    /** Label size / line height, px. Icon-only sizes have no label. */
    label?: { fontSize: number; lineHeight: number };
    icon: number;
  };
  phone: {
    /** pt (iOS) */
    height: number;
    /** dp on Android where it differs (48 dp touch target). */
    androidHeight?: number;
    /** Extra touch area on each side, so small buttons still reach the touch target. */
    hitSlop?: { ios: number; android: number };
    paddingX?: number;
    label?: { fontSize: number; lineHeight: number };
    icon: number;
  };
}

export const buttonSizeSpecs: Record<ButtonSize, ButtonSizeSpec> = {
  sm: {
    web: { height: 32, coarseHeight: 40, paddingX: 12, label: { fontSize: 13, lineHeight: 18 }, icon: 16 },
    phone: {
      height: 36,
      hitSlop: { ios: 4, android: 6 },
      paddingX: 12,
      label: { fontSize: 13, lineHeight: 18 },
      icon: 16,
    },
  },
  md: {
    // coarseHeight: Q21, 40 px on touch screens for every size below 40
    web: { height: 36, coarseHeight: 40, paddingX: 16, label: { fontSize: 14, lineHeight: 20 }, icon: 16 },
    phone: { height: 44, androidHeight: 48, paddingX: 16, label: { fontSize: 15, lineHeight: 20 }, icon: 16 },
  },
  lg: {
    // paddingX 32 = today's `lg` (px-8)
    web: { height: 44, paddingX: 32, label: { fontSize: 16, lineHeight: 22 }, icon: 20 },
    phone: { height: 52, paddingX: 20, label: { fontSize: 17, lineHeight: 22 }, icon: 20 },
  },
  'icon-sm': {
    web: { height: 32, coarseHeight: 40, icon: 16 },
    phone: { height: 36, hitSlop: { ios: 4, android: 6 }, icon: 16 },
  },
  icon: {
    web: { height: 36, coarseHeight: 40, icon: 16 },
    phone: { height: 44, androidHeight: 48, icon: 16 },
  },
  'icon-lg': {
    web: { height: 44, icon: 20 },
    phone: { height: 52, icon: 20 },
  },
};

/** Label weight per platform (D8): 600 on the phone until Inter ships there (Phase 6). */
export const buttonLabelWeight = { web: 500, phone: 600 } as const;

/** Space between an icon and the label, px. */
export const buttonIconGap = 8;

/**
 * Corner radius of controls (buttons, inputs), px (Q22). Round (`full`) only for chips and
 * round icon buttons (calls, chat send).
 */
export const radius = { control: 6, full: 9999 } as const;

/** Keyboard focus ring (B11): drawn in the `ring` colour, outside a gap in the page colour. */
export const buttonFocusRing = { width: 2, offset: 2, color: 'ring', offsetColor: 'background' } as const;

/** Touch targets the phone sizes must reach (Apple HIG 44 pt, Material 48 dp). */
export const touchTarget = { ios: 44, android: 48 } as const;
