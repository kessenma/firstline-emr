// apps/mobile/src/components/demo/DemoDoctorEntry.tsx
//
// The second way into a demo, on the sign-in screen's demo panel: "Enter as a clinician", with one
// line saying what that lets a visitor try. Shown only when the server's profile lists the
// role `doctor` (utils/demoEntry.ts); on every other server it renders nothing.
//
// It sits on the sign-in screen's fixed dark background, so its text is light in both themes.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { DemoInfo } from '@firstline/shared/demo';
import { Button } from '../ui/Button';
import { DEMO_DOCTOR_ENTRY_LABEL, DEMO_DOCTOR_ENTRY_NOTE, offersDoctorEntry } from '../../utils/demoEntry';
import { typeStyles } from '../../theme/typography';

export const DemoDoctorEntry: React.FC<{
  /** The demo block of the server's profile; null when the server is not a demo. */
  demo: Pick<DemoInfo, 'roles'> | null | undefined;
  /** True while this entry's sign-in runs: the button shows a spinner. */
  entering: boolean;
  /** True while any entry runs: nothing can be tapped twice. */
  disabled: boolean;
  onEnter: () => void;
}> = ({ demo, entering, disabled, onEnter }) => {
  if (!offersDoctorEntry(demo)) return null;
  // On the fixed dark ground the outline reads the dark roles (cream label, grey edge); disabled,
  // it takes the muted fill and label of every disabled button.
  return (
    <View style={styles.box} testID="demo-doctor-entry">
      <Button
        variant="outline"
        surface="dark"
        onPress={onEnter}
        disabled={disabled && !entering}
        loading={entering}
      >
        {DEMO_DOCTOR_ENTRY_LABEL}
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
  note: {
    ...typeStyles.caption,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
  },
});
