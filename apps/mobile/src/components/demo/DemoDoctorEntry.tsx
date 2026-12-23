// apps/mobile/src/components/demo/DemoDoctorEntry.tsx
//
// The second way into a demo, on the sign-in screen's demo panel: "Enter as a clinician", with one
// line saying what that lets a visitor try. Shown only when the server's profile lists the
// role `doctor` (utils/demoEntry.ts); on every other server it renders nothing.
//
// It sits on the sign-in screen's fixed dark background, so its text is light in both themes.
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { DemoInfo } from '@firstline/shared/demo';
import { Button, buttonContentColor } from '../ui/Button';
import { useThemeColors } from '../../contexts/ThemeContext';
import { brandColors } from '../../utils/colors';
import { DEMO_DOCTOR_ENTRY_LABEL, DEMO_DOCTOR_ENTRY_NOTE, offersDoctorEntry } from '../../utils/demoEntry';

export const DemoDoctorEntry: React.FC<{
  /** The demo block of the server's profile; null when the server is not a demo. */
  demo: Pick<DemoInfo, 'roles'> | null | undefined;
  /** True while this entry's sign-in runs: the button shows a spinner. */
  entering: boolean;
  /** True while any entry runs: nothing can be tapped twice. */
  disabled: boolean;
  onEnter: () => void;
}> = ({ demo, entering, disabled, onEnter }) => {
  const colors = useThemeColors();
  if (!offersDoctorEntry(demo)) return null;
  // Disabled, the button has the theme's grey fill: its label takes the muted text that goes
  // with it (white on that grey could not be read).
  const labelColor = disabled && !entering ? buttonContentColor('tealOutline', colors, true) : brandColors.white;
  return (
    <View style={styles.box} testID="demo-doctor-entry">
      <Button variant="tealOutline" onPress={onEnter} disabled={disabled}>
        {entering ? (
          <ActivityIndicator color={brandColors.white} />
        ) : (
          <Text style={[styles.label, { color: labelColor }]}>{DEMO_DOCTOR_ENTRY_LABEL}</Text>
        )}
      </Button>
      <Text style={styles.note}>{DEMO_DOCTOR_ENTRY_NOTE}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    marginBottom: 12,
    gap: 8,
  },
  label: {
    color: brandColors.white,
    fontSize: 14,
    fontWeight: '500',
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
  },
});
