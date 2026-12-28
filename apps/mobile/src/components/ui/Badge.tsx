// apps/mobile/src/components/ui/Badge.tsx
// Badge component matching web API for React Native

import React, { forwardRef } from 'react';
import {
  View,
  Text,
  ViewProps,
  StyleSheet,
  StyleProp,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../utils/theme';

export type BadgeVariant =
  | 'default'
  | 'secondary'
  | 'destructive'
  | 'outline'
  | 'success'
  | 'warning'
  | 'info';

export interface BadgeProps extends Omit<ViewProps, 'children'> {
  variant?: BadgeVariant;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

export const Badge = forwardRef<View, BadgeProps>(
  (
    {
      variant = 'default',
      children,
      style,
      textStyle,
      ...props
    },
    ref
  ) => {
    const colors = useThemeColors();

    // Fill and label per variant, from theme roles only (each pair reaches 4.5:1 in both
    // modes: packages/shared/src/theme/semantic.test.ts).
    const fills: Record<Exclude<BadgeVariant, 'outline'>, [string, string]> = {
      default: [colors.primary, colors.primaryForeground],
      secondary: [colors.secondary, colors.secondaryForeground],
      destructive: [colors.destructive, colors.destructiveForeground],
      success: [colors.success, colors.successForeground],
      warning: [colors.warning, colors.warningForeground],
      info: [colors.info, colors.infoForeground],
    };

    const getVariantStyles = (): {
      container: ViewStyle;
      text: TextStyle;
    } => {
      if (variant === 'outline') {
        return {
          container: {
            backgroundColor: 'transparent',
            borderColor: colors.border,
            borderWidth: 1,
          },
          text: {
            color: colors.text,
          },
        };
      }
      const [fill, label] = fills[variant] ?? fills.default;
      return {
        container: { backgroundColor: fill, borderColor: 'transparent' },
        text: { color: label },
      };
    };

    const variantStyles = getVariantStyles();

    const containerStyles = [
      styles.container,
      variantStyles.container,
      style,
    ];

    const textStyles = [
      styles.text,
      variantStyles.text,
      textStyle,
    ];

    return (
      <View ref={ref} style={containerStyles} {...props}>
        <Text style={textStyles}>{children}</Text>
      </View>
    );
  }
);

Badge.displayName = 'Badge';

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
