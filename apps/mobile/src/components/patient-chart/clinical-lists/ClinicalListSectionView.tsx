// apps/mobile/src/components/patient-chart/clinical-lists/ClinicalListSectionView.tsx
// One list (Problems, Surgeries, Family history, Allergies or Medicines), same rules as the
// web chart: active rows, inactive rows folded away (previous medicines always open), "No
// known allergies" as one tap, and "Add allergy" disabled while that row is active.
import React, { useState } from 'react';
import { addItemLabel } from './listWords';
import { CHART_LIST, shown } from '../../../i18n/words';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { ChevronDown, ChevronRight, Plus, ShieldCheck } from 'lucide-react-native';
import type { KindCopy, ListItemKind, ListItemRow } from '@firstline/shared/clinical';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { useClinicalLists } from './ClinicalListsContext';
import { canToggleActive } from './clinicalListsLogic';
import { ListItemRowView } from './ListItemRowView';

interface Props {
  kind: ListItemKind;
  copy: KindCopy;
  active: ListItemRow[];
  inactive: ListItemRow[];
}

export const ClinicalListSectionView: React.FC<Props> = ({ kind, copy, active, inactive }) => {
  const colors = useThemeColors();
  const vm = useClinicalLists();
  const [showInactive, setShowInactive] = useState(kind === 'medication');
  const addDisabled = kind === 'allergy' && !vm.allergies.canAddAllergy;
  const offerNka = kind === 'allergy' && vm.allergies.canRecordNka;

  const renderRow = (item: ListItemRow) => (
    <ListItemRowView
      key={item.id}
      item={item}
      busy={vm.busyId === item.id}
      canToggle={canToggleActive(item, vm.items)}
      onEdit={vm.startEdit}
      onToggleActive={vm.toggleActive}
      onRemove={vm.askRemove}
    />
  );

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID={`clinical-list-${kind}`}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {shown(copy.title, CHART_LIST)}
          {active.length > 0 ? (
            <Text style={[styles.count, { color: colors.textSecondary }]}>{`  (${active.length})`}</Text>
          ) : null}
        </Text>

        <View style={styles.buttons}>
          {offerNka && (
            <TouchableOpacity
              style={[styles.button, { borderColor: colors.border }]}
              onPress={vm.recordNoKnownAllergies}
              disabled={vm.savingNka}
              accessibilityRole="button"
              accessibilityState={{ disabled: vm.savingNka }}
            >
              <ShieldCheck size={16} color={colors.primary} />
              <Text style={[styles.buttonText, { color: colors.primary }]}>No known allergies</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.button, { borderColor: colors.primary }, addDisabled && styles.disabled]}
            onPress={() => vm.startAdd(kind)}
            disabled={addDisabled}
            accessibilityRole="button"
            accessibilityLabel={addItemLabel(kind)}
            accessibilityState={{ disabled: addDisabled }}
            testID={`add-${kind}`}
          >
            <Plus size={16} color={colors.primary} />
            <Text style={[styles.buttonText, { color: colors.primary }]}>{addItemLabel(kind)}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {addDisabled && (
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          Recorded as no known allergies. Remove that entry or mark it inactive to add an allergy.
        </Text>
      )}

      {active.length === 0 ? (
        <Text style={[styles.empty, { color: colors.textSecondary }]}>{shown(copy.empty, CHART_LIST)}</Text>
      ) : (
        <View style={styles.rows}>{active.map(renderRow)}</View>
      )}

      {inactive.length > 0 && (
        <View style={styles.rows}>
          <TouchableOpacity
            style={styles.inactiveToggle}
            onPress={() => setShowInactive((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showInactive }}
          >
            {showInactive ? (
              <ChevronDown size={16} color={colors.textSecondary} />
            ) : (
              <ChevronRight size={16} color={colors.textSecondary} />
            )}
            <Text style={[styles.inactiveTitle, { color: colors.textSecondary }]}>
              {`${shown(copy.inactiveTitle, CHART_LIST)} (${inactive.length})`}
            </Text>
          </TouchableOpacity>
          {showInactive && inactive.map(renderRow)}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
  },
  count: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.normal,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  buttonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  disabled: {
    opacity: 0.4,
  },
  hint: {
    fontSize: typography.fontSize.base,
  },
  empty: {
    fontSize: typography.fontSize.base,
    fontStyle: 'italic',
  },
  rows: {
    gap: spacing.sm,
  },
  inactiveToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    alignSelf: 'flex-start',
  },
  inactiveTitle: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
});
