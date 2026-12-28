// apps/mobile/src/components/ui/Text.tsx
// Text drawn in one of the phone's type roles (theme/typography.ts) and a colour role.
//
//   <Text role="caption" color="secondary">Updated 2 min ago</Text>
//   <Text role="value" maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>120/80</Text>
//
// `style` still wins (layout, margins), but sizes, weights, line heights and families should
// come from `role`, not from `style`.

import React, { forwardRef } from 'react';
import { StyleSheet, Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import type { Theme } from '../../utils/theme';
import { tabularNums, typeStyles, withBundledWeight, type TypeStyleName } from '../../theme/typography';

/**
 * What a text colour is for. `secondary` is the quiet grey that still reaches 4.5:1 on every
 * ground; `disabled` (textTertiary) is ONLY for disabled controls, never for text people must
 * read (audit M2).
 */
export const textColorKeys = {
  default: 'text',
  secondary: 'textSecondary',
  disabled: 'textTertiary',
  inverse: 'textInverse',
  primary: 'primary',
  error: 'error',
  success: 'success',
  warning: 'warningDark',
} as const satisfies Record<string, keyof Theme['colors']>;

export type TextColorRole = keyof typeof textColorKeys;

/**
 * React Native's own `role` prop (the ARIA role) is replaced by the type role here; set the
 * accessibility role with `accessibilityRole` instead.
 */
export interface TextProps extends Omit<RNTextProps, 'role'> {
  /** Type role (size, line height, weight, tracking). Default `body`. */
  role?: TypeStyleName;
  /** Colour role from the theme. Default `default` (colors.text). */
  color?: TextColorRole;
  /** Figures of equal width (numbers in columns). `value` has them already. */
  tabular?: boolean;
}

export const Text = forwardRef<RNText, TextProps>(
  ({ role = 'body', color = 'default', tabular = false, style, ...props }, ref) => {
    const colors = useThemeColors();
    // A weight in `style` picks the bundled face of that weight (withBundledWeight).
    return (
      <RNText
        ref={ref}
        style={withBundledWeight(
          StyleSheet.flatten([
            typeStyles[role],
            { color: colors[textColorKeys[color]] },
            tabular && tabularNums,
            style,
          ]),
        )}
        {...props}
      />
    );
  },
);

Text.displayName = 'Text';
