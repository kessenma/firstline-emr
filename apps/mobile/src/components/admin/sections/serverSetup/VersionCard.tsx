// apps/mobile/src/components/admin/sections/serverSetup/VersionCard.tsx
//
// Server Setup → Version on the phone (admin parity M6c), as the web's VersionCard.tsx: the
// running version, its commit and branch, and when the branch has newer commits, the notable
// ones with how to update. Commit and compare links come from the server and open through
// openServerLink.

import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ExternalLink, GitCommitHorizontal } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { openServerLink } from '../../../../utils/serverLinks';
import { SettingsCard } from '../../shared/SettingsParts';
import {
  COMMIT_KIND_TEXT,
  DOCS,
  versionBadge,
  versionCommits,
  versionStatusLine,
  versionTitle,
  whenText,
  type VersionInfo,
} from '../../../../utils/admin/serverSetup';

export function VersionCard({ version }: { version: VersionInfo }) {
  const colors = useThemeColors();
  const [showAll, setShowAll] = useState(false);
  const title = versionTitle(version);
  const badge = versionBadge(version);
  const { shown, canShowAll } = versionCommits(version, showAll);
  const statusLine = versionStatusLine(version);
  const commitUrl =
    version.commit && version.status !== 'unknown' && version.repo
      ? `https://github.com/${version.repo}/commit/${version.commit}`
      : null;

  return (
    <SettingsCard title="Version" testID="server-version-card">
      <View style={styles.row}>
        <Text style={[styles.bodyStrong, { color: colors.text }]} testID="server-version">
          {title}
        </Text>
        {title !== version.version ? (
          <Text style={[styles.code, { color: colors.textSecondary }]}>{version.version}</Text>
        ) : null}
        {badge ? (
          <View
            style={[
              styles.badge,
              { backgroundColor: (version.status === 'current' ? colors.success : colors.warning) + '26' },
            ]}
          >
            <Text style={[styles.caption, { color: colors.text }]}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.row}>
        <GitCommitHorizontal size={16} color={colors.textSecondary} />
        {version.shortCommit ? (
          commitUrl ? (
            <Pressable onPress={() => void openServerLink(commitUrl)} accessibilityRole="link">
              <Text style={[styles.code, styles.link, { color: colors.text }]}>{version.shortCommit}</Text>
            </Pressable>
          ) : (
            <Text style={[styles.code, { color: colors.text }]}>{version.shortCommit}</Text>
          )
        ) : (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>unknown commit</Text>
        )}
        {version.branch ? (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            on <Text style={[styles.code, { color: colors.text }]}>{version.branch}</Text>
          </Text>
        ) : null}
      </View>

      {version.status === 'behind' ? (
        <View style={styles.gap}>
          {shown.map(c => (
            <Pressable
              key={c.sha}
              onPress={() => void openServerLink(c.url)}
              accessibilityRole="link"
              accessibilityLabel={`${COMMIT_KIND_TEXT[c.kind]}: ${c.title}`}
              style={styles.commit}
            >
              <View style={[styles.kind, { backgroundColor: colors.surfaceSecondary }]}>
                <Text style={[styles.caption, { color: colors.text }]}>{COMMIT_KIND_TEXT[c.kind]}</Text>
              </View>
              <Text style={[styles.body, styles.flex, { color: colors.text }]}>{c.title}</Text>
            </Pressable>
          ))}
          <View style={styles.row}>
            {canShowAll ? (
              <Pressable onPress={() => setShowAll(true)} accessibilityRole="button">
                <Text style={[styles.caption, styles.link, { color: colors.text }]}>
                  {`Show all ${(version.commits ?? []).length} recent commits`}
                </Text>
              </Pressable>
            ) : null}
            {version.compareUrl ? (
              <Pressable onPress={() => void openServerLink(version.compareUrl)} accessibilityRole="link" style={styles.row}>
                <Text style={[styles.caption, styles.link, { color: colors.text }]}>Every change on GitHub</Text>
                <ExternalLink size={12} color={colors.textSecondary} />
              </Pressable>
            ) : null}
          </View>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            To update, open Coolify → your project → firstline and press Redeploy, or run the install command on the
            server again. Your data and settings stay.
          </Text>
          <Pressable
            onPress={() => void Linking.openURL(`${DOCS}/self-hosting/running-your-server/#updating`).catch(() => undefined)}
            accessibilityRole="link"
          >
            <Text style={[styles.caption, styles.link, { color: colors.text }]}>Before you update</Text>
          </Pressable>
        </View>
      ) : null}

      {statusLine ? <Text style={[styles.caption, { color: colors.textSecondary }]}>{statusLine}</Text> : null}
      {version.checkedAt ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {`Checked ${whenText(version.checkedAt)} against ${version.repo}. Only the repository, branch and commit are sent to GitHub.`}
        </Text>
      ) : null}
    </SettingsCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  gap: { gap: spacing.xs },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  code: { ...typeStyles.code },
  link: { textDecorationLine: 'underline' },
  badge: { borderRadius: borderRadius.sm, paddingHorizontal: spacing.xs, paddingVertical: 2 },
  commit: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  kind: { borderRadius: borderRadius.sm, paddingHorizontal: spacing.xs, marginTop: 2 },
  flex: { flex: 1 },
});
