// apps/mobile/src/components/admin/sections/powerSyncService/SyncStatsPanel.tsx
//
// Admin › PowerSync › Sync stats, read-only: how many rows and how much disk each synced table
// holds on the server (GET /api/powersync/sync-stats), as the web's tab, with the table as
// cards (D13). Read from the server only; says so when there is no connection (D6).

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BarChart3, RefreshCw } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { formatBytes, tableShare } from '../../../../utils/admin/powerSyncAdmin';
import type { SyncStatsViewModel } from '../../../../viewModels/admin/usePowerSyncViewModel';
import { Button } from '../../../ui/Button';
import { LoadingState } from '../../shared';
import { OnlineProblem, PartCard, partStyles, StatGrid, StatTile } from '../notifications/NotificationParts';

export function SyncStatsPanel({ vm }: { vm: SyncStatsViewModel }) {
  const colors = useThemeColors();
  const { stats } = vm;
  const maxDisk = stats ? Math.max(1, ...stats.tables.map(t => t.diskSizeBytes)) : 1;

  return (
    <PartCard
      title="Sync stats"
      icon={BarChart3}
      note="Per-table sync statistics from PostgreSQL"
      right={
        <Button
          variant="ghost"
          size="icon-sm"
          icon={RefreshCw}
          onPress={() => void vm.refresh()}
          loading={vm.isLoading}
          accessibilityLabel="Refresh sync stats"
        />
      }
    >
      {vm.error ? <OnlineProblem error={vm.error} offline={vm.offline} onRetry={() => void vm.refresh()} /> : null}
      {!stats && vm.isLoading ? <LoadingState message="Loading sync stats..." /> : null}
      {stats ? (
        <>
          <StatGrid>
            <StatTile label="Synced tables" value={stats.tableCount} />
            <StatTile label="Total rows" value={stats.totalRows.toLocaleString('en-US')} />
            <StatTile label="Total disk size" value={formatBytes(stats.totalDiskBytes)} />
          </StatGrid>
          {stats.tables.length === 0 ? (
            <Text style={[partStyles.body, { color: colors.textSecondary }]}>No synced tables found.</Text>
          ) : (
            <View style={partStyles.list}>
              {stats.tables.map(table => (
                <View
                  key={table.name}
                  style={[partStyles.item, { borderColor: colors.border, backgroundColor: colors.background }]}
                  accessible
                  accessibilityLabel={`${table.name}: ${table.rowCount} ${table.rowCount === 1 ? 'row' : 'rows'}, ${formatBytes(table.diskSizeBytes)}, ${tableShare(table, stats)} of the total`}
                >
                  <View style={partStyles.row}>
                    <Text style={[partStyles.strong, styles.name, { color: colors.text }]} numberOfLines={1}>
                      {table.name}
                    </Text>
                    <Text style={[partStyles.smallStrong, { color: colors.text }]}>{tableShare(table, stats)}</Text>
                  </View>
                  <Text style={[partStyles.small, { color: colors.textSecondary }]}>
                    {`${table.rowCount.toLocaleString('en-US')} ${table.rowCount === 1 ? 'row' : 'rows'} · ${formatBytes(table.diskSizeBytes)} · ${table.totalColumns} columns`}
                  </Text>
                  <View style={[styles.bar, { backgroundColor: colors.border }]}>
                    <View
                      style={[
                        styles.barFill,
                        { backgroundColor: colors.primary, width: `${(table.diskSizeBytes / maxDisk) * 100}%` },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </View>
          )}
        </>
      ) : null}
    </PartCard>
  );
}

const styles = StyleSheet.create({
  name: { flex: 1 },
  bar: { height: 6, borderRadius: borderRadius.full, overflow: 'hidden', marginTop: spacing.xs },
  barFill: { height: 6, borderRadius: borderRadius.full },
});
