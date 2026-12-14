// apps/mobile/src/utils/buttonColors.ts
// Colors for the shared Button (components/ui/Button.tsx), kept pure so they are tested in
// both themes. A disabled button uses theme tokens (a grey fill, a darker border and muted
// text) instead of fading its normal colors: faded navy or cream on the dark background
// was nearly invisible.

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

const FILLED_TEXT = '#FFF9F4'; // cream on colored fills
const OUTLINE_TEXT = '#2A3867'; // navy on outlines

/**
 * Text and icon color for a button's content. Pass it to custom children (icon + label)
 * so they match the string label the Button draws itself.
 */
export function buttonContentColor(
  variant: ButtonVariant,
  colors: DisabledButtonTokens,
  disabled: boolean,
): string {
  if (disabled) return disabledButtonColors(colors).textColor;
  switch (variant) {
    case 'default':
    case 'destructive':
    case 'teal':
    case 'blue':
    case 'red':
    case 'green':
    case 'purple':
    case 'pink':
      return FILLED_TEXT;
    default:
      return OUTLINE_TEXT;
  }
}
