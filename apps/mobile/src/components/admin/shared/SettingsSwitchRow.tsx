// apps/mobile/src/components/admin/shared/SettingsSwitchRow.tsx
//
// A settings row that is one switch (admin parity M6c, Organization Profile's Powered by): the
// whole row is the switch, so it has one name and one place to tap. Kept apart from
// SettingsParts.tsx because the switch animates with reanimated, which jest suites of sections
// without a switch shouldn't have to load.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing } from '../../../utils/theme';
import { typeStyles } from '../../../theme/typography';
import { ToggleSwitch } from '../../ui/ToggleSwitch';

export function SwitchRow({
  label,
  hint,
  value,
  locked,
  testID,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  locked: boolean;
  testID: string;
  onChange: (on: boolean) => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={() => {
        if (!locked) onChange(!value);
      }}
      disabled={locked}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: locked }}
      testID={testID}
      style={styles.row}
    >
      <View style={styles.flex}>
        <Text style={[styles.body, { color: colors.text }]}>{label}</Text>
        {hint ? <Text style={[styles.caption, { color: colors.textSecondary }]}>{hint}</Text> : null}
      </View>
      <View pointerEvents="none">
        <ToggleSwitch value={value} disabled={locked} onValueChange={() => undefined} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  body: { ...typeStyles.body },
  caption: { ...typeStyles.caption },
  flex: { flex: 1 },
});
