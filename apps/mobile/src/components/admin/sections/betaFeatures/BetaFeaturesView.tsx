// apps/mobile/src/components/admin/sections/betaFeatures/BetaFeaturesView.tsx
// Beta features (anesthesia plan D21): things that are built but still being tried. An admin
// switches each one on or off for the whole organization; the row says who switched it last
// and when. Under the anesthesia record sits the organization's choice of the table of local
// anesthetic limits (plan D22): no table chosen means the check is off. Then the clearances
// needed before surgery and the leads' switch, with rows to the web for the drug list and the
// templates (AnesthesiaSettings, admin parity M5b).
//
// Mirrors the web admin section of the same name and uses the same routes.
//
// On a demo (`demo`) the section shows what is on and every switch is locked, as on the web: one
// switch serves the whole demo server, so a visitor moving it would move it for everyone. The
// line under a feature then says why ("Always on in the demo."), in place of who switched it.
import React, { useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ANESTHESIA_RECORD_FEATURE, betaBadgeLabelFor } from '@firstline/shared/beta-features';
import type { LimitSettings } from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import { betaFeaturesIntro, demoSwitchLine, lastChangeLine } from '../../../../utils/admin/betaFeaturesApi';
import { limitChoiceLine, limitSourceLines, pickedLine } from '../../../../utils/anesthesia/limitChoice';
import { useBetaFeaturesViewModel } from '../../../../viewModels/admin/useBetaFeaturesViewModel';
import { ToggleSwitch } from '../../../ui/ToggleSwitch';
import { LimitsView } from '../../../patient-chart/anesthesia/LimitsView';
import { strictLimitSettings } from '../../../../utils/anesthesia/strictLimits';
import { BetaBadge, BigButton, formBackPressed } from '../../../patient-chart/anesthesia/parts';
import { AnesthesiaSettings } from './AnesthesiaSettings';

interface Props {
  /** True on a demo server: the switches are shown and cannot be moved. */
  demo?: boolean;
}

export default function BetaFeaturesView({ demo = false }: Props) {
  const colors = useThemeColors();
  const [draft, setDraft] = useState<LimitSettings | null>(null);
  const vm = useBetaFeaturesViewModel();
  const locked = demo || vm.changingKey !== null;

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
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert">{vm.loadError}</Text>
        <BigButton label="Try again" variant="outline" compact onPress={() => void vm.reload()} />
      </View>
    );
  }

  const closeLimits = () => {
    setDraft(null);
    vm.clearLimitError();
  };

  return (
    <View style={styles.content} testID="admin-beta-features">
      <Text style={[styles.text, { color: colors.textSecondary }]} testID="admin-beta-features-intro">
        {betaFeaturesIntro(demo)}
      </Text>

      {vm.features.map((feature) => (
        <View
          key={feature.key}
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
          testID={`admin-beta-feature-${feature.key}`}
        >
          <View style={styles.head}>
            <View style={styles.headText}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: colors.text }]}>{feature.title}</Text>
                <BetaBadge label={betaBadgeLabelFor(feature.key)} testID={`admin-beta-feature-${feature.key}-badge`} />
              </View>
              <Text style={[styles.state, { color: colors.text }]}>{feature.enabled ? 'On' : 'Off'}</Text>
            </View>
            <View
              accessible
              accessibilityRole="switch"
              accessibilityLabel={feature.title}
              accessibilityState={{ checked: feature.enabled, disabled: locked }}
              onAccessibilityTap={() => {
                if (!locked) void vm.setEnabled(feature.key, !feature.enabled);
              }}
              testID={`admin-beta-feature-${feature.key}-switch`}
            >
              <ToggleSwitch
                value={feature.enabled}
                disabled={locked}
                onValueChange={(next) => {
                  if (!locked) void vm.setEnabled(feature.key, next);
                }}
              />
            </View>
          </View>
          <Text style={[styles.text, { color: colors.text }]}>{feature.description}</Text>
          {demo ? (
            <Text style={[styles.small, styles.demoLine, { color: colors.text }]} testID={`admin-beta-feature-${feature.key}-demo-line`}>
              {demoSwitchLine(feature)}
            </Text>
          ) : (
            <Text style={[styles.small, { color: colors.textSecondary }]} testID={`admin-beta-feature-${feature.key}-changed`}>
              {vm.changingKey === feature.key ? 'Switching…' : lastChangeLine(feature)}
            </Text>
          )}

          {feature.key === ANESTHESIA_RECORD_FEATURE ? (
            <View style={[styles.sub, { borderTopColor: colors.border }]} testID="admin-beta-limit-table">
              <Text style={[styles.subTitle, { color: colors.text }]}>Local anesthetic limits</Text>
              {feature.enabled ? (
                <>
                  <Text style={[styles.text, { color: colors.text }]}>{limitChoiceLine(vm.limitTable)}</Text>
                  {limitSourceLines(vm.limitChoice, vm.limitTable).map((line) => (
                    <Text key={line} style={[styles.small, { color: colors.textSecondary }]}>{line}</Text>
                  ))}
                  {pickedLine(vm.limitChoice) ? (
                    <Text style={[styles.small, { color: colors.textSecondary }]}>{pickedLine(vm.limitChoice)}</Text>
                  ) : null}
                  <BigButton
                    label={vm.limitTable ? 'Change the table' : 'Choose a table'}
                    variant="outline"
                    compact
                    onPress={() => setDraft(vm.limitChoice.settings)}
                    testID="admin-beta-choose-limit-table"
                  />
                  <AnesthesiaSettings vm={vm} demo={demo} />
                </>
              ) : (
                <Text style={[styles.text, { color: colors.textSecondary }]}>
                  Switch the anesthesia record on to choose the table its limit check uses.
                </Text>
              )}
            </View>
          ) : null}
        </View>
      ))}

      {vm.notice ? (
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert" testID="admin-beta-notice">{vm.notice}</Text>
      ) : null}

      <Modal
        visible={draft !== null}
        animationType="slide"
        // Android's Back. The form decides, as every form of the record does: untouched it
        // closes, with a choice tapped or a row typed it asks "Close this form?" first.
        onRequestClose={() => {
          if (!formBackPressed()) closeLimits();
        }}
      >
        {/* A Modal is its own window: it needs its own provider for the safe area to apply. */}
        <SafeAreaProvider>
          <SafeAreaView style={[styles.modal, { backgroundColor: colors.background }]}>
            {draft ? (
              <LimitsView
                settings={draft}
                inUse={vm.limitChoice.settings}
                onChange={(next) => {
                  vm.clearLimitError();
                  setDraft(next);
                }}
                onClose={closeLimits}
                saving={vm.savingLimit}
                saveError={vm.limitError}
                onSave={() => {
                  // Saved with the own table's numbers in their plain form (strictLimits.ts);
                  // LimitsView offers Save only when every number was read.
                  const strict = strictLimitSettings(draft);
                  if (!strict.ok) return;
                  void vm.saveLimit(strict.settings).then((ok) => {
                    if (ok) setDraft(null);
                  });
                }}
              />
            ) : null}
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  center: {
    padding: spacing.xl,
    alignItems: 'center',
  },
  content: {
    padding: spacing.md,
    gap: spacing.md,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headText: {
    flex: 1,
  },
  title: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  state: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  text: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  small: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
  demoLine: {
    fontWeight: typography.fontWeight.semibold,
  },
  sub: {
    borderTopWidth: 1,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  subTitle: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  modal: {
    flex: 1,
  },
});
