// apps/mobile/src/components/admin/sections/notifications/CentralNotificationsPanel.tsx
//
// Admin › Notifications › Central: every system notification (new patients, specialty
// assignments, messages, alerts) with the web's filters and paging, as cards (D13). Read from
// the server only (D6). Notifications can name patients: NotificationsView holds the screen
// protection while this list shows (D11, utils/patientNameScreens.ts).

import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Eye, Filter, Globe, RefreshCw, Users, ExternalLink } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import {
  activeFilterCount,
  CENTRAL_NOTIFICATION_CATEGORIES,
  CENTRAL_NOTIFICATION_KINDS,
  CENTRAL_NOTIFICATION_SPECIALTIES,
  categoryWord,
  centralNotificationLabel,
  idFilterProblem,
  noticeTime,
  type CentralNotification,
} from '../../../../utils/admin/notificationsAdmin';
import { openServerLinkOrSay } from '../../../../utils/serverLinks';
import { spacing } from '../../../../utils/theme';
import type { CentralNotificationsViewModel } from '../../../../viewModels/admin/useCentralNotificationsViewModel';
import { EmptyState, LoadingState } from '../../shared';
import { Button } from '../../../ui/Button';
import { ChoiceRow, LoadMore, OnlineProblem, PartCard, partStyles } from './NotificationParts';
import { PersonPicker } from './PersonPicker';

const SPECIALTY_CHOICES = [
  { value: 'all', label: 'All Specialties' },
  ...CENTRAL_NOTIFICATION_SPECIALTIES.map(s => ({ value: s, label: s })),
];

function CentralRow({ n }: { n: CentralNotification }) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const alert = n.type === 'alert';
  // The web leads with its own words for two kinds and the type for the rest; here the type is
  // put in words, and the category badge shows only when the title is something else.
  const label = centralNotificationLabel(n);
  const titled = label !== n.type;
  return (
    <TouchableOpacity
      onPress={() => setOpen(v => !v)}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityHint={open ? 'Shows less' : 'Shows the whole message'}
      style={[partStyles.item, { borderColor: colors.border, backgroundColor: colors.background }]}
    >
      <View style={partStyles.row}>
        <Text style={[partStyles.strong, styles.grow, { color: colors.text }]}>
          {titled ? label : categoryWord(n.type)}
        </Text>
        {titled ? (
          <View style={[styles.badge, { borderColor: alert ? colors.error : colors.border }]}>
            <Text style={[partStyles.small, { color: alert ? colors.error : colors.textSecondary }]}>
              {categoryWord(n.type)}
            </Text>
          </View>
        ) : null}
      </View>
      <Text style={[partStyles.small, { color: colors.textSecondary }]}>{noticeTime(n.createdAt)}</Text>
      <Text style={[partStyles.small, { color: colors.text }]} numberOfLines={open ? undefined : 2}>
        {n.message}
      </Text>
      <View style={[partStyles.row, styles.counts]}>
        <Users size={14} color={colors.textSecondary} />
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>{n.recipientCount} received</Text>
        <Eye size={14} color={colors.textSecondary} />
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>
          {n.readCount} of {n.recipientCount} read
        </Text>
      </View>
      {open && n.patientId ? (
        <Button
          variant="outline"
          size="sm"
          leftIcon={ExternalLink}
          onPress={() => void openServerLinkOrSay(`firstline://dashboard/patient/${n.patientId}`)}
          style={styles.chartButton}
        >
          Open the patient's chart
        </Button>
      ) : null}
    </TouchableOpacity>
  );
}

export function CentralNotificationsPanel({ vm }: { vm: CentralNotificationsViewModel }) {
  const colors = useThemeColors();
  const [showFilters, setShowFilters] = useState(false);
  const [patientText, setPatientText] = useState(vm.filters.patientId ?? '');
  const patientProblem = idFilterProblem(patientText, 'patient');
  const filterCount = activeFilterCount(vm.filters);

  const reset = () => {
    setPatientText('');
    vm.resetFilters();
  };

  return (
    <PartCard
      title="Central notifications"
      icon={Globe}
      note="Every notification the server made: new patients, specialty assignments, messages and alerts."
      right={
        <Button
          variant="ghost"
          size="icon-sm"
          icon={RefreshCw}
          accessibilityLabel="Refresh central notifications"
          onPress={() => void vm.reload()}
        />
      }
    >
      <Button
        variant="outline"
        size="sm"
        leftIcon={Filter}
        onPress={() => setShowFilters(v => !v)}
        style={styles.filterButton}
        accessibilityLabel={showFilters ? 'Hide filters' : 'Show filters'}
      >
        {filterCount > 0 ? `Filters (${filterCount})` : 'Filters'}
      </Button>

      {showFilters ? (
        <View style={styles.filters}>
          <ChoiceRow
            label="Category"
            choices={CENTRAL_NOTIFICATION_CATEGORIES}
            value={vm.filters.type ?? 'all'}
            onChange={v => vm.setFilter('type', v === 'all' ? null : v)}
          />
          <ChoiceRow
            label="Notification type"
            choices={CENTRAL_NOTIFICATION_KINDS}
            value={vm.filters.notificationType ?? 'all'}
            onChange={v => vm.setFilter('notificationType', v === 'all' ? null : v)}
          />
          <ChoiceRow
            label="Clinician specialty"
            choices={SPECIALTY_CHOICES}
            value={vm.filters.specialty ?? 'all'}
            onChange={v => vm.setFilter('specialty', v === 'all' ? null : v)}
          />
          <PersonPicker label="Person who received it" person={vm.person} onChoose={vm.choosePerson} />
          <View>
            <Text style={[partStyles.label, { color: colors.textSecondary }]}>Patient id</Text>
            <View style={partStyles.row}>
              <TextInput
                style={[
                  partStyles.input,
                  styles.grow,
                  { backgroundColor: colors.background, color: colors.text, borderColor: colors.border },
                ]}
                value={patientText}
                onChangeText={setPatientText}
                placeholder="Paste a patient id"
                placeholderTextColor={colors.placeholder}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Patient id"
              />
              <Button
                variant="outline"
                size="sm"
                disabled={!!patientProblem}
                onPress={() => vm.setFilter('patientId', patientText.trim() || null)}
              >
                Apply
              </Button>
            </View>
            {patientProblem ? (
              <Text style={[partStyles.small, { color: colors.error }]}>{patientProblem}</Text>
            ) : null}
          </View>
          <Button variant="ghost" size="sm" onPress={reset} style={styles.filterButton}>
            Reset filters
          </Button>
        </View>
      ) : null}

      {vm.isLoading ? (
        <LoadingState message="Loading notifications..." size="small" />
      ) : vm.error && vm.items.length === 0 ? (
        <OnlineProblem error={vm.error} offline={vm.offline} onRetry={() => void vm.reload()} />
      ) : vm.items.length === 0 ? (
        <EmptyState icon={Globe} title="No notifications found" style={styles.empty} />
      ) : (
        <View style={partStyles.list}>
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>
            {vm.items.length} of {vm.totalCount}
          </Text>
          {vm.items.map(n => (
            <CentralRow key={n.id} n={n} />
          ))}
          {vm.error ? <OnlineProblem error={vm.error} offline={vm.offline} /> : null}
          {vm.hasMore ? <LoadMore loading={vm.isLoadingMore} onPress={() => void vm.loadMore()} /> : null}
        </View>
      )}
    </PartCard>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  badge: {
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  counts: {
    flexWrap: 'wrap',
    marginTop: spacing.xxs,
  },
  chartButton: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
  },
  filterButton: {
    alignSelf: 'flex-start',
  },
  filters: {
    gap: spacing.md,
  },
  empty: {
    flex: 0,
    minHeight: 0,
    paddingVertical: spacing.lg,
  },
});
