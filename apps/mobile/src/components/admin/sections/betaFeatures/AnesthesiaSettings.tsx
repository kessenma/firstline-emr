// apps/mobile/src/components/admin/sections/betaFeatures/AnesthesiaSettings.tsx
// Under the anesthesia record in Beta features, while it is on (admin parity M5b): the two
// settings the web's section has besides the limit table, with the web's words.
//   - Clearances needed before surgery (GET/POST /api/anesthesia/clearance-setting)
//   - The switch that lets a mission's anesthesia lead change the drug list and the templates
//     (saved with the organization's profile; its state is read back from the server)
// The drug list and the templates are edited on the web admin (Q7): two rows open it there.
//
// On a demo both are locked, as on the web: the clearance card shows what it does in place of
// its choices, and the switch shows its state without moving.
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Lock } from 'lucide-react-native';
import {
  CLEARED_STATUS,
  DEFAULT_SURGERY_CLEARANCE,
  LEADS_SWITCH_LINES,
  LEADS_SWITCH_OFF_UNTIL,
  LEADS_SWITCH_TITLE,
  LEADS_SWITCH_UNKNOWN,
  SURGERY_CLEARANCE_OPTIONS,
} from '@firstline/shared/anesthesia';
import { demoAdminPartDescription } from '@firstline/shared/admin';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import type { BetaFeaturesViewModel } from '../../../../viewModels/admin/useBetaFeaturesViewModel';
import { ToggleSwitch } from '../../../ui/ToggleSwitch';
import { BigButton } from '../../../patient-chart/anesthesia/parts';
import { WebOnlyPartRow } from '../../shared/WebOnlyPartRow';

type SettingsVm = Pick<
  BetaFeaturesViewModel,
  | 'settingsLoading'
  | 'settingsError'
  | 'reloadSettings'
  | 'clearance'
  | 'savingClearance'
  | 'setClearance'
  | 'leadsMayChange'
  | 'savingLeads'
  | 'setLeadsSwitch'
  | 'settingsNotice'
>;

interface Props {
  vm: SettingsVm;
  demo: boolean;
}

/** The web's words above the three choices. */
export const CLEARANCE_INTRO = `A chart shows two marks: "Triage: cleared" and "Anesthesia: ready". Pick which of them a patient needs before the status can be set to ${CLEARED_STATUS}. The first choice is how the app works without this setting.`;
export const CLEARANCE_FOOTNOTE =
  'Phones that have not been updated keep working. With a choice other than the first, a status they send as cleared stays as it was until the marks asked for are in.';

/** A part a demo shows without its controls: what it does, and why it is locked. */
function DemoPartNote({ text, testID }: { text: string | null; testID: string }) {
  const colors = useThemeColors();
  return (
    <View style={[styles.demoNote, { borderColor: colors.border }]} testID={testID}>
      {text ? <Text style={[styles.text, { color: colors.text }]}>{text}</Text> : null}
      <View style={styles.row}>
        <Lock size={14} color={colors.textSecondary} />
        <Text style={[styles.small, styles.strong, { color: colors.text }]}>{DEMO_BLOCKED_MESSAGE}</Text>
      </View>
    </View>
  );
}

export function AnesthesiaSettings({ vm, demo }: Props) {
  const colors = useThemeColors();

  if (vm.settingsLoading && !vm.clearance) {
    return (
      <View style={styles.center} testID="admin-beta-settings-loading">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (vm.settingsError) {
    return (
      <View style={styles.block}>
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert">
          {vm.settingsError}
        </Text>
        <BigButton label="Try again" variant="outline" compact onPress={() => void vm.reloadSettings()} />
      </View>
    );
  }

  const rule = vm.clearance?.rule ?? DEFAULT_SURGERY_CLEARANCE;
  const leadsKnown = typeof vm.leadsMayChange === 'boolean';
  const leadsOn = vm.leadsMayChange === true;
  const leadsLocked = demo || !leadsKnown || vm.savingLeads;

  return (
    <View style={styles.block} testID="admin-beta-anesthesia-settings">
      {/* Clearances needed before surgery */}
      <View style={[styles.sub, { borderTopColor: colors.border }]} testID="admin-beta-clearance">
        <Text style={[styles.subTitle, { color: colors.text }]}>Clearances needed before surgery</Text>
        {demo ? (
          <DemoPartNote
            text={demoAdminPartDescription('beta-features/clearance-setting')}
            testID="admin-beta-clearance-demo"
          />
        ) : (
          <>
            <Text style={[styles.text, { color: colors.textSecondary }]}>{CLEARANCE_INTRO}</Text>
            <View accessibilityRole="radiogroup" style={styles.options}>
              {SURGERY_CLEARANCE_OPTIONS.map((option) => {
                const chosen = rule === option.key;
                return (
                  <TouchableOpacity
                    key={option.key}
                    testID={`admin-beta-clearance-${option.key}`}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: chosen, disabled: vm.savingClearance }}
                    accessibilityLabel={option.label}
                    accessibilityHint={option.help}
                    disabled={vm.savingClearance}
                    onPress={() => {
                      if (!chosen) void vm.setClearance(option.key);
                    }}
                    style={[
                      styles.option,
                      { borderColor: chosen ? colors.primary : colors.border, backgroundColor: colors.surface },
                      chosen && styles.optionChosen,
                    ]}
                  >
                    <View
                      style={[styles.radio, { borderColor: chosen ? colors.primary : colors.borderStrong }]}
                    >
                      {chosen ? <View style={[styles.radioDot, { backgroundColor: colors.primary }]} /> : null}
                    </View>
                    <View style={styles.optionText}>
                      <Text style={[styles.text, styles.strong, { color: colors.text }]}>{option.label}</Text>
                      <Text style={[styles.small, { color: colors.textSecondary }]}>{option.help}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
            {vm.savingClearance ? (
              <Text style={[styles.small, { color: colors.textSecondary }]}>Saving…</Text>
            ) : null}
            <Text style={[styles.small, { color: colors.textSecondary }]}>{CLEARANCE_FOOTNOTE}</Text>
          </>
        )}
      </View>

      {/* The leads' switch */}
      <View style={[styles.sub, { borderTopColor: colors.border }]} testID="admin-beta-leads">
        <Text style={[styles.subTitle, { color: colors.text }]}>{LEADS_SWITCH_TITLE}</Text>
        <Text style={[styles.text, { color: colors.textSecondary }]}>{LEADS_SWITCH_OFF_UNTIL}</Text>
        <View style={styles.row}>
          <View
            accessible
            accessibilityRole="switch"
            accessibilityLabel={LEADS_SWITCH_TITLE}
            accessibilityState={{ checked: leadsOn, disabled: leadsLocked }}
            onAccessibilityTap={() => {
              if (!leadsLocked) void vm.setLeadsSwitch(!leadsOn);
            }}
            testID="admin-beta-leads-switch"
          >
            <ToggleSwitch
              value={leadsOn}
              disabled={leadsLocked}
              onValueChange={(next) => {
                if (!leadsLocked) void vm.setLeadsSwitch(next);
              }}
            />
          </View>
          <Text style={[styles.text, styles.strong, styles.flex, { color: colors.text }]} testID="admin-beta-leads-state">
            {!leadsKnown ? LEADS_SWITCH_UNKNOWN : leadsOn ? 'On' : 'Off'}
          </Text>
          {vm.savingLeads ? <ActivityIndicator color={colors.primary} accessibilityLabel="Saving" /> : null}
        </View>
        {LEADS_SWITCH_LINES.map((line) => (
          <View key={line.key} style={styles.bulletRow}>
            <Text style={[styles.small, { color: colors.text }]}>{'\u2022'}</Text>
            <Text style={[styles.small, styles.flex, { color: colors.text }]}>{line.text}</Text>
          </View>
        ))}
        {demo ? (
          <DemoPartNote
            text={demoAdminPartDescription('beta-features/leads-edit-lists')}
            testID="admin-beta-leads-demo"
          />
        ) : null}
      </View>

      {vm.settingsNotice ? (
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert" testID="admin-beta-settings-notice">
          {vm.settingsNotice}
        </Text>
      ) : null}

      {/* Edited on the web admin (Q7) */}
      <View style={styles.webRows}>
        <WebOnlyPartRow part="beta-features/drug-list" title="Drug list" testID="admin-beta-drug-list-web" />
        <WebOnlyPartRow part="beta-features/templates" title="Case templates" testID="admin-beta-templates-web" />
      </View>
    </View>
  );
}

const line = (size: number) => Math.round(size * 1.3);

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  center: { padding: spacing.md, alignItems: 'center' },
  sub: { borderTopWidth: 1, marginTop: spacing.sm, paddingTop: spacing.sm, gap: spacing.xs },
  subTitle: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.bold,
  },
  text: { fontSize: typography.fontSize.md, lineHeight: line(typography.fontSize.md) },
  small: { fontSize: typography.fontSize.base, lineHeight: line(typography.fontSize.base) },
  strong: { fontWeight: typography.fontWeight.semibold },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bulletRow: { flexDirection: 'row', gap: spacing.sm, paddingLeft: spacing.xs },
  options: { gap: spacing.sm, marginTop: spacing.xs },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    minHeight: 44,
  },
  optionChosen: { borderWidth: 2 },
  optionText: { flex: 1, gap: 2 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  demoNote: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.md, gap: spacing.xs },
  webRows: { gap: spacing.sm, marginTop: spacing.sm },
});

export default AnesthesiaSettings;
