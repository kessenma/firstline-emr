// apps/mobile/src/components/patient-chart/visits/VitalsFormSheet.tsx
// Add vitals (any of temperature, pulse, respiration, blood pressure, SpO2, height, weight) or
// edit one reading, in a bottom sheet. Metric units first with a switch per field (Q74); values
// outside the usual range are warned about, never blocked; BMI shows once height and weight are
// in. Says where the vitals go: the chosen visit, today's open visit, or a new one (Q73).
//
// Hooks run in this component's body (outside the sheet's Portal) and plain values go into the
// sheet's children: the Portal detaches React context (chart CLAUDE.md, BottomSheet). Mount it
// next to VisitsView, never inside another sheet.
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { VITAL_SIGNS, type VitalSignKey } from '@firstline/shared/visits';
import { BottomSheet, BottomSheetTextInput } from '../../BottomSheet';
import { useIsDarkMode, useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { useVisits } from './VisitsContext';
import {
  SCALAR_VITALS,
  VITAL_ORDER,
  cleanDecimalTyping,
  formatNumber,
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

const UnitChoice: React.FC<{
  vital: ScalarVitalKey;
  index: number;
  onPick: (i: number) => void;
  colors: Colors;
}> = ({ vital, index, onPick, colors }) => {
  const units = VITAL_SIGNS[vital].units;
  if (units.length < 2) {
    return <Text style={[styles.unit, { color: colors.textSecondary }]}>{units[0].label}</Text>;
  }
  return (
    <View style={styles.units} accessibilityRole="radiogroup" accessibilityLabel={`${VITAL_SIGNS[vital].label} unit`}>
      {units.map((u, i) => {
        const selected = i === index;
        return (
          <TouchableOpacity
            key={u.ucum}
            style={[
              styles.unitChip,
              { borderColor: selected ? colors.primary : colors.border },
              selected && { backgroundColor: colors.primary },
            ]}
            onPress={() => onPick(i)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={u.label}
          >
            <Text style={[styles.unitChipText, { color: selected ? colors.textInverse : colors.text }]}>{u.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

export const VitalsFormSheet: React.FC = () => {
  const colors = useThemeColors();
  const isDark = useIsDarkMode();
  const vm = useVisits();
  const { form } = vm;
  const draft = form.draft;
  const shown: VitalSignKey[] = form.mode === 'edit' && form.editKey ? [form.editKey] : [...VITAL_ORDER];

  const setScalar = (key: ScalarVitalKey, patch: Partial<VitalsDraft[ScalarVitalKey]>) =>
    vm.setDraft({ ...draft, [key]: { ...draft[key], ...patch } });

  const title = form.mode === 'add' ? 'Add vitals' : vm.editTitle;
  const warnColor = isDark ? colors.warning : colors.warningDark;

  return (
    <BottomSheet
      visible={form.visible}
      onClose={vm.closeForm}
      title={title}
      snapPoint={90}
      showHandle
      showCloseButton
    >
      <View style={styles.body}>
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
                <View style={styles.inputRow}>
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
          return (
            <View key={k} style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{def.label}</Text>
              <View style={styles.inputRow}>
                <View style={styles.valueInput}>
                  <NumberInput
                    label={def.label}
                    value={draft[k].value}
                    onChange={(v) => setScalar(k, { value: v })}
                    colors={colors}
                    testID={`vital-${k}`}
                  />
                </View>
                <UnitChoice vital={k} index={draft[k].unitIndex} onPick={(i) => setScalar(k, { unitIndex: i })} colors={colors} />
              </View>
            </View>
          );
        })}

        {form.mode === 'add' && vm.bmiPreview !== null && (
          <Text style={[styles.help, { color: colors.textSecondary }]} testID="vitals-bmi">
            {`BMI ${formatNumber(vm.bmiPreview)} kg/m², worked out from height and weight (not saved as a reading).`}
          </Text>
        )}

        {vm.warnings.map((w) => (
          <Text key={w} style={[styles.warning, { color: warnColor }]}>
            {w}
          </Text>
        ))}

        {form.error && (
          <Text style={[styles.error, { color: isDark ? colors.error : colors.errorDark }]} accessibilityRole="alert">
            {form.error}
          </Text>
        )}

        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.footerButton, styles.outline, { borderColor: colors.border }]}
            onPress={vm.closeForm}
            disabled={form.saving}
            accessibilityRole="button"
          >
            <Text style={[styles.footerText, { color: colors.text }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.footerButton, { backgroundColor: colors.primary }]}
            onPress={() => void vm.submitForm()}
            disabled={form.saving}
            accessibilityRole="button"
            testID="vitals-save"
          >
            {form.saving ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <Text style={[styles.footerText, { color: colors.textInverse }]}>
                {form.mode === 'add' ? 'Save vitals' : 'Save'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
        <Text style={[styles.help, { color: colors.textSecondary }]}>
          Saved on this phone first; it reaches the server when the phone is online.
        </Text>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  body: {
    gap: spacing.md,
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
  units: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  unitChip: {
    borderWidth: 1,
    borderRadius: borderRadius.pill,
    minHeight: 44,
    minWidth: 48,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitChipText: {
    fontSize: typography.fontSize.base,
  },
  help: {
    fontSize: typography.fontSize.sm,
  },
  warning: {
    fontSize: typography.fontSize.base,
  },
  error: {
    fontSize: typography.fontSize.base,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'flex-end',
  },
  footerButton: {
    minHeight: 44,
    minWidth: 96,
    paddingHorizontal: spacing.base,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outline: {
    borderWidth: 1,
  },
  footerText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
});
