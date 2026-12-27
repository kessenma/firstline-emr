// Semantic colours: what a colour is FOR (background, text, primary...), per theme.
//
// One greyscale theme for every app (design-system plan Phase 7, Kyle's Q1/Q29-Q31):
// - `lightTheme` / `darkTheme` are read by the phone directly (apps/mobile/src/utils/colors.ts)
//   and, through webTheme.ts, generated into the web, site and docs CSS. There is no separate
//   web or docs set any more.
// - Neutral greys only (Tailwind's neutral scale, no warm cream, no blue tint): near-black
//   primary in light, near-white in dark; quiet grey secondary, hover and selected.
// - Status colours are the conventional ones: green success, amber warning, red error, blue
//   info. Each has a fill (`success`), a label on that fill (`successForeground`) and a colour
//   for words on the page (`successText`, 4.5:1 or more on every surface and on its own 10%
//   tint, both modes). Organizations add their colour on top (orgTheme, plan D9); status
//   colours never change.
// - Navy, teal and cream stay in palette.ts (organization presets, the Firstline logo, role
//   chips) but nothing here uses them.
//
// Change values here, then run `pnpm --filter @firstline/shared generate:css`. Never edit a
// *.generated.css file by hand. semantic.test.ts checks every pair below for contrast.

/** Tailwind's neutral greys (R = G = B), the steps the web has always used. */
export const neutral = {
  0: '#ffffff',
  50: '#fafafa',
  100: '#f5f5f5',
  200: '#e5e5e5',
  300: '#d4d4d4',
  400: '#a3a3a3',
  500: '#737373',
  600: '#525252',
  700: '#404040',
  800: '#262626',
  900: '#171717',
  950: '#0a0a0a',
} as const;

/**
 * Conventional status hues (Tailwind's green, amber, red and blue steps), used only through
 * the semantic roles below.
 */
export const statusHues = {
  green: { 300: '#86efac', 400: '#4ade80', 500: '#22c55e', 600: '#16a34a', 700: '#15803d', 800: '#166534', text: '#137336' },
  amber: { 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309', 800: '#92400e', text: '#a14a08' },
  red: { 300: '#fca5a5', 400: '#f87171', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c', 800: '#991b1b' },
  blue: { 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af' },
} as const;

const { green, amber, red, blue } = statusHues;

// Light theme
export const lightTheme = {
  // Plain white and black. They no longer flip in dark mode: a label on the primary fill is
  // `primaryForeground`, text is `text`.
  black: '#000000',
  white: '#ffffff',

  // Primary: near-black fill (17.2:1 under its label); links and primary words use the same
  // near-black and carry an underline instead of a colour.
  primary: neutral[900],
  primaryLight: neutral[700],
  primaryDark: neutral[950],
  primaryForeground: neutral[50],
  primaryText: neutral[900],

  // Secondary: the quiet grey fill (Q31)
  secondary: neutral[100],
  secondaryLight: neutral[50],
  secondaryDark: neutral[200],
  secondaryForeground: neutral[900],

  // Background colors: a light grey page with white cards on it
  background: neutral[50],
  backgroundSecondary: neutral[100],
  backgroundTertiary: neutral[100],

  // Surface colors (cards, sheets, the tab bar)
  surface: neutral[0],
  surfaceSecondary: '#f7f7f7',
  surfaceTertiary: '#ededed',

  // Muted fills (web `bg-muted`: table heads, chips, skeletons)
  muted: neutral[100],

  // Text colors
  text: neutral[950],
  textSecondary: '#666666',
  // 4.5:1 on every light ground, surfaceTertiary included (#999 read 2.7:1 there).
  textTertiary: '#6b6b6b',
  textInverse: neutral[50],
  // Placeholder text in inputs: 4.55:1 or more on every light ground
  placeholder: '#6b6b6b',

  // Border colors
  border: neutral[200],
  borderLight: '#dfdfdf',
  borderDark: neutral[300],
  // Control edges that must show (outline buttons, inputs): neutral 500, 4.5:1 on the page,
  // 4.0:1 on surfaceTertiary (WCAG non-text contrast asks 3:1)
  borderStrong: neutral[500],
  input: neutral[200],
  // Focus ring: near-black, 19:1 on the page
  ring: neutral[950],

  // Hover and selected fills (ghost/outline buttons, menu rows): a grey step, never a colour
  accent: neutral[100],
  accentLight: neutral[50],
  accentDark: neutral[200],
  accentForeground: neutral[900],

  // Status: success
  success: green[700],
  successLight: green[400],
  successDark: green[800],
  successForeground: neutral[0],
  successText: green.text,

  // Status: warning
  warning: amber[700],
  warningLight: amber[400],
  warningDark: amber[800],
  warningForeground: neutral[0],
  warningText: amber.text,

  // Status: error. `destructive` is the button fill (red 600 under a white label, 4.83:1),
  // the same red as the web's.
  error: red[600],
  errorLight: red[400],
  errorDark: red[800],
  destructive: red[600],
  destructiveHover: red[700],
  destructiveForeground: neutral[0],
  errorText: red[700],

  // Status: info (only where an info state already exists)
  info: blue[600],
  infoLight: blue[400],
  infoDark: blue[800],
  infoForeground: neutral[0],
  infoText: blue[700],

  // Tab bar colors
  tabBarBackground: neutral[0],
  tabBarActive: neutral[900],
  tabBarInactive: '#666666',
  tabBarIconActive: neutral[50],
  tabBarIconInactive: '#666666',

  // Shadow colors
  shadow: 'rgba(0, 0, 0, 0.1)',
  shadowMedium: 'rgba(0, 0, 0, 0.15)',
  shadowStrong: 'rgba(0, 0, 0, 0.25)',

  // Overlay colors
  overlay: 'rgba(0, 0, 0, 0.5)',
  overlayLight: 'rgba(0, 0, 0, 0.3)',

  // Special purpose
  transparent: 'transparent',
  divider: neutral[200],
} as const;

/** Every semantic colour name. Both themes have exactly these keys. */
export type SemanticColorKey = keyof typeof lightTheme;

/** A full set of semantic colours (one theme). */
export type SemanticTheme = Record<SemanticColorKey, string>;

// Dark theme
export const darkTheme = {
  black: '#000000',
  white: '#ffffff',

  // Near-white fill under a near-black label (17.2:1); links in the same near-white, underlined.
  primary: neutral[50],
  primaryLight: neutral[300],
  primaryDark: neutral[0],
  primaryForeground: neutral[900],
  primaryText: neutral[50],

  secondary: neutral[800],
  secondaryLight: neutral[700],
  secondaryDark: '#1a1a1a',
  secondaryForeground: neutral[50],

  background: neutral[950],
  backgroundSecondary: '#1a1a1a',
  backgroundTertiary: neutral[800],

  // Cards a shade lighter than the page
  surface: '#0f0f0f',
  surfaceSecondary: '#1a1a1a',
  surfaceTertiary: neutral[800],

  muted: neutral[800],

  text: neutral[50],
  textSecondary: neutral[400],
  // 4.68:1 or more on every dark ground (#737373 read 3.2:1 on surfaceTertiary)
  textTertiary: '#8f8f8f',
  textInverse: neutral[950],
  placeholder: '#8f8f8f',

  border: neutral[800],
  borderLight: neutral[700],
  borderDark: neutral[600],
  // 4.18:1 on the page, 3.19:1 on surfaceTertiary
  borderStrong: neutral[500],
  input: neutral[800],
  // Light grey ring, 13:1 on the page
  ring: neutral[300],

  accent: neutral[800],
  accentLight: neutral[700],
  accentDark: '#1a1a1a',
  accentForeground: neutral[50],

  // Status fills one step darker than the words, so the dark label on them reads (6:1)
  success: green[600],
  successLight: green[300],
  successDark: green[500],
  successForeground: neutral[950],
  successText: green[400],

  warning: amber[600],
  warningLight: amber[300],
  warningDark: amber[500],
  warningForeground: neutral[950],
  warningText: amber[400],

  error: red[500],
  errorLight: red[300],
  errorDark: red[500],
  // Same red 600 fill and white label as light (its edge is 4.1:1 on the page)
  destructive: red[600],
  destructiveHover: red[700],
  destructiveForeground: neutral[0],
  errorText: red[400],

  info: blue[500],
  infoLight: blue[300],
  infoDark: blue[500],
  infoForeground: neutral[950],
  infoText: blue[400],

  tabBarBackground: '#0f0f0f',
  tabBarActive: neutral[50],
  tabBarInactive: neutral[400],
  tabBarIconActive: neutral[900],
  tabBarIconInactive: neutral[400],

  shadow: 'rgba(0, 0, 0, 0.8)',
  shadowMedium: 'rgba(0, 0, 0, 0.9)',
  shadowStrong: 'rgba(0, 0, 0, 1)',

  overlay: 'rgba(0, 0, 0, 0.8)',
  overlayLight: 'rgba(0, 0, 0, 0.6)',

  transparent: 'transparent',
  divider: neutral[800],
} as const satisfies SemanticTheme;
