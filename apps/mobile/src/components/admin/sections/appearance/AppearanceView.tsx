// apps/mobile/src/components/admin/sections/appearance/AppearanceView.tsx
//
// Admin "Appearance" on the phone (admin parity M6d), the web section's two cards in a phone
// layout: the two organization colours with a live preview of the app in light and dark, the
// contrast notes and status warnings, "Use these colors on patient pages", a reset, Save; then
// the three logos. Same routes and the same rules as the web. Saved colours apply to staff pages
// and phones for everyone; status colours never change. On a demo everything is shown and
// locked, as Privacy Settings does: the server would refuse the change anyway.

import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, RotateCcw } from 'lucide-react-native';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { getBaseUrl } from '../../../../config';
import { resolveServerUrl } from '../../../../utils/orgProfile';
import { Button } from '../../../ui/Button';
import { ToggleSwitch } from '../../../ui/ToggleSwitch';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { useAppearanceViewModel } from '../../../../viewModels/admin/useAppearanceViewModel';
import { adjustmentLine, logoPath, warningLine } from '../../../../utils/admin/appearance';
import { ColorField } from './ColorField';
import { AppearancePreview, PatientPagePreview } from './AppearancePreview';
import { AppearanceLogos } from './AppearanceLogos';

interface Props {
  /** True on a demo server: shown, not changed. */
  demo?: boolean;
}

const absolute = (path: string | null): string | null => (path ? resolveServerUrl(getBaseUrl(), path) : null);

export default function AppearanceView({ demo = false }: Props) {
  const colors = useThemeColors();
  const vm = useAppearanceViewModel();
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

  const name = vm.profile?.displayName ?? 'Firstline';
  const logoUri = absolute(logoPath(vm.profile, 'square'));
  const card = [styles.card, { backgroundColor: colors.surface, borderColor: colors.border }];

  return (
    <View style={styles.content} testID="admin-appearance">
      {demo ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {`${DEMO_BLOCKED_MESSAGE}: the colors and logos are shown, not changed.`}
        </Text>
      ) : null}

      <View style={card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Colors</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          Pick a primary and a secondary color. Firstline works out the shades for light and dark mode and keeps text
          readable. Once saved, staff pages and the iPhone app use them for everyone (no switch), and patient pages too
          when you turn that on below. Status colors (errors, warnings, allergies) never change.
        </Text>

        <ColorField
          label="Primary"
          hint="Buttons, links and the focus ring."
          value={vm.form.primaryColor}
          onChange={v => vm.setForm({ primaryColor: v })}
          suggestions={vm.suggested}
          error={vm.errors.primaryColor}
          locked={locked}
          testID="appearance-primary"
        />
        <ColorField
          label="Secondary"
          hint="Highlights, progress and the patient page glow."
          value={vm.form.secondaryColor}
          onChange={v => vm.setForm({ secondaryColor: v })}
          suggestions={vm.suggested}
          error={vm.errors.secondaryColor}
          locked={locked}
          testID="appearance-secondary"
        />

        <View style={styles.resetRow}>
          <Button
            variant="outline"
            size="sm"
            leftIcon={RotateCcw}
            onPress={vm.reset}
            disabled={locked || (!vm.form.primaryColor && !vm.form.secondaryColor)}
            testID="appearance-reset"
          >
            Reset to Firstline defaults
          </Button>
          {vm.resetPending ? (
            <Text style={[styles.caption, styles.flex, { color: colors.textSecondary }]} testID="appearance-reset-pending">
              Save to go back to Firstline’s greyscale on every page and phone.
            </Text>
          ) : null}
        </View>

        <Text style={[styles.bodyStrong, { color: colors.text }]}>Preview</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          Staff pages and the iPhone app look like this after you save. Nothing changes until then.
        </Text>
        <AppearancePreview theme={vm.theme} name={name} logoUri={logoUri} />

        {!vm.picked ? (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            Showing Firstline’s colors. Pick a color to see it above.
          </Text>
        ) : vm.theme.adjusted.length === 0 ? (
          <Text style={[styles.caption, { color: colors.textSecondary }]} testID="appearance-contrast-notes">
            Your colors read well in light and dark mode. Nothing was changed.
          </Text>
        ) : (
          <View style={[styles.notes, { borderColor: colors.border }]} testID="appearance-contrast-notes">
            <Text style={[styles.caption, { color: colors.text }]}>
              So that everything stays readable, the preview uses a different shade here:
            </Text>
            {vm.theme.adjusted.map(a => (
              <Text key={`${a.mode}-${a.key}`} style={[styles.caption, { color: colors.textSecondary }]}>
                {adjustmentLine(a)}
              </Text>
            ))}
          </View>
        )}

        {vm.theme.warnings.map(w => (
          <View
            key={`${w.color}-${w.status}`}
            style={[styles.warning, { borderColor: colors.warning, backgroundColor: colors.warning + '15' }]}
            testID="appearance-status-warning"
          >
            <AlertTriangle size={16} color={colors.warningText} />
            <Text style={[styles.caption, styles.flex, { color: colors.text }]}>
              {`${warningLine(w)} People may take it for a warning or a confirmation. You can still save it.`}
            </Text>
          </View>
        ))}

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Text style={[styles.bodyStrong, { color: colors.text }]}>Patient pages</Text>
        <PatientPagePreview theme={vm.theme} name={name} logoUri={logoUri} />
        <Pressable
          onPress={() => {
            if (!locked) vm.setForm({ brandPatientPages: !vm.form.brandPatientPages });
          }}
          disabled={locked}
          accessibilityRole="switch"
          accessibilityLabel="Use these colors on patient pages"
          accessibilityState={{ checked: vm.form.brandPatientPages, disabled: locked }}
          testID="appearance-patient-pages"
          style={styles.switchRow}
        >
          <View style={styles.flex}>
            <Text style={[styles.body, { color: colors.text }]}>Use these colors on patient pages</Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>
              The intake form, new patient page, prescription page, video call page and privacy notice. Off: they keep
              Firstline’s colors.
            </Text>
          </View>
          <View pointerEvents="none">
            <ToggleSwitch value={vm.form.brandPatientPages} disabled={locked} onValueChange={() => undefined} />
          </View>
        </Pressable>

        <Button
          variant="primary"
          onPress={vm.save}
          loading={vm.saving}
          disabled={locked || !vm.changed}
          testID="appearance-save"
        >
          Save colors
        </Button>
      </View>

      {vm.notice ? (
        <Text
          style={[styles.caption, { color: vm.notice.kind === 'error' ? colors.errorText : colors.textSecondary }]}
          accessibilityRole={vm.notice.kind === 'error' ? 'alert' : undefined}
          accessibilityLiveRegion="polite"
          testID="appearance-notice"
        >
          {vm.notice.text}
        </Text>
      ) : null}

      <AppearanceLogos vm={vm} absolute={absolute} locked={demo} />

      <ConfirmDialog
        visible={vm.confirming}
        title="Save a color that looks like a status color?"
        message="People may read it as a warning or a confirmation. Status colors themselves don’t change."
        variant="warning"
        confirmLabel="Save anyway"
        cancelLabel="Go back"
        loading={vm.saving}
        onConfirm={vm.confirmSave}
        onCancel={vm.cancelConfirm}
      >
        {vm.theme.warnings.map(w => (
          <View key={`${w.color}-${w.status}`} style={styles.warningItem}>
            <View style={[styles.dot, { backgroundColor: w.value, borderColor: colors.border }]} />
            <View style={[styles.dot, { backgroundColor: w.statusColor, borderColor: colors.border }]} />
            <Text style={[styles.caption, styles.flex, { color: colors.text }]}>{warningLine(w)}</Text>
          </View>
        ))}
      </ConfirmDialog>
    </View>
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
  flex: { flex: 1 },
  resetRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  notes: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm, gap: 4 },
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  divider: { height: 1, marginVertical: spacing.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  warningItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  dot: { width: 16, height: 16, borderRadius: 4, borderWidth: 1 },
});
