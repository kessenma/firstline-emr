// apps/mobile/src/components/anesthesia-settings/parts.tsx
// The small pieces of the phone's Anesthesia settings page: a block with its title, and a
// bordered note. Text comes in the phone's type roles and grows with the person's text size;
// nothing here is fixed to the screen. Greyscale in both themes: no colour carries a meaning.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../utils/theme';
import { Text } from '../ui/Text';

/** One block of the page: a title, an optional line under it, then what it holds. */
export const Block: React.FC<{ title: string; description?: string | null; testID?: string; children?: React.ReactNode }> = ({
  title,
  description,
  testID,
  children,
}) => {
  const colors = useThemeColors();
  return (
    <View style={[styles.block, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={testID}>
      <Text role="sectionTitle" accessibilityRole="header">
        {title}
      </Text>
      {description ? (
        <Text role="reading" color="secondary">
          {description}
        </Text>
      ) : null}
      {children}
    </View>
  );
};

/** A sentence the person should not miss: why the page is read-only, what the server said. */
export const Note: React.FC<{ children: React.ReactNode; alert?: boolean; testID?: string }> = ({ children, alert = false, testID }) => {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.note, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSecondary }]}
      accessibilityRole={alert ? 'alert' : 'text'}
      accessibilityLiveRegion={alert ? 'polite' : 'none'}
      testID={testID}
    >
      {typeof children === 'string' ? <Text role="reading">{children}</Text> : children}
    </View>
  );
};

/** A thin line between two parts of a block. */
export const Rule: React.FC = () => {
  const colors = useThemeColors();
  return <View style={[styles.rule, { backgroundColor: colors.border }]} />;
};

const styles = StyleSheet.create({
  block: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  note: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
  },
});
