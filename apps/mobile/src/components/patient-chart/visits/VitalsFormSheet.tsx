// apps/mobile/src/components/patient-chart/visits/VitalsFormSheet.tsx
// Add vitals (any of temperature, pulse, respiration, blood pressure, SpO2, height, weight) or
// edit one reading, in a bottom sheet. Heights, weights and temperatures start in the viewer's
// units with a unit toggle per field that converts what was typed (Q74); values
// outside the usual range are warned about, never blocked; BMI shows once height and weight are
// in. Says where the vitals go: the chosen visit, today's open visit, or a new one (Q73).
//
// Hooks run in this component's body (outside the sheet's Portal) and plain values go into the
// sheet's children: the Portal detaches React context (chart CLAUDE.md, BottomSheet). Mount it
// next to VisitsView, never inside another sheet.
import React from 'react';
import { shown as shownLabel } from '../../../i18n/words';
import { t } from '@firstline/shared/i18n';
import { View, Text, StyleSheet } from 'react-native';
import { VITAL_SIGNS, type VitalSignKey } from '@firstline/shared/visits';
import { BottomSheet, BottomSheetTextInput } from '../../BottomSheet';
import { FormFooter, FormLayout } from '../../form/FormLayout';
import { useIsDarkMode, useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { MeasureEntryField } from '../../units/MeasureEntryField';
import { keepsLtr } from '../../../i18n/neverMirrors';
import { useVisits } from './VisitsContext';
import {
  SCALAR_VITALS,
  VITAL_ORDER,
  cleanDecimalTyping,
  formatNumber,
  isMeasureVital,
  type ScalarVitalKey,
  type VitalsDraft,
} from './visitsLogic';

type Colors = ReturnType<typeof useThemeColors>;

const NumberInput: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  colors: Colors;
  placeholder?: string;
  testID?: string;
}> = ({ label, value, onChange, colors, placeholder, testID }) => (
  <BottomSheetTextInput
    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
    value={value}
    onChangeText={(t) => onChange(cleanDecimalTyping(t))}
    placeholder={placeholder}
    placeholderTextColor={colors.textTertiary}
    keyboardType="decimal-pad"
    maxLength={8}
    accessibilityLabel={label}
    testID={testID}
  />
);

export const VitalsFormSheet: React.FC = () => {
  const colors = useThemeColors();
  const isDark = useIsDarkMode();
  const vm = useVisits();
  const { form } = vm;
  const draft = form.draft;
  const shown: VitalSignKey[] = form.mode === 'edit' && form.editKey ? [form.editKey] : [...VITAL_ORDER];

  const setScalar = (key: ScalarVitalKey, patch: Partial<VitalsDraft[ScalarVitalKey]>) =>
    vm.setDraft({ ...draft, [key]: { ...draft[key], ...patch } });

  const title = form.mode === 'add' ? t('Add vitals') : vm.editTitle;
  const warnColor = isDark ? colors.warning : colors.warningDark;

  return (
    <BottomSheet
      visible={form.visible}
      onClose={vm.closeForm}
      title={title}
      snapPoint={90}
      showHandle
      showCloseButton
      // The form brings its own scroll view and footer (FormLayout, UI-11).
      rawContent
      // Save sits at the bottom of the form: keep the tab bar from drawing over it.
      hideTabBarWhileOpen
    >
      <FormLayout
        contentContainerStyle={styles.body}
        error={form.error}
        footer={
          <FormFooter
            onCancel={vm.closeForm}
            onSubmit={() => void vm.submitForm()}
            submitLabel={form.mode === 'add' ? 'Save vitals' : 'Save'}
            submitting={form.saving}
            submitTestID="vitals-save"
          />
        }
      >
        {vm.targetText ? (
          <Text style={[styles.target, { color: colors.text }]} testID="vitals-target">
            {vm.targetText}
          </Text>
        ) : null}

        {shown.map((key) => {
          if (key === 'blood_pressure') {
            return (
              <View key={key} style={styles.field}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Blood pressure</Text>
                {/* Systolic stays on the left in every language (i18n/neverMirrors.ts). */}
                <View style={[styles.inputRow, keepsLtr()]}>
                  <View style={styles.bpInput}>
                    <NumberInput
                      label="Systolic"
                      value={draft.systolic}
                      onChange={(v) => vm.setDraft({ ...draft, systolic: v })}
                      colors={colors}
                      placeholder="Systolic"
                      testID="vital-systolic"
                    />
                  </View>
                  <Text style={[styles.slash, { color: colors.textSecondary }]}>/</Text>
                  <View style={styles.bpInput}>
                    <NumberInput
                      label="Diastolic"
                      value={draft.diastolic}
                      onChange={(v) => vm.setDraft({ ...draft, diastolic: v })}
                      colors={colors}
                      placeholder="Diastolic"
                      testID="vital-diastolic"
                    />
                  </View>
                  <Text style={[styles.unit, { color: colors.textSecondary }]}>mmHg</Text>
                </View>
              </View>
            );
          }
          if (!(SCALAR_VITALS as readonly string[]).includes(key)) return null;
          const k = key as ScalarVitalKey;
          const def = VITAL_SIGNS[k];
          if (isMeasureVital(k)) {
            // Starts in the viewer's units; the toggle converts what was typed (Q74).
            return (
              <View key={k} style={styles.field}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{shownLabel(def.label)}</Text>
                <MeasureEntryField
                  label={shownLabel(def.label)}
                  kind={k}
                  entry={draft[k]}
                  onChange={(next) => vm.setDraft({ ...draft, [k]: next })}
                  testID={`vital-${k}`}
                  InputComponent={BottomSheetTextInput}
                />
              </View>
            );
          }
          return (
            <View key={k} style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{shownLabel(def.label)}</Text>
              {/* The number, then its unit, in every language. */}
              <View style={[styles.inputRow, keepsLtr()]}>
                <View style={styles.valueInput}>
                  <NumberInput
                    label={shownLabel(def.label)}
                    value={draft[k].value}
                    onChange={(v) => setScalar(k, { value: v })}
                    colors={colors}
                    testID={`vital-${k}`}
                  />
                </View>
                <Text style={[styles.unit, { color: colors.textSecondary }]}>{def.units[0].label}</Text>
              </View>
            </View>
          );
        })}

        {form.mode === 'add' && vm.bmiPreview !== null && (
          <Text style={[styles.help, { color: colors.textSecondary }]} testID="vitals-bmi">
            {t('BMI {bmi}, worked out from height and weight (not saved as a reading).', {
              bmi: `${formatNumber(vm.bmiPreview)} kg/m²`,
            })}
          </Text>
        )}

        {vm.warnings.map((w) => (
          <Text key={w} style={[styles.warning, { color: warnColor }]}>
            {w}
          </Text>
        ))}

        <Text style={[styles.help, { color: colors.textSecondary }]}>
          Saved on this phone first; it reaches the server when the phone is online.
        </Text>
      </FormLayout>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  body: {
    gap: spacing.md,
    padding: spacing.lg,
  },
  target: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  field: {
    gap: spacing.xs,
  },
  label: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  inputRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  valueInput: {
    flexGrow: 1,
    flexBasis: 120,
  },
  bpInput: {
    flexGrow: 1,
    flexBasis: 90,
  },
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: typography.fontSize.md,
    minHeight: 44,
  },
  slash: {
    fontSize: typography.fontSize.lg,
  },
  unit: {
    fontSize: typography.fontSize.base,
    minWidth: 40,
  },
  help: {
    fontSize: typography.fontSize.sm,
  },
  warning: {
    fontSize: typography.fontSize.base,
  },
});
