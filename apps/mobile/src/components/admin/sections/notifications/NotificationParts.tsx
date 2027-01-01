// apps/mobile/src/components/admin/sections/notifications/NotificationParts.tsx
//
// Small pieces the Notifications parts share: a titled card, a row of choices, the line a
// server list shows when it couldn't be read (with "no connection" said plainly, D6), "Load
// more", and a count tile.

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AlertCircle, WifiOff, type LucideIcon } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { errorBoxColors } from '../../../../utils/statusBox';

export function PartCard({
  title,
  icon: Icon,
  note,
  right,
  children,
}: {
  title: string;
  icon: LucideIcon;
  note?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.cardHeader}>
        <Icon size={18} color={colors.primary} />
        <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
          {title}
        </Text>
        {right}
      </View>
      {note ? <Text style={[styles.note, { color: colors.textSecondary }]}>{note}</Text> : null}
      {children}
    </View>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
}

/** One choice of several, as a row of chips that scrolls sideways when it doesn't fit. */
export function ChoiceRow<T extends string>({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.choiceBlock}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.choiceScroll}>
        {choices.map(choice => {
          const selected = choice.value === value;
          return (
            <TouchableOpacity
              key={choice.value}
              onPress={() => onChange(choice.value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label}: ${choice.label}`}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? colors.primary : colors.background,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: selected ? colors.textInverse : colors.text }]}>
                {choice.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** What a server list shows instead of rows when the read failed. */
export function OnlineProblem({
  error,
  offline,
  onRetry,
}: {
  error: string;
  offline: boolean;
  onRetry?: () => void;
}) {
  const colors = useThemeColors();
  // The error's own 10% tint with its text colour: readable in dark mode too (M7).
  const box = errorBoxColors(colors);
  const Icon = offline ? WifiOff : AlertCircle;
  return (
    <View
      style={[styles.problem, { backgroundColor: box.background, borderColor: box.border }]}
      accessibilityRole="alert"
      testID="online-problem"
    >
      <View style={styles.problemRow}>
        <Icon size={16} color={box.icon} />
        <Text style={[styles.problemText, { color: box.text }]} testID="online-problem-text">
          {offline ? `No connection. ${error}` : error}
        </Text>
      </View>
      {offline ? (
        <Text style={[styles.problemNote, { color: box.note }]} testID="online-problem-note">
          This list is read from the server and is not kept on the phone.
        </Text>
      ) : null}
      {onRetry ? (
        <Button variant="outline" size="sm" onPress={onRetry} style={styles.problemButton}>
          Try again
        </Button>
      ) : null}
    </View>
  );
}

export function LoadMore({ loading, onPress }: { loading: boolean; onPress: () => void }) {
  return (
    <Button variant="outline" size="sm" loading={loading} onPress={onPress} style={styles.loadMore}>
      {loading ? 'Loading…' : 'Load more'}
    </Button>
  );
}

export function StatTile({ label, value }: { label: string; value: number | string }) {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.tile, { backgroundColor: colors.background, borderColor: colors.border }]}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Text style={[styles.tileValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.tileLabel, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

export function StatGrid({ children }: { children: React.ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

/** "Name: value" on one line, wrapping when long. */
export function Field({ label, value }: { label: string; value: React.ReactNode }) {
  const colors = useThemeColors();
  return (
    <Text style={[styles.field, { color: colors.text }]}>
      <Text style={{ color: colors.textSecondary }}>{label}: </Text>
      {value}
    </Text>
  );
}

export const partStyles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.fontSize.base,
    minHeight: 44,
  },
  label: {
    ...typeStyles.label,
    marginBottom: spacing.xs,
  },
  body: typeStyles.body,
  strong: typeStyles.bodyStrong,
  small: typeStyles.caption,
  smallStrong: typeStyles.label,
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  item: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  list: {
    gap: spacing.sm,
  },
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.base,
    marginHorizontal: spacing.base,
    marginBottom: spacing.base,
    gap: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardTitle: {
    ...typeStyles.cardTitle,
    flex: 1,
  },
  note: typeStyles.caption,
  label: {
    ...typeStyles.label,
    marginBottom: spacing.xs,
  },
  choiceBlock: {
    gap: spacing.xxs,
  },
  // A sideways ScrollView in a column grows to fill it unless told not to (mobile-verify).
  choiceScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  chip: {
    borderWidth: 1,
    borderRadius: borderRadius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginRight: spacing.sm,
    minHeight: 36,
    justifyContent: 'center',
  },
  chipText: typeStyles.label,
  problem: {
    borderRadius: borderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    gap: spacing.sm,
  },
  problemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  problemText: {
    ...typeStyles.body,
    flex: 1,
  },
  problemNote: typeStyles.caption,
  problemButton: {
    alignSelf: 'flex-start',
  },
  loadMore: {
    alignSelf: 'center',
    marginTop: spacing.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tile: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    minWidth: 96,
    flexGrow: 1,
    flexBasis: '30%',
  },
  tileValue: typeStyles.value,
  tileLabel: typeStyles.caption,
  field: typeStyles.caption,
});
