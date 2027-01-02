// apps/mobile/src/components/admin/sections/powerSyncService/PowerSyncServiceView.tsx
// Admin › PowerSync on the phone, with the web's parts under tabs that wrap (admin-parity M5a):
// - Overview: the sync service's health, THIS phone's sync read from the real sync status,
//   and sync problems people reported from their phones.
// - Sync stats, Replication, Processed, Details: read-only, as the web's tabs. The server
//   parts read only while their tab shows and say when there is no connection (D6).
// The server keeps no pending queue to show (admin-api-fixes D3), so there is no such tab.

import React, { useMemo, useState } from 'react';
import { clinicalDateOr } from '@firstline/shared/i18n';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import {
  RefreshCw,
  CheckCircle,
  XCircle,
  AlertCircle,
  Cloud,
  Smartphone,
  Clock,
  Zap,
  WifiOff,
} from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../../utils/theme';
import { getActiveServerUrls } from '../../../../config';
import {
  usePowerSyncViewModel,
  useProcessedQueueViewModel,
  useSyncStatsViewModel,
} from '../../../../viewModels/admin/usePowerSyncViewModel';
import { usePowerSync, usePowerSyncQuery } from '../../../../hooks/powersync';
import { TABLES } from '../../../../db';
import { Card, CardContent, CardHeader } from '../../../ui';
import { PartTabs, type PartTab } from '../../shared/PartTabs';
import { SyncStatsPanel } from './SyncStatsPanel';
import { ProcessedQueuePanel } from './ProcessedQueuePanel';
import { DetailsPanel, ReplicationPanel } from './PowerSyncInfoPanels';

export type PowerSyncPart = 'overview' | 'sync-stats' | 'replication' | 'processed' | 'details';

export const POWERSYNC_PARTS: PartTab<PowerSyncPart>[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'sync-stats', label: 'Sync stats' },
  { value: 'replication', label: 'Replication' },
  { value: 'processed', label: 'Processed' },
  { value: 'details', label: 'Details' },
];

export default function PowerSyncServiceView({ initialPart = 'overview' }: { initialPart?: PowerSyncPart }) {
  const colors = useThemeColors();
  const [part, setPart] = useState<PowerSyncPart>(initialPart);
  const vm = usePowerSyncViewModel();
  const statsVm = useSyncStatsViewModel(part === 'sync-stats');
  const processedVm = useProcessedQueueViewModel(part === 'processed');

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <PartTabs parts={POWERSYNC_PARTS} value={part} onChange={setPart} />
      {part === 'overview' ? <Overview vm={vm} /> : null}
      {part === 'sync-stats' ? <SyncStatsPanel vm={statsVm} /> : null}
      {part === 'replication' ? <ReplicationPanel health={vm.healthData} isLoading={vm.isLoading} /> : null}
      {part === 'processed' ? <ProcessedQueuePanel vm={processedVm} /> : null}
      {part === 'details' ? (
        <DetailsPanel
          syncAddress={getActiveServerUrls().POWERSYNC_URL}
          autoRefresh={vm.autoRefresh}
          health={vm.healthData}
        />
      ) : null}
    </View>
  );
}

function Overview({ vm }: { vm: ReturnType<typeof usePowerSyncViewModel> }) {
  const colors = useThemeColors();
  const {
    healthData,
    localSync,
    isLoading,
    error,
    autoRefresh,
    toggleAutoRefresh,
    lastChecked,
    refreshHealth,
    getStatusColor,
    getStatusText,
  } = vm;

  const { isInitialized } = usePowerSync();

  // Query offline_access feedback from local PowerSync DB
  const issuesQuery = usePowerSyncQuery<{
    id: string;
    title: string;
    description: string;
    status: string;
    sync_diagnostics: string | null;
    created_at: string;
    user_id: string;
  }>(
    `SELECT id, title, description, status, sync_diagnostics, created_at, user_id
     FROM ${TABLES.USER_FEEDBACK}
     WHERE category = 'offline_access'
     ORDER BY created_at DESC
     LIMIT 10`,
    [],
    { enabled: isInitialized, retry: 1 },
  );

  const clientIssues = useMemo(() => {
    return (issuesQuery.data || []).map(row => {
      let diag = null;
      if (row.sync_diagnostics) {
        try { diag = JSON.parse(row.sync_diagnostics); } catch { /* ignore */ }
      }
      return { ...row, syncDiagnostics: diag };
    });
  }, [issuesQuery.data]);

  const statusText = getStatusText();
  const isHealthy = !!(healthData?.ready && healthData?.started);

  // Status badge: an icon and a word, never colour alone.
  const renderStatusBadge = (healthy: boolean, text: string, color = getStatusColor(healthy)) => (
    <View style={[styles.statusBadge, { backgroundColor: color + '20' }]}>
      {healthy ? <CheckCircle size={16} color={color} /> : <XCircle size={16} color={color} />}
      <Text style={[styles.statusBadgeText, { color }]}>{text}</Text>
    </View>
  );

  const localColor =
    localSync.state === 'connected'
      ? colors.success
      : localSync.state === 'connecting'
        ? colors.warning
        : colors.error;

  return (
    <View style={styles.part}>
      {/* Server Status Card */}
      <Card style={[styles.card, { backgroundColor: colors.surface }]}>
        <CardHeader>
          <View style={styles.cardHeaderRow}>
            <Cloud size={24} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>Server Status</Text>
            {renderStatusBadge(isHealthy, isLoading && !healthData ? 'Checking' : statusText)}
          </View>
        </CardHeader>
        <CardContent>
          {error && !healthData ? (
            <View style={[styles.errorBox, { backgroundColor: colors.error + '15' }]} accessibilityRole="alert">
              <AlertCircle size={18} color={colors.error} />
              <Text style={[styles.errorText, { color: colors.error }]}>{`Service unavailable. ${error}`}</Text>
            </View>
          ) : null}
          {healthData && (
            <>
              <View style={styles.statusGrid}>
                <StatusItem label="Ready" ok={healthData.ready} />
                <StatusItem label="Started" ok={healthData.started} />
              </View>

              {healthData.duration !== undefined && (
                <InfoRow icon={Zap} label="Response Time" value={`${healthData.duration}ms`} />
              )}
              {healthData.touched_at && (
                <InfoRow
                  icon={Clock}
                  label="Last Activity"
                  value={clinicalDateOr(new Date(healthData.touched_at).toLocaleTimeString(), new Date(healthData.touched_at), 'time')}
                />
              )}
            </>
          )}
          <InfoRow icon={RefreshCw} label="Last Checked" value={lastChecked?.toLocaleTimeString() || 'Never'} />

          <TouchableOpacity
            style={[styles.checkButton, { borderColor: colors.border }]}
            onPress={() => void refreshHealth()}
            disabled={isLoading}
            accessibilityRole="button"
          >
            <RefreshCw size={16} color={colors.text} />
            <Text style={[styles.checkButtonText, { color: colors.text }]}>
              {isLoading ? 'Checking…' : 'Check health'}
            </Text>
          </TouchableOpacity>

          {/* Auto-refresh toggle */}
          <View style={[styles.toggleRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.toggleLabel, { color: colors.text }]}>Auto-refresh (30s)</Text>
            <Switch
              value={autoRefresh}
              onValueChange={toggleAutoRefresh}
              trackColor={{ false: colors.border, true: colors.primary + '80' }}
              thumbColor={autoRefresh ? colors.primary : colors.textSecondary}
              accessibilityLabel="Auto-refresh every 30 seconds"
            />
          </View>
        </CardContent>
      </Card>

      {/* This phone's own sync, from the real sync status */}
      <Card style={[styles.card, { backgroundColor: colors.surface }]}>
        <CardHeader>
          <View style={styles.cardHeaderRow}>
            <Smartphone size={24} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>This phone's sync</Text>
            {renderStatusBadge(localSync.state === 'connected', localSync.label, localColor)}
          </View>
        </CardHeader>
        <CardContent>
          {localSync.rows.map(row => (
            <View key={row.label} style={styles.infoRow} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
              <Text style={[styles.infoLabel, styles.noIcon, { color: colors.textSecondary }]}>{row.label}</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>{row.value}</Text>
            </View>
          ))}
        </CardContent>
      </Card>

      {/* Client Sync Issues Card */}
      {clientIssues.length > 0 && (
        <Card style={[styles.card, { backgroundColor: colors.surface }]}>
          <CardHeader>
            <View style={styles.cardHeaderRow}>
              <WifiOff size={24} color={colors.warning} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>Client Sync Issues</Text>
              <View style={[styles.statusBadge, { backgroundColor: colors.warning + '20' }]}>
                <Text style={[styles.statusBadgeText, { color: colors.text }]}>{clientIssues.length}</Text>
              </View>
            </View>
          </CardHeader>
          <CardContent>
            {clientIssues.map((issue, idx) => (
              <View
                key={issue.id}
                style={[
                  styles.issueItem,
                  idx < clientIssues.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
                ]}
              >
                <View style={styles.issueHeader}>
                  <Text style={[styles.issueTitle, { color: colors.text }]} numberOfLines={1}>
                    {issue.title}
                  </Text>
                  <View style={[styles.issueStatusBadge, {
                    backgroundColor: issue.status === 'open' ? colors.error + '10' : colors.backgroundTertiary,
                  }]}>
                    <Text style={[styles.issueStatusText, {
                      color: issue.status === 'open' ? colors.error : colors.textSecondary,
                    }]}>
                      {issue.status}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.issueDate, { color: colors.textSecondary }]}>
                  {clinicalDateOr(new Date(issue.created_at).toLocaleDateString(), new Date(issue.created_at))}
                </Text>
                {issue.syncDiagnostics && (
                  <View style={styles.issueDiagRow}>
                    <Text style={[styles.issueDiagText, {
                      color: issue.syncDiagnostics.connectionTimedOut ? colors.error : colors.textSecondary,
                    }]}>
                      {issue.syncDiagnostics.connectionTimedOut ? 'Timed out' : 'Disconnected'}
                      {issue.syncDiagnostics.devicePlatform ? ` (${issue.syncDiagnostics.devicePlatform})` : ''}
                      {issue.syncDiagnostics.pendingChanges > 0 ? ` · ${issue.syncDiagnostics.pendingChanges} pending` : ''}
                    </Text>
                  </View>
                )}
              </View>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Info Card */}
      <Card style={[styles.card, { backgroundColor: colors.surface }]}>
        <CardHeader>
          <Text style={[styles.cardTitle, { color: colors.text }]}>About PowerSync</Text>
        </CardHeader>
        <CardContent>
          <Text style={[styles.infoText, { color: colors.textSecondary }]}>
            PowerSync keeps the data on this phone and the server in step. When offline, changes
            wait on the phone and are sent when the connection comes back.
          </Text>
        </CardContent>
      </Card>
    </View>
  );
}

function StatusItem({ label, ok }: { label: string; ok: boolean }) {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.statusItem, { backgroundColor: colors.background }]}
      accessible
      accessibilityLabel={`${label}: ${ok ? 'yes' : 'no'}`}
    >
      <Text style={[styles.statusItemLabel, { color: colors.textSecondary }]}>{label}</Text>
      <View style={styles.statusItemValue}>
        {ok ? <CheckCircle size={24} color={colors.success} /> : <XCircle size={24} color={colors.error} />}
        <Text style={[styles.statusItemWord, { color: colors.text }]}>{ok ? 'Yes' : 'No'}</Text>
      </View>
    </View>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ size?: number; color?: string }>;
  label: string;
  value: string;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoRowIcon}>
        <Icon size={16} color={colors.textSecondary} />
      </View>
      <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  part: {
    paddingHorizontal: spacing.base,
  },
  card: {
    marginBottom: spacing.base,
    borderRadius: borderRadius.lg,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
    flex: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.full,
    gap: spacing.xs,
  },
  statusBadgeText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
  statusGrid: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  statusItem: {
    flex: 1,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
  },
  statusItemLabel: {
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.sm,
  },
  statusItemValue: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  statusItemWord: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  infoRowIcon: {
    width: 24,
    alignItems: 'center',
  },
  infoLabel: {
    flex: 1,
    fontSize: typography.fontSize.base,
    marginLeft: spacing.sm,
  },
  noIcon: {
    marginLeft: 0,
  },
  infoValue: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
    flexShrink: 1,
    textAlign: 'right',
  },
  checkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    minHeight: 44,
    marginTop: spacing.sm,
  },
  checkButtonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.md,
    borderTopWidth: 1,
    marginTop: spacing.md,
  },
  toggleLabel: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.sm,
  },
  errorText: {
    flex: 1,
    fontSize: typography.fontSize.base,
  },
  infoText: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.5),
  },
  issueItem: {
    paddingVertical: spacing.md,
  },
  issueHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  issueTitle: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
    flex: 1,
    marginRight: spacing.sm,
  },
  issueStatusBadge: {
    paddingVertical: 2,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.pill,
  },
  issueStatusText: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.medium,
    textTransform: 'capitalize',
  },
  issueDate: {
    fontSize: typography.fontSize.xs,
    marginBottom: spacing.xs,
  },
  issueDiagRow: {
    marginTop: spacing.xs,
  },
  issueDiagText: {
    fontSize: typography.fontSize.sm,
  },
});
