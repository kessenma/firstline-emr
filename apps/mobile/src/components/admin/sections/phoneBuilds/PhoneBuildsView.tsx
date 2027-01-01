// apps/mobile/src/components/admin/sections/phoneBuilds/PhoneBuildsView.tsx
// Admin, Phone Builds (PRG10): each person's signed-in phones with the app build they run and
// when each was last seen, and how many are below the minimum build or on a build too old to
// say. The same list as the web section, grouped by person as its table is, as cards (D13);
// each phone's standing is said in words, not colour alone. The minimum is a server setting
// (Server Setup).
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../../ui/Button';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { usePhoneBuildsViewModel } from '../../../../viewModels/admin/usePhoneBuildsViewModel';
import {
  groupPhoneBuildsByPerson,
  lastSeenLabel,
  phoneBuildStatusText,
  phoneBuildsSummary,
  platformName,
} from '../../../../utils/admin/phoneBuildsApi';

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
  const people = report ? groupPhoneBuildsByPerson(report.rows) : [];

  return (
    <View style={styles.container} testID="phone-builds-section">
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Which Firstline app build each signed-in phone runs, and when it last reached this server.
        Phones on a build below the minimum are asked to update and stop syncing until they do;
        their data stays on the phone.
      </Text>
      {error ? (
        <Text style={[styles.body, { color: colors.errorText }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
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
              The minimum is set per platform in Server Setup on the web (PHONE_MIN_BUILD_IOS,
              PHONE_MIN_BUILD_ANDROID); empty means no minimum. Unknown builds are never refused:
              they are too old to show the update notice.
            </Text>
          </View>
          {people.length === 0 ? (
            <Text style={[styles.body, { color: colors.textSecondary }]}>No phones are signed in.</Text>
          ) : (
            people.map(person => (
              <View
                key={person.userId}
                style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}
              >
                <Text style={[styles.strong, { color: colors.text }]} numberOfLines={1}>
                  {person.name}
                </Text>
                {person.email ? (
                  <Text style={[styles.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                    {person.email}
                  </Text>
                ) : null}
                {person.phones.map((row, i) => {
                  const statusColor =
                    row.status === 'below_minimum'
                      ? colors.errorText
                      : row.status === 'unknown'
                        ? colors.warningText
                        : colors.textSecondary;
                  return (
                    <View
                      key={`${person.userId}-${i}`}
                      style={[styles.phone, { borderTopColor: colors.border }]}
                      accessible
                      accessibilityLabel={`${platformName(row.platform)}, ${row.label}, ${phoneBuildStatusText(row.status)}, last seen ${lastSeenLabel(row.lastSeenAt)}`}
                    >
                      <View style={styles.phoneTop}>
                        <Text style={[styles.body, styles.grow, { color: colors.text }]}>
                          {`${platformName(row.platform)} · ${row.label}`}
                        </Text>
                        <Text style={[styles.chip, { color: statusColor, borderColor: statusColor }]}>
                          {phoneBuildStatusText(row.status)}
                        </Text>
                      </View>
                      <Text style={[styles.caption, { color: colors.textSecondary }]}>
                        {`Last seen ${lastSeenLabel(row.lastSeenAt)}`}
                      </Text>
                    </View>
                  );
                })}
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
  phone: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, marginTop: spacing.xs, gap: 2 },
  phoneTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  chip: {
    ...typeStyles.caption,
    borderWidth: 1,
    borderRadius: borderRadius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  strong: { ...typeStyles.bodyStrong },
  body: { ...typeStyles.body },
  caption: { ...typeStyles.caption },
  refresh: { alignSelf: 'flex-start' },
});
