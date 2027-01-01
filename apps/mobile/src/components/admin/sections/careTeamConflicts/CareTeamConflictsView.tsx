// apps/mobile/src/components/admin/sections/careTeamConflicts/CareTeamConflictsView.tsx
//
// Care Team Conflicts on the phone (admin parity M6a): the open conflicts, where more than one
// clinician holds the lead of a patient, each as a card (D13) with Resolve. The list reads the
// phone's synced rows, so it shows offline; resolving needs a connection. It names patients,
// so the dashboard holds the screen protection while it is open (D11,
// utils/patientNameScreens.ts).

import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { AlertTriangle, CheckCircle } from 'lucide-react-native';
import type { CareTeamConflictItem } from '@firstline/shared/admin';
import { accountTypeWord } from '@firstline/shared/patient';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { EmptyState, ErrorState, LoadingState } from '../../shared';
import { Button } from '../../../ui/Button';
import {
  conflictDetectedDay,
  conflictPatientName,
  conflictPersonName,
} from '../../../../utils/admin/careTeamConflicts';
import { useCareTeamConflictsViewModel } from '../../../../viewModels/admin/useCareTeamConflictsViewModel';
import { ResolveConflictSheet } from './ResolveConflictSheet';

export default function CareTeamConflictsView() {
  const colors = useThemeColors();
  const vm = useCareTeamConflictsViewModel();
  const [open, setOpen] = useState<CareTeamConflictItem | null>(null);

  if (vm.loading) return <LoadingState message="Loading conflicts..." />;
  if (vm.loadError) return <ErrorState message={vm.loadError} />;

  const close = () => {
    setOpen(null);
    vm.clearError();
  };

  const renderItem = ({ item }: { item: CareTeamConflictItem }) => (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID={`conflict-${item.id}`}
    >
      <View style={styles.cardHeader}>
        <AlertTriangle size={18} color={colors.warningDark} />
        <Text style={[styles.patient, { color: colors.text }]}>{conflictPatientName(item)}</Text>
      </View>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>Conflicting clinicians</Text>
      {item.conflictingUsers.map(person => {
        const details = [person.email, person.accountType ? accountTypeWord(person.accountType) : '']
          .filter(Boolean)
          .join(' - ');
        return (
          <View key={person.id} style={styles.person}>
            <Text style={[styles.body, { color: colors.text }]}>{conflictPersonName(person)}</Text>
            {details ? <Text style={[styles.caption, { color: colors.textSecondary }]}>{details}</Text> : null}
          </View>
        );
      })}
      <View style={styles.cardFooter}>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {conflictDetectedDay(item.createdAt) ? `Detected ${conflictDetectedDay(item.createdAt)}` : ''}
        </Text>
        <Button
          variant="outline"
          size="sm"
          onPress={() => setOpen(item)}
          accessibilityLabel={`Resolve conflict for ${conflictPatientName(item)}`}
        >
          Resolve
        </Button>
      </View>
    </View>
  );

  return (
    <View style={styles.container} testID="admin-care-team-conflicts">
      {vm.items.length > 0 ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {vm.items.length === 1 ? '1 open conflict' : `${vm.items.length} open conflicts`}. Each patient
          keeps one lead clinician; pick who keeps it.
        </Text>
      ) : null}
      <FlashList
        data={vm.items}
        renderItem={renderItem}
        keyExtractor={item => item.id}
        scrollEnabled={false}
        ListEmptyComponent={
          <EmptyState icon={CheckCircle} title="No unresolved care team conflicts." style={styles.empty} />
        }
      />
      <ResolveConflictSheet
        conflict={open}
        resolving={!!open && vm.resolvingId === open.id}
        error={vm.error}
        onClose={close}
        onResolve={(winner, notes) => (open ? vm.resolve(open.id, winner, notes) : Promise.resolve(false))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, gap: spacing.md },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  patient: { ...typeStyles.cardTitle, flex: 1 },
  person: { paddingVertical: 2 },
  body: { ...typeStyles.body },
  caption: { ...typeStyles.caption },
  empty: { paddingVertical: spacing.lg },
});
