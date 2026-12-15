// apps/mobile/src/utils/buttonColors.ts
// Colors for the shared Button (components/ui/Button.tsx), kept pure so they are tested in
// both themes. A disabled button uses theme tokens (a grey fill, a darker border and muted
// text) instead of fading its normal colors: faded navy or cream on the dark background
// was nearly invisible. Buttons without a fill (outline, ghost, link, submit and the colored
// outlines) draw their label in the theme's text color: a fixed navy label disappeared on
// the dark background. The secondary label and the outline border come from theme tokens
// (secondaryForeground, borderStrong) so both stay readable in light and dark mode.
// The colored fills are the same in both themes: the bright ones (teal, blue, green, purple,
// pink) carry a dark label, red and destructive a darker red under the cream label, so every
// label reaches 4.5:1.

import { brandColors, palette } from '@firstline/shared/theme';

export type ButtonVariant =
  | 'default'
  | 'destructive'
  | 'outline'
  | 'secondary'
  | 'ghost'
  | 'link'
  | 'teal'
  | 'tealOutline'
  | 'blue'
  | 'blueOutline'
  | 'red'
  | 'redOutline'
  | 'green'
  | 'greenOutline'
  | 'purple'
  | 'purpleOutline'
  | 'pink'
  | 'pinkOutline'
  | 'submit';

/** The theme tokens a disabled button reads (useThemeColors()). */
export interface DisabledButtonTokens {
  surfaceTertiary: string;
  borderDark: string;
  textSecondary: string;
}

/** The theme tokens a button's content color reads (useThemeColors()). */
export interface ButtonColorTokens extends DisabledButtonTokens {
  text: string;
  secondaryForeground: string;
}

export interface DisabledButtonColors {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
}

export function disabledButtonColors(colors: DisabledButtonTokens): DisabledButtonColors {
  return {
    backgroundColor: colors.surfaceTertiary,
    borderColor: colors.borderDark,
    textColor: colors.textSecondary,
  };
}

/** Variants drawn without a fill or border: disabled, they only grey their text. */
export function isBareVariant(variant: ButtonVariant): boolean {
  return variant === 'ghost' || variant === 'link';
}

const CREAM_LABEL = '#FFF9F4'; // on the navy and red fills
const DARK_LABEL = brandColors.black; // on the bright fills: 5.37:1 to 5.74:1

/** Fill of each colored button, the same in light and dark mode. */
export const BUTTON_FILLS = {
  default: '#2A3867', // Navy
  destructive: palette.red[600], // 4.85:1 under the cream label (red 500 was 4.14:1)
  teal: '#359D98', // Global Teal
  blue: '#4F8EC9', // Scientific Blue
  red: palette.red[600],
  green: '#6F9385', // Humanity Green
  purple: '#A877BA', // Shop Purple
  pink: '#CA6B91', // MNF Pink
} as const;

/** Border of each colored outline button (no fill; the label takes the theme text color). */
export const OUTLINE_BORDERS = {
  tealOutline: '#359D98',
  blueOutline: '#4F8EC9',
  redOutline: palette.red[500],
  greenOutline: '#6F9385',
  purpleOutline: '#A877BA',
  pinkOutline: '#CA6B91',
} as const;

/**
 * Text and icon color for a button's content. Pass it to custom children (icon + label)
 * so they match the string label the Button draws itself.
 */
export function buttonContentColor(
  variant: ButtonVariant,
  colors: ButtonColorTokens,
  disabled: boolean,
): string {
  if (disabled) return disabledButtonColors(colors).textColor;
  switch (variant) {
    case 'default':
    case 'destructive':
    case 'red':
      return CREAM_LABEL;
    case 'teal':
    case 'blue':
    case 'green':
    case 'purple':
    case 'pink':
      // Cream reached only 3.1-3.3:1 on these fills.
      return DARK_LABEL;
    case 'secondary':
      // Dark text in light mode (navy was 2.87:1 on the blue fill), navy in dark mode.
      return colors.secondaryForeground;
    default:
      // No fill: the label sits on the page or card, so it takes the theme's text color
      // (dark navy in light mode, cream in dark mode).
      return colors.text;
  }
}

/**
 * Border of an enabled outline button: a strong border token, at least 3:1 against the page
 * (WCAG non-text contrast). The general `border` token (1.21:1 light, 1.31:1 dark) left the
 * button's edge nearly invisible.
 */
export function outlineButtonBorderColor(colors: { borderStrong: string }): string {
  return colors.borderStrong;
}
