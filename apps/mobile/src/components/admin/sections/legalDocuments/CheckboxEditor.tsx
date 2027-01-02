// apps/mobile/src/components/admin/sections/legalDocuments/CheckboxEditor.tsx
//
// The checkboxes a patient ticks on the intake form (admin parity M6d), as the web's
// CheckboxEditor: each box's text, Required, its key, move up or down, remove, and Add (at most
// 12). The key links the same box across languages.

import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from 'lucide-react-native';
import type { ConsentCheckbox } from '@firstline/shared/org';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import {
  MAX_CHECKBOXES,
  addCheckbox,
  moveCheckbox,
  removeCheckbox,
  updateCheckbox,
} from '../../../../utils/admin/legalDocuments';

interface Props {
  value: ConsentCheckbox[];
  onChange: (v: ConsentCheckbox[]) => void;
  rtl: boolean;
  locked: boolean;
}

export function CheckboxEditor({ value, onChange, rtl, locked }: Props) {
  const colors = useThemeColors();
  return (
    <View style={[styles.card, { borderColor: colors.border }]} testID="legal-checkbox-editor">
      <Text style={[styles.bodyStrong, { color: colors.text }]}>Checkboxes patients tick</Text>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>
        At least one must be required. Keep the same boxes in every language: the key links them.
      </Text>
      {value.map((c, i) => (
        <View key={`${c.key}-${i}`} style={[styles.item, { borderColor: colors.border }]}>
          <TextInput
            value={c.text}
            onChangeText={text => onChange(updateCheckbox(value, i, { text }))}
            editable={!locked}
            multiline
            accessibilityLabel={`Checkbox ${i + 1} text`}
            testID={`legal-checkbox-text-${i}`}
            style={[
              styles.input,
              { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface },
              rtl && styles.rtlText,
            ]}
          />
          <View style={styles.row}>
            <Pressable
              onPress={() => onChange(updateCheckbox(value, i, { required: !c.required }))}
              disabled={locked}
              accessibilityRole="checkbox"
              accessibilityLabel="Required"
              accessibilityState={{ checked: c.required, disabled: locked }}
              testID={`legal-checkbox-required-${i}`}
              style={styles.required}
              hitSlop={6}
            >
              <View
                style={[
                  styles.tick,
                  { borderColor: c.required ? colors.primary : colors.borderStrong },
                  c.required && { backgroundColor: colors.primary },
                ]}
              >
                {c.required ? <Check size={12} color={colors.primaryForeground} /> : null}
              </View>
              <Text style={[styles.caption, { color: colors.text }]}>Required</Text>
            </Pressable>
            <Text style={[styles.caption, styles.flex, { color: colors.textSecondary }]} numberOfLines={1}>
              key: {c.key}
            </Text>
            <Button
              variant="ghost"
              size="icon-sm"
              icon={ArrowUp}
              accessibilityLabel="Move up"
              disabled={locked || i === 0}
              onPress={() => onChange(moveCheckbox(value, i, -1))}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              icon={ArrowDown}
              accessibilityLabel="Move down"
              disabled={locked || i === value.length - 1}
              onPress={() => onChange(moveCheckbox(value, i, 1))}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              icon={Trash2}
              accessibilityLabel="Remove"
              disabled={locked}
              onPress={() => onChange(removeCheckbox(value, i))}
            />
          </View>
        </View>
      ))}
      <Button
        variant="outline"
        size="sm"
        leftIcon={Plus}
        disabled={locked || value.length >= MAX_CHECKBOXES}
        onPress={() => onChange(addCheckbox(value))}
        testID="legal-checkbox-add"
      >
        Add checkbox
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.sm, gap: spacing.sm },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  flex: { flex: 1 },
  item: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm, gap: spacing.xs },
  input: {
    ...typeStyles.body,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    minHeight: 56,
    textAlignVertical: 'top',
  },
  rtlText: { writingDirection: 'rtl', textAlign: 'right' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  required: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  tick: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
