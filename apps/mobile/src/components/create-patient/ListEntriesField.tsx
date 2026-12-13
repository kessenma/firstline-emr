// apps/mobile/src/components/create-patient/ListEntriesField.tsx
// "Add another" list of plain-text entries, one input per item: the phone version of the web's
// ListEntriesInput (create-patient form). Each filled entry becomes one list row on publish.

import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Plus, X } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../utils/theme';
import { TextInputField } from '../form/TextInputField';

export interface ListEntriesFieldProps {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  /** Singular noun for the buttons and spoken labels ("medicine"). */
  noun: string;
  maxLength?: number;
  maxEntries?: number;
  /** Prefix for test ids, e.g. "medication". */
  testID?: string;
}

export function ListEntriesField({
  label,
  values,
  onChange,
  placeholder,
  noun,
  maxLength = 255,
  maxEntries = 30,
  testID,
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

  const removeAt = (index: number) => {
    const next = rows.filter((_, i) => i !== index);
    onChange(next.length > 0 ? next : ['']);
    setFocusIndex(null);
  };

  const add = () => {
    if (!canAdd) return;
    setFocusIndex(rows.length);
    onChange([...rows, '']);
  };

  return (
    <View style={styles.container} testID={testID ? `${testID}-list` : undefined}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      {rows.map((value, index) => (
        <View key={index} style={styles.row}>
          <TextInputField
            value={value}
            onChangeText={(v) => setAt(index, v)}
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
          {(rows.length > 1 || value !== '') && (
            <TouchableOpacity
              onPress={() => removeAt(index)}
              style={styles.removeButton}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${noun} ${index + 1}`}
              hitSlop={4}
            >
              <X size={18} color={colors.textSecondary} />
            </TouchableOpacity>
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
        accessibilityLabel={`Add another ${noun}`}
        accessibilityState={{ disabled: !canAdd }}
        testID={testID ? `${testID}-add` : undefined}
      >
        <Plus size={16} color={colors.primary} />
        <Text style={[styles.addText, { color: colors.primary }]}>Add another {noun}</Text>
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
