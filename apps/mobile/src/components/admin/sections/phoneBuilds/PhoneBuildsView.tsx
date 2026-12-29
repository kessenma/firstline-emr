// apps/mobile/src/components/admin/sections/phoneBuilds/PhoneBuildsView.tsx
// Admin, Phone Builds (PRG10): each person's signed-in phones with the app build they run and
// when each was last seen, and how many are below the minimum build or on a build too old to
// say. The same list as the web section; the minimum is a server setting (Server Setup).
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../../ui/Button';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { usePhoneBuildsViewModel } from '../../../../viewModels/admin/usePhoneBuildsViewModel';
import { lastSeenLabel, phoneBuildsSummary, platformName } from '../../../../utils/admin/phoneBuildsApi';

export default function PhoneBuildsView() {
  const colors = useThemeColors();
  const { report, loading, error, reload } = usePhoneBuildsViewModel();

  if (loading && !report) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const summary = report ? phoneBuildsSummary(report) : null;

  return (
    <View style={styles.container} testID="phone-builds-section">
      {error ? <Text style={[styles.body, { color: colors.errorText }]}>{error}</Text> : null}
      {report && summary ? (
        <>
          <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text
              style={[styles.strong, { color: report.counts.belowMinimum > 0 ? colors.errorText : colors.text }]}
            >
              {summary.below}
            </Text>
            <Text style={[styles.body, { color: report.counts.unknown > 0 ? colors.warningText : colors.textSecondary }]}>
              {summary.unknown}
            </Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>{summary.total}</Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>
              The minimum is set in Server Setup on the web (PHONE_MIN_BUILD_IOS, PHONE_MIN_BUILD_ANDROID).
            </Text>
          </View>
          {report.rows.length === 0 ? (
            <Text style={[styles.body, { color: colors.textSecondary }]}>No phones are signed in.</Text>
          ) : (
            report.rows.map((row, i) => (
              <View key={`${row.userId}-${i}`} style={[styles.row, { borderColor: colors.border }]}>
                <Text style={[styles.strong, { color: colors.text }]} numberOfLines={1}>
                  {row.name}
                </Text>
                <Text style={[styles.body, { color: row.status === 'below_minimum' ? colors.errorText : row.status === 'unknown' ? colors.warningText : colors.text }]}>
                  {`${platformName(row.platform)} · ${row.label}`}
                </Text>
                <Text style={[styles.caption, { color: colors.textSecondary }]}>
                  {`Last seen ${lastSeenLabel(row.lastSeenAt)}`}
                </Text>
              </View>
            ))
          )}
        </>
      ) : null}
      <Button variant="ghost" size="sm" onPress={() => void reload()} style={styles.refresh}>
        Refresh
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm, paddingVertical: spacing.sm },
  center: { padding: spacing.lg, alignItems: 'center' },
  card: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.md, gap: 4 },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm, gap: 2 },
  strong: { ...typeStyles.bodyStrong },
  body: { ...typeStyles.body },
  caption: { ...typeStyles.caption },
  refresh: { alignSelf: 'flex-start' },
});
