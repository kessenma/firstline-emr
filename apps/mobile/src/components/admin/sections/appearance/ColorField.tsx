// apps/mobile/src/components/admin/sections/appearance/ColorField.tsx
//
// One organization colour (admin parity M6d): a swatch, the hex field, Clear, the hint or the
// server's error, the colours found in the logo (as on the web) and the preset swatches the
// phone offers instead of the browser's colour wheel.

import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { COLOR_SWATCHES, isFullHex } from '../../../../utils/admin/appearance';

interface Props {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: readonly string[];
  error?: string;
  locked: boolean;
  testID: string;
}

function SwatchRow({
  title,
  colors: list,
  value,
  onPick,
  locked,
  testID,
}: {
  title: string;
  colors: readonly string[];
  value: string;
  onPick: (c: string) => void;
  locked: boolean;
  testID: string;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.swatchBlock}>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>{title}</Text>
      <View style={styles.swatches}>
        {list.map(c => {
          const on = value.trim().toLowerCase() === c.toLowerCase();
          return (
            <Pressable
              key={c}
              onPress={() => onPick(c)}
              disabled={locked}
              accessibilityRole="button"
              accessibilityLabel={`Use ${c}`}
              accessibilityState={{ selected: on, disabled: locked }}
              testID={`${testID}-${c.slice(1)}`}
              hitSlop={4}
              style={[
                styles.swatch,
                { backgroundColor: c, borderColor: on ? colors.text : colors.border },
                on && styles.swatchOn,
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

export function ColorField({ label, hint, value, onChange, suggestions, error, locked, testID }: Props) {
  const colors = useThemeColors();
  const full = isFullHex(value);
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View style={styles.row}>
        <View
          style={[styles.preview, { backgroundColor: full ? value.trim() : colors.surfaceSecondary, borderColor: colors.border }]}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <TextInput
          value={value}
          onChangeText={onChange}
          editable={!locked}
          placeholder="Firstline default"
          placeholderTextColor={colors.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={7}
          accessibilityLabel={`${label} color`}
          testID={`${testID}-hex`}
          style={[
            styles.input,
            { color: colors.text, borderColor: error ? colors.error : colors.border, backgroundColor: colors.surface },
          ]}
        />
        {value ? (
          <Button variant="ghost" size="sm" onPress={() => onChange('')} disabled={locked} accessibilityLabel={`Clear ${label.toLowerCase()} color`}>
            Clear
          </Button>
        ) : null}
      </View>
      {error ? (
        <Text style={[styles.caption, { color: colors.errorText }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{hint}</Text>
      )}
      {suggestions.length > 0 ? (
        <SwatchRow
          title="From your logo:"
          colors={suggestions}
          value={value}
          onPick={onChange}
          locked={locked}
          testID={`${testID}-logo`}
        />
      ) : null}
      <SwatchRow
        title="Presets:"
        colors={COLOR_SWATCHES}
        value={value}
        onPick={onChange}
        locked={locked}
        testID={`${testID}-preset`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { ...typeStyles.label },
  caption: { ...typeStyles.caption },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  preview: { width: 36, height: 36, borderRadius: borderRadius.sm, borderWidth: 1 },
  input: {
    ...typeStyles.code,
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  swatchBlock: { gap: 4 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 1 },
  swatchOn: { borderWidth: 3 },
});
