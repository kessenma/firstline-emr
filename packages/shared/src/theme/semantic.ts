// Semantic colours: what a colour is FOR (background, text, primary...), per theme.
//
// - `lightTheme` / `darkTheme` are the target set for every app. Today they hold the phone's
//   values exactly (apps/mobile/src/utils/colors.ts builds lightColors/darkColors from them).
// - `legacyWeb` holds the web app's shadcn variables as they are today (HSL triplets, written
//   into apps/web/styles/theme.generated.css). `legacyDocs` holds the docs site's fumadocs
//   colours (written into apps/docs/app/theme.generated.css).
//
// The legacy sets exist so the generator changes nothing on screen. The colour phase of the
// design-system plan (docs/features/design-system/README.md, D6) points the generator at
// lightTheme/darkTheme instead and deletes them.
//
// Change values here, then run `pnpm --filter @firstline/shared generate:css`. Never edit a
// *.generated.css file by hand.

import { palette, brandColors } from './palette';

// Light theme (the phone's light colours)
export const lightTheme = {
  // Core brand colors
  black: brandColors.black,
  white: brandColors.white,
  navy: brandColors.navy,

  // Primary colors (using navy as primary like web)
  primary: palette.navy[600],
  primaryLight: palette.navy[400],
  primaryDark: palette.navy[800],
  // Button roles (plan D8, Phase 5d): the label on a primary fill (4.72:1) and primary-coloured
  // words such as link buttons (navy 700: 5.4:1 or more on every light surface).
  primaryForeground: brandColors.white,
  primaryText: palette.navy[700],

  // Secondary colors
  secondary: palette.cello[600],
  secondaryLight: palette.cello[400],
  secondaryDark: palette.cello[800],
  // Label on the secondary fill: dark text, 4.77:1 on cello 600 (navy was 2.87:1)
  secondaryForeground: brandColors.black,

  // Background colors
  background: brandColors.white,
  backgroundSecondary: '#F8F9FA',
  backgroundTertiary: palette.grey[50],

  // Surface colors (cards, etc.)
  surface: brandColors.white,
  surfaceSecondary: palette.grey[50],
  surfaceTertiary: palette.grey[100],

  // Text colors
  text: brandColors.black,
  textSecondary: '#666666',
  textTertiary: palette.grey[500],
  textInverse: brandColors.white,
  // Placeholder text in inputs: 4.55:1 or more on every light ground (cream, grey 50/100,
  // backgroundSecondary). textTertiary (2.7:1) is for disabled controls and icons only.
  placeholder: '#6b6b6b',

  // Border colors
  border: '#E5E5E5',
  borderLight: palette.grey[200],
  borderDark: palette.grey[300],
  // Borders that must show as a control's edge (outline buttons): 4.05:1 on the background,
  // 3.62:1 on surfaceTertiary (WCAG non-text contrast asks 3:1)
  borderStrong: palette.grey[700],

  // Status colors
  success: palette.green[600],
  successLight: palette.green[400],
  successDark: palette.green[800],

  error: palette.red[500],
  errorLight: palette.red[400],
  errorDark: palette.red[700],
  // Button roles (D8, Phase 5d): red 600 fill under a cream label (4.85:1), the fill the
  // phone's destructive button already had; red words ("Remove") in red 700, 5.8:1 or more.
  destructive: palette.red[600],
  destructiveForeground: brandColors.white,
  errorText: palette.red[700],

  warning: palette.orange[500],
  warningLight: palette.orange[400],
  warningDark: palette.orange[700],

  info: palette.cello[500],
  infoLight: palette.cello[400],
  infoDark: palette.cello[700],

  // Accent colors
  accent: palette.orange[500],
  accentLight: palette.orange[400],
  accentDark: palette.orange[700],

  // Tab bar colors
  tabBarBackground: brandColors.white,
  tabBarActive: palette.navy[700],
  tabBarInactive: palette.navy[600],
  tabBarIconActive: brandColors.white,
  tabBarIconInactive: palette.navy[600],

  // Shadow colors
  shadow: 'rgba(0, 0, 0, 0.1)',
  shadowMedium: 'rgba(0, 0, 0, 0.15)',
  shadowStrong: 'rgba(0, 0, 0, 0.25)',

  // Overlay colors
  overlay: 'rgba(0, 0, 0, 0.5)',
  overlayLight: 'rgba(0, 0, 0, 0.3)',

  // Special purpose
  transparent: 'transparent',
  divider: palette.grey[200],
} as const;

/** Every semantic colour name. Both themes have exactly these keys. */
export type SemanticColorKey = keyof typeof lightTheme;

/** A full set of semantic colours (one theme). */
export type SemanticTheme = Record<SemanticColorKey, string>;

// Dark theme (the phone's dark colours, which follow the web's dark neutrals)
export const darkTheme = {
  // Core brand colors
  black: brandColors.white, // Inverted in dark mode
  white: brandColors.black, // Inverted in dark mode
  navy: palette.navy[200], // Lighter navy for dark mode

  // Primary colors (white text on dark backgrounds)
  primary: brandColors.white,
  primaryLight: palette.grey[300],
  primaryDark: palette.grey[100],
  // Dark label on the cream primary fill (17.9:1); link words in navy 300 (8.4:1 or more).
  primaryForeground: brandColors.black,
  primaryText: palette.navy[300],

  // Secondary colors
  secondary: palette.grey[400],
  secondaryLight: palette.grey[300],
  secondaryDark: palette.grey[500],
  // Label on the secondary fill: navy, 4.75:1 on grey 400
  secondaryForeground: palette.navy[900],

  // Background colors (much darker like web)
  background: '#0A0A0A', // Near black like web --background: 0 0% 3.9%
  backgroundSecondary: '#1A1A1A', // Dark surface
  backgroundTertiary: '#262626', // Even darker

  // Surface colors (cards, etc.)
  surface: '#0F0F0F', // Dark surface like web --card: 0 0% 3.9%
  surfaceSecondary: '#1A1A1A',
  surfaceTertiary: '#262626',

  // Text colors
  text: brandColors.white, // Like web --foreground: 0 0% 98%
  textSecondary: '#A3A3A3', // Like web --muted-foreground: 0 0% 63.9%
  textTertiary: '#737373',
  textInverse: brandColors.black,
  // Placeholder text in inputs: 4.68:1 or more on every dark ground (#0A0A0A to #262626).
  placeholder: '#8f8f8f',

  // Border colors
  border: '#262626', // Like web --border: 0 0% 14.9%
  borderLight: '#404040',
  borderDark: '#525252',
  // Borders that must show as a control's edge: 4.18:1 on the background, 3.19:1 on
  // surfaceTertiary
  borderStrong: '#737373',

  // Status colors (lighter versions for dark backgrounds)
  success: palette.green[400],
  successLight: palette.green[300],
  successDark: palette.green[500],

  error: '#EF4444', // Like web --destructive: 0 62.8% 30.6%
  errorLight: palette.red[300],
  errorDark: palette.red[500],
  // Same red 600 fill and cream label as light (the fill's edge is 3.9:1 on the page); red
  // words in red 400, 5.7:1 or more on every dark surface (#EF4444 was 4.0:1 on cards).
  destructive: palette.red[600],
  destructiveForeground: brandColors.white,
  errorText: palette.red[400],

  warning: palette.orange[400],
  warningLight: palette.orange[300],
  warningDark: palette.orange[500],

  info: palette.cello[400],
  infoLight: palette.cello[300],
  infoDark: palette.cello[500],

  // Accent colors
  accent: palette.grey[400], // Like web --accent: 0 0% 14.9%
  accentLight: palette.grey[300],
  accentDark: palette.grey[500],

  // Tab bar colors
  tabBarBackground: '#0F0F0F',
  tabBarActive: palette.blue[400], // Role-based in web
  tabBarInactive: palette.grey[600],
  tabBarIconActive: brandColors.white,
  tabBarIconInactive: '#A3A3A3',

  // Shadow colors
  shadow: 'rgba(0, 0, 0, 0.8)',
  shadowMedium: 'rgba(0, 0, 0, 0.9)',
  shadowStrong: 'rgba(0, 0, 0, 1)',

  // Overlay colors
  overlay: 'rgba(0, 0, 0, 0.8)',
  overlayLight: 'rgba(0, 0, 0, 0.6)',

  // Special purpose
  transparent: 'transparent',
  divider: '#262626',
} as const satisfies SemanticTheme;

/**
 * The web app's shadcn variables as they are today, written as CSS custom properties
 * (`--<key>: <value>`) into apps/web/styles/theme.generated.css. Colour values are HSL
 * triplets because Tailwind's @theme and 72 `hsl(var(--x))` uses wrap them in `hsl()`.
 * Key order is the order they are written in.
 */
export const legacyWeb = {
  light: {
    background: '27 100% 98%',
    foreground: '0 0% 3.9%',

    card: '0 0% 100%',
    'card-foreground': '0 0% 3.9%',

    popover: '0 0% 100%',
    'popover-foreground': '0 0% 3.9%',

    primary: '0 0% 9%',
    'primary-foreground': '0 0% 98%',

    secondary: '0 0% 96.1%',
    'secondary-foreground': '0 0% 9%',

    muted: '0 0% 96.1%',
    // 40% (not 45.1%) so muted text is >= 4.5:1 on muted, secondary and card backgrounds.
    'muted-foreground': '0 0% 40%',

    accent: '0 0% 96.1%',
    'accent-foreground': '0 0% 9%',

    // Red 600: its light label reads at 4.6:1 (WCAG AA) on red buttons and badges.
    destructive: '0 72.2% 50.6%',
    'destructive-foreground': '0 0% 98%',
    // Red 700 under the pointer: darker, so the label reads better, never worse.
    'destructive-hover': '0 73.7% 41.8%',
    // Status text (plan D6, W14), for words, not icons: amber 700 and green 700 with the
    // lightness lowered 4 and 3 points, so they read at 5.4:1 or more on the page, cards and
    // muted and 4.7:1 or more on their own 10% tint (the bg-success/10 boxes); 700 itself
    // read 4.0:1 there, and the 400/500 steps used before read 2-3:1.
    'warning-text': '26 90.5% 33.1%',
    'success-text': '142.1 72.2% 26.2%',

    border: '0 0% 89.8%',
    input: '0 0% 89.8%',
    // Control edges that must show (outline buttons, D8): neutral 500, 4.5:1 on the page,
    // 4.7:1 on cards, 4.3:1 on muted (WCAG non-text contrast asks 3:1). Added in Phase 5a;
    // only the new Button intents read it.
    'border-strong': '0 0% 45.1%',
    ring: '0 0% 3.9%',

    radius: '0.5rem',
  },
  dark: {
    background: '0 0% 3.9%',
    foreground: '0 0% 98%',

    card: '0 0% 3.9%',
    'card-foreground': '0 0% 98%',

    popover: '0 0% 3.9%',
    'popover-foreground': '0 0% 98%',

    primary: '0 0% 98%',
    'primary-foreground': '0 0% 9%',

    secondary: '0 0% 14.9%',
    'secondary-foreground': '0 0% 98%',

    muted: '0 0% 14.9%',
    'muted-foreground': '0 0% 63.9%',

    accent: '0 0% 14.9%',
    'accent-foreground': '0 0% 98%',

    destructive: '0 62.8% 30.6%',
    'destructive-foreground': '0 0% 98%',
    'destructive-hover': '0 62.8% 25%',
    // The dark red above is a background; as text on the dark page it was 2:1.
    'destructive-text': '0 84.2% 70%',
    // Status text (W14): amber 400 and green 400, 8.7:1 or more on the dark page and muted.
    'warning-text': '43.3 96.4% 56.3%',
    'success-text': '141.9 69.2% 58%',

    border: '0 0% 14.9%',
    input: '0 0% 14.9%',
    // Neutral 500: 4.2:1 on the dark page and cards, 3.2:1 on muted. Added in Phase 5a.
    'border-strong': '0 0% 45.1%',
    ring: '0 0% 83.1%',

    'chart-1': '220 70% 50%',
    'chart-2': '160 60% 45%',
    'chart-3': '30 80% 55%',
    'chart-4': '280 65% 60%',
    'chart-5': '340 75% 55%',
    'sidebar-background': '240 5.9% 10%',
    'sidebar-foreground': '240 4.8% 95.9%',
    'sidebar-primary': '224.3 76.3% 48%',
    'sidebar-primary-foreground': '0 0% 100%',
    'sidebar-accent': '240 3.7% 15.9%',
    'sidebar-accent-foreground': '240 4.8% 95.9%',
    'sidebar-border': '240 3.7% 15.9%',
    'sidebar-ring': '217.2 91.2% 59.8%',
  },
} as const;

/**
 * The docs site's fumadocs colours as they are today (`--color-fd-<key>`), written into
 * apps/docs/app/theme.generated.css. `light` goes into an @theme block, `dark` into `.dark`,
 * `darkSidebar` into `.dark #nd-sidebar`. Docs may not depend on workspace packages
 * (apps/docs/CLAUDE.md), so the generated file is a plain copy committed in apps/docs.
 */
export const legacyDocs = {
  light: {
    background: '#fbfdfd',
    foreground: '#0c2627', // teal-950
    muted: '#f2fbfa', // teal-50
    'muted-foreground': '#4f6766',
    popover: '#ffffff',
    'popover-foreground': '#0c2627',
    card: '#f6fbfb',
    'card-foreground': '#0c2627',
    border: '#d9e6e5',
    primary: '#277a78', // teal-600
    'primary-foreground': '#ffffff',
    secondary: '#eef6f5',
    'secondary-foreground': '#1e4342', // teal-900
    accent: '#d5f2ee', // teal-100
    'accent-foreground': '#1e4342',
    ring: '#359d98', // teal-500
  },
  dark: {
    background: '#071415',
    foreground: '#e8f4f3',
    muted: '#0c2627', // teal-950
    'muted-foreground': '#93adab',
    popover: '#0b1d1e',
    'popover-foreground': '#e8f4f3',
    card: '#0b1d1e',
    'card-foreground': '#e8f4f3',
    border: 'rgba(121, 207, 199, 0.16)', // teal-300 @ 16%
    primary: '#4db4ad', // teal-400
    'primary-foreground': '#0c2627',
    secondary: '#102d2e',
    'secondary-foreground': '#d5f2ee',
    accent: 'rgba(77, 180, 173, 0.16)', // teal-400 @ 16%
    'accent-foreground': '#d5f2ee',
    ring: '#4db4ad',
  },
  darkSidebar: {
    muted: '#0c2627',
    secondary: '#102d2e',
    'muted-foreground': '#93adab',
  },
} as const;
