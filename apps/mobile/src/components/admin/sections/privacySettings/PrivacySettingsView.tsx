// apps/mobile/src/components/admin/sections/privacySettings/PrivacySettingsView.tsx
//
// Admin "Privacy Settings" on the phone (admin parity M6a), the web section's three cards:
// how much a phone push about a patient says, whether phones keep patient screens out of
// screenshots, and whether a care-team lead may delete a patient. Each control saves on change,
// with the shared labels (@firstline/shared/org privacySettings.ts). On a demo the controls are
// shown and locked, as on the web: a change would apply to every visitor.

import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import {
  BLOCK_SCREENSHOTS_TEXT,
  DEFAULT_PUSH_DETAIL_LEVEL,
  LEADS_DELETE_TEXT,
  PUSH_DETAIL_LEVELS,
  PUSH_DETAIL_TEXT,
  type PushDetailLevel,
} from '@firstline/shared/org';
import { pushNoticeContent } from '@firstline/shared/staff-bot';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { ToggleSwitch } from '../../../ui/ToggleSwitch';
import { Button } from '../../../ui/Button';
import { usePrivacySettingsViewModel } from '../../../../viewModels/admin/usePrivacySettingsViewModel';

/** A made-up patient message, to show what a push says at the chosen level (the web's). */
const SAMPLE = { key: 'patient_message', title: 'Testa Patientson', body: 'My wound is red since this morning' };

interface Props {
  /** True on a demo server: the settings are shown, not changed. */
  demo?: boolean;
}

export default function PrivacySettingsView({ demo = false }: Props) {
  const colors = useThemeColors();
  const vm = usePrivacySettingsViewModel();
  const locked = demo || vm.saving;

  if (vm.loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (vm.loadError) {
    return (
      <View style={styles.content}>
        <Text style={[styles.body, { color: colors.text }]} accessibilityRole="alert">
          {vm.loadError}
        </Text>
        <Button variant="outline" onPress={() => void vm.reload()}>
          Try again
        </Button>
      </View>
    );
  }

  const s = vm.settings;
  const example = pushNoticeContent({ ...SAMPLE, level: s.pushDetailLevel });
  const card = [styles.card, { backgroundColor: colors.surface, borderColor: colors.border }];
  const choose = (level: PushDetailLevel) => {
    if (!locked && level !== s.pushDetailLevel) void vm.save({ pushDetailLevel: level });
  };

  return (
    <View style={styles.content} testID="admin-privacy-settings">
      {demo ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {`${DEMO_BLOCKED_MESSAGE}: the settings are shown, not changed.`}
        </Text>
      ) : null}

      <View style={card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Push notifications about patients</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          How much a phone notification about a patient says. It can show on a locked screen. The staff
          Telegram bot has its own setting.
        </Text>
        <View accessibilityRole="radiogroup" style={styles.choices}>
          {PUSH_DETAIL_LEVELS.map(level => {
            const on = s.pushDetailLevel === level;
            return (
              <Pressable
                key={level}
                onPress={() => choose(level)}
                disabled={locked}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: locked }}
                accessibilityLabel={PUSH_DETAIL_TEXT[level].label}
                testID={`privacy-push-${level}`}
                style={[
                  styles.choice,
                  { borderColor: on ? colors.primary : colors.border },
                  on && { backgroundColor: colors.primary + '12' },
                  locked && styles.dim,
                ]}
              >
                <View style={[styles.radio, { borderColor: on ? colors.primary : colors.borderStrong }]}>
                  {on ? <Check size={14} color={colors.primary} /> : null}
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.bodyStrong, { color: colors.text }]}>
                    {PUSH_DETAIL_TEXT[level].label}
                    {level === DEFAULT_PUSH_DETAIL_LEVEL ? (
                      <Text style={[styles.caption, { color: colors.textSecondary }]}>{'  Default'}</Text>
                    ) : null}
                  </Text>
                  <Text style={[styles.caption, { color: colors.textSecondary }]}>
                    {PUSH_DETAIL_TEXT[level].help}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={[styles.example, { backgroundColor: colors.surfaceSecondary }]} testID="privacy-push-example">
          <Text style={[styles.caption, { color: colors.textSecondary }]}>A patient message would show:</Text>
          <Text style={[styles.bodyStrong, { color: colors.text }]}>{example.title}</Text>
          <Text style={[styles.body, { color: colors.text }]}>{example.body}</Text>
        </View>
      </View>

      <View style={card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Screenshots on phones</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{BLOCK_SCREENSHOTS_TEXT.help}</Text>
        <SwitchRow
          label={BLOCK_SCREENSHOTS_TEXT.label}
          hint="On by default"
          value={s.blockScreenshots}
          locked={locked}
          testID="privacy-block-screenshots"
          onChange={on => void vm.save({ blockScreenshots: on })}
        />
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          Phones pick up a change when the app is opened or comes back to the front.
        </Text>
      </View>

      <View style={card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Deleting patients</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{LEADS_DELETE_TEXT.help}</Text>
        <SwitchRow
          label={LEADS_DELETE_TEXT.label}
          hint="Off by default: admins only"
          value={s.leadsDeletePatients}
          locked={locked}
          testID="privacy-leads-delete"
          onChange={on => void vm.save({ leadsDeletePatients: on })}
        />
      </View>

      {vm.saving ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>Saving…</Text>
      ) : vm.notice ? (
        <Text
          style={[styles.caption, { color: vm.notice.kind === 'error' ? colors.error : colors.textSecondary }]}
          accessibilityRole={vm.notice.kind === 'error' ? 'alert' : undefined}
          accessibilityLiveRegion="polite"
        >
          {vm.notice.text}
        </Text>
      ) : null}
    </View>
  );
}

function SwitchRow({
  label,
  hint,
  value,
  locked,
  testID,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  locked: boolean;
  testID: string;
  onChange: (on: boolean) => void;
}) {
  const colors = useThemeColors();
  return (
    // The whole row is the switch, so it has one name and one place to tap.
    <Pressable
      onPress={() => {
        if (!locked) onChange(!value);
      }}
      disabled={locked}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: locked }}
      testID={testID}
      style={styles.switchRow}
    >
      <View style={styles.flex}>
        <Text style={[styles.body, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{hint}</Text>
      </View>
      <View pointerEvents="none">
        <ToggleSwitch value={value} disabled={locked} onValueChange={() => undefined} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { padding: spacing.lg, alignItems: 'center' },
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, gap: spacing.md },
  card: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  cardTitle: { ...typeStyles.cardTitle },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  choices: { gap: spacing.sm },
  choice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  dim: { opacity: 0.6 },
  flex: { flex: 1 },
  example: { borderRadius: borderRadius.md, padding: spacing.sm, gap: 2 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
});
