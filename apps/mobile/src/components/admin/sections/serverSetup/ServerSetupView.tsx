// apps/mobile/src/components/admin/sections/serverSetup/ServerSetupView.tsx
//
// Admin "Server Setup" on the phone (admin parity M6c), the web section in a phone layout:
// where settings are changed (Coolify), the version, ready-of-total per level, the live checks
// with "Check again", stored-file encryption with its job's buttons, every setting by feature
// and level with the web's three filters, and the diagnostic report with Copy.
//
// Read-only like the web: settings live in the server's environment. Secrets arrive only as
// the hint the route gives (plan D8). Nothing is synced: the section reads the admin routes
// when it opens and says so when there is no connection (D6). "Show the setup checklist again"
// is under the phone's section list already, so it isn't repeated here.

import React from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, CheckCircle2, CircleDashed, ExternalLink, RefreshCw, XCircle } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { openServerLink } from '../../../../utils/serverLinks';
import { Button } from '../../../ui/Button';
import { SettingsCard } from '../../shared/SettingsParts';
import { VersionCard } from './VersionCard';
import { EncryptionCard } from './EncryptionCard';
import { FeatureRow } from './FeatureRow';
import { DiagnosticReport } from './DiagnosticReport';
import { DOCS, FILTERS, LEVELS, LEVEL_TITLE } from '../../../../utils/admin/serverSetup';
import { useServerSetupViewModel } from '../../../../viewModels/admin/useServerSetupViewModel';

function CheckIcon({ ok }: { ok: boolean | null }) {
  const colors = useThemeColors();
  if (ok === true) return <CheckCircle2 size={16} color={colors.success} accessibilityLabel="passed" />;
  if (ok === false) return <XCircle size={16} color={colors.error} accessibilityLabel="failed" />;
  return <CircleDashed size={16} color={colors.textSecondary} accessibilityLabel="not checked" />;
}

export default function ServerSetupView() {
  const colors = useThemeColors();
  const vm = useServerSetupViewModel();

  if (vm.loading) {
    return (
      <View style={[styles.center, styles.row]}>
        <ActivityIndicator color={colors.primary} />
        <Text style={[styles.caption, { color: colors.textSecondary }]}>Checking the server…</Text>
      </View>
    );
  }
  if (!vm.data) {
    return (
      <View style={styles.content}>
        <View style={styles.row}>
          <AlertTriangle size={16} color={colors.error} />
          <Text style={[styles.body, styles.flex, { color: colors.text }]} accessibilityRole="alert">
            {vm.loadError ?? "Couldn't load the server setup."}
          </Text>
        </View>
        <Button variant="outline" onPress={() => void vm.checkAgain()} loading={vm.checking}>
          Try again
        </Button>
      </View>
    );
  }

  const { data } = vm;
  const coolify = vm.coolify;

  return (
    <View style={styles.content} testID="admin-server-setup">
      <Text style={[styles.caption, { color: colors.textSecondary }]}>
        Every setting this server uses. They live in the server's environment: in Coolify, open the Firstline resource →
        Environment Variables, change the value, then redeploy. Secrets only show their first and last two characters.
      </Text>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>
        Day-to-day settings, such as staff accounts, sign-in rules and the staff bot, are changed in the other sections
        of this dashboard and need no redeploy.
      </Text>

      <SettingsCard
        title="Coolify"
        caption="Coolify runs this server. Change a setting under Environment Variables, then press Redeploy. Deploys, logs and Coolify's own backups are there too."
        testID="server-coolify"
      >
        {coolify ? (
          <>
            <View style={styles.buttons}>
              <Button
                size="sm"
                rightIcon={ExternalLink}
                onPress={() => void openServerLink(coolify.environmentVariables ?? coolify.dashboard)}
              >
                {coolify.environmentVariables ? 'Open environment variables' : 'Open Coolify'}
              </Button>
              {coolify.resource ? (
                <Button variant="outline" size="sm" rightIcon={ExternalLink} onPress={() => void openServerLink(coolify.resource)}>
                  Firstline in Coolify
                </Button>
              ) : null}
            </View>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>
              {`Address: ${coolify.dashboard}. If you change it, update FIRSTLINE_COOLIFY_URL in Coolify.`}
            </Text>
            {!coolify.https ? (
              <View style={[styles.warn, { borderColor: colors.warning, backgroundColor: colors.warning + '1A' }]}>
                <AlertTriangle size={16} color={colors.warning} />
                <Text style={[styles.caption, styles.flex, { color: colors.text }]}>
                  Coolify has no HTTPS address yet, so its password travels unencrypted. Give it a domain in Coolify →
                  Settings, then close port 8000.
                </Text>
              </View>
            ) : null}
          </>
        ) : (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            Add FIRSTLINE_COOLIFY_URL (Coolify's address, like https://coolify.example.org) in Coolify to get a button
            here. The installer sets it on new installs.
          </Text>
        )}
      </SettingsCard>

      {data.version ? <VersionCard version={data.version} /> : null}

      <View style={styles.tiles}>
        {LEVELS.map(level => {
          const s = vm.summary[level];
          return (
            <View
              key={level}
              style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface }]}
              testID={`server-summary-${level}`}
            >
              <Text style={[styles.caption, { color: colors.textSecondary }]}>{LEVEL_TITLE[level]}</Text>
              <Text style={[styles.value, { color: colors.text }]}>{`${s.ready} / ${s.total}`}</Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>{level === 'optional' ? 'on' : 'ready'}</Text>
            </View>
          );
        })}
      </View>

      <SettingsCard title="Checks" testID="server-checks">
        <Button
          variant="outline"
          size="sm"
          leftIcon={RefreshCw}
          onPress={() => void vm.checkAgain()}
          loading={vm.checking}
          testID="server-check-again"
          style={styles.start}
        >
          Check again
        </Button>
        {vm.loadError ? (
          <Text style={[styles.caption, { color: colors.error }]} accessibilityRole="alert">
            {vm.loadError}
          </Text>
        ) : null}
        {data.checks.map(c => (
          <View key={c.id} style={styles.check} testID={`server-check-${c.id}`}>
            <View style={styles.checkIcon}>
              <CheckIcon ok={c.ok} />
            </View>
            <Text style={[styles.caption, styles.flex, { color: colors.textSecondary }]}>
              <Text style={[styles.bodyStrong, { color: colors.text }]}>{c.label}</Text>
              {` ${c.detail}`}
            </Text>
          </View>
        ))}
      </SettingsCard>

      <EncryptionCard />

      <View style={styles.buttons} accessibilityRole="tablist" accessibilityLabel="Filter settings">
        {FILTERS.map(f => {
          const on = vm.filter === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => vm.setFilter(f.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              testID={`server-filter-${f.id}`}
              style={[
                styles.chip,
                { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : 'transparent' },
              ]}
            >
              <Text style={[styles.label, { color: on ? colors.primaryForeground : colors.text }]}>{f.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {LEVELS.map(level => {
        const list = vm.visibleFeatures.filter(f => f.level === level);
        if (list.length === 0) return null;
        return (
          <View key={level} style={styles.gap}>
            <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
              {LEVEL_TITLE[level]}
            </Text>
            {list.map(f => (
              <FeatureRow key={f.id} feature={f} />
            ))}
          </View>
        );
      })}
      {vm.visibleFeatures.length === 0 ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          Nothing here: everything required and recommended is set.
        </Text>
      ) : null}

      <View style={[styles.help, { borderTopColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
          Getting help
        </Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          If something isn't working, a diagnostic report saves a few rounds of questions. On the server itself, the
          install command with --doctor checks Coolify, the containers, disk and certificates, even when this page won't
          load.
        </Text>
        <Pressable
          onPress={() =>
            void Linking.openURL(`${DOCS}/self-hosting/running-your-server/#when-something-is-wrong`).catch(() => undefined)
          }
          accessibilityRole="link"
          style={styles.row}
        >
          <Text style={[styles.caption, styles.link, { color: colors.text }]}>When something is wrong</Text>
          <ExternalLink size={12} color={colors.textSecondary} />
        </Pressable>
        <DiagnosticReport />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { padding: spacing.lg, justifyContent: 'center' },
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  gap: { gap: spacing.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  label: { ...typeStyles.label },
  value: { ...typeStyles.value },
  sectionTitle: { ...typeStyles.cardTitle },
  link: { textDecorationLine: 'underline' },
  warn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  tiles: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1, borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.sm },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  checkIcon: { marginTop: 2 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  help: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, gap: spacing.sm },
  start: { alignSelf: 'flex-start' },
  flex: { flex: 1 },
});
