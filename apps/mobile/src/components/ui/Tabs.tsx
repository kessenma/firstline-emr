// apps/mobile/src/components/ui/Tabs.tsx
// Tabs component for React Native

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../utils/theme';
import { runsRightToLeft } from '../../i18n/neverMirrors';

type TabsVariant = 'default' | 'styled' | 'underline' | 'pills' | 'chip';

interface TabsContextType {
  value: string;
  onValueChange: (value: string) => void;
  variant: TabsVariant;
  activeColor?: string;
}

const TabsContext = createContext<TabsContextType | null>(null);

/** Where each tab sits in its strip, told to the strip so it can bring the chosen one into sight. */
const TabPlaceContext = createContext<((value: string, x: number, width: number) => void) | null>(null);

/**
 * How far a strip must scroll so the chosen tab is whole in sight, or null to stay put: the
 * strip fits its tabs, or the tab is in sight already. Longer words in another language make
 * a strip wider than the screen; the chosen tab must not be the one cut off at the edge.
 */
export function tabScrollTarget(tab: { x: number; width: number } | undefined, offset: number, stripWidth: number, contentWidth: number): number | null {
  if (!tab || stripWidth <= 0 || contentWidth <= stripWidth + 1) return null;
  const max = contentWidth - stripWidth;
  if (tab.x < offset) return Math.max(0, tab.x);
  if (tab.x + tab.width > offset + stripWidth) return Math.min(max, tab.x + tab.width - stripWidth);
  return null;
}

interface TabsProps {
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  children: React.ReactNode;
  variant?: TabsVariant;
  activeColor?: string;
  style?: any;
}

export const Tabs: React.FC<TabsProps> = ({
  defaultValue,
  value: controlledValue,
  onValueChange: controlledOnValueChange,
  children,
  variant = 'default',
  activeColor,
  style,
}) => {
  const [internalValue, setInternalValue] = useState(defaultValue || '');

  const isControlled = controlledValue !== undefined && controlledOnValueChange !== undefined;
  const value = isControlled ? controlledValue : internalValue;
  const onValueChange = isControlled ? controlledOnValueChange : setInternalValue;

  return (
    <TabsContext.Provider value={{ value, onValueChange, variant, activeColor }}>
      <View style={style}>
        {children}
      </View>
    </TabsContext.Provider>
  );
};

interface TabsListProps {
  children: React.ReactNode;
  style?: any;
}

export const TabsList: React.FC<TabsListProps> = ({ children, style }) => {
  const context = useContext(TabsContext);
  const colors = useThemeColors();

  if (!context) {
    throw new Error('TabsList must be used within Tabs');
  }

  const { variant, value } = context;
  const strip = useRef<ScrollView>(null);
  const places = useRef(new Map<string, { x: number; width: number }>());
  const seen = useRef({ offset: 0, stripWidth: 0, contentWidth: 0 });
  /** Brings the chosen tab into sight when the strip is wider than the screen. */
  const showChosen = useCallback(() => {
    // Right to left a sideways scroll view counts its place from the other edge: left alone there.
    if (runsRightToLeft()) return;
    const s = seen.current;
    const to = tabScrollTarget(places.current.get(value), s.offset, s.stripWidth, s.contentWidth);
    if (to !== null) strip.current?.scrollTo({ x: to, animated: false });
  }, [value]);
  useEffect(showChosen, [showChosen]);
  const reportPlace = useMemo(
    () => (tab: string, x: number, width: number) => {
      places.current.set(tab, { x, width });
      if (tab === value) showChosen();
    },
    [value, showChosen],
  );

  const getListStyle = () => {
    // Only non-layout styles go on ScrollView's style prop
    switch (variant) {
      case 'styled':
        return { width: '100%' as const };
      case 'underline':
        return {
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        };
      case 'pills':
        return {};
      case 'chip':
        return { flexGrow: 0, flexShrink: 0 };
      default:
        return {
          backgroundColor: colors.surfaceSecondary,
          borderRadius: borderRadius.md,
        };
    }
  };

  const getContentContainerStyle = () => {
    // Layout styles (flexDirection, alignItems, gap, padding) go on contentContainerStyle
    const baseStyle = {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
    };

    switch (variant) {
      case 'pills':
        return {
          ...baseStyle,
          gap: spacing.sm,
          paddingHorizontal: spacing.sm,
        };
      case 'chip':
        return {
          ...baseStyle,
          flexGrow: 1,
          justifyContent: 'center' as const,
          gap: spacing.xs,
          paddingVertical: spacing.sm,
        };
      default:
        return {
          ...baseStyle,
          padding: variant === 'default' ? spacing.xs : undefined,
        };
    }
  };

  return (
    <ScrollView
      ref={strip}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[getListStyle(), style]}
      contentContainerStyle={getContentContainerStyle()}
      onLayout={(e) => {
        seen.current.stripWidth = e.nativeEvent.layout.width;
        showChosen();
      }}
      onContentSizeChange={(w) => {
        seen.current.contentWidth = w;
        showChosen();
      }}
      onScroll={(e) => {
        seen.current.offset = e.nativeEvent.contentOffset.x;
      }}
      scrollEventThrottle={32}
    >
      <TabPlaceContext.Provider value={reportPlace}>{children}</TabPlaceContext.Provider>
    </ScrollView>
  );
};

interface TabsTriggerProps {
  value: string;
  children?: React.ReactNode;
  label?: string;
  icon?: React.ComponentType<{ size: number; color: string }>;
  style?: any;
  disabled?: boolean;
  showCheckmark?: boolean;
}

export const TabsTrigger: React.FC<TabsTriggerProps> = ({
  value,
  children,
  label,
  icon: Icon,
  style,
  disabled = false,
  showCheckmark = false,
}) => {
  const context = useContext(TabsContext);
  const colors = useThemeColors();

  if (!context) {
    throw new Error('TabsTrigger must be used within Tabs');
  }

  const { value: selectedValue, onValueChange, variant, activeColor } = context;
  const reportPlace = useContext(TabPlaceContext);
  const isSelected = selectedValue === value;
  const chipColor = activeColor || colors.primary;

  const handlePress = () => {
    if (!disabled) {
      onValueChange(value);
    }
  };

  const getTriggerStyle = () => {
    const baseStyle = {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: borderRadius.md,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      opacity: disabled ? 0.5 : 1,
    };

    switch (variant) {
      case 'styled':
        return {
          ...baseStyle,
          flex: 1,
          borderWidth: 1,
          borderRadius: borderRadius.lg,
          marginHorizontal: 2,
          backgroundColor: isSelected ? colors.surface : 'transparent',
          borderColor: isSelected ? 'transparent' : colors.border,
        };
      case 'underline':
        return {
          ...baseStyle,
          borderBottomWidth: 2,
          borderBottomColor: isSelected ? colors.primary : 'transparent',
          borderRadius: 0,
          paddingHorizontal: spacing.lg,
        };
      case 'pills':
        return {
          ...baseStyle,
          backgroundColor: isSelected ? colors.primary : 'transparent',
          borderRadius: borderRadius.full,
          paddingHorizontal: spacing.lg,
        };
      case 'chip':
        return {
          ...baseStyle,
          flexDirection: 'row' as const,
          paddingVertical: 6,
          borderRadius: borderRadius.pill,
          borderWidth: 1,
          borderColor: isSelected ? chipColor : colors.border,
          backgroundColor: isSelected ? chipColor + '15' : colors.surface,
          gap: 4,
        };
      default:
        return {
          ...baseStyle,
          backgroundColor: isSelected ? colors.surface : 'transparent',
        };
    }
  };

  const renderContent = () => {
    if (children) return children;
    if (!label) return null;
    // Pills fill the selected tab with colors.primary, so its label needs the inverse text
    // color: colors.text matched primary in dark mode (cream on cream) and was invisible.
    const selectedTextColor = variant === 'pills' ? colors.textInverse : colors.text;
    const textColor = variant === 'chip'
      ? (isSelected ? chipColor : colors.textSecondary)
      : (isSelected ? selectedTextColor : colors.textSecondary);
    return (
      <>
        {Icon && <Icon size={14} color={textColor} />}
        <Text style={{ fontSize: typography.fontSize.sm, fontWeight: typography.fontWeight.medium, color: textColor }}>
          {label}
        </Text>
      </>
    );
  };

  return (
    <TouchableOpacity
      style={[getTriggerStyle(), style]}
      onPress={handlePress}
      disabled={disabled}
      activeOpacity={0.7}
      onLayout={(e) => reportPlace?.(value, e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
    >
      {renderContent()}
      {showCheckmark && variant === 'styled' && isSelected && (
        <View style={styles.checkmark}>
          <View style={[styles.checkmarkCircle, { backgroundColor: colors.primary }]}>
            <View style={styles.checkIcon}>
              <View style={[styles.checkmarkLine1, { backgroundColor: colors.background }]} />
              <View style={[styles.checkmarkLine2, { backgroundColor: colors.background }]} />
            </View>
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
};

interface TabsContentProps {
  value: string;
  children: React.ReactNode;
  style?: any;
}

export const TabsContent: React.FC<TabsContentProps> = ({ value, children, style }) => {
  const context = useContext(TabsContext);

  if (!context) {
    throw new Error('TabsContent must be used within Tabs');
  }

  const { value: selectedValue } = context;

  if (selectedValue !== value) {
    return null;
  }

  return (
    <View style={[{ marginTop: spacing.md }, style]}>
      {children}
    </View>
  );
};

// Legacy exports for backward compatibility with styled-tabs
export const StyledTabs = {
  Root: (props: Omit<TabsProps, 'variant'>) => <Tabs {...props} variant="styled" />,
  List: TabsList,
  Trigger: (props: TabsTriggerProps) => <TabsTrigger {...props} showCheckmark />,
  Content: TabsContent,
};

const styles = StyleSheet.create({
  checkmark: {
    position: 'absolute',
    top: -4,
    right: -4,
  },
  checkmarkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkIcon: {
    width: 8,
    height: 6,
    position: 'relative',
  },
  checkmarkLine1: {
    position: 'absolute',
    width: 2,
    height: 6,
    left: 3,
    top: 0,
    transform: [{ rotate: '45deg' }],
  },
  checkmarkLine2: {
    position: 'absolute',
    width: 4,
    height: 2,
    left: 2,
    top: 4,
    transform: [{ rotate: '45deg' }],
  },
});
