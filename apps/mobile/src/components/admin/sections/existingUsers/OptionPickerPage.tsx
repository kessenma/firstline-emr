// apps/mobile/src/components/admin/sections/existingUsers/OptionPickerPage.tsx
// A page of the person sheet for choosing from a long list (specialties, languages,
// countries): search at the top, a tick per row, a cap when the list has one. A page inside the
// sheet instead of a second sheet over it (plan D13: steps and sheets on the phone).
import React, { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Input } from '../../../ui/Input';

interface OptionPickerPageProps {
  options: readonly string[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
  /** Most that may be ticked; none when left out. */
  max?: number;
  searchPlaceholder: string;
  testID?: string;
}

/** The options with the ones already held first (a held value not in the list still shows). */
export function pickerOptions(options: readonly string[], selected: readonly string[]): string[] {
  const rest = options.filter((o) => !selected.includes(o));
  return [...selected, ...rest];
}

/** Ticks or unticks `value`; a tick past the cap is ignored. */
export function toggleOption(selected: readonly string[], value: string, max?: number): string[] {
  if (selected.includes(value)) return selected.filter((v) => v !== value);
  if (max !== undefined && selected.length >= max) return [...selected];
  return [...selected, value];
}

export function OptionPickerPage({
  options,
  selected,
  onChange,
  max,
  searchPlaceholder,
  testID,
}: OptionPickerPageProps) {
  const colors = useThemeColors();
  const [query, setQuery] = useState('');
  const list = useMemo(() => {
    const all = pickerOptions(options, selected);
    const q = query.trim().toLowerCase();
    return q ? all.filter((o) => o.toLowerCase().includes(q)) : all;
  }, [options, selected, query]);
  const full = max !== undefined && selected.length >= max;

  return (
    <View style={styles.container} testID={testID}>
      <Input
        placeholder={searchPlaceholder}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        accessibilityLabel={searchPlaceholder}
      />
      <Text style={[typeStyles.caption, styles.note, { color: colors.textSecondary }]}>
        {max !== undefined
          ? `${selected.length} of at most ${max} chosen${full ? '. Untick one to choose another.' : ''}`
          : `${selected.length} chosen`}
      </Text>
      <FlatList
        data={list}
        keyExtractor={(item) => item}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={20}
        renderItem={({ item }) => {
          const ticked = selected.includes(item);
          const blocked = !ticked && full;
          return (
            <TouchableOpacity
              onPress={() => onChange(toggleOption(selected, item, max))}
              disabled={blocked}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: ticked, disabled: blocked }}
              accessibilityLabel={item}
              style={[styles.option, { borderBottomColor: colors.border }]}
            >
              <Text
                style={[typeStyles.body, styles.optionText, { color: blocked ? colors.textTertiary : colors.text }]}
              >
                {item}
              </Text>
              <View
                style={[
                  styles.tick,
                  {
                    borderColor: ticked ? colors.primary : colors.border,
                    backgroundColor: ticked ? colors.primary : 'transparent',
                  },
                ]}
              >
                {ticked && <Check size={14} color={colors.primaryForeground} />}
              </View>
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  note: {
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  optionText: {
    flex: 1,
    paddingRight: spacing.md,
  },
  tick: {
    width: 22,
    height: 22,
    borderRadius: borderRadius.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
