// apps/mobile/src/components/patient-chart/clinical-lists/CodePickerField.tsx
// The problem form's "ICD-10 code (optional)" field (Q42): the picked code with Remove, a search
// box, and up to MAX_SHOWN results. Searches the common codes on the phone (offline) and the
// server's full list when it answers. Stateless: ListItemFormSheet owns the search state
// (useProblemCodeSearch) because hooks must run outside the sheet's Portal.
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { PickedCode } from '@firstline/shared/clinical';
import { BottomSheetTextInput } from '../../BottomSheet';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { codeSourceLine, type CodeEntry } from '../../../utils/icd10Codes';
import type { ProblemCodeSearch } from './useProblemCodeSearch';

type Colors = ReturnType<typeof useThemeColors>;

export const MAX_SHOWN = 10;

export const CodePickerField: React.FC<{
  code: PickedCode | null;
  search: ProblemCodeSearch;
  onPick: (entry: CodeEntry) => void;
  onRemove: () => void;
  colors: Colors;
}> = ({ code, search, onPick, onRemove, colors }) => {
  const shown = search.results.slice(0, MAX_SHOWN);
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>ICD-10 code (optional)</Text>

      {code && (
        <View style={[styles.picked, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}>
          <Text style={[styles.pickedText, { color: colors.text }]} testID="list-item-code">
            <Text style={styles.codeBold}>{code.code}</Text>
            {` · ${code.description}`}
          </Text>
          <TouchableOpacity
            style={[styles.smallButton, { borderColor: colors.border }]}
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel={`Remove code ${code.code}`}
          >
            <Text style={[styles.smallButtonText, { color: colors.textSecondary }]}>Remove</Text>
          </TouchableOpacity>
        </View>
      )}

      <BottomSheetTextInput
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
        value={search.query}
        onChangeText={search.setQuery}
        placeholder={code ? 'Search to change the code' : 'Search words or a code, e.g. asthma or J45'}
        placeholderTextColor={colors.textTertiary}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        maxLength={200}
        accessibilityLabel="Search ICD-10 codes"
        testID="list-item-code-search"
      />

      {search.searchable && (
        <View style={styles.results}>
          <Text style={[styles.help, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
            {codeSourceLine(search)}
          </Text>
          {shown.map((entry) => (
            <TouchableOpacity
              key={entry.code}
              style={[styles.result, { borderColor: colors.border }]}
              onPress={() => onPick(entry)}
              accessibilityRole="button"
              accessibilityLabel={`${entry.code}, ${entry.display}`}
              accessibilityHint="Sets this code"
            >
              <Text style={[styles.resultCode, { color: colors.text }]}>{entry.code}</Text>
              <Text style={[styles.resultText, { color: colors.text }]}>{entry.display}</Text>
            </TouchableOpacity>
          ))}
          {search.results.length > MAX_SHOWN && (
            <Text style={[styles.help, { color: colors.textSecondary }]}>
              {`Showing ${MAX_SHOWN} of ${search.results.length}. Add words to narrow the list.`}
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  field: {
    gap: spacing.xs,
  },
  label: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  picked: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pickedText: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 180,
    fontSize: typography.fontSize.base,
  },
  codeBold: {
    fontWeight: typography.fontWeight.semibold,
  },
  smallButton: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  smallButtonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: typography.fontSize.md,
    minHeight: 44,
  },
  results: {
    gap: spacing.xs,
  },
  result: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
  },
  resultCode: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  resultText: {
    fontSize: typography.fontSize.base,
  },
  help: {
    fontSize: typography.fontSize.sm,
  },
});
