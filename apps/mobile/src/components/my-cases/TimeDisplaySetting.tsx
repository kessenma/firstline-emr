// apps/mobile/src/components/my-cases/TimeDisplaySetting.tsx
// Time display in Settings (Q33): the person's default for how times show in My cases and the
// Theatre list: 12 or 24 hour (or the phone's habit), in the mission's zone, this phone's, or a
// home zone. Saved with PATCH /api/user-settings/{id}; read back from the synced settings row.
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, typography } from '../../utils/theme';
import { saveTimeDefault, useSavedTimePrefs } from '../../hooks/useTimePrefs';
import { samePrefs, type TimePrefs } from '../../utils/myCases/dayTimes';
import { TimePrefsForm } from './TimeControl';

const lh = (n: number) => Math.round(n * 1.25);

export const TimeDisplaySetting: React.FC<{ userId: string | null }> = ({ userId }) => {
  const colors = useThemeColors();
  const { saved } = useSavedTimePrefs(userId);
  const [shown, setShown] = useState<TimePrefs>(saved);
  useEffect(() => setShown(saved), [saved]);
  return (
    <View style={styles.wrap} testID="settings-time-display">
      <Text style={[styles.label, { color: colors.text }]}>Time display</Text>
      <Text style={[styles.help, { color: colors.textSecondary }]}>How times show in My cases and the Theatre list.</Text>
      <TimePrefsForm
        value={shown}
        onChange={(next) => {
          if (samePrefs(next, shown)) return;
          const before = shown;
          setShown(next);
          void saveTimeDefault(userId, next).then((ok) => {
            if (!ok) setShown(before);
          });
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: { fontSize: typography.fontSize.md, lineHeight: lh(typography.fontSize.md), fontWeight: typography.fontWeight.semibold },
  help: { fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm) },
});
