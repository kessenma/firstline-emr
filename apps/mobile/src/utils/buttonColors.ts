// apps/mobile/src/utils/buttonColors.ts
// Colours of the shared Button (components/ui/Button.tsx), from theme roles only (design-system
// plan D8, Phase 5d). Which role draws what lives in the shared spec
// (`buttonIntentSpecs[intent].phone` in packages/shared/src/theme/buttons.ts); this file only
// looks the keys up in the theme the screen uses (useThemeColors()), so a theme or an
// organization colour reaches every button. Kept pure so it is tested in both themes.
//
// - Disabled buttons use muted roles (a grey fill, a darker border and secondary text) instead
//   of fading their normal colours: a faded fill on the dark background was nearly
//   invisible. Buttons without a fill or border (ghost, link, destructive-quiet) only grey
//   their label.
// - The fixed fills that were the same in light and dark (BUTTON_FILLS: a fixed navy, teal,
//   blue, green, purple, pink) are gone. `primary` is the theme's primary (near-black light,
//   near-white dark since Phase 7), so the phone has one primary (audit B5).

import {
  buttonIntentSpecs,
  buttonIntents,
  type ButtonIntent,
  type SemanticColorKey,
} from '@firstline/shared/theme';

export { buttonIntents };
export type { ButtonIntent };

/**
 * Old names that still work (audit 3b mapping). `default` was the navy fill; it now draws the
 * theme's primary. New code passes the intent.
 */
export const LEGACY_VARIANT_INTENT = {
  /** @deprecated Use `primary`. */
  default: 'primary',
} as const satisfies Record<string, ButtonIntent>;

export type LegacyButtonVariant = keyof typeof LEGACY_VARIANT_INTENT;

export type ButtonVariant = ButtonIntent | LegacyButtonVariant;

/** The intent a (possibly old) variant name draws. */
export function intentOf(variant: ButtonVariant): ButtonIntent {
  return variant in LEGACY_VARIANT_INTENT
    ? LEGACY_VARIANT_INTENT[variant as LegacyButtonVariant]
    : (variant as ButtonIntent);
}

/** The theme colours a button reads (useThemeColors() returns all of them). */
export type ButtonColorTokens = Readonly<Record<SemanticColorKey, string>>;

/** The theme tokens a disabled button reads. */
export type DisabledButtonTokens = Pick<ButtonColorTokens, 'surfaceTertiary' | 'borderDark' | 'textSecondary'>;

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

/** Intents drawn without a fill or border: disabled, they only grey their label. */
export function isBareVariant(variant: ButtonVariant): boolean {
  const spec = buttonIntentSpecs[intentOf(variant)].phone;
  return spec.fill === null && spec.border === null;
}

export interface ButtonColors {
  /** 'transparent' when the intent has no fill. */
  backgroundColor: string;
  borderColor?: string;
  borderWidth: number;
  /** Label, icon and spinner colour. */
  labelColor: string;
  underline: boolean;
}

/** Every colour of a button, enabled or disabled. */
export function buttonColors(
  variant: ButtonVariant,
  colors: ButtonColorTokens,
  disabled: boolean,
): ButtonColors {
  const spec = buttonIntentSpecs[intentOf(variant)].phone;
  if (disabled) {
    const d = disabledButtonColors(colors);
    return isBareVariant(variant)
      ? { backgroundColor: 'transparent', borderWidth: 0, labelColor: d.textColor, underline: false }
      : {
          backgroundColor: d.backgroundColor,
          borderColor: d.borderColor,
          borderWidth: 1,
          labelColor: d.textColor,
          underline: false,
        };
  }
  return {
    backgroundColor: spec.fill ? colors[spec.fill] : 'transparent',
    ...(spec.border ? { borderColor: colors[spec.border] } : {}),
    borderWidth: spec.border ? 1 : 0,
    labelColor: colors[spec.label],
    underline: spec.underline === true,
  };
}

/**
 * Text and icon colour for a button's content. Pass it to custom children (icon + label,
 * spinner) so they match the string label the Button draws itself.
 */
export function buttonContentColor(
  variant: ButtonVariant,
  colors: ButtonColorTokens,
  disabled: boolean,
): string {
  return buttonColors(variant, colors, disabled).labelColor;
}
