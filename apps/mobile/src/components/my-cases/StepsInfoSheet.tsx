// apps/mobile/src/components/my-cases/StepsInfoSheet.tsx
// The (i) sheet on My cases and the Theatre list (Q26): the order of steps for a case, for
// surgeons and planners alike. The words are the web's, from one shared file
// (@firstline/shared/my-cases stepsInfo.ts).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CASE_STEPS, IN_SURGERY_NOTE, STEPS_INFO_DESCRIPTION, STEPS_INFO_TITLE, TIMES_NOTE } from '@firstline/shared/my-cases';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { SYSTEM_MONO_FAMILY } from '../../theme/typography';
import { BodyText, PanelModal } from './parts';

const lh = (n: number) => Math.round(n * 1.25);

export const StepsInfoSheet: React.FC<{ visible: boolean; onClose: () => void }> = ({ visible, onClose }) => {
  const colors = useThemeColors();
  return (
    <PanelModal visible={visible} title={STEPS_INFO_TITLE} subtitle={STEPS_INFO_DESCRIPTION} onClose={onClose} testID="steps-info">
      <View style={styles.list} accessibilityRole="list">
        {CASE_STEPS.map((s, i) => (
          <View key={s.title} style={styles.step}>
            <View style={[styles.num, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSecondary }]}>
              <Text style={[styles.numText, { color: colors.text }]}>{String(i + 1)}</Text>
            </View>
            <View style={styles.stepText}>
              <Text style={[styles.title, { color: colors.text }]}>{s.title}</Text>
              <BodyText>{s.text}</BodyText>
            </View>
          </View>
        ))}
      </View>
      <View style={[styles.notes, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}>
        <BodyText>{IN_SURGERY_NOTE}</BodyText>
        <BodyText>{TIMES_NOTE}</BodyText>
      </View>
    </PanelModal>
  );
};

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  step: { flexDirection: 'row', gap: spacing.md },
  num: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  numText: { fontFamily: SYSTEM_MONO_FAMILY, fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm), fontWeight: typography.fontWeight.semibold },
  stepText: { flex: 1, gap: 2 },
  title: { fontSize: typography.fontSize.md, lineHeight: lh(typography.fontSize.md), fontWeight: typography.fontWeight.semibold },
  notes: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
});
