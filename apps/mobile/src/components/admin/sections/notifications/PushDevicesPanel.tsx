// apps/mobile/src/components/admin/sections/notifications/PushDevicesPanel.tsx
//
// Admin › Notifications › Devices: the phones registered for push, as cards with the web's
// counts, search and filters, and its actions: send a test, turn off, turn back on, delete
// (asks first, D10). The push token itself is not shown (nor on the web). Online only (D6).

import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { BellRing, Filter, Power, RefreshCw, RotateCcw, Smartphone, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import {
  activeFilterCount,
  deviceOwner,
  environmentLabel,
  noticeTime,
  platformLabel,
  type PushDevice,
  type PushDeviceFilters,
} from '../../../../utils/admin/notificationsAdmin';
import { spacing } from '../../../../utils/theme';
import type { PushDevicesViewModel } from '../../../../viewModels/admin/usePushDevicesViewModel';
import { ConfirmDialog, EmptyState, LoadingState } from '../../shared';
import { Button } from '../../../ui/Button';
import { ChoiceRow, Field, OnlineProblem, PartCard, StatGrid, StatTile, partStyles } from './NotificationParts';

const PLATFORMS: { value: PushDeviceFilters['platform']; label: string }[] = [
  { value: 'all', label: 'All Platforms' },
  { value: 'ios', label: 'iOS' },
  { value: 'android', label: 'Android' },
];
const STATUSES: { value: PushDeviceFilters['status']; label: string }[] = [
  { value: 'all', label: 'All Statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];
const ENVIRONMENTS: { value: PushDeviceFilters['environment']; label: string }[] = [
  { value: 'all', label: 'All Environments' },
  { value: 'prod', label: 'Production' },
  { value: 'dev', label: 'Development' },
];

function DeviceCard({
  d,
  vm,
  onDelete,
}: {
  d: PushDevice;
  vm: PushDevicesViewModel;
  onDelete: (d: PushDevice) => void;
}) {
  const colors = useThemeColors();
  const busy = vm.busyId === d.id;
  const result = vm.lastResult?.deviceId === d.id ? vm.lastResult : null;
  const model = [d.deviceModel, d.appVersion ? `app ${d.appVersion}${d.buildNumber ? ` (${d.buildNumber})` : ''}` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[partStyles.item, { borderColor: colors.border, backgroundColor: colors.background }]}>
      <View style={partStyles.row}>
        <Smartphone size={16} color={colors.textSecondary} />
        <Text style={[partStyles.strong, styles.grow, { color: colors.text }]} numberOfLines={1}>
          {deviceOwner(d)}
        </Text>
        <Text style={[partStyles.smallStrong, { color: d.isActive ? colors.success : colors.textSecondary }]}>
          {d.isActive ? 'Active' : 'Inactive'}
        </Text>
      </View>
      {d.userEmail && d.userEmail !== deviceOwner(d) ? (
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>{d.userEmail}</Text>
      ) : null}
      <Field label="Platform" value={`${platformLabel(d.platform)}, ${environmentLabel(d.environment)}`} />
      {model ? <Field label="Device" value={model} /> : null}
      <Field label="Last seen" value={noticeTime(d.lastSeenAt)} />
      <View style={[partStyles.row, styles.actions]}>
        {d.isActive ? (
          <>
            <Button
              variant="outline"
              size="sm"
              leftIcon={BellRing}
              loading={busy && vm.busyAction === 'test'}
              disabled={busy}
              onPress={() => void vm.run(d.id, 'test')}
            >
              Send a test
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={Power}
              loading={busy && vm.busyAction === 'deactivate'}
              disabled={busy}
              onPress={() => void vm.run(d.id, 'deactivate')}>
              Turn off
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            leftIcon={RotateCcw}
            loading={busy && vm.busyAction === 'reactivate'}
            disabled={busy}
            onPress={() => void vm.run(d.id, 'reactivate')}>
            Turn back on
          </Button>
        )}
        <Button
          variant="destructive-quiet"
          size="icon-sm"
          icon={Trash2}
          accessibilityLabel={`Delete the device of ${deviceOwner(d)}`}
          disabled={busy}
          onPress={() => onDelete(d)}
        />
      </View>
      {result ? (
        <Text
          style={[partStyles.small, { color: result.ok ? colors.success : colors.error }]}
          accessibilityLiveRegion="polite"
        >
          {result.text}
        </Text>
      ) : null}
    </View>
  );
}

export function PushDevicesPanel({ vm }: { vm: PushDevicesViewModel }) {
  const colors = useThemeColors();
  const [showFilters, setShowFilters] = useState(false);
  const [deleting, setDeleting] = useState<PushDevice | null>(null);
  const filterCount = activeFilterCount(vm.filters);
  // The answer about a device no longer listed (deleted) shows above the list.
  const listResult =
    vm.lastResult && !vm.devices.some(d => d.id === vm.lastResult?.deviceId) ? vm.lastResult : null;

  return (
    <PartCard
      title="Push devices"
      icon={Smartphone}
      note="The phones registered for push notifications."
      right={
        <Button
          variant="ghost"
          size="icon-sm"
          icon={RefreshCw}
          accessibilityLabel="Refresh push devices"
          loading={vm.isLoading}
          onPress={() => void vm.reload()}
        />
      }
    >
      {vm.stats ? (
        <StatGrid>
          <StatTile label="Devices" value={vm.stats.totalDevices} />
          <StatTile label="Active" value={vm.stats.activeDevices} />
          <StatTile label="Inactive" value={vm.stats.inactiveDevices} />
          <StatTile label="iOS" value={vm.stats.iosDevices} />
          <StatTile label="Android" value={vm.stats.androidDevices} />
          <StatTile label="Production" value={vm.stats.prodEnvironment} />
          <StatTile label="Development" value={vm.stats.devEnvironment} />
        </StatGrid>
      ) : null}

      <TextInput
        style={[partStyles.input, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
        value={vm.filters.search}
        onChangeText={v => vm.setFilter('search', v)}
        placeholder="Person, email, device..."
        placeholderTextColor={colors.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Search devices"
      />
      <Button
        variant="outline"
        size="sm"
        leftIcon={Filter}
        onPress={() => setShowFilters(v => !v)}
        style={styles.filterButton}
        accessibilityLabel={showFilters ? 'Hide filters' : 'Show filters'}
      >
        {filterCount > (vm.filters.search.trim() ? 1 : 0)
          ? `Filters (${filterCount - (vm.filters.search.trim() ? 1 : 0)})`
          : 'Filters'}
      </Button>
      {showFilters ? (
        <View style={styles.filters}>
          <ChoiceRow label="Platform" choices={PLATFORMS} value={vm.filters.platform} onChange={v => vm.setFilter('platform', v)} />
          <ChoiceRow label="Status" choices={STATUSES} value={vm.filters.status} onChange={v => vm.setFilter('status', v)} />
          <ChoiceRow
            label="Environment"
            choices={ENVIRONMENTS}
            value={vm.filters.environment}
            onChange={v => vm.setFilter('environment', v)}
          />
          <Button variant="ghost" size="sm" onPress={vm.resetFilters} style={styles.filterButton}>
            Reset filters
          </Button>
        </View>
      ) : null}

      {vm.isLoading && vm.devices.length === 0 ? (
        <LoadingState message="Loading devices..." size="small" />
      ) : vm.error && vm.devices.length === 0 ? (
        <OnlineProblem error={vm.error} offline={vm.offline} onRetry={() => void vm.reload()} />
      ) : vm.shown.length === 0 ? (
        <EmptyState
          icon={Smartphone}
          title={vm.devices.length === 0 ? 'No devices registered' : 'No devices match the filters'}
          style={styles.empty}
        />
      ) : (
        <View style={partStyles.list}>
          {vm.error ? <OnlineProblem error={vm.error} offline={vm.offline} /> : null}
          {listResult ? (
            <Text
              style={[partStyles.small, { color: listResult.ok ? colors.success : colors.error }]}
              accessibilityLiveRegion="polite"
            >
              {listResult.text}
            </Text>
          ) : null}
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>
            {vm.shown.length} of {vm.devices.length}
          </Text>
          {vm.shown.map(d => (
            <DeviceCard key={d.id} d={d} vm={vm} onDelete={setDeleting} />
          ))}
        </View>
      )}

      <ConfirmDialog
        visible={deleting !== null}
        title="Delete this device?"
        message={
          deleting
            ? `The device of ${deviceOwner(deleting)} is removed for good and gets no push notifications. It registers again the next time the app signs in on it.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="danger"
        loading={deleting !== null && vm.busyId === deleting.id}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const d = deleting;
          setDeleting(null);
          if (d) void vm.run(d.id, 'delete');
        }}
      />
    </PartCard>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  actions: {
    flexWrap: 'wrap',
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
