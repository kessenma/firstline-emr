// apps/mobile/src/components/admin/sections/modules/ModulesView.tsx
// Admin → Modules on the phone (docs/features/org-modules/README.md, Phase 1): what kind of
// organization this is (the three presets, each with what it would change beside it), then one
// row per module with its switch and who switched it last. The anesthesia record has no switch
// here: it is switched in Beta features, and its row says so.
//
// Mirrors the web admin section of the same name and uses the same routes. Greyscale. On a demo
// (`demo`) the switches are shown and locked and the presets are shown without their buttons.
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  MODULE_PRESETS,
  MODULE_PRESET_QUESTION,
  PRESET_NEVER_LINES,
  betaModuleLine,
  modulePreset,
  presetEffectLine,
  presetEffects,
  presetLine,
  type ModulePresetKey,
  type ModulesAdminResponse,
} from '@firstline/shared/modules';
import { betaBadgeLabelFor } from '@firstline/shared/beta-features';
import { demoAdminPartDescription } from '@firstline/shared/admin';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import { moduleLastChange, modulesIntro } from '../../../../utils/admin/modulesApi';
import { useModulesViewModel } from '../../../../viewModels/admin/useModulesViewModel';
import { ToggleSwitch } from '../../../ui/ToggleSwitch';
import { Button } from '../../../ui/Button';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { DemoSectionNote } from '../../shared/DemoSectionNote';

interface Props {
  /** True on a demo server: the switches are shown and cannot be moved. */
  demo?: boolean;
}

function Effects({ data, preset }: { data: ModulesAdminResponse; preset: ModulePresetKey }) {
  const colors = useThemeColors();
  return (
    <View style={styles.effects} testID={`admin-modules-effects-${preset}`}>
      {presetEffects(preset, data).map((e) => (
        <Text
          key={e.what}
          style={[styles.small, { color: e.from === null ? colors.textSecondary : colors.text }, e.from !== null && styles.strong]}
        >
          {presetEffectLine(e)}
        </Text>
      ))}
    </View>
  );
}

export default function ModulesView({ demo = false }: Props) {
  const colors = useThemeColors();
  const vm = useModulesViewModel();
  const [asking, setAsking] = useState<ModulePresetKey | null>(null);
  const busy = vm.changingKey !== null || vm.applyingPreset !== null;
  const locked = demo || busy;

  if (vm.loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (vm.loadError || !vm.data) {
    return (
      <View style={styles.content}>
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert">
          {vm.loadError ?? "Couldn't load the modules."}
        </Text>
        <Button variant="outline" size="sm" onPress={() => void vm.reload()}>
          Try again
        </Button>
      </View>
    );
  }

  const data = vm.data;
  const card = [styles.card, { backgroundColor: colors.surface, borderColor: colors.border }];

  return (
    <View style={styles.content} testID="admin-modules">
      <View style={card} testID="admin-modules-preset">
        <Text style={[styles.title, { color: colors.text }]}>{MODULE_PRESET_QUESTION}</Text>
        <Text style={[styles.text, { color: colors.textSecondary }]} testID="admin-modules-preset-line">
          {presetLine(data.preset)}
        </Text>
        {MODULE_PRESETS.map((p) => {
          const current = data.preset === p.key;
          return (
            <View
              key={p.key}
              style={[styles.preset, { borderColor: current ? colors.text : colors.border }]}
              testID={`admin-modules-preset-${p.key}`}
            >
              <Text style={[styles.subTitle, { color: colors.text }]}>
                {p.title}
                {current ? <Text style={[styles.small, { color: colors.textSecondary }]}>{'  In use'}</Text> : null}
              </Text>
              <Text style={[styles.small, { color: colors.textSecondary }]}>{p.description}</Text>
              <Effects data={data} preset={p.key} />
              {demo ? null : (
                <Button
                  variant={current ? 'secondary' : 'outline'}
                  size="sm"
                  disabled={busy}
                  loading={vm.applyingPreset === p.key}
                  onPress={() => setAsking(p.key)}
                  testID={`admin-modules-choose-${p.key}`}
                >
                  {current ? `Apply ${p.title} again` : `Choose ${p.title}`}
                </Button>
              )}
            </View>
          );
        })}
        {PRESET_NEVER_LINES.map((line) => (
          <Text key={line} style={[styles.small, { color: colors.textSecondary }]}>
            {`• ${line}`}
          </Text>
        ))}
        {demo ? <DemoSectionNote description={demoAdminPartDescription('modules/preset')} /> : null}
      </View>

      <Text style={[styles.text, { color: colors.textSecondary }]} testID="admin-modules-intro">
        {modulesIntro(demo)}
      </Text>

      {data.modules.map((m) => (
        <View key={m.key} style={card} testID={`admin-module-${m.key}`}>
          <View style={styles.head}>
            <View style={styles.headText}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: colors.text }]}>{m.title}</Text>
                {m.beta ? (
                  <Text style={[styles.badge, { color: colors.text, borderColor: colors.border }]}>{betaBadgeLabelFor(m.key)}</Text>
                ) : null}
              </View>
              <Text style={[styles.state, { color: colors.text }]} testID={`admin-module-${m.key}-state`}>
                {m.on ? 'On' : 'Off'}
              </Text>
            </View>
            {m.beta ? null : (
              <View
                accessible
                accessibilityRole="switch"
                accessibilityLabel={m.title}
                accessibilityState={{ checked: m.enabled, disabled: locked }}
                onAccessibilityTap={() => {
                  if (!locked) void vm.setEnabled(m.key, !m.enabled);
                }}
                testID={`admin-module-${m.key}-switch`}
              >
                <ToggleSwitch
                  value={m.enabled}
                  disabled={locked}
                  onValueChange={(next) => {
                    if (!locked) void vm.setEnabled(m.key, next);
                  }}
                />
              </View>
            )}
          </View>
          <Text style={[styles.text, { color: colors.text }]}>{m.description}</Text>
          <Text style={[styles.small, { color: colors.textSecondary }]} testID={`admin-module-${m.key}-changed`}>
            {m.beta
              ? betaModuleLine(m)
              : demo
                ? DEMO_BLOCKED_MESSAGE
                : vm.changingKey === m.key
                  ? 'Switching…'
                  : moduleLastChange(m)}
          </Text>
          {m.enabled && !m.on ? (
            <Text style={[styles.small, styles.strong, { color: colors.text }]}>Counts as off while a module it needs is off.</Text>
          ) : null}
        </View>
      ))}

      {vm.notice ? (
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert" testID="admin-modules-notice">
          {vm.notice}
        </Text>
      ) : null}

      <ConfirmDialog
        visible={asking !== null}
        title={asking ? `Apply ${modulePreset(asking)?.title}?` : 'Apply the preset?'}
        message="It changes what everyone in your organization sees, on the web and in the app. Nothing is deleted."
        variant="info"
        confirmLabel={asking ? `Apply ${modulePreset(asking)?.title}` : 'Apply'}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          const preset = asking;
          setAsking(null);
          if (preset) void vm.applyPreset(preset);
        }}
      >
        {asking ? <Effects data={data} preset={asking} /> : null}
      </ConfirmDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { padding: spacing.xl, alignItems: 'center' },
  content: { padding: spacing.md, gap: spacing.md },
  card: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.xs },
  preset: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm, gap: spacing.xs, marginTop: spacing.xs },
  effects: { gap: 2, marginVertical: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headText: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  badge: {
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },
  title: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  subTitle: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  state: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  text: { fontSize: typography.fontSize.md, lineHeight: Math.round(typography.fontSize.md * 1.25) },
  small: { fontSize: typography.fontSize.base, lineHeight: Math.round(typography.fontSize.base * 1.25) },
  strong: { fontWeight: typography.fontWeight.semibold },
});
