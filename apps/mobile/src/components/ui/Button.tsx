// apps/mobile/src/components/ui/Button.tsx
// Reusable Button component for React Native

import React from 'react';
import { TouchableOpacity, Text, ViewStyle, TextStyle, StyleProp } from 'react-native';
import { SendHorizonal } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius, typography, sizes } from '../../utils/theme';
import {
  buttonContentColor,
  disabledButtonColors,
  isBareVariant,
  outlineButtonBorderColor,
  BUTTON_FILLS,
  OUTLINE_BORDERS,
  type ButtonVariant,
} from '../../utils/buttonColors';

export { buttonContentColor };

type ButtonSize = 'default' | 'sm' | 'lg' | 'icon';

interface ButtonProps {
  children: React.ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  /** Text-scale cap for a string label (fixed chrome passes CHROME_MAX_FONT_SCALE). */
  maxFontSizeMultiplier?: number;
  disabled?: boolean;
  asChild?: boolean;
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
}

const getButtonStyles = (variant: ButtonVariant, colors: any, disabled: boolean) => {
  const baseStyle = {
    borderRadius: borderRadius.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexDirection: 'row' as const,
  };

  // Disabled: theme tokens (grey fill, border, muted text), readable in light and dark.
  // Fading the normal colors instead left navy and cream nearly invisible in dark mode.
  const disabledColors = disabledButtonColors(colors);
  const disabledStyle = !disabled
    ? {}
    : isBareVariant(variant)
      ? { backgroundColor: 'transparent' }
      : {
          backgroundColor: disabledColors.backgroundColor,
          borderWidth: 1,
          borderColor: disabledColors.borderColor,
        };

  switch (variant) {
    case 'default':
      return {
        ...baseStyle,
        backgroundColor: BUTTON_FILLS.default,
        ...disabledStyle,
      };
    case 'destructive':
      return {
        ...baseStyle,
        backgroundColor: BUTTON_FILLS.destructive,
        ...disabledStyle,
      };
    case 'outline':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderColor: outlineButtonBorderColor(colors),
        ...disabledStyle,
      };
    case 'secondary':
      return {
        ...baseStyle,
        backgroundColor: colors.secondary,
        ...disabledStyle,
      };
    case 'ghost':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        ...disabledStyle,
      };
    case 'link':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        ...disabledStyle,
      };
    case 'teal':
      return {
        ...baseStyle,
        backgroundColor: BUTTON_FILLS.teal,
        ...disabledStyle,
      };
    case 'tealOutline':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        borderWidth: 2,
        borderColor: OUTLINE_BORDERS.tealOutline,
        ...disabledStyle,
      };
    case 'blue':
      return {
        ...baseStyle,
        backgroundColor: BUTTON_FILLS.blue,
        ...disabledStyle,
      };
    case 'blueOutline':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        borderWidth: 2,
        borderColor: OUTLINE_BORDERS.blueOutline,
        ...disabledStyle,
      };
    case 'red':
      return {
        ...baseStyle,
        backgroundColor: BUTTON_FILLS.red,
        ...disabledStyle,
      };
    case 'redOutline':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        borderWidth: 2,
        borderColor: OUTLINE_BORDERS.redOutline,
        ...disabledStyle,
      };
    case 'green':
      return {
        ...baseStyle,
        backgroundColor: BUTTON_FILLS.green,
        ...disabledStyle,
      };
    case 'greenOutline':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        borderWidth: 2,
        borderColor: OUTLINE_BORDERS.greenOutline,
        ...disabledStyle,
      };
    case 'purple':
      return {
        ...baseStyle,
        backgroundColor: BUTTON_FILLS.purple,
        ...disabledStyle,
      };
    case 'purpleOutline':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        borderWidth: 2,
        borderColor: OUTLINE_BORDERS.purpleOutline,
        ...disabledStyle,
      };
    case 'pink':
      return {
        ...baseStyle,
        backgroundColor: BUTTON_FILLS.pink,
        ...disabledStyle,
      };
    case 'pinkOutline':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        borderWidth: 2,
        borderColor: OUTLINE_BORDERS.pinkOutline,
        ...disabledStyle,
      };
    case 'submit':
      return {
        ...baseStyle,
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderColor: colors.primary,
        ...disabledStyle,
      };
    default:
      return baseStyle;
  }
};

const getTextStyles = (variant: ButtonVariant, colors: any, disabled: boolean) => ({
  fontSize: typography.fontSize.sm,
  fontWeight: typography.fontWeight.medium as any,
  color: buttonContentColor(variant, colors, disabled),
  ...(variant === 'link' ? { textDecorationLine: 'underline' as const } : {}),
});

const getSizeStyles = (size: ButtonSize) => {
  switch (size) {
    case 'sm':
      return sizes.button.sm;
    case 'lg':
      return sizes.button.lg;
    case 'icon':
      return { width: sizes.button.md.height, height: sizes.button.md.height };
    default:
      return sizes.button.md;
  }
};

export const Button = React.forwardRef<React.ElementRef<typeof TouchableOpacity>, ButtonProps>(
  ({
    children,
    variant = 'default',
    size = 'default',
    style,
    textStyle,
    maxFontSizeMultiplier,
    disabled = false,
    asChild: _asChild = false,
    onPress,
    ...props
  }, ref) => {
    const colors = useThemeColors();

    const buttonStyle = [
      getButtonStyles(variant, colors, disabled),
      getSizeStyles(size),
      style,
    ];

    const textStyleCombined = [
      getTextStyles(variant, colors, disabled),
      textStyle,
    ];

    // For simplicity, asChild is not implemented in mobile version
    // In RN, composition is less common than web

    return (
      <TouchableOpacity
        ref={ref}
        style={buttonStyle}
        onPress={disabled ? undefined : onPress}
        disabled={disabled}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        {...props}
      >
        {variant === 'submit' && (
          <SendHorizonal
            size={16}
            color={disabled ? buttonContentColor(variant, colors, true) : colors.primary}
            style={{ marginRight: spacing.sm }}
          />
        )}
        {typeof children === 'string' ? (
          <Text style={textStyleCombined} maxFontSizeMultiplier={maxFontSizeMultiplier}>
            {children}
          </Text>
        ) : (
          children
        )}
      </TouchableOpacity>
    );
  }
);

Button.displayName = "Button"
