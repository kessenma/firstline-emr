// apps/mobile/src/components/admin/shared/SettingsParts.tsx
//
// Small pieces the Organization Profile and Server Setup sections share on the phone (admin
// parity M6c): a card with a title and caption, a list of radio rows (the web's RadioGroup),
// and the one-line note a save leaves under its card. The switch row is in
// SettingsSwitchRow.tsx (it loads reanimated).

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../utils/theme';
import { typeStyles } from '../../../theme/typography';

export function SettingsCard({
  title,
  caption,
  children,
  testID,
}: {
  title: string;
  caption?: string;
  children?: React.ReactNode;
  testID?: string;
}) {
  const colors = useThemeColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={testID}>
      <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {caption ? <Text style={[styles.caption, { color: colors.textSecondary }]}>{caption}</Text> : null}
      {children}
    </View>
  );
}

export interface RadioChoice<T extends string> {
  value: T;
  label: string;
  help?: string;
  /** Marks the default choice, as the web does. */
  isDefault?: boolean;
}

export function RadioRows<T extends string>({
  choices,
  value,
  locked,
  onChoose,
  groupLabel,
  testIDPrefix,
}: {
  choices: readonly RadioChoice<T>[];
  value: T;
  locked: boolean;
  onChoose: (value: T) => void;
  groupLabel: string;
  testIDPrefix: string;
}) {
  const colors = useThemeColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={groupLabel} style={styles.choices}>
      {choices.map(choice => {
        const on = choice.value === value;
        return (
          <Pressable
            key={choice.value}
            onPress={() => {
              if (!locked && !on) onChoose(choice.value);
            }}
            disabled={locked}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: locked }}
            accessibilityLabel={choice.label}
            testID={`${testIDPrefix}-${choice.value}`}
            style={[
              styles.choice,
              { borderColor: on ? colors.primary : colors.border },
              on && { backgroundColor: colors.primary + '12' },
              locked && styles.dim,
            ]}
          >
            <View style={[styles.radio, { borderColor: on ? colors.primary : colors.borderStrong }]}>
              {on ? <Check size={14} color={colors.primary} /> : null}
            </View>
            <View style={styles.flex}>
              <Text style={[styles.bodyStrong, { color: colors.text }]}>
                {choice.label}
                {choice.isDefault ? (
                  <Text style={[styles.caption, { color: colors.textSecondary }]}>{'  Default'}</Text>
                ) : null}
              </Text>
              {choice.help ? (
                <Text style={[styles.caption, { color: colors.textSecondary }]}>{choice.help}</Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** What the last save of a card did, or why it failed. */
export function CardNote({ note, testID }: { note: { kind: 'saved' | 'error'; text: string } | null; testID?: string }) {
  const colors = useThemeColors();
  if (!note) return null;
  return (
    <Text
      style={[styles.caption, { color: note.kind === 'error' ? colors.error : colors.textSecondary }]}
      accessibilityRole={note.kind === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      {note.text}
    </Text>
  );
}

export const partStyles = StyleSheet.create({
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, gap: spacing.md },
  center: { padding: spacing.lg, alignItems: 'center' },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  code: { ...typeStyles.code },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  start: { alignSelf: 'flex-start' },
  flex: { flex: 1 },
});

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  cardTitle: { ...typeStyles.cardTitle },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  choices: { gap: spacing.sm },
  choice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  dim: { opacity: 0.6 },
  flex: { flex: 1 },
});
