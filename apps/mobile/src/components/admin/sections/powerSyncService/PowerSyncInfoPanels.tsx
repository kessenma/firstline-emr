// apps/mobile/src/components/admin/sections/powerSyncService/PowerSyncInfoPanels.tsx
//
// Admin › PowerSync › Replication and Details, read-only, as the web's two tabs: whether the
// sync service is replicating (from the health check), and the service's addresses and
// settings. The phone shows the sync address it really uses (the server advertises it in
// /api/org/profile) where the web prints a fixed one. No secrets: only names and addresses.

import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Activity, Database, Info, Settings } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../../../utils/theme';
import { SYSTEM_MONO_FAMILY } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { Field, PartCard, partStyles } from '../notifications/NotificationParts';

interface HealthLike {
  ready: boolean;
  started: boolean;
  touched_at: string;
  duration?: number;
}

export function ReplicationPanel({ health, isLoading }: { health: HealthLike | null; isLoading: boolean }) {
  const colors = useThemeColors();
  if (!health) {
    return (
      <PartCard title="Replication" icon={Database}>
        <Text style={[partStyles.body, { color: colors.textSecondary }]}>
          {isLoading ? 'Checking the sync service…' : 'No data yet. Check the service health on Overview.'}
        </Text>
      </PartCard>
    );
  }
  const active = health.ready && health.started;
  return (
    <>
      <PartCard title="Replication status" icon={Database}>
        <Field label="Ready" value={health.ready ? 'Yes' : 'No'} />
        <Field label="Started" value={health.started ? 'Yes' : 'No'} />
        <Field
          label="Last activity"
          value={health.touched_at ? new Date(health.touched_at).toLocaleString() : 'Unknown'}
        />
      </PartCard>
      <PartCard title={active ? 'Sync service active' : 'Sync service not ready'} icon={Activity}>
        <Text style={[partStyles.body, { color: colors.textSecondary }]}>
          {active
            ? 'PowerSync is syncing data between the PostgreSQL database and phones. Updates are being processed.'
            : 'The service answered but is not ready to sync yet. Wait a minute, then check again.'}
        </Text>
      </PartCard>
    </>
  );
}

const TROUBLESHOOTING: { title: string; steps: string[] }[] = [
  {
    title: 'Service not responding',
    steps: [
      'Check the PowerSync container is running',
      'Check the network between the containers',
      'Read the PowerSync container logs',
      'Check the PostgreSQL connection',
    ],
  },
  {
    title: 'Sign-in errors on the sync stream',
    steps: [
      "Missing 'sub' claim: people sign out and in again for a new token",
      'Signature check failed: JWT_SECRET must match in the web and PowerSync containers',
      'No matching key: the key id must be "firstline-emr-key"',
    ],
  },
  {
    title: 'Phones not connecting',
    steps: [
      'Sign out completely and sign in again after a token change',
      "Check the phone uses this server's sync address (above)",
      'Close the app fully if an old token is kept',
    ],
  },
  {
    title: 'Started but not ready',
    steps: [
      'Wait 30 to 60 seconds after a start',
      'Look for replication lock errors',
      'Check the sync rules are set',
    ],
  },
];

export function DetailsPanel({
  syncAddress,
  autoRefresh,
  health,
}: {
  syncAddress: string;
  autoRefresh: boolean;
  health: HealthLike | null;
}) {
  const colors = useThemeColors();
  const [showRaw, setShowRaw] = useState(false);
  const rows: { label: string; value: string }[] = [
    { label: 'Sync address (this phone)', value: syncAddress || 'Not set' },
    { label: 'Health check', value: '/api/powersync/health' },
    { label: 'Token (web)', value: '/api/auth/powersync-token' },
    { label: 'Token (phone)', value: '/api/auth/mobile-login' },
    { label: 'JWT key id (kid)', value: 'firstline-emr-key' },
    { label: 'JWT algorithm', value: 'HS256' },
    { label: 'Auto-refresh', value: autoRefresh ? 'On (30 s)' : 'Off' },
  ];
  return (
    <>
      <PartCard title="Service details" icon={Info}>
        {rows.map(row => (
          <View key={row.label} style={styles.detailRow} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
            <Text style={[partStyles.small, { color: colors.textSecondary }]}>{row.label}</Text>
            <Text style={[styles.mono, { color: colors.text, backgroundColor: colors.background }]} selectable>
              {row.value}
            </Text>
          </View>
        ))}
      </PartCard>
      <PartCard
        title="Advanced information"
        icon={Settings}
        right={
          <Button variant="ghost" size="sm" onPress={() => setShowRaw(s => !s)}>
            {showRaw ? 'Hide' : 'Show'}
          </Button>
        }
      >
        {showRaw ? (
          <Text style={[styles.mono, { color: colors.text, backgroundColor: colors.background }]} selectable>
            {health ? JSON.stringify(health, null, 2) : 'No health answer yet.'}
          </Text>
        ) : (
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>The raw health answer.</Text>
        )}
      </PartCard>
      <PartCard title="Troubleshooting" icon={Settings}>
        {TROUBLESHOOTING.map(group => (
          <View key={group.title} style={styles.group}>
            <Text style={[partStyles.strong, { color: colors.text }]}>{group.title}</Text>
            {group.steps.map((step, i) => (
              <Text key={step} style={[partStyles.small, { color: colors.textSecondary }]}>{`${i + 1}. ${step}`}</Text>
            ))}
          </View>
        ))}
      </PartCard>
    </>
  );
}

const styles = StyleSheet.create({
  detailRow: { gap: spacing.xxs },
  mono: {
    fontFamily: SYSTEM_MONO_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.sm,
  },
  group: { gap: spacing.xxs },
});
