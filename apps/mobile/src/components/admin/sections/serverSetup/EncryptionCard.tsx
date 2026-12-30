// apps/mobile/src/components/admin/sections/serverSetup/EncryptionCard.tsx
//
// Server Setup → Stored file encryption on the phone (admin parity M6c), as the web's
// EncryptionCard.tsx: the key fingerprints (never a key), the background job's state and
// progress, the files it left as they are, and its three buttons: Pause / Carry on and Check
// every file again. They are ported as on the web (Kyle: port everything): they only steer the
// job on the server, nothing is downloaded and no secret is shown. Like the web they don't ask
// first: none of them changes or removes a file (the job checks each copy before it replaces
// anything), and a pause can be undone with Carry on.

import React from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ExternalLink, Pause, Play, RefreshCw } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { SettingsCard } from '../../shared/SettingsParts';
import {
  DOCS,
  JOB_BADGE,
  PREVIOUS_KEY_CAN_GO,
  countRows,
  currentKeyLine,
  jobActionsAllowed,
  jobStateLine,
  lastCheckLine,
  passProgress,
  previousKeyLine,
  problemsShown,
  rateLine,
  showsPass,
  type PassSummary,
} from '../../../../utils/admin/serverSetup';
import { useEncryptionViewModel } from '../../../../viewModels/admin/useServerSetupViewModel';

export function EncryptionCard() {
  const colors = useThemeColors();
  const vm = useEncryptionViewModel();

  if (vm.loading) {
    return (
      <SettingsCard title="Stored file encryption">
        <View style={styles.row}>
          <ActivityIndicator color={colors.primary} />
          <Text style={[styles.caption, { color: colors.textSecondary }]}>Checking stored file encryption…</Text>
        </View>
      </SettingsCard>
    );
  }
  if (!vm.status) {
    return (
      <SettingsCard title="Stored file encryption">
        <Text style={[styles.body, { color: colors.error }]} accessibilityRole="alert">
          {vm.loadError ?? "Couldn't check stored file encryption"}
        </Text>
        <Button variant="outline" size="sm" onPress={() => void vm.reload()} style={styles.start}>
          Try again
        </Button>
      </SettingsCard>
    );
  }

  const s = vm.status;
  const badge = JOB_BADGE[s.job.state];
  const badgeColor = badge.tone === 'good' ? colors.success : badge.tone === 'warn' ? colors.warning : colors.textSecondary;
  const previous = previousKeyLine(s);
  const stateLine = jobStateLine(s);
  const last = lastCheckLine(s);
  const allowed = jobActionsAllowed(s);
  const locked = !allowed || vm.busy !== null;

  return (
    <SettingsCard title="Stored file encryption" testID="server-encryption">
      <View style={[styles.badge, { backgroundColor: badgeColor + '26' }]} testID="encryption-badge">
        <Text style={[styles.caption, { color: colors.text }]}>{badge.text}</Text>
      </View>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>{currentKeyLine(s)}</Text>
      {previous ? <Text style={[styles.caption, { color: colors.textSecondary }]}>{previous}</Text> : null}
      <Text style={[styles.caption, { color: colors.textSecondary }]}>
        A background job encrypts files stored before encryption arrived and, after a key rotation, moves every file to
        the new key. It works one file at a time and checks each copy before it replaces anything, so no file is lost if
        the server restarts midway; it carries on where it stopped.
      </Text>
      {stateLine ? <Text style={[styles.body, { color: colors.text }]}>{stateLine}</Text> : null}

      {showsPass(s) && s.job.pass ? <PassBlock pass={s.job.pass} /> : null}

      {last && s.job.lastComplete ? (
        <View style={styles.gap}>
          <Text style={[styles.body, { color: colors.text }]}>{last}</Text>
          {s.job.previousKeyCanGo ? (
            <Text style={[styles.body, { color: colors.text }]}>{PREVIOUS_KEY_CAN_GO}</Text>
          ) : null}
          <Counts pass={s.job.lastComplete} />
          <Problems pass={s.job.lastComplete} />
        </View>
      ) : null}

      <Text style={[styles.caption, { color: colors.textSecondary }]}>{rateLine(s)}</Text>

      <View style={styles.buttons}>
        {s.job.paused ? (
          <Button
            variant="outline"
            size="sm"
            leftIcon={Play}
            onPress={() => void vm.act('resume')}
            disabled={locked}
            loading={vm.busy === 'resume'}
            testID="encryption-resume"
          >
            Carry on
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            leftIcon={Pause}
            onPress={() => void vm.act('pause')}
            disabled={locked}
            loading={vm.busy === 'pause'}
            testID="encryption-pause"
          >
            Pause
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          leftIcon={RefreshCw}
          onPress={() => void vm.act('run')}
          disabled={locked}
          loading={vm.busy === 'run'}
          testID="encryption-run"
        >
          Check every file again
        </Button>
      </View>
      <Pressable
        onPress={() =>
          void Linking.openURL(`${DOCS}/self-hosting/running-your-server/#rotating-the-file-encryption-key`).catch(
            () => undefined,
          )
        }
        accessibilityRole="link"
        style={styles.row}
      >
        <Text style={[styles.caption, styles.link, { color: colors.text }]}>Rotating the key</Text>
        <ExternalLink size={12} color={colors.textSecondary} />
      </Pressable>
      {vm.error ? (
        <Text style={[styles.caption, { color: colors.error }]} accessibilityRole="alert" testID="encryption-error">
          {vm.error}
        </Text>
      ) : null}
    </SettingsCard>
  );
}

function PassBlock({ pass }: { pass: PassSummary }) {
  const colors = useThemeColors();
  const { percent, line } = passProgress(pass);
  return (
    <View style={styles.gap}>
      {percent !== null ? (
        <View
          style={[styles.track, { backgroundColor: colors.surfaceSecondary }]}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
        >
          <View style={[styles.fill, { width: `${percent}%`, backgroundColor: colors.text }]} />
        </View>
      ) : null}
      <Text style={[styles.body, { color: colors.text }]}>{line}</Text>
      <Counts pass={pass} />
      <Problems pass={pass} />
    </View>
  );
}

function Counts({ pass }: { pass: PassSummary }) {
  const colors = useThemeColors();
  return (
    <View style={styles.gap}>
      {countRows(pass).map(([label, n]) => (
        <View key={label} style={styles.countRow}>
          <Text style={[styles.caption, styles.flex, { color: colors.textSecondary }]}>{label}</Text>
          <Text style={[styles.code, { color: colors.text }]}>{n}</Text>
        </View>
      ))}
    </View>
  );
}

function Problems({ pass }: { pass: PassSummary }) {
  const colors = useThemeColors();
  if (pass.problems.length === 0) return null;
  const { shown, more } = problemsShown(pass);
  return (
    <View style={styles.gap}>
      <Text style={[styles.bodyStrong, { color: colors.text }]}>Files left as they are</Text>
      {shown.map(p => (
        <View key={`${p.key}-${p.at}`}>
          <Text style={[styles.code, { color: colors.text }]}>{p.key}</Text>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{p.detail}</Text>
        </View>
      ))}
      {more > 0 ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {`And ${more} more: the server log names each one ([storage-job]).`}
        </Text>
      ) : null}
      <Text style={[styles.caption, { color: colors.textSecondary }]}>
        The job changes nothing in these files. Damaged files and files on another key can't be fixed by the job
        (restore them from a backup); the others are tried again within the hour.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  gap: { gap: spacing.xs },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  code: { ...typeStyles.code },
  link: { textDecorationLine: 'underline' },
  badge: { alignSelf: 'flex-start', borderRadius: borderRadius.sm, paddingHorizontal: spacing.xs, paddingVertical: 2 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', opacity: 0.7 },
  countRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  start: { alignSelf: 'flex-start' },
  flex: { flex: 1 },
});
