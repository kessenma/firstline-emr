// apps/mobile/src/components/admin/sections/powerSyncService/ProcessedQueuePanel.tsx
//
// Admin › PowerSync › Processed, read-only: the changes the server has taken in (GET
// /api/powersync/processed-queue), 20 at a time, with the web's table and operation filters,
// as cards (D13). Read from the server only; says so when there is no connection (D6). There
// is no pending queue to show (admin-api-fixes D3).

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ListChecks, RefreshCw } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing } from '../../../../utils/theme';
import {
  agoLabel,
  PROCESSED_OPERATIONS,
  processedChangeLines,
  type ProcessedItem,
} from '../../../../utils/admin/powerSyncAdmin';
import type { ProcessedQueueViewModel } from '../../../../viewModels/admin/usePowerSyncViewModel';
import { Button } from '../../../ui/Button';
import { EmptyState, LoadingState } from '../../shared';
import { ChoiceRow, LoadMore, OnlineProblem, PartCard, partStyles, StatGrid, StatTile } from '../notifications/NotificationParts';

function ProcessedRow({ item }: { item: ProcessedItem }) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const lines = processedChangeLines(item.data);
  const who = item.userName || item.userEmail || item.userId || 'Unknown person';
  return (
    <TouchableOpacity
      onPress={() => setOpen(o => !o)}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityHint={open ? 'Hides what changed' : 'Shows what changed'}
      style={[partStyles.item, { borderColor: colors.border, backgroundColor: colors.background }]}
    >
      <View style={partStyles.row}>
        <Text style={[partStyles.smallStrong, { color: colors.text }]}>{item.operation.toUpperCase()}</Text>
        <Text style={[partStyles.small, styles.grow, { color: colors.textSecondary }]} numberOfLines={1}>
          {item.tableName}
        </Text>
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>
          {item.source === 'mobile' ? 'From a phone' : 'From the web'}
        </Text>
      </View>
      <Text style={[partStyles.strong, { color: colors.text }]} numberOfLines={1}>
        {who}
      </Text>
      <Text style={[partStyles.small, { color: colors.textSecondary }]}>
        {item.syncedAt ? `${agoLabel(item.syncedAt)} · ${new Date(item.syncedAt).toLocaleString()}` : 'Time unknown'}
      </Text>
      {open ? (
        <View style={styles.changes}>
          {lines.map((line, i) => (
            <Text key={i} style={[partStyles.small, { color: colors.text }]}>
              {line}
            </Text>
          ))}
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>{`Record ${item.recordId}`}</Text>
        </View>
      ) : (
        <Text style={[partStyles.small, { color: colors.textSecondary }]} numberOfLines={1}>
          {lines[0]}
        </Text>
      )}
    </TouchableOpacity>
  );
}

export function ProcessedQueuePanel({ vm }: { vm: ProcessedQueueViewModel }) {
  const colors = useThemeColors();
  const tableChoices = [
    { value: 'all', label: 'All tables' },
    ...vm.tables.map(t => ({ value: t, label: t })),
    // A picked table stays a choice even before its rows are seen again.
    ...(vm.filters.table !== 'all' && !vm.tables.includes(vm.filters.table)
      ? [{ value: vm.filters.table, label: vm.filters.table }]
      : []),
  ];
  const operationChoices = PROCESSED_OPERATIONS.map(op => ({
    value: op,
    label: op === 'all' ? 'All operations' : op.toUpperCase(),
  }));
  const filtered = vm.filters.table !== 'all' || vm.filters.operation !== 'all';

  return (
    <PartCard
      title="Processed changes"
      icon={ListChecks}
      note="Changes the server has taken in, newest first. Tap one to see what changed."
      right={
        <Button
          variant="ghost"
          size="icon-sm"
          icon={RefreshCw}
          onPress={() => void vm.refresh()}
          loading={vm.isLoading}
          accessibilityLabel="Refresh processed changes"
        />
      }
    >
      <StatGrid>
        <StatTile label="Total synced" value={vm.total} />
        <StatTile label="Last 24 hours (loaded)" value={vm.last24Hours} />
      </StatGrid>
      <ChoiceRow
        label="Table"
        choices={tableChoices}
        value={vm.filters.table}
        onChange={table => vm.setFilters({ ...vm.filters, table })}
      />
      <ChoiceRow
        label="Operation"
        choices={operationChoices}
        value={vm.filters.operation}
        onChange={operation => vm.setFilters({ ...vm.filters, operation })}
      />
      {filtered ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={() => vm.setFilters({ table: 'all', operation: 'all' })}
          style={styles.clear}
        >
          Clear filters
        </Button>
      ) : null}
      {vm.error ? <OnlineProblem error={vm.error} offline={vm.offline} onRetry={() => void vm.refresh()} /> : null}
      {vm.isLoading && vm.items.length === 0 ? <LoadingState message="Loading processed changes..." /> : null}
      {!vm.isLoading && !vm.error && vm.items.length === 0 ? (
        <EmptyState icon={ListChecks} title="No processed changes" message={filtered ? 'Nothing matches these filters.' : 'Nothing has been synced yet.'} />
      ) : null}
      <View style={partStyles.list}>
        {vm.items.map(item => (
          <ProcessedRow key={item.id} item={item} />
        ))}
      </View>
      {vm.items.length > 0 ? (
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>
          {`Showing ${vm.items.length} of ${vm.total}`}
        </Text>
      ) : null}
      {vm.hasMore ? <LoadMore loading={vm.isLoadingMore} onPress={() => void vm.loadMore()} /> : null}
    </PartCard>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  changes: { gap: spacing.xxs, marginTop: spacing.xs },
  clear: { alignSelf: 'flex-start' },
});
