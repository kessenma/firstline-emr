// apps/mobile/src/components/patient-chart/visits/VisitsView.tsx
// "Visits": the patient's visits newest first with their vitals, lab results and notes, read
// from the phone's local copy (works offline), and "Add vitals" (Q80: the phone adds vitals,
// not labs). Must sit inside VisitsProvider, next to VitalsFormSheet.
import React, { useState } from 'react';
import { shown } from '../../../i18n/words';
import { View, Text, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { Plus, Undo2 } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { Skeleton } from '../../ui/Skeleton';
import { useVisits } from './VisitsContext';
import { VisitCard } from './VisitCard';
import { formatObservationValue } from './visitsLogic';
import { formatDay } from './useVisitsViewModel';
import { Button } from '../../ui/Button';

export const VISITS_TITLE = 'Visits';

interface Props {
  /** Show the block's own heading (off when a sheet header already says it). */
  showTitle?: boolean;
}

export const VisitsView: React.FC<Props> = ({ showTitle = true }) => {
  const colors = useThemeColors();
  const vm = useVisits();
  // The newest visit starts open, so its vitals show without a tap.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (id: string, index: number) => toggled[id] ?? index === 0;

  const header = (
    <View style={styles.headerRow}>
      {showTitle ? (
        <Text style={[styles.blockTitle, { color: colors.text }]} accessibilityRole="header">
          {shown(VISITS_TITLE)}
        </Text>
      ) : (
        <View />
      )}
      {!vm.error && !vm.loading && (
        <Button
          variant="outline"
          leftIcon={Plus}
          onPress={() => vm.startAdd(null)}
          style={styles.button}
          testID="add-vitals"
        >
          Add vitals
        </Button>
      )}
    </View>
  );

  if (vm.error) {
    return (
      <View style={styles.container}>
        {header}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.errorText, { color: colors.error }]}>{`Couldn't show the visits: ${vm.error}`}</Text>
          {vm.refresh && (
            <Button variant="outline" onPress={() => void vm.refresh?.()} style={styles.retry}>
              Try again
            </Button>
          )}
        </View>
      </View>
    );
  }

  if (vm.loading) {
    return (
      <View style={styles.container} accessibilityLabel="Loading visits">
        {header}
        {[0, 1].map((i) => (
          <View key={i} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Skeleton width="50%" height={18} borderRadius={4} />
            <Skeleton width="85%" height={14} borderRadius={4} style={{ marginTop: spacing.sm }} />
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.container} testID="visits">
      {header}
      {[
        { undo: vm.visitUndo, prefix: 'visit' },
        { undo: vm.readingUndo, prefix: 'reading' },
      ].flatMap(({ undo, prefix }) =>
        undo.items.map(({ entry, offer }) => (
          <View
            key={`${prefix}-${entry.id}`}
            style={[styles.undoBar, { backgroundColor: colors.surfaceTertiary, borderColor: colors.border }]}
            accessibilityLiveRegion="polite"
            testID={`${prefix}-undo-${entry.id}`}
          >
            <Text style={[styles.undoText, { color: colors.text }]}>{offer.text}</Text>
            {offer.kind === 'undo' && (
              <Button
                variant="outline"
                leftIcon={Undo2}
                onPress={async () => {
                  const msg = await undo.undo(entry.id);
                  if (msg) Alert.alert("Couldn't undo", msg);
                  else void vm.refresh?.();
                }}
                style={styles.button}
                accessibilityLabel={`Undo removing ${entry.label}`}
                testID={`${prefix}-undo`}
              >
                Undo
              </Button>
            )}
            {offer.kind === 'restoring' && <ActivityIndicator size="small" color={colors.primary} />}
          </View>
        )),
      )}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {vm.visits.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textSecondary }]}>
            No visits yet. Vitals you add start today's visit.
          </Text>
        ) : (
          vm.visits.map((v, i) => (
            <VisitCard
              key={v.encounter.id}
              visit={v}
              expanded={isOpen(v.encounter.id, i)}
              onToggle={() => setToggled((t) => ({ ...t, [v.encounter.id]: !isOpen(v.encounter.id, i) }))}
              unitSystem={vm.unitSystem}
              notesById={vm.notesById}
              busyId={vm.busyId}
              onAddVitals={vm.startAdd}
              onEditVital={vm.startEdit}
              onRemoveVital={vm.askRemove}
              onRemoveVisit={vm.askRemoveVisit}
            />
          ))
        )}
      </View>

      {vm.unlinked.length > 0 && (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
            Results without a visit
          </Text>
          {vm.unlinked.map((o) => (
            <View key={o.id} style={styles.unlinkedRow}>
              <Text style={[styles.unlinkedLabel, { color: colors.textSecondary }]}>
                {`${shown(o.text)} · ${formatDay(o.effectiveAt)}`}
              </Text>
              <Text style={[styles.unlinkedValue, { color: colors.text }]}>{formatObservationValue(o, vm.unitSystem)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xs,
  },
  blockTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
  },
  // The shared Button, kept inside the row at the largest text sizes (the label wraps).
  button: {
    maxWidth: '100%',
  },
  empty: {
    fontSize: typography.fontSize.base,
    fontStyle: 'italic',
  },
  errorText: {
    fontSize: typography.fontSize.base,
  },
  retry: {
    alignSelf: 'flex-start',
  },
  unlinkedRow: {
    gap: 2,
  },
  undoBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  undoText: {
    flex: 1,
    minWidth: 180,
    fontSize: typography.fontSize.base,
  },
  unlinkedLabel: {
    fontSize: typography.fontSize.sm,
  },
  unlinkedValue: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
});
