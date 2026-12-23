// apps/mobile/src/components/patient-chart/clinical-lists/ClinicalListsView.tsx
// "History, Allergies & Medicines": the five clinical lists in the web chart's order, read from
// the phone's local copy. Must sit inside ClinicalListsProvider, next to ListItemFormSheet.
import React from 'react';
import { shown } from '../../../i18n/words';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { Skeleton } from '../../ui/Skeleton';
import { useClinicalLists } from './ClinicalListsContext';
import { ClinicalListSectionView } from './ClinicalListSectionView';

export const CLINICAL_LISTS_TITLE = 'History, Allergies & Medicines';

interface Props {
  /** Show the block's own heading (off when a sheet header already says it). */
  showTitle?: boolean;
}

export const ClinicalListsView: React.FC<Props> = ({ showTitle = true }) => {
  const colors = useThemeColors();
  const vm = useClinicalLists();

  const title = showTitle ? (
    <Text style={[styles.blockTitle, { color: colors.text }]} accessibilityRole="header">
      {shown(CLINICAL_LISTS_TITLE)}
      </Text>
  ) : null;

  if (vm.error) {
    // No empty lists when reading failed: an empty allergy list would read as "none".
    return (
      <View style={styles.container}>
        {title}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.errorText, { color: colors.error }]}>
            {`Couldn't show the lists: ${vm.error}`}
          </Text>
          {vm.refresh && (
            <TouchableOpacity
              style={[styles.retry, { borderColor: colors.border }]}
              onPress={() => void vm.refresh?.()}
              accessibilityRole="button"
            >
              <Text style={[styles.retryText, { color: colors.primary }]}>Try again</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  if (vm.loading) {
    return (
      <View style={styles.container} accessibilityLabel="Loading history, allergies and medicines">
        {title}
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Skeleton width="40%" height={18} borderRadius={4} />
            <Skeleton width="90%" height={14} borderRadius={4} style={{ marginTop: spacing.sm }} />
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.container} testID="clinical-lists">
      {title}
      {vm.sections.map((s) => (
        <ClinicalListSectionView
          key={s.kind}
          kind={s.kind}
          copy={s.copy}
          active={s.active}
          inactive={s.inactive}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  blockTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
    paddingHorizontal: spacing.xs,
    marginTop: spacing.lg,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  errorText: {
    fontSize: typography.fontSize.base,
  },
  retry: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  retryText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
});
