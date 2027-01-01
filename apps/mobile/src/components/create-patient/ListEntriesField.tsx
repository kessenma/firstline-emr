// apps/mobile/src/components/create-patient/ListEntriesField.tsx
// "Add another" list of plain-text entries, one input per item: the phone version of the web's
// ListEntriesInput (create-patient form). Each filled entry becomes one list row on publish.
// An optional detail per entry (a surgery's date, a family member's relation; Q68) sits under
// its entry and is kept in a parallel array with the same index.

import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Plus, X } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../utils/theme';
import { TextInputField } from '../form/TextInputField';
import { formatDateTyping } from '../patient-chart/clinical-lists/clinicalListsLogic';
import { t } from '@firstline/shared/i18n';

export interface ListEntryDetail {
  values: string[];
  onChange: (next: string[]) => void;
  /** "date" is typed as YYYY-MM-DD (as the chart's date fields); "text" is free text. */
  type: 'date' | 'text';
  /** Spoken label, e.g. "Date". */
  label: string;
  placeholder: string;
  maxLength?: number;
}

export interface ListEntriesFieldProps {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  /** Singular noun for the buttons and spoken labels ("medicine"). */
  noun: string;
  /** The whole "Add another medicine" sentence, translated. Without it: "Add another " + noun. */
  addAnotherLabel?: string;
  maxLength?: number;
  maxEntries?: number;
  /** Prefix for test ids, e.g. "medication". */
  testID?: string;
  detail?: ListEntryDetail;
}

export function ListEntriesField({
  label,
  values,
  onChange,
  placeholder,
  noun,
  addAnotherLabel,
  maxLength = 255,
  maxEntries = 30,
  testID,
  detail,
}: ListEntriesFieldProps) {
  const colors = useThemeColors();
  // Index of a row just added, so its input opens the keyboard when it mounts.
  const [focusIndex, setFocusIndex] = useState<number | null>(null);

  // Always show at least one input.
  const rows = values.length > 0 ? values : [''];
  const lastIsEmpty = rows[rows.length - 1].trim() === '';
  const canAdd = !lastIsEmpty && rows.length < maxEntries;

  const setAt = (index: number, value: string) =>
    onChange(rows.map((v, i) => (i === index ? value : v)));

  const detailAt = (index: number) => detail?.values[index] ?? '';
  const setDetailAt = (index: number, value: string) => {
    if (!detail) return;
    detail.onChange(rows.map((_, i) => (i === index ? value : detailAt(i))));
  };

  const removeAt = (index: number) => {
    const next = rows.filter((_, i) => i !== index);
    onChange(next.length > 0 ? next : ['']);
    if (detail) {
      const nextDetails = rows
        .map((_, i) => detailAt(i))
        .filter((_, i) => i !== index);
      detail.onChange(nextDetails.length > 0 ? nextDetails : ['']);
    }
    setFocusIndex(null);
  };

  const add = () => {
    if (!canAdd) return;
    setFocusIndex(rows.length);
    onChange([...rows, '']);
  };

  return (
    <View
      style={styles.container}
      testID={testID ? `${testID}-list` : undefined}
    >
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      {rows.map((value, index) => (
        <View key={index} style={styles.entry}>
          <View style={styles.row}>
            <TextInputField
              value={value}
              onChangeText={v => setAt(index, v)}
              placeholder={placeholder}
              maxLength={maxLength}
              accessibilityLabel={`${label}, ${noun} ${index + 1}`}
              autoFocus={index === focusIndex}
              returnKeyType={index === rows.length - 1 ? 'done' : 'next'}
              onSubmitEditing={() => {
                if (index === rows.length - 1 && value.trim() !== '') add();
              }}
              containerStyle={styles.input}
              testID={testID ? `${testID}-${index}` : undefined}
            />
            {(rows.length > 1 || value !== '' || detailAt(index) !== '') && (
              <TouchableOpacity
                onPress={() => removeAt(index)}
                style={styles.removeButton}
                accessibilityRole="button"
                accessibilityLabel={t('Remove {noun} {number}', { noun, number: index + 1 })}
                hitSlop={4}
              >
                <X size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
          {detail && (
            <TextInputField
              value={detailAt(index)}
              onChangeText={v =>
                setDetailAt(
                  index,
                  detail.type === 'date' ? formatDateTyping(v) : v,
                )
              }
              placeholder={detail.placeholder}
              maxLength={detail.type === 'date' ? 10 : detail.maxLength ?? 255}
              keyboardType={detail.type === 'date' ? 'number-pad' : 'default'}
              accessibilityLabel={t('{label} for {noun} {number}, optional', { label: detail.label, noun, number: index + 1 })}
              containerStyle={styles.detailInput}
              testID={testID ? `${testID}-${detail.type}-${index}` : undefined}
            />
          )}
        </View>
      ))}
      <TouchableOpacity
        onPress={add}
        disabled={!canAdd}
        style={[
          styles.addButton,
          { borderColor: colors.border, opacity: canAdd ? 1 : 0.5 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={addAnotherLabel ?? `Add another ${noun}`}
        accessibilityState={{ disabled: !canAdd }}
        testID={testID ? `${testID}-add` : undefined}
      >
        <Plus size={16} color={colors.primary} />
        <Text style={[styles.addText, { color: colors.primary }]}>
          {addAnotherLabel ?? `Add another ${noun}`}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
  },
  label: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
  entry: {
    gap: spacing.xs,
  },
  detailInput: {
    marginBottom: 0,
    marginRight: 44 + spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  input: {
    flex: 1,
    marginBottom: 0,
  },
  removeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
  addText: {
    fontSize: typography.fontSize.sm,
    fontWeight: '500',
  },
});
