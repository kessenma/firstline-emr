// apps/mobile/src/components/my-cases/MedGemmaButton.tsx
// A MedGemma button while no local model is set up (Q39, docs/features/medgemma): greyed out,
// with one short line and a link to the docs page on what it does and what computer it needs.
// The words and the address are the web's (@firstline/shared/medgemma).
import React from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { MEDGEMMA_NEEDED_LINE, medgemmaDocsUrl } from '@firstline/shared/medgemma';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';

const lh = (n: number) => Math.round(n * 1.25);

export const MedGemmaButton: React.FC<{ label: string; testID?: string }> = ({ label, testID }) => {
  const colors = useThemeColors();
  return (
    <View style={styles.wrap} testID={testID}>
      <View
        style={[styles.button, { borderColor: colors.borderDark, backgroundColor: colors.surfaceTertiary }]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: true }}
        accessibilityHint={MEDGEMMA_NEEDED_LINE}
      >
        <Sparkles size={16} color={colors.textTertiary} />
        <Text style={[styles.label, { color: colors.textTertiary }]}>{label}</Text>
      </View>
      <View style={styles.line}>
        <Text style={[styles.small, { color: colors.textSecondary }]}>{`${MEDGEMMA_NEEDED_LINE} · `}</Text>
        <TouchableOpacity onPress={() => void Linking.openURL(medgemmaDocsUrl()).catch(() => undefined)} accessibilityRole="link" accessibilityLabel="What MedGemma does">
          <Text style={[styles.small, styles.link, { color: colors.text }]}>What it does</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 4, alignItems: 'flex-start' },
  button: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderWidth: 1, borderRadius: borderRadius.md, paddingHorizontal: spacing.md, minHeight: 40 },
  label: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.semibold },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  small: { fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm) },
  link: { textDecorationLine: 'underline', fontWeight: typography.fontWeight.semibold },
});
