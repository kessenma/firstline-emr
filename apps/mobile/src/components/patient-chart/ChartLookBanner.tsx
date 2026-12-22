// apps/mobile/src/components/patient-chart/ChartLookBanner.tsx
//
// The banner on a chart this person opens only through their 24-hour look (rules:
// @firstline/shared/care-team chart-look.ts): not on the care team, every open recorded, and
// the time left. Shows nothing when the chart rule lets them in anyway (care team, specialty,
// admin, triage). Updates once a minute.

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Eye } from 'lucide-react-native';
import { lookBannerText } from '@firstline/shared/care-team';
import { patientListRowsSql } from '@firstline/shared/patient-dashboard';
import { usePowerSyncQuery } from '../../hooks/powersync';
import { useAuth } from '../../contexts/AuthContext';
import { useChartAccess } from '../../hooks/useChartAccess';
import { activeLookFor, useChartLookStore } from '../../stores/useChartLookStore';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, typography, borderRadius } from '../../utils/theme';

function parseJsonArray(value: unknown): any[] | null {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value) return null;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function ChartLookBanner({ patientId }: { patientId: string }) {
  const colors = useThemeColors();
  const { user } = useAuth();
  const checkChartAccess = useChartAccess();
  const look = useChartLookStore((s) =>
    activeLookFor(s, user?.id ? String(user.id) : null, patientId),
  );
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    if (!look) return;
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, [look]);

  const rowQuery = usePowerSyncQuery<{ specialties: string | null; care_team: string | null }>(
    `SELECT specialties, care_team FROM ${patientListRowsSql()} p WHERE p.id = ? LIMIT 1`,
    [patientId],
    { enabled: !!look },
  );
  const row = rowQuery.data?.[0];
  if (!look) return null;
  // Only when the look is what opens the chart.
  const access = checkChartAccess({
    id: patientId,
    specialties: row ? (parseJsonArray(row.specialties) as string[] | null) ?? undefined : undefined,
    careTeam: row ? (parseJsonArray(row.care_team) as any) : undefined,
  } as any);
  if (access.reason !== 'allowed-chart-look') return null;

  return (
    <View
      testID="chart-look-banner"
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: colors.warning + '15', borderColor: colors.warning }]}
    >
      <Eye size={16} color={colors.warningDark} />
      <Text style={[styles.text, { color: colors.text }]}>{lookBannerText(look.endsAt, now)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
  text: { flex: 1, fontSize: typography.fontSize.sm },
});
