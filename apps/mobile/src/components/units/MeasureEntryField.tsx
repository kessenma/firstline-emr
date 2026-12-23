// apps/mobile/src/components/units/MeasureEntryField.tsx
// A height, weight or temperature field with its unit toggle (Q74), the phone's twin of the
// web's MeasureEntryField. It starts in the person's units (the caller builds the entry with
// `emptyMeasureEntry(kind, system)`); flipping the toggle converts the number typed so far.
// Heights in "ft/in" take two numbers and are stored as total inches.
//
// `InputComponent` lets a bottom sheet pass its own BottomSheetTextInput (the keyboard then
// moves the sheet); elsewhere a plain TextInput is used.
import React from 'react';
import { View, Text, StyleSheet, TextInput, type TextInputProps } from 'react-native';
import {
  ENTRY_UNITS,
  FEET_INCHES,
  switchEntryUnit,
  type MeasureEntry,
  type MeasureKind,
} from '@firstline/shared/visits';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { UnitToggle } from './UnitToggle';
import { keepsLtr } from '../../i18n/neverMirrors';
import { latinTyping } from '../../i18n/typedDigits';

/** Only digits and one point as the user types (decimal pads offer "," in some regions). */
export function cleanMeasureTyping(input: string): string {
  const t = latinTyping(input).replace(',', '.').replace(/[^\d.]/g, '');
  const i = t.indexOf('.');
  return i < 0 ? t : `${t.slice(0, i + 1)}${t.slice(i + 1).replace(/\./g, '')}`.slice(0, 8);
}

export const MeasureEntryField: React.FC<{
  /** What is measured ("Height"): names the inputs and the toggle. */
  label: string;
  kind: MeasureKind;
  entry: MeasureEntry;
  onChange: (next: MeasureEntry) => void;
  /** Toggle choices; defaults to `ENTRY_UNITS[kind]`. A stored unit not in the list is added. */
  units?: readonly string[];
  disabled?: boolean;
  testID?: string;
  InputComponent?: React.ComponentType<TextInputProps>;
}> = ({ label, kind, entry, onChange, units, disabled, testID, InputComponent = TextInput }) => {
  const colors = useThemeColors();
  const base = units ?? ENTRY_UNITS[kind];
  const choices = entry.unit && !base.includes(entry.unit) ? [...base, entry.unit] : base;
  const inputStyle = [
    styles.input,
    { color: colors.text, borderColor: colors.border, backgroundColor: colors.background },
  ];
  const common: TextInputProps = {
    keyboardType: 'decimal-pad',
    maxLength: 8,
    editable: !disabled,
    placeholderTextColor: colors.textTertiary,
  };
  return (
    // The number, then its unit (feet before inches), in every language (i18n/neverMirrors.ts).
    <View style={[styles.row, keepsLtr()]}>
      {entry.unit === FEET_INCHES ? (
        <>
          <View style={styles.part}>
            <InputComponent
              {...common}
              style={inputStyle}
              value={entry.feet ?? ''}
              onChangeText={(t) => onChange({ ...entry, feet: cleanMeasureTyping(t) })}
              accessibilityLabel={`${label} feet`}
              testID={testID ? `${testID}-feet` : undefined}
            />
            <Text style={[styles.suffix, { color: colors.textSecondary }]}>ft</Text>
          </View>
          <View style={styles.part}>
            <InputComponent
              {...common}
              style={inputStyle}
              value={entry.inches ?? ''}
              onChangeText={(t) => onChange({ ...entry, inches: cleanMeasureTyping(t) })}
              accessibilityLabel={`${label} inches`}
              testID={testID ? `${testID}-inches` : undefined}
            />
            <Text style={[styles.suffix, { color: colors.textSecondary }]}>in</Text>
          </View>
        </>
      ) : (
        <View style={styles.single}>
          <InputComponent
            {...common}
            style={inputStyle}
            value={entry.value}
            onChangeText={(t) => onChange({ ...entry, value: cleanMeasureTyping(t) })}
            accessibilityLabel={label}
            testID={testID}
          />
        </View>
      )}
      <UnitToggle
        units={choices}
        value={entry.unit}
        label={label}
        disabled={disabled}
        onChange={(unit) => onChange(switchEntryUnit(entry, unit))}
        testID={testID ? `${testID}-unit` : undefined}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  single: {
    flexGrow: 1,
    flexBasis: 110,
  },
  part: {
    flexGrow: 1,
    flexBasis: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: typography.fontSize.md,
    minHeight: 44,
  },
  suffix: {
    fontSize: typography.fontSize.base,
  },
});

export default MeasureEntryField;
