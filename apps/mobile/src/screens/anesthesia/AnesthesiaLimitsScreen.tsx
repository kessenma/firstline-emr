// apps/mobile/src/screens/anesthesia/AnesthesiaLimitsScreen.tsx
// "Local anesthetic limits": which table the organization's limit check uses, its numbers and
// where they come from (plan D22). Read-only here: an admin chooses the table for everyone,
// in the admin dashboard under Beta features. No table chosen means the check is off.
import React from 'react';
import { turnsWithDirection } from '../../i18n/neverMirrors';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useLimitSettings } from '../../hooks/useAnesthesiaLimits';
import { limitSourceLines, pickedLine } from '../../utils/anesthesia/limitChoice';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { CHECK_NOT_ADVICE, LIMITS_DIFFER, rowText } from '@firstline/shared/anesthesia';
import { AnesthesiaScreen, useHideTabBar } from './anesthesiaScreen';

const LimitsBody: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const colors = useThemeColors();
  const { table, choice, loading } = useLimitSettings();
  const picked = pickedLine(choice);
  const box = [styles.box, { backgroundColor: colors.surface, borderColor: colors.border }];

  return (
    <>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft size={28} color={colors.text} style={turnsWithDirection()} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Local anesthetic limits</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="anesthesia-limits-screen">
        {loading ? null : table ? (
          <View style={box} testID="anesthesia-limits-in-use">
            <Text style={[styles.heading, { color: colors.text }]}>{`Table in use: ${table.name}`}</Text>
            {table.rows.flatMap(rowText).map((line) => (
              <Text key={line} style={[styles.number, { color: colors.text }]}>{line}</Text>
            ))}
            {limitSourceLines(choice, table).map((line) => (
              <Text key={line} style={[styles.small, { color: colors.textSecondary }]} selectable>{line}</Text>
            ))}
            {table.notes.map((note) => (
              <Text key={note} style={[styles.small, { color: colors.textSecondary }]}>{note}</Text>
            ))}
            {picked ? <Text style={[styles.small, { color: colors.textSecondary }]}>{picked}</Text> : null}
          </View>
        ) : (
          <View style={box} testID="anesthesia-limits-off">
            <Text style={[styles.heading, { color: colors.text }]}>The limit check is off</Text>
            <Text style={[styles.text, { color: colors.text }]}>
              No table is chosen for your organization, so no dose is compared with a limit.
            </Text>
            {picked ? <Text style={[styles.small, { color: colors.textSecondary }]}>{picked}</Text> : null}
          </View>
        )}
        <Text style={[styles.text, { color: colors.text }]}>
          An admin chooses the table for everyone: Admin dashboard, Beta features, under the anesthesia record.
        </Text>
        <Text style={[styles.text, { color: colors.textSecondary }]}>{LIMITS_DIFFER}</Text>
        <Text style={[styles.text, { color: colors.textSecondary }]}>{CHECK_NOT_ADVICE}</Text>
      </ScrollView>
    </>
  );
};

export default function AnesthesiaLimitsScreen() {
  const navigation = useNavigation();
  useHideTabBar();
  const back = () => navigation.goBack();
  return <AnesthesiaScreen onBack={back}>{() => <LimitsBody onBack={back} />}</AnesthesiaScreen>;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: typography.fontSize.xl,
    lineHeight: Math.round(typography.fontSize.xl * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.huge,
  },
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 2,
  },
  heading: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
    marginBottom: spacing.xs,
  },
  number: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontVariant: ['tabular-nums'],
  },
  text: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  small: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    marginTop: 2,
  },
});
