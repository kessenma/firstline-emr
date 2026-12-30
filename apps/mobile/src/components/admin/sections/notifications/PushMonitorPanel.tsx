// apps/mobile/src/components/admin/sections/notifications/PushMonitorPanel.tsx
//
// Admin › Notifications › Push status, read-only: the notifications server and the push
// gateway (up or not, uptime, their parts) and the push counts, from the routes the web's
// monitor reads. Online only (D6). On a demo the container shows the part's note instead.

import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Activity, CheckCircle2, RefreshCw, XCircle } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import {
  formatUptime,
  healthComponents,
  healthWord,
  isHealthy,
  noticeTime,
} from '../../../../utils/admin/notificationsAdmin';
import { spacing } from '../../../../utils/theme';
import type { PushMonitorViewModel } from '../../../../viewModels/admin/usePushMonitorViewModel';
import { LoadingState } from '../../shared';
import { Button } from '../../../ui/Button';
import { Field, OnlineProblem, PartCard, StatGrid, StatTile, partStyles } from './NotificationParts';

function StatusLine({ label, status }: { label: string; status: string | undefined }) {
  const colors = useThemeColors();
  const ok = isHealthy(status);
  const Icon = ok ? CheckCircle2 : XCircle;
  const color = ok ? colors.success : colors.error;
  return (
    <View style={partStyles.row} accessible accessibilityLabel={`${label}: ${healthWord(status)}`}>
      <Icon size={16} color={color} />
      <Text style={[partStyles.body, styles.grow, { color: colors.text }]}>{label}</Text>
      <Text style={[partStyles.strong, { color }]}>{healthWord(status)}</Text>
    </View>
  );
}

export function PushMonitorPanel({ vm }: { vm: PushMonitorViewModel }) {
  const colors = useThemeColors();
  const server = vm.server;

  return (
    <PartCard
      title="Push status"
      icon={Activity}
      note="Whether the services that deliver push notifications answer, and how many they sent."
      right={
        <Button
          variant="ghost"
          size="icon-sm"
          icon={RefreshCw}
          accessibilityLabel="Check push status again"
          loading={vm.isChecking}
          onPress={() => void vm.check()}
        />
      }
    >
      {vm.error ? (
        <OnlineProblem error={vm.error} offline={vm.offline} onRetry={() => void vm.check()} />
      ) : null}

      {!server && !vm.gateway && vm.isChecking ? (
        <LoadingState message="Checking..." size="small" />
      ) : (
        <>
          <View style={[partStyles.item, { borderColor: colors.border }]}>
            <StatusLine label="Notifications server" status={server?.status} />
            {server?.uptime !== undefined ? <Field label="Up for" value={formatUptime(server.uptime)} /> : null}
            {server?.database_connected !== undefined ? (
              <Field label="Database" value={server.database_connected ? 'Connected' : 'Not connected'} />
            ) : null}
            {server?.gorush_connected !== undefined ? (
              <Field label="Push gateway link" value={server.gorush_connected ? 'Connected' : 'Not connected'} />
            ) : null}
            {healthComponents(server).map(c => (
              <Field key={c.key} label={c.label} value={healthWord(c.status)} />
            ))}
            {server?.error ? <Field label="Answer" value={server.error} /> : null}
          </View>
          <View style={[partStyles.item, { borderColor: colors.border }]}>
            <StatusLine label="Push gateway" status={vm.gateway?.status} />
            {vm.gateway?.error ? <Field label="Answer" value={vm.gateway.error} /> : null}
          </View>
        </>
      )}

      {vm.stats ? (
        <View>
          <Text style={[partStyles.label, { color: colors.textSecondary }]}>Push notifications sent</Text>
          <StatGrid>
            <StatTile label="In all" value={vm.stats.total_sent} />
            <StatTile label="Last 24 hours" value={vm.stats.last_24h} />
            <StatTile label="Last hour" value={vm.stats.last_hour} />
            <StatTile label="To iPhones" value={vm.stats.ios_sent} />
            <StatTile label="To Android" value={vm.stats.android_sent} />
            <StatTile label="Failed" value={vm.stats.failed} />
          </StatGrid>
          <Text style={[partStyles.small, styles.hint, { color: colors.textSecondary }]}>
            All zero when the notifications server can't be asked.
          </Text>
        </View>
      ) : null}

      <View style={partStyles.row}>
        <Text style={[partStyles.body, styles.grow, { color: colors.text }]}>Check every 30 seconds</Text>
        <Switch
          value={vm.autoRefresh}
          onValueChange={vm.setAutoRefresh}
          accessibilityLabel="Check every 30 seconds"
          trackColor={{ true: colors.primary, false: colors.border }}
        />
      </View>
      {vm.lastChecked ? (
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>Last checked {noticeTime(vm.lastChecked)}</Text>
      ) : null}
    </PartCard>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  hint: { marginTop: spacing.xs },
});
