// apps/mobile/src/components/ui/Button.tsx
// The phone's one Button (design-system plan D8, Phase 5d).
//
// - Intents: primary, secondary, outline, ghost, destructive, destructive-quiet, link. Colours
//   come from theme roles only (utils/buttonColors.ts reads the shared spec), so the theme and,
//   later, an organization's colours reach every button. `default` still works as the old name
//   of `primary`.
// - Sizes: sm 36 (hitSlop to 44 / 48), md 44 (48 on Android), lg 52, and icon-sm / icon /
//   icon-lg squares (utils/buttonSizes.ts). Labels use the button type roles 13 / 15 / 17 pt,
//   weight 600 (`typeStyles.buttonSm/Md/Lg`). Label sizes are a min height: big text grows the
//   button instead of clipping the label.
// - Icon-only buttons (`size="icon*"`) need an `accessibilityLabel` (TypeScript asks for it).
// - `loading` shows a spinner in place of the leading icon and ignores presses.
// - Disabled uses muted roles (grey fill, secondary text), never opacity.
// - `surface="dark"` for buttons on a fixed dark ground (the sign-in gradient): they read the
//   dark theme's roles whatever the system mode.
// - Android: ripple in the label colour instead of the iOS press fade.

import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type Insets,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { buttonIconGap, radius } from '@firstline/shared/theme';
import { useThemeColors } from '../../contexts/ThemeContext';
import { darkColors } from '../../utils/colors';
import { typeStyles, withBundledWeight } from '../../theme/typography';
import {
  buttonColors,
  buttonContentColor,
  type ButtonColorTokens,
  type ButtonVariant,
} from '../../utils/buttonColors';
import {
  buttonBoxStyle,
  buttonHitSlop,
  buttonIconSize,
  labelStyleName,
  type IconButtonSize,
  type LabelButtonSize,
} from '../../utils/buttonSizes';

export { buttonContentColor };
export type { ButtonVariant };

/** A lucide icon component (gets size and colour) or a ready element. */
export type ButtonIcon = React.ComponentType<{ size?: number; color?: string }> | React.ReactElement;

interface CommonProps {
  variant?: ButtonVariant;
  /** `dark`: the button sits on a fixed dark ground (sign-in), so it reads the dark roles. */
  surface?: 'theme' | 'dark';
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  /** Text-scale cap for a string label (fixed chrome passes CHROME_MAX_FONT_SCALE). */
  maxFontSizeMultiplier?: number;
  disabled?: boolean;
  /** Spinner in place of the leading icon; presses are ignored while it shows. */
  loading?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  testID?: string;
  accessibilityHint?: string;
  /** Overrides the size's own hitSlop. */
  hitSlop?: Insets;
}

export interface LabelButtonProps extends CommonProps {
  /** `default` is the old name of `md`. */
  size?: LabelButtonSize | 'default';
  children: React.ReactNode;
  leftIcon?: ButtonIcon;
  rightIcon?: ButtonIcon;
  /** Defaults to the label when the label is a string. */
  accessibilityLabel?: string;
  icon?: never;
}

export interface IconOnlyButtonProps extends CommonProps {
  size: IconButtonSize;
  icon: ButtonIcon;
  /** Required: an icon alone has no spoken name (audit B13). */
  accessibilityLabel: string;
  children?: never;
  leftIcon?: never;
  rightIcon?: never;
}

export type ButtonProps = LabelButtonProps | IconOnlyButtonProps;

function renderIcon(icon: ButtonIcon | undefined, color: string, size: number) {
  if (!icon) return null;
  if (React.isValidElement(icon)) return icon;
  const Icon = icon as React.ComponentType<{ size?: number; color?: string }>;
  return <Icon size={size} color={color} />;
}

/** Ripple tint for Android: the label colour at 20 % (hex colours only). */
function rippleColor(label: string): string | undefined {
  return /^#[0-9a-f]{6}$/i.test(label) ? `${label}33` : undefined;
}

export const Button = React.forwardRef<View, ButtonProps>((props, ref) => {
  const {
    variant = 'primary',
    surface = 'theme',
    size = 'md',
    style,
    textStyle,
    maxFontSizeMultiplier,
    disabled = false,
    loading = false,
    onPress,
    onLongPress,
    testID,
    accessibilityHint,
    accessibilityLabel,
    hitSlop,
  } = props;
  const themeColors = useThemeColors();
  const colors: ButtonColorTokens = surface === 'dark' ? darkColors : themeColors;
  const c = buttonColors(variant, colors, disabled);
  const iconSize = buttonIconSize(size);
  const iconOnly = 'icon' in props && props.icon !== undefined;
  const children = iconOnly ? undefined : (props as LabelButtonProps).children;
  const leftIcon = iconOnly ? undefined : (props as LabelButtonProps).leftIcon;
  const rightIcon = iconOnly ? undefined : (props as LabelButtonProps).rightIcon;
  const isText = typeof children === 'string' || typeof children === 'number';
  const spinner = <ActivityIndicator size="small" color={c.labelColor} />;

  const box: ViewStyle = {
    backgroundColor: c.backgroundColor,
    borderWidth: c.borderWidth,
    ...(c.borderColor ? { borderColor: c.borderColor } : {}),
  };

  return (
    <Pressable
      ref={ref}
      onPress={disabled || loading ? undefined : onPress}
      onLongPress={disabled || loading ? undefined : onLongPress}
      disabled={disabled || loading}
      hitSlop={hitSlop ?? buttonHitSlop(size, Platform.OS)}
      android_ripple={rippleColor(c.labelColor) ? { color: rippleColor(c.labelColor) } : undefined}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      accessibilityLabel={accessibilityLabel ?? (isText ? String(children) : undefined)}
      accessibilityHint={accessibilityHint}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        buttonBoxStyle(size, Platform.OS),
        box,
        style,
        pressed && Platform.OS !== 'android' ? styles.pressed : null,
      ]}
    >
      {iconOnly ? (
        loading ? spinner : renderIcon((props as IconOnlyButtonProps).icon, c.labelColor, iconSize)
      ) : (
        <>
          {loading ? spinner : renderIcon(leftIcon, c.labelColor, iconSize)}
          {isText ? (
            <Text
              style={withBundledWeight(
                StyleSheet.flatten([
                  typeStyles[labelStyleName(size)],
                  styles.label,
                  { color: c.labelColor },
                  c.underline ? styles.underline : null,
                  textStyle,
                ]),
              )}
              maxFontSizeMultiplier={maxFontSizeMultiplier}
            >
              {children}
            </Text>
          ) : (
            children
          )}
          {renderIcon(rightIcon, c.labelColor, iconSize)}
        </>
      )}
    </Pressable>
  );
});

Button.displayName = 'Button';

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: buttonIconGap,
    // Keeps the Android ripple inside the rounded corners.
    overflow: Platform.OS === 'android' ? 'hidden' : 'visible',
  },
  label: {
    textAlign: 'center',
    flexShrink: 1,
  },
  underline: {
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.7,
  },
});
